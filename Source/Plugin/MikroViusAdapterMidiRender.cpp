#include "MikroViusPluginAdapter.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <string>
#include <string_view>

namespace abd::mikrovius::plugin {

// ---------------------------------------------------------------------------
// Eventos MIDI en tiempo real (hilo RT del host → directo al motor)
// ---------------------------------------------------------------------------
void ABDMikroViusPluginEngine::noteOn(int midiNote, float velocity01, float accent01) noexcept
{
    engine_.noteOn(std::clamp(midiNote, 0, 127), std::clamp(velocity01, 0.0f, 1.0f), accent01);
}

void ABDMikroViusPluginEngine::noteOff(int midiNote) noexcept
{
    engine_.noteOff(std::clamp(midiNote, 0, 127));
}

// MPE: a note keeps its channel, so per-note bend and pressure stay with it.
void ABDMikroViusPluginEngine::noteOnChannel(int midiNote, float velocity01, int channel) noexcept
{
    engine_.noteOnChannel(std::clamp(midiNote, 0, 127), std::clamp(velocity01, 0.0f, 1.0f), channel);
}

void ABDMikroViusPluginEngine::noteOffChannel(int midiNote, int channel) noexcept
{
    engine_.noteOffChannel(std::clamp(midiNote, 0, 127), channel);
}

void ABDMikroViusPluginEngine::allNotesOff() noexcept
{
    engine_.allNotesOff();
}

void ABDMikroViusPluginEngine::setSustainPedal(bool down) noexcept
{
    engine_.setSustainPedal(down);
}

void ABDMikroViusPluginEngine::handleRawMidi(const std::uint8_t* data, std::size_t size) noexcept
{
    if (!data || size == 0) return;
    if (data[0] == 0xF0u) { if (engine_.loadSysExPatch(data, size, true)) syncStoreFromEngine(); return; }
    const std::uint8_t status = data[0] & 0xF0u;
    const int ch1To16 = static_cast<int>(data[0] & 0x0Fu) + 1;
    if (status >= 0x80u && status <= 0xE0u && !abd::midi::acceptsChannel(midiChannel_, ch1To16))
        return;

    if (status == 0xB0u && size >= 3)
    {
        const std::uint8_t cc = data[1] & 0x7Fu;
        const std::uint8_t val = data[2] & 0x7Fu;
        abd::synth::NrpnMessage nrpn {};
        if (nrpn_.processCc(ch1To16, cc, val, nrpn))
        {
            if (nrpn.param < static_cast<std::uint16_t>(abd::mikrovius::kPatchSize))
            {
                engine_.core().setParamByte(static_cast<int>(nrpn.param), nrpn.value7);
                syncStoreFromEngine();
            }
            return;
        }
        if (cc == 0) { patchCtrl_.onBankMsb(val); return; }
        if (cc == 32) { patchCtrl_.onBankLsb(val); return; }
        if (cc == 1) engine_.setModWheel01(static_cast<float>(val) / 127.0f);
        else if (cc == 64) engine_.setSustainPedal(val >= 64);
        else if (cc == 121) { engine_.setPitchBendSemitones(0.0f); engine_.setModWheel01(0.0f); engine_.setAftertouch01(0.0f); engine_.setSustainPedal(false); }
        else if (cc == 123) engine_.allNotesOff();
        else if (const char* key = ccToParamKey(cc))
            (void)setParamByKey(key, static_cast<float>(val));
    }
    else if (status == 0xC0u && size >= 2)
    {
        patchCtrl_.onProgramChange(data[1] & 0x7Fu);
    }
    else if (status == 0xD0u && size >= 2)
    {
        // Channel pressure. Members of an MPE zone carry it per note; the master
        // channel keeps the old global aftertouch.
        const float press = static_cast<float>(data[1] & 0x7Fu) / 127.0f;
        if (ch1To16 >= 2) engine_.setChannelPressure(ch1To16, press);
        else engine_.setAftertouch01(press);
    }
    else if (status == 0xE0u && size >= 3)
    {
        const int raw14 = ((static_cast<int>(data[2] & 0x7Fu) << 7) | static_cast<int>(data[1] & 0x7Fu)) - 8192;
        const float norm = std::clamp(static_cast<float>(raw14) / 8192.0f, -1.0f, 1.0f);
        // MPE member: the bend belongs to that note. Master: the global bend.
        if (ch1To16 >= 2) engine_.setChannelPitchBend(ch1To16, norm);
        else engine_.setPitchBendSemitones(norm * 2.0f);
    }
}

// ---------------------------------------------------------------------------
// Render bloque de audio (hilo RT, cero asignaciones, cero JSON)
// ---------------------------------------------------------------------------
bool ABDMikroViusPluginEngine::renderBlock(float* outL, float* outR, int numSamples) noexcept
{
    if (!outL || numSamples <= 0) return true;
    float* right = outR ? outR : outL;

    std::unique_lock<std::mutex> lock(engineMutex_, std::try_to_lock);
    if (!lock.owns_lock())
    {
        std::fill_n(outL, numSamples, 0.0f);
        if (right != outL)
            std::fill_n(right, numSamples, 0.0f);
        return true;
    }

    // Drenar comandos MIDI/control enviados exclusivamente desde el hilo GUI (SPSC RT-safe).
    UiCommand cmd {};
    while (uiCmdQueue_.pop(cmd))
    {
        if (cmd.type == 2)
            engine_.allNotesOff();
        else if (cmd.type == 3)
            engine_.setPitchBendSemitones(std::clamp(cmd.value, -1.0f, 1.0f) * 2.0f);
        else if (cmd.type == 4)
            engine_.setModWheel01(std::clamp(cmd.value, 0.0f, 1.0f));
        else if (cmd.type == 5)
            engine_.setSustainPedal(cmd.down);
        else if (cmd.type == 6 && cmd.value > 10.0f)
            engine_.setTransportContext({ static_cast<double>(cmd.value), 0.0f, 0.0f, 0.0f, 0.0f });
    }

    abd::synth::PatchSelection sel {};
    if (patchCtrl_.consumePendingSelection(sel) && getFactoryPresetCount() > 0)
        (void)loadFactoryPreset(sel.program % getFactoryPresetCount());

    (void)engine_.renderBlock(outL, right, numSamples);
    const int activeVoices = engine_.core().activeVoiceCount();
    telemetryActiveVoices_.store(activeVoices, std::memory_order_relaxed);
    return !engine_.core().isIdle();
}

} // namespace abd::mikrovius::plugin

// ---------------------------------------------------------------------------
// Puntos de registro del plugin (namespace abd::plugin)
// ---------------------------------------------------------------------------
namespace abd::plugin {

const PluginDescriptor& getPluginDescriptor()
{
    static const PluginDescriptor kDesc {
        "com.abdsynths.abdmikrovius",
        "ABDMikroVius",
        "ABD Synths",
        "https://abdsynths.com",
        "0.2.0",
        "ABDMikroVius Polyphonic VA & Wavetable Synthesizer",
        'MVIU',
        1280,
        800,
        true,
        true,
        2u,
    };
    return kDesc;
}

std::unique_ptr<IPluginEngine> createPluginEngine()
{
    return std::make_unique<abd::mikrovius::plugin::ABDMikroViusPluginEngine>();
}

} // namespace abd::plugin
