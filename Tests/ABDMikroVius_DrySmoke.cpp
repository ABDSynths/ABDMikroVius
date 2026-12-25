#include "Source/Plugin/MikroViusPluginAdapter.h"
#include "Testing/RtAllocationGuard.h"

ABD_INSTALL_GLOBAL_RT_NEW_HOOKS()

#include <array>
#include <cmath>
#include <cstdio>
#include <string>

namespace
{
int gPassed = 0;
int gFailed = 0;

void check(bool cond, const char* msg)
{
    if (cond) { ++gPassed; std::printf("  [PASS] %s\n", msg); }
    else { ++gFailed; std::printf("  [FAIL] %s\n", msg); }
}
} // namespace

int main()
{
    std::printf("=== ABDMikroVius PluginAdapter & DAW Roundtrip Tests ===\n");

    auto engine = abd::plugin::createPluginEngine();
    check(engine != nullptr, "createPluginEngine returns non-null");
    if (!engine) return 1;

    engine->prepare(48000.0, 128);
    check(engine->getParamCount() > 0, "exposes parameters from ParameterRegistry.gen.h");
    check(engine->getLatencySamples() == 0u, "getLatencySamples is 0");

    engine->setParamByIndex(0, 80.0f);
    const std::string savedJson = engine->serializeStateJson();
    check(!savedJson.empty(), "serializeStateJson produces non-empty JSON");

    engine->setParamByIndex(0, 10.0f);
    check(engine->deserializeStateJson(savedJson), "deserializeStateJson succeeds");

    check(engine->handleCustomBridgeCall("getStateJson", "{}").find('{') != std::string::npos, "RPC getStateJson works");
    check(engine->getTelemetryJson().find("activeVoices") != std::string::npos, "getTelemetryJson works");
    check(engine->handleCustomBridgeCall("getParamGroups", "{}").find("\"groupCount\"") != std::string::npos, "RPC getParamGroups works");
    const std::string unknown = engine->handleCustomBridgeCall("unknown_method", "{}");
    check(!unknown.empty(), "RPC unknown_method returns JSON");

    float regVal = 0.0f;
    bool paramApiAvailable = false;
    if (engine->getParamCount() > 0) {
        const auto* descriptors = engine->getParamDescriptors();
        if (descriptors != nullptr && descriptors[0].key != nullptr) {
            paramApiAvailable = engine->getParamByKey(descriptors[0].key, regVal)
                && engine->setParamByKey(descriptors[0].key, regVal);
        }
    }
    check(paramApiAvailable, "setParamByKey/getParamByKey available");

    std::array<float, 128> outL {}, outR {};
    (void)engine->loadFactoryPreset(0);
    engine->noteOn(60, 0.9f);
    engine->renderBlock(outL.data(), outR.data(), 128);
    bool allFinite = true;
    bool nonSilent = false;
    for (int i = 0; i < 128; ++i) {
        if (!std::isfinite(outL[i]) || !std::isfinite(outR[i])) allFinite = false;
        if (std::fabs(outL[i]) > 0.001f || std::fabs(outR[i]) > 0.001f) nonSilent = true;
    }
    check(allFinite, "renderBlock produces finite audio");
    check(nonSilent, "renderBlock produces non-silent audio");

    {
        abd::testing::RtAllocationGuard rtGuard;
        engine->renderBlock(outL.data(), outR.data(), 128);
        check(rtGuard.isZeroAlloc(), "0 heap allocations on RT renderBlock");
    }

    engine->noteOn(60, 0.9f);
    check(engine->handleCustomBridgeCall("allNotesOff", "{}").find("\"ok\"") != std::string::npos, "RPC allNotesOff accepted");
    engine->renderBlock(outL.data(), outR.data(), 128);
    check(engine->handleCustomBridgeCall("setPitchBend", "{\"value\":0.25}").find("\"ok\"") != std::string::npos, "RPC setPitchBend accepted");
    check(engine->handleCustomBridgeCall("getParamGroups", "{}").find("\"groupCount\"") != std::string::npos, "RPC getParamGroups accepted");

    std::printf("Passed: %d, Failed: %d\n", gPassed, gFailed);
    return (gFailed == 0) ? 0 : 1;
}
