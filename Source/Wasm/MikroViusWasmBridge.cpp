#include "SynthEngines/MikroVius/MikroViusSoundEngine.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <string>

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define MVIU_EXPORT extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define MVIU_EXPORT extern "C"
#endif

namespace
{
abd::engines::MikroViusSoundEngine g_engine;
std::string g_jsonCache;
float g_peakL = 0.0f;
float g_peakR = 0.0f;
double g_sampleRate = 48000.0;
} // namespace

MVIU_EXPORT void initEngine(double sampleRate)
{
    g_sampleRate = (sampleRate > 1000.0) ? sampleRate : 48000.0;
    g_engine.prepare(g_sampleRate, 256);
    g_engine.loadFactoryPreset(0);
    g_peakL = 0.0f;
    g_peakR = 0.0f;
}

MVIU_EXPORT int processAudio(float* outL, float* outR, int numSamples)
{
    if (outL == nullptr || outR == nullptr || numSamples <= 0)
        return 0;
    std::memset(outL, 0, static_cast<std::size_t>(numSamples) * sizeof(float));
    std::memset(outR, 0, static_cast<std::size_t>(numSamples) * sizeof(float));

    const bool active = g_engine.renderBlock(outL, outR, numSamples);
    float pkL = 0.0f;
    float pkR = 0.0f;
    for (int i = 0; i < numSamples; ++i)
    {
        pkL = std::max(pkL, std::fabs(outL[i]));
        pkR = std::max(pkR, std::fabs(outR[i]));
    }
    g_peakL = std::max(pkL, g_peakL * 0.85f);
    g_peakR = std::max(pkR, g_peakR * 0.85f);
    return active ? 1 : 0;
}

MVIU_EXPORT void noteOn(int midiNote, float velocity01)
{
    g_engine.noteOn(midiNote, velocity01, 0.0f);
}

MVIU_EXPORT void noteOff(int midiNote)
{
    g_engine.noteOff(midiNote);
}

MVIU_EXPORT void allNotesOff()
{
    g_engine.allNotesOff();
}

MVIU_EXPORT void setSustainPedal(int down)
{
    g_engine.setSustainPedal(down != 0);
}

MVIU_EXPORT void setPitchBend(float value)
{
    if (!std::isfinite(value)) return;
    g_engine.setPitchBendSemitones(std::clamp(value, -1.0f, 1.0f) * 2.0f);
}

MVIU_EXPORT void setModWheel(float value01)
{
    if (!std::isfinite(value01)) return;
    g_engine.setModWheel01(std::clamp(value01, 0.0f, 1.0f));
}

MVIU_EXPORT void setTempoBPM(double bpm)
{
    abd::engines::EngineTransportContext ctx {};
    ctx.bpm = (bpm >= 20.0 && bpm <= 400.0) ? bpm : 120.0;
    g_engine.setTransportContext(ctx);
}

MVIU_EXPORT int loadFactoryPreset(int index)
{
    return g_engine.loadFactoryPreset(index) ? 1 : 0;
}

MVIU_EXPORT int setParamByKey(const char* key, float value)
{
    if (key == nullptr || !std::isfinite(value))
        return 0;
    return g_engine.setParamByKey(key, value) ? 1 : 0;
}

MVIU_EXPORT float getParamByKey(const char* key)
{
    if (key == nullptr)
        return 0.0f;
    float v = 0.0f;
    return g_engine.getParamByKey(key, v) ? v : 0.0f;
}

MVIU_EXPORT const char* getStateJson()
{
    g_jsonCache = g_engine.serializeStateJson();
    return g_jsonCache.c_str();
}

MVIU_EXPORT int setStateJson(const char* jsonText)
{
    if (jsonText == nullptr)
        return 0;
    return g_engine.deserializeStateJson(jsonText) ? 1 : 0;
}

MVIU_EXPORT float getPeakL() { return g_peakL; }
MVIU_EXPORT float getPeakR() { return g_peakR; }
MVIU_EXPORT int getActiveVoiceCount() { return g_engine.core().activeVoiceCount(); }
