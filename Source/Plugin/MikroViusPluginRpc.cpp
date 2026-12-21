#include "MikroViusPluginAdapter.h"

#include <choc/text/choc_JSON.h>

#include <sstream>
#include <string>
#include <string_view>

namespace abd::mikrovius::plugin {

// ---------------------------------------------------------------------------
// handleCustomBridgeCall — puente WebUI (choc::json, try/catch)
// ---------------------------------------------------------------------------
std::string ABDMikroViusPluginEngine::handleCustomBridgeCall(std::string_view method,
                                                              std::string_view argsJson)
{
    choc::value::Value args;
    bool parsed = false;
    try
    {
        if (!argsJson.empty()) { args = choc::json::parse(argsJson); parsed = true; }
    }
    catch (...) { parsed = false; }

    // --- getParamGroups (ya existente) ---
    if (method == "getParamGroups" && groups_.validate())
        return std::string("{\"groupCount\":") + std::to_string(groups_.groups().size()) + "}";

    // --- loadFactoryPreset: { index } ---
    if (method == "loadFactoryPreset")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const int idx = static_cast<int>(args["index"].getWithDefault<double>(0));
        std::lock_guard<std::mutex> lock(engineMutex_);
        const bool ok = loadFactoryPreset(idx);
        return ok ? serializeStateJson() : "{\"ok\":false}";
    }

    // --- setStateJson / getStateJson / getSynthState ---
    if (method == "setStateJson")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const std::string sj = args["stateJson"].getWithDefault<std::string>("");
        std::lock_guard<std::mutex> lock(engineMutex_);
        const bool ok = deserializeStateJson(sj);
        return ok ? "{\"ok\":true}" : "{\"ok\":false}";
    }
    if (method == "getStateJson" || method == "getSynthState")
        return serializeStateJson();

    // --- allNotesOff: {} ---
    if (method == "allNotesOff")
    {
        uiCmdQueue_.push({ 2, 0, 0.0f, 0.0f, false });
        return "{\"ok\":true}";
    }

    // --- setPitchBend: { value } (rango [-1, 1], vía SPSC RT-safe) ---
    if (method == "setPitchBend")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const float v = std::clamp(static_cast<float>(args["value"].getWithDefault<double>(0.0)), -1.0f, 1.0f);
        uiCmdQueue_.push({ 3, 0, 0.0f, v, false });
        return "{\"ok\":true}";
    }

    // --- setModWheel: { value } (rango [0, 1], vía SPSC RT-safe) ---
    if (method == "setModWheel")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const float v = std::clamp(static_cast<float>(args["value"].getWithDefault<double>(0.0)), 0.0f, 1.0f);
        uiCmdQueue_.push({ 4, 0, 0.0f, v, false });
        return "{\"ok\":true}";
    }

    // --- setSustainPedal: { down } (bool, vía jsonBool + SPSC RT-safe) ---
    if (method == "setSustainPedal")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const bool down = jsonBool(args, "down", false);
        uiCmdQueue_.push({ 5, 0, 0.0f, 0.0f, down });
        return "{\"ok\":true}";
    }

    // --- setTempoBPM: { bpm } (vía SPSC RT-safe) ---
    if (method == "setTempoBPM")
    {
        if (!parsed || !args.isObject()) return "{\"ok\":false}";
        const double bpm = args["bpm"].getWithDefault<double>(120.0);
        if (bpm > 10.0)
            uiCmdQueue_.push({ 6, 0, 0.0f, static_cast<float>(bpm), false });
        return "{\"ok\":true}";
    }

    return "{}";
}

// ---------------------------------------------------------------------------
// Telemetría (hilo GUI)
// ---------------------------------------------------------------------------
std::string ABDMikroViusPluginEngine::getTelemetryJson() const
{
    const auto active = telemetryActiveVoices_.load(std::memory_order_relaxed);
    const char* preset = "";
    {
        std::lock_guard<std::mutex> lock(engineMutex_);
        preset = engine_.getCurrentPresetName();
    }
    std::ostringstream os;
    os.imbue(std::locale::classic());
    os << "{\"activeVoices\":" << active
       << ",\"presetName\":\"" << abd::plugin::jsonEscape(preset ? preset : "") << "\"}";
    return os.str();
}

} // namespace abd::mikrovius::plugin
