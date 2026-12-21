// Engine-level check of the byte aliases the UI shows as their twin.
//
// sat_type has aliases (10/12/14, the Rate/LP/HP repeats) and the select shows
// them as 9/11/13. key_mode has no alias (Poly and Mono 1..4, bytes 0..4): this
// test also fixes that the DSP sounds the same for the mono bytes 1 and 3, and
// for the legato bytes 2 and 4. This test renders audio from
// the engine with the alias byte and with its twin and compares the samples, so
// the claim "it sounds the same" is measured, not assumed. Two control pairs
// (saturation on/off, poly/mono with overlapping notes) must differ, otherwise
// the render is not sensitive and the comparison proves nothing.

#include "PluginWrapper/IPluginEngine.h"
#include "SynthEngines/MikroVius/MikroViusSoundEngine.h"
#include "Testing/ProcessBlockBenchmarkRunner.h"
#include "Testing/RtAllocationGuard.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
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

struct Render
{
    std::vector<float> l;
    std::vector<float> r;
    float peak = 0.0f;
};

// Two overlapping notes so a mono patch steals the voice, then the release tail.
Render renderPatch(float keyMode, float satType)
{
    constexpr int blockSize = 256;
    constexpr int blocks = 48;

    abd::engines::MikroViusSoundEngine engine;
    engine.prepare(48000.0, blockSize);
    CHECK(engine.loadFactoryPreset(0)); // Init Saw
    CHECK(engine.setParamByKey("key_mode", keyMode));
    CHECK(engine.setParamByKey("sat_type", satType));
    CHECK(engine.setParamByKey("cutoff1", 96.0f));

    Render out;
    out.l.assign(static_cast<std::size_t>(blocks * blockSize), 0.0f);
    out.r.assign(static_cast<std::size_t>(blocks * blockSize), 0.0f);

    engine.noteOn(60, 0.8f, 0.0f);
    for (int b = 0; b < blocks; ++b)
    {
        if (b == 8) engine.noteOn(64, 0.8f, 0.0f); // overlap: mono steals here
        if (b == 32)
        {
            engine.noteOff(64);
            engine.noteOff(60);
        }
        float* l = out.l.data() + static_cast<std::size_t>(b) * blockSize;
        float* r = out.r.data() + static_cast<std::size_t>(b) * blockSize;
        (void)engine.renderBlock(l, r, blockSize);
        for (int i = 0; i < blockSize; ++i) out.peak = std::max(out.peak, std::fabs(l[i]));
    }
    return out;
}

bool sameSamples(const Render& a, const Render& b)
{
    return a.l == b.l && a.r == b.r;
}

void expectIdentical(const char* what, float keyA, float satA, float keyB, float satB)
{
    const Render a = renderPatch(keyA, satA);
    const Render b = renderPatch(keyB, satB);
    CHECK(a.peak > 0.01f);
    const bool same = sameSamples(a, b);
    std::printf("%-28s key_mode %.0f/%.0f sat %.0f/%.0f -> %s (pico %.3f)\n", what, static_cast<double>(keyA),
                static_cast<double>(keyB), static_cast<double>(satA), static_cast<double>(satB),
                same ? "identico" : "DISTINTO", static_cast<double>(a.peak));
    CHECK(same);
}

void expectDifferent(const char* what, float keyA, float satA, float keyB, float satB)
{
    const Render a = renderPatch(keyA, satA);
    const Render b = renderPatch(keyB, satB);
    const bool same = sameSamples(a, b);
    std::printf("%-28s key_mode %.0f/%.0f sat %.0f/%.0f -> %s\n", what, static_cast<double>(keyA),
                static_cast<double>(keyB), static_cast<double>(satA), static_cast<double>(satB),
                same ? "IDENTICO (no sirve de control)" : "distinto");
    CHECK(!same);
}
} // namespace

int main()
{
    std::setvbuf(stdout, nullptr, _IONBF, 0);

    // Aliases the UI maps to a twin: the same sound must come out of both bytes.
    expectIdentical("key_mode 3 suena como 1 (mono)", 3.0f, 12.0f, 1.0f, 12.0f);
    expectIdentical("key_mode 4 suena como 2 (legato)", 4.0f, 12.0f, 2.0f, 12.0f);
    expectIdentical("sat_type 12 == 11 (LP)", 1.0f, 12.0f, 1.0f, 11.0f);
    expectIdentical("sat_type 14 == 13 (HP)", 1.0f, 14.0f, 1.0f, 13.0f);

    // Controls: the render must react, or the four checks above prove nothing.
    expectDifferent("sat type 12 vs off", 1.0f, 12.0f, 1.0f, 0.0f);
    expectDifferent("mono 1 vs poly 0", 1.0f, 12.0f, 0.0f, 12.0f);

    std::printf("[PASS] MikroViusAliasEngineTest (4 pares identicos, 2 controles distintos)\n");
    return 0;
}
