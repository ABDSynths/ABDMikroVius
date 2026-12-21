// MPE check for the MikroVius engine.
//
// First it measures normal mode (master channel, no expression) so a later
// change that alters the plain sound fails here. Then it checks that a note on
// an MPE member channel follows its own bend (pitch) and its own pressure
// (level and brightness), and that member expression never touches a
// master-channel note.

#include "SynthEngines/MikroVius/MikroViusSoundEngine.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>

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

constexpr double kSampleRate = 48000.0;
constexpr int kBlockSize = 256;
constexpr int kBlocks = 140; // ~0.75 s

struct Render
{
    std::vector<float> l;
    std::vector<float> r;
};

// Plays one note and renders it. `setup` runs once before the note.
template <typename Setup>
Render play(int note, int channel, Setup setup)
{
    abd::engines::MikroViusSoundEngine engine;
    engine.prepare(kSampleRate, kBlockSize);
    CHECK(engine.loadFactoryPreset(0)); // Init Saw
    CHECK(engine.setParamByKey("cutoff1", 96.0f));
    CHECK(engine.setParamByKey("osc1_keyfollow", 96.0f)); // x1.0: the tone follows the note
    CHECK(engine.setParamByKey("unison", 0.0f));
    CHECK(engine.setParamByKey("key_mode", 0.0f)); // poly
    setup(engine);

    Render out;
    out.l.assign(static_cast<std::size_t>(kBlocks * kBlockSize), 0.0f);
    out.r.assign(static_cast<std::size_t>(kBlocks * kBlockSize), 0.0f);
    if (channel > 0) engine.noteOnChannel(note, 0.8f, channel);
    else engine.noteOn(note, 0.8f, 0.0f);
    for (int b = 0; b < kBlocks; ++b)
    {
        float* l = out.l.data() + static_cast<std::size_t>(b) * kBlockSize;
        float* r = out.r.data() + static_cast<std::size_t>(b) * kBlockSize;
        (void)engine.renderBlock(l, r, kBlockSize);
    }
    return out;
}

Render play(int note, int channel = 0)
{
    return play(note, channel, [](auto&) {});
}

// Frequency from the sign changes in a steady window (0.2 s .. 0.6 s).
double measuredHz(const Render& x)
{
    const std::size_t from = static_cast<std::size_t>(0.2 * kSampleRate);
    const std::size_t to = static_cast<std::size_t>(0.6 * kSampleRate);
    int crossings = 0;
    for (std::size_t i = from + 1; i < to; ++i)
        if ((x.l[i - 1] < 0.0f) != (x.l[i] < 0.0f)) ++crossings;
    return static_cast<double>(crossings) / (2.0 * (static_cast<double>(to - from) / kSampleRate));
}

double rms(const Render& x)
{
    const std::size_t from = static_cast<std::size_t>(0.2 * kSampleRate);
    const std::size_t to = static_cast<std::size_t>(0.6 * kSampleRate);
    double sum = 0.0;
    for (std::size_t i = from; i < to; ++i) sum += static_cast<double>(x.l[i]) * x.l[i];
    return std::sqrt(sum / static_cast<double>(to - from));
}

double rmsDb(const Render& x) { return 20.0 * std::log10(std::max(1e-9, rms(x))); }

// Share of energy above ~2 kHz, to see the filter open.
double brightShare(const Render& x)
{
    const std::size_t from = static_cast<std::size_t>(0.2 * kSampleRate);
    const std::size_t to = static_cast<std::size_t>(0.6 * kSampleRate);
    double high = 0.0, low = 0.0;
    float prev = 0.0f;
    for (std::size_t i = from; i < to; ++i)
    {
        const float d = x.l[i] - prev; // crude high-pass
        prev = x.l[i];
        high += static_cast<double>(d) * d;
        low += static_cast<double>(x.l[i]) * x.l[i];
    }
    return high / std::max(1e-12, low + high);
}

bool sameSamples(const Render& a, const Render& b) { return a.l == b.l && a.r == b.r; }
} // namespace

int main()
{
    std::setvbuf(stdout, nullptr, _IONBF, 0);

    // --- Normal mode: measure it before touching MPE ---
    const double note60Hz = 440.0 * std::pow(2.0, (60.0 - 69.0) / 12.0); // C4
    const double twoSemis = std::pow(2.0, 2.0 / 12.0);
    const Render normal = play(60);
    const double normalHz = measuredHz(normal);
    const double normalDb = rmsDb(normal);
    std::printf("normal C4 -> %.1f Hz, %.1f dB RMS\n", normalHz, normalDb);
    CHECK(std::fabs(normalHz - note60Hz) < 3.0);
    CHECK(normalDb > -30.0 && normalDb < 0.0);

    // --- MPE member note: its own bend moves its pitch ---
    const Render bent = play(60, 2, [](auto& e) { e.setChannelPitchBend(2, 1.0f); });
    const double bentHz = measuredHz(bent);
    std::printf("mpe ch2 bend +1 -> %.1f Hz (esperado ~%.1f)\n", bentHz, note60Hz * twoSemis);
    CHECK(std::fabs(bentHz - note60Hz * twoSemis) < 4.0);

    // The master note keeps its pitch while a member channel is bent.
    const Render masterBent = play(60, 0, [](auto& e) { e.setChannelPitchBend(2, 1.0f); });
    std::printf("master note with member bend -> %.1f Hz\n", measuredHz(masterBent));
    CHECK(std::fabs(measuredHz(masterBent) - note60Hz) < 3.0);

    // --- MPE pressure: level and brightness go up on that note only ---
    const Render press0 = play(60, 2, [](auto& e) { e.setChannelPressure(2, 0.0f); });
    const Render press1 = play(60, 2, [](auto& e) { e.setChannelPressure(2, 1.0f); });
    const double dDb = rmsDb(press1) - rmsDb(press0);
    std::printf("mpe ch2 pressure 0->1: %+.1f dB, brillo %.3f -> %.3f\n",
                dDb, brightShare(press0), brightShare(press1));
    CHECK(dDb > 3.0);
    CHECK(brightShare(press1) > brightShare(press0));

    // Master note: member pressure must not change a single sample.
    const Render masterClean = play(60, 0);
    const Render masterWithMpe = play(60, 0, [](auto& e) {
        e.setChannelPressure(2, 1.0f);
        e.setChannelPitchBend(2, -1.0f);
    });
    CHECK(sameSamples(masterClean, masterWithMpe));

    // --- Master bend still works as before (2 semitones) ---
    const Render masterBend = play(60, 0, [](auto& e) { e.setPitchBendSemitones(2.0f); });
    const double masterBendHz = measuredHz(masterBend);
    std::printf("master bend +2 semis -> %.1f Hz (esperado ~%.1f)\n", masterBendHz, note60Hz * twoSemis);
    CHECK(std::fabs(masterBendHz - note60Hz * twoSemis) < 4.0);

    std::printf("[PASS] MikroViusMpeTest\n");
    return 0;
}
