#pragma once
// MikroViusPluginAdapter.h — IPluginEngine adapter para ABDMikroVius (JUCE-free).
// Declara la clase del adaptador, el struct UiCommand y el helper jsonBool.
// Límite < 300 líneas por archivo .cpp/.h.
#include "PluginWrapper/IPluginEngine.h"
#include "PluginWrapper/ParamGrouping.h"
#include "PluginWrapper/PluginBridgeJson.h"
#include "PluginWrapper/PluginEngineBase.h"
#include "PluginWrapper/SpscQueue.h"

#include "MikroViusParamSpecs.h"
#include "SynthEngines/MikroVius/MikroViusSoundEngine.h"

#include <choc/text/choc_JSON.h>
#include <SynthCore/FlatParamStore.h>
#include <SynthCore/MidiChannelFilter.h>
#include <SynthCore/NrpnCodec.h>
#include <SynthCore/PatchController.h>

#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <memory>
#include <mutex>
#include <string>
#include <string_view>
#include <vector>

namespace abd::mikrovius::plugin {

// Helper RT-safe para leer booleans JSON sin usar getWithDefault<double> sobre bool.
[[nodiscard]] inline bool jsonBool(const choc::value::ValueView& v, const char* key, bool def) noexcept
{
    if (!v.hasObjectMember(key)) return def;
    const auto& m = v[key];
    if (m.isBool()) return m.getWithDefault<bool>(def);
    if (m.isInt() || m.isFloat()) return m.getWithDefault<double>(def ? 1.0 : 0.0) > 0.5;
    return def;
}

// Diagnostic log en %TEMP%\ABDMikroVius_dry.log (compartido por ambos .cpp)
inline void writeDryDiagLog(std::string_view tag, std::string_view message)
{
#ifndef NDEBUG
    static std::mutex logMutex;
    std::lock_guard<std::mutex> lock(logMutex);
    std::string tmpDir;
#ifdef _WIN32
    char* raw = nullptr;
    std::size_t len = 0;
    if (_dupenv_s(&raw, &len, "TEMP") == 0 && raw != nullptr)
    {
        tmpDir = raw;
        std::free(raw);
    }
#else
    if (const char* raw = std::getenv("TEMP")) tmpDir = raw;
#endif
    if (tmpDir.empty()) tmpDir = std::filesystem::temp_directory_path().string();
    const auto logPath = std::filesystem::path(tmpDir) / "ABDMikroVius_dry.log";
    std::ofstream ofs(logPath, std::ios::app);
    if (ofs)
        ofs << "[" << tag << "] " << message << "\n";
#else
    (void)tag;
    (void)message;
#endif
}

// Comando MIDI/control enviado desde la UI (hilo GUI) y drenado en renderBlock (hilo RT).
struct UiCommand
{
    int type{0};        // 2=allNotesOff, 3=pitchBend, 4=modWheel, 5=sustainPedal, 6=tempoBpm
    int note{0};
    float velocity01{0.0f};
    float value{0.0f};
    bool down{false};
};

class ABDMikroViusPluginEngine final : public abd::plugin::PluginEngineBase
{
public:
    ABDMikroViusPluginEngine();
    ~ABDMikroViusPluginEngine() override = default;

    void prepare(double sampleRate, int maxBlockSize) noexcept override;
    void reset() noexcept override;

    [[nodiscard]] const char* getEngineTypeId() const noexcept override;
    [[nodiscard]] const char* getEngineDisplayName() const noexcept override;

    [[nodiscard]] const abd::engines::EngineControlInputDescriptor* getControlInputDescriptors(
        std::size_t& outCount) const noexcept override;
    void setControlInputs(const float* valuesByDestId, std::size_t arraySize) noexcept override;
    void clearControlInputs() noexcept override;
    void setTransportContext(const abd::engines::EngineTransportContext& ctx) noexcept override;

    [[nodiscard]] int getFactoryPresetCount() const noexcept override;
    [[nodiscard]] const char* getFactoryPresetName(int index) const noexcept override;
    [[nodiscard]] int getFactoryPresetCategory(int index) const noexcept override;
    bool loadFactoryPreset(int index) noexcept override;
    [[nodiscard]] const char* getCurrentPresetName() const noexcept override;

    [[nodiscard]] bool setParamByKey(std::string_view key, float value) noexcept override;
    [[nodiscard]] bool getParamByKey(std::string_view key, float& outValue) const noexcept override;

    [[nodiscard]] std::string serializeStateJson() const override;
    bool deserializeStateJson(std::string_view jsonText) override;

    void noteOn(int midiNote, float velocity01, float accent01 = 0.0f) noexcept override;
    void noteOff(int midiNote) noexcept override;
    void noteOnChannel(int midiNote, float velocity01, int channel) noexcept override;
    void noteOffChannel(int midiNote, int channel) noexcept override;
    void allNotesOff() noexcept override;
    void setSustainPedal(bool down) noexcept override;
    void handleRawMidi(const std::uint8_t* data, std::size_t size) noexcept override;

    [[nodiscard]] bool renderBlock(float* outL, float* outR, int numSamples) noexcept override;

    [[nodiscard]] std::size_t getParamCount() const noexcept override;
    [[nodiscard]] const abd::plugin::ParamDescriptor* getParamDescriptors() const noexcept override;
    [[nodiscard]] float getParamByIndex(std::uint32_t index) const noexcept override;
    void setParamByIndex(std::uint32_t index, float plainValue) noexcept override;

    [[nodiscard]] std::uint32_t getLatencySamples() const noexcept override { return 0u; }
    [[nodiscard]] std::uint32_t getTailSamples() const noexcept override { return static_cast<std::uint32_t>(std::max(1.0, sampleRate_) * 4.0); }

    // WebUI RPC bridge
    std::string handleCustomBridgeCall(std::string_view method, std::string_view argsJson) override;
    [[nodiscard]] std::string getTelemetryJson() const override;

    void pushUiCommand(const UiCommand& cmd) noexcept { uiCmdQueue_.push(cmd); }

private:
    void syncStoreFromEngine() noexcept;

    double sampleRate_ { 48000.0 };
    int midiChannel_ { 0 }; // 0 = Omni
    abd::engines::MikroViusSoundEngine engine_;
    std::array<abd::plugin::ParamDescriptor, kSpecs.size()> descriptors_ {};
    abd::synth::FlatParamStore<kSpecs.size()> paramStore_ {};
    abd::plugin::ParamGroupRegistry groups_ {};
    abd::synth::NrpnDecoder nrpn_ {};
    abd::synth::PatchController patchCtrl_ {};
    abd::plugin::SpscQueue<UiCommand, 256> uiCmdQueue_;
    std::atomic<int> telemetryActiveVoices_ { 0 };
    mutable std::mutex engineMutex_;
};

} // namespace abd::mikrovius::plugin
