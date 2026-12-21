#include "../Source/Plugin/MikroViusParamSpecs.h"
#include "PluginWrapper/IPluginEngine.h"
#include "SynthEngines/MikroVius/MikroViusSoundEngine.h"
#include "Testing/ProcessBlockBenchmarkRunner.h"
#include "Testing/RtAllocationGuard.h"

#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <limits>
#include <memory>
#include <string>
#include <vector>

ABD_INSTALL_GLOBAL_RT_NEW_HOOKS()

namespace
{
void requireCheck(bool cond, const char* expr, int line)
{
    if (!cond)
    {
        std::fprintf(stderr, "CHECK FAILED (%d): %s\n", line, expr);
        std::exit(EXIT_FAILURE);
    }
}
#define CHECK(expr) requireCheck((expr), #expr, __LINE__)
} // namespace

int main()
{
    std::setvbuf(stdout, nullptr, _IONBF, 0);
    // 1. Direct MikroViusSoundEngine smoke + state roundtrip
    abd::engines::MikroViusSoundEngine engine;
    engine.prepare(48000.0, 256);

    std::vector<float> outL(512, 0.0f);
    std::vector<float> outR(512, 0.0f);
    CHECK(!engine.renderBlock(outL.data(), outR.data(), 256));

    CHECK(engine.loadFactoryPreset(1)); // HyperSaw Lead
    CHECK(engine.setParamByKey("cutoff1", 42.0f));
    CHECK(engine.setParamByKey("shimmer_amount", 77.0f));
    const std::string dawState = engine.serializeStateJson();
    CHECK(!dawState.empty());
    CHECK(dawState.find("\"schemaVersion\":2") != std::string::npos);

    const auto hexPos = dawState.find("\"virusSyxHex\":\"");
    CHECK(hexPos != std::string::npos);
    const auto hexStart = hexPos + 15;
    const auto hexEnd = dawState.find('"', hexStart);
    CHECK(hexEnd != std::string::npos && hexEnd > hexStart);
    const std::string legacyV1 = std::string("{\"typeId\":\"mikrovius_synth\",\"presetName\":\"LegacyV1\",\"virusSyxHex\":\"")
        + dawState.substr(hexStart, hexEnd - hexStart) + "\"}";
    CHECK(engine.loadFactoryPreset(0));
    CHECK(engine.deserializeStateJson(legacyV1));
    float migratedCut = 0.0f;
    CHECK(std::string(engine.getCurrentPresetName()) == "LegacyV1");
    CHECK(engine.getParamByKey("cutoff1", migratedCut) && std::fabs(migratedCut - 42.0f) < 0.5f);
    CHECK(!engine.deserializeStateJson("{\"schemaVersion\":99,\"typeId\":\"mikrovius_synth\",\"virusSyxHex\":\""
        + dawState.substr(hexStart, hexEnd - hexStart) + "\"}"));

    CHECK(engine.loadFactoryPreset(0));
    float checkCut = 0.0f;
    CHECK(engine.getParamByKey("cutoff1", checkCut) && checkCut > 100.0f);
    CHECK(engine.deserializeStateJson(dawState));
    float checkShim = 0.0f;
    CHECK(engine.getParamByKey("cutoff1", checkCut) && std::fabs(checkCut - 42.0f) < 0.5f);
    CHECK(engine.getParamByKey("shimmer_amount", checkShim) && std::fabs(checkShim - 77.0f) < 0.5f);

    engine.noteOn(60, 0.9f, 0.0f);
    float peak = 0.0f;
    for (int b = 0; b < 8; ++b)
    {
        CHECK(engine.renderBlock(outL.data(), outR.data(), 256));
        for (int i = 0; i < 256; ++i) peak = std::max(peak, std::fabs(outL[static_cast<std::size_t>(i)]));
    }
    CHECK(peak > 0.01f);

    engine.allNotesOff();
    bool settled = false;
    // Medido: la cola del preset 1 con shimmer 77 termina en el bloque 7367
    // (~39 s). El tope de 12000 bloques (64 s) deja margen.
    for (int b = 0; b < 12000; ++b)
    {
        if (!engine.renderBlock(outL.data(), outR.data(), 256))
        {
            settled = true;
            break;
        }
    }
    CHECK(settled);

    // 1b. BUG-5 regression: live MIDI PB/MW/AT must survive per-block host transport updates,
    // while multi-engine host transport (ABDMCX0X) must also propagate cleanly.
    engine.reset();
    engine.setPitchBendSemitones(2.0f);
    engine.setModWheel01(0.8f);
    engine.setAftertouch01(0.6f);
    engine.setTransportContext({ 128.0, 0.0f, 0.0f, 0.0f, 0.0f });
    CHECK(std::fabs(engine.core().controlOffsets().pitchBend - 1.0f) < 1e-4f);
    CHECK(std::fabs(engine.core().controlOffsets().modWheel - 0.8f) < 1e-4f);
    CHECK(std::fabs(engine.core().controlOffsets().aftertouch - 0.6f) < 1e-4f);
    CHECK(std::fabs(engine.core().controlOffsets().bpm - 128.0) < 1e-4);

    engine.reset();
    engine.setTransportContext({ 125.0, 0.0f, 1.5f, 0.5f, 0.4f });
    CHECK(std::fabs(engine.core().controlOffsets().pitchBend - 0.75f) < 1e-4f);
    CHECK(std::fabs(engine.core().controlOffsets().modWheel - 0.5f) < 1e-4f);
    CHECK(std::fabs(engine.core().controlOffsets().aftertouch - 0.4f) < 1e-4f);
    engine.reset();

    // 2. IPluginEngine adapter contract (FlatParamStore O(1), clamping, tail, jsonEscape, RT raw MIDI)
    const auto& desc = abd::plugin::getPluginDescriptor();
    CHECK(std::string(desc.version) == "0.2.0");
    CHECK(desc.numInputChannels == 2u);

    auto plug = abd::plugin::createPluginEngine();
    CHECK(plug != nullptr);
    plug->prepare(48000.0, 256);
    // Paginas A y B: 146 parametros en 10 grupos (9 de la pagina A + EQ). El
    // numero no se lleva suelto: se compara con la tabla y con el motor, y los
    // ids de la tabla tienen que ser unicos.
    {
        const auto& specs = abd::mikrovius::plugin::kSpecs;
        CHECK(specs.size() == 146u);
        CHECK(plug->getParamCount() == specs.size());
        for (std::size_t i = 0; i < specs.size(); ++i)
            for (std::size_t j = i + 1; j < specs.size(); ++j)
                CHECK(specs[i].id != specs[j].id);
    }
    CHECK(plug->getTailSamples() > 0u);
    CHECK(plug->handleCustomBridgeCall("getParamGroups", "{}") == "{\"groupCount\":10}" );

    plug->setParamByIndex(11u, 60.0f);
    plug->setParamByIndex(11u, std::numeric_limits<float>::quiet_NaN());
    plug->setParamByIndex(11u, std::numeric_limits<float>::infinity());
    CHECK(std::fabs(plug->getParamByIndex(11u) - 60.0f) < 1e-4f);
    CHECK(!plug->setParamByKey("cutoff1", std::numeric_limits<float>::quiet_NaN()));
    CHECK(!plug->setParamByKey("cutoff1", std::numeric_limits<float>::infinity()));

    const std::string tel = plug->getTelemetryJson();
    CHECK(tel.find("\"activeVoices\"") != std::string::npos);

    {
        abd::testing::RtAllocationGuard guard;
        char nameBuf[32] {};
        abd::mikrovius::MikroViusPatch pInit = abd::mikrovius::makeInitPatch();
        CHECK(pInit.getNameInto(nameBuf, sizeof(nameBuf)) > 0u);
        const std::uint8_t ccCutoff[3] { 0xB0u, 40u, 75u };
        const std::uint8_t nrpn1[3] { 0xB0u, 99u, 0x01u };
        const std::uint8_t nrpn2[3] { 0xB0u, 98u, 0x02u };
        const std::uint8_t nrpn3[3] { 0xB0u, 6u, 0x40u };
        const std::uint8_t ccMod[3] { 0xB0u, 1u, 100u };
        const std::uint8_t at[2] { 0xD0u, 90u };
        const std::uint8_t pb[3] { 0xE0u, 0x00u, 0x60u };
        const std::uint8_t ccRst[3] { 0xB0u, 121u, 0u };
        const std::uint8_t pc[2] { 0xC0u, 0x02u };
        plug->handleRawMidi(ccCutoff, 3);
        plug->handleRawMidi(nrpn1, 3);
        plug->handleRawMidi(nrpn2, 3);
        plug->handleRawMidi(nrpn3, 3);
        plug->handleRawMidi(ccMod, 3);
        plug->handleRawMidi(at, 2);
        plug->handleRawMidi(pb, 3);
        plug->setTransportContext({ 120.0, 0.0f, 0.0f, 0.0f, 0.0f });
        plug->handleRawMidi(ccRst, 3);
        plug->handleRawMidi(pc, 2);
        CHECK(guard.isZeroAlloc());
    }
    (void)plug->renderBlock(outL.data(), outR.data(), 64);
    CHECK(std::string(plug->getCurrentPresetName()) == plug->getFactoryPresetName(2));

    // 3. Multi-sample-rate & multi-block-size sweep (no NaN/Inf)
    for (double sr : { 44100.0, 48000.0, 96000.0 })
    {
        for (int bs : { 64, 128, 512 })
        {
            plug->prepare(sr, bs);
            plug->noteOn(64, 0.8f, 0.0f);
            (void)plug->renderBlock(outL.data(), outR.data(), bs);
            for (int i = 0; i < bs; ++i)
            {
                CHECK(std::isfinite(outL[static_cast<std::size_t>(i)]));
                CHECK(std::isfinite(outR[static_cast<std::size_t>(i)]));
            }
            plug->allNotesOff();
        }
    }

    // 4. 8 independent concurrent instances + 500-block RT benchmark check
    std::vector<std::unique_ptr<abd::plugin::IPluginEngine>> pool;
    for (int k = 0; k < 8; ++k)
    {
        auto inst = abd::plugin::createPluginEngine();
        inst->prepare(48000.0, 128);
        inst->loadFactoryPreset(k % std::max(1, inst->getFactoryPresetCount()));
        inst->noteOn(48 + k * 2, 0.75f, 0.0f);
        CHECK(inst->renderBlock(outL.data(), outR.data(), 128));
        pool.push_back(std::move(inst));
    }

    plug->prepare(48000.0, 128);
    plug->noteOn(60, 0.85f, 0.0f);
    abd::testing::BenchmarkConfig bcfg;
    bcfg.sampleRate = 48000.0;
    bcfg.blockSize = 128;
    bcfg.warmupBlocks = 20;
    bcfg.measuredBlocks = 500;
    const auto bench = abd::testing::runProcessBlockBenchmark("mikrovius_500b_rt", bcfg, [&]() {
        (void)plug->renderBlock(outL.data(), outR.data(), 128);
    });
    abd::testing::printBenchmarkResult(bench);
    CHECK(bench.allocs == 0u);

    std::puts("[PASS] MikroViusStandaloneSmoke");
    return 0;
}
