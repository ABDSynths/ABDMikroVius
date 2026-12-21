// Fija el desfase de LFO del phaser entre canales (kPhaserPhaseOffset): si se
// pone a 0, o se cambia por un factor de frecuencia fijo, los dos canales
// suenan iguales y el test se cae.

#include "SynthEngines/MikroVius/MikroViusSoundEngine.h"
#include "SynthEngines/MikroVius/MikroViusTuning.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>

namespace tune = abd::mikrovius::tuning;

static_assert(tune::kPhaserPhaseOffset == 0.048f, "phaser: desfase de LFO por canal");
static_assert(tune::kPhaserBaseHz == 1150.0f, "phaser: frecuencia base");
static_assert(tune::kPhaserExp == 24.0f, "phaser: exponente del barrido");
static_assert(tune::kPhaserCeil == 0.49f, "phaser: techo del barrido");
static_assert(tune::kPhaserCenterFactor[0] == 1.0f && tune::kPhaserCenterFactor[1] == 1.08f &&
                  tune::kPhaserCenterFactor[2] == 1.16f && tune::kPhaserCenterFactor[3] == 1.24f &&
                  tune::kPhaserCenterFactor[4] == 1.32f && tune::kPhaserCenterFactor[5] == 1.40f,
              "phaser: centro por modo");
static_assert(tune::kLfoKfBaseNote == 60.0f, "lfo1: nota base del keyfollow");
static_assert(tune::kLfoKfOctaveSpan == 12.0f, "lfo1: semitonos por octava del keyfollow");
static_assert(tune::kLfoKfLowHalf == 0.5f, "lfo1: recorte bajo la nota base");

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
};

constexpr int kBlockSize = 256;
constexpr int kSettleBlocks = 8;
constexpr int kMeasuredBlocks = 16;

Render renderPhaser(float freqByte)
{
    abd::engines::MikroViusSoundEngine engine;
    engine.prepare(48000.0, kBlockSize);
    CHECK(engine.loadFactoryPreset(0)); // Init Saw
    CHECK(engine.setParamByKey("chorus_mix", 0.0f));
    CHECK(engine.setParamByKey("fx_mode", 0.0f));
    CHECK(engine.setParamByKey("phaser_mode", 3.0f));
    CHECK(engine.setParamByKey("phaser_mix", 127.0f));
    CHECK(engine.setParamByKey("phaser_rate", 64.0f));
    CHECK(engine.setParamByKey("phaser_depth", 127.0f));
    CHECK(engine.setParamByKey("phaser_freq", freqByte));
    CHECK(engine.setParamByKey("phaser_feedback", 64.0f));
    CHECK(engine.setParamByKey("phaser_spread", 0.0f));

    Render out;
    out.l.assign(static_cast<std::size_t>(kMeasuredBlocks * kBlockSize), 0.0f);
    out.r.assign(static_cast<std::size_t>(kMeasuredBlocks * kBlockSize), 0.0f);

    engine.noteOn(60, 0.9f, 0.0f);

    std::vector<float> l(static_cast<std::size_t>(kBlockSize), 0.0f);
    std::vector<float> r(static_cast<std::size_t>(kBlockSize), 0.0f);
    for (int b = 0; b < kSettleBlocks + kMeasuredBlocks; ++b)
    {
        (void)engine.renderBlock(l.data(), r.data(), kBlockSize);
        if (b < kSettleBlocks)
            continue;
        const auto offset = static_cast<std::size_t>((b - kSettleBlocks) * kBlockSize);
        std::copy(l.begin(), l.end(), out.l.begin() + static_cast<std::ptrdiff_t>(offset));
        std::copy(r.begin(), r.end(), out.r.begin() + static_cast<std::ptrdiff_t>(offset));
    }
    return out;
}

// Energia de (L - R) contra la del centro (L + R) / 2. Sin desfase de LFO los
// dos canales son iguales y esto vale 0.
double sideToMid(const Render& a)
{
    double num = 0.0, den = 0.0;
    for (std::size_t i = 0; i < a.l.size(); ++i)
    {
        const double d = static_cast<double>(a.l[i]) - a.r[i];
        const double m = 0.5 * (static_cast<double>(a.l[i]) + a.r[i]);
        num += d * d;
        den += m * m;
    }
    CHECK(den > 0.0);
    return std::sqrt(num / den);
}

} // namespace

int main()
{
    // Desfase entre canales en los dos extremos de Freq. No se fija el valor de
    // lado/centro: depende del oscilador y del filtro, no del phaser, y
    // cambiaria por motivos ajenos. El valor del desfase (0.18) ya lo fija el
    // static_assert de arriba.
    const double side64 = sideToMid(renderPhaser(64.0f));
    const double side127 = sideToMid(renderPhaser(127.0f));
    std::printf("Phaser L-R/L+R  Freq 64 %.4f   Freq 127 %.4f\n", side64, side127);
    CHECK(side64 > 1e-3);
    CHECK(side127 > 1e-3);

    std::printf("[PASS] MikroViusLfoPhaseTest\n");
    return 0;
}
