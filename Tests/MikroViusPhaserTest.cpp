// Fija el contrato de Phaser Mode (byte 212): el modo selecciona el numero de
// etapas del phaser (stages = clamp(modo, 0, 5) + 1) y los modos 5 y 6 suenan
// igual porque ambos usan 6 etapas. El test falla si b212 vuelve a ignorarse.

#include "SynthEngines/MikroVius/MikroViusFxInternal.h"
#include "SynthEngines/MikroVius/MikroViusPatch.h"
#include "SynthEngines/MikroVius/MikroViusSoundEngine.h"
#include "SynthEngines/MikroVius/MikroViusTables.h"
#include "SynthEngines/MikroVius/MikroViusTuning.h"

#include <algorithm>
#include <array>
#include <cstdint>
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

constexpr int kBlockSize = 256;
constexpr int kSettleBlocks = 8;
constexpr int kMeasuredBlocks = 16;

struct Render
{
    std::vector<float> l;
    std::vector<float> r;
};

// Phaser estatico (Rate y Depth a 0) para que la unica diferencia entre modos
// sea el numero de etapas.
Render renderMode(int mode, float mix)
{
    abd::engines::MikroViusSoundEngine engine;
    engine.prepare(48000.0, kBlockSize);
    CHECK(engine.loadFactoryPreset(0)); // Init Saw
    CHECK(engine.setParamByKey("chorus_mix", 0.0f));
    CHECK(engine.setParamByKey("fx_mode", 0.0f));
    CHECK(engine.setParamByKey("phaser_mode", static_cast<float>(mode)));
    CHECK(engine.setParamByKey("phaser_mix", mix));
    CHECK(engine.setParamByKey("phaser_rate", 0.0f));
    CHECK(engine.setParamByKey("phaser_depth", 0.0f));
    CHECK(engine.setParamByKey("phaser_freq", 64.0f));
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

float maxAbsDiff(const Render& a, const Render& b)
{
    float d = 0.0f;
    for (std::size_t i = 0; i < a.l.size(); ++i)
    {
        d = std::max(d, std::fabs(a.l[i] - b.l[i]));
        d = std::max(d, std::fabs(a.r[i] - b.r[i]));
    }
    return d;
}

float peakAbs(const Render& a)
{
    float p = 0.0f;
    for (float v : a.l) p = std::max(p, std::fabs(v));
    for (float v : a.r) p = std::max(p, std::fabs(v));
    return p;
}

double rms(const Render& a)
{
    double acc = 0.0;
    for (float v : a.l) acc += static_cast<double>(v) * v;
    for (float v : a.r) acc += static_cast<double>(v) * v;
    return std::sqrt(acc / static_cast<double>(a.l.size() + a.r.size()));
}

} // namespace

int main()
{
    const Render dry = renderMode(6, 0.0f); // Mix 0: phaser fuera del camino
    const float peak = peakAbs(dry);
    CHECK(peak > 0.01f);
    const float relTol = peak * 1e-3f; // 60 dB por debajo del pico

    Render modes[7];
    for (int m = 0; m <= 6; ++m)
        modes[m] = renderMode(m, 127.0f);

    // 1. El phaser esta activo con Mix > 0 en cualquier modo.
    for (int m = 0; m <= 6; ++m)
        CHECK(maxAbsDiff(modes[m], dry) > relTol);

    // 2. Cada modo cambia el numero de etapas: 0..5 suenan todos distintos.
    for (int m = 0; m < 5; ++m)
        CHECK(maxAbsDiff(modes[m], modes[m + 1]) > relTol);

    // 3. Los modos 5 y 6 usan 6 etapas: salida identica.
    CHECK(maxAbsDiff(modes[5], modes[6]) <= 1e-6f);

    // 4. La salida no es silencio (evita que la comparacion pase por todo cero).
    CHECK(rms(modes[3]) > 0.001);

    // 5. Determinismo: el mismo modo dos veces da lo mismo.
    const Render again = renderMode(3, 127.0f);
    CHECK(maxAbsDiff(again, modes[3]) == 0.0f);

    // 6. Reparto por etapa: la etapa central cae en el corte y el cociente
    //    entre consecutivas es 2^(1/N). Con N impar lo cumple la etapa (N-1)/2;
    //    con N par lo cumple el centro geometrico de las dos centrales. Si
    //    alguien reparte las etapas de otra forma (lineal, cociente fijo), esto
    //    se cae.
    for (int n = 1; n <= abd::mikrovius::detail::kFxMaxStages; ++n)
    {
        const float base = 1000.0f;
        const double ratio = std::pow(2.0, 1.0 / static_cast<double>(n));
        for (int k = 1; k < n; ++k)
        {
            const double r = static_cast<double>(
                                 abd::mikrovius::detail::phaserStageFreqHz(base, k, n)) /
                             static_cast<double>(
                                 abd::mikrovius::detail::phaserStageFreqHz(base, k - 1, n));
            CHECK(std::fabs(r - ratio) < 1e-4);
        }
        if ((n % 2) == 1)
        {
            // Etapa central exactamente en el corte.
            CHECK(std::fabs(abd::mikrovius::detail::phaserStageFreqHz(base, (n - 1) / 2, n) - base) <
                  0.01f);
        }
        else
        {
            // Dos etapas centrales: su centro geometrico vale el corte.
            const double c = std::sqrt(
                static_cast<double>(abd::mikrovius::detail::phaserStageFreqHz(base, n / 2 - 1, n)) *
                static_cast<double>(abd::mikrovius::detail::phaserStageFreqHz(base, n / 2, n)));
            CHECK(std::fabs(c - static_cast<double>(base)) < 0.01);
        }
        std::printf("Phaser N=%d etapa central %.2f Hz (corte %.0f), cociente %.6f (2^(1/%d)=%.6f)\n",
                    n,
                    static_cast<double>(abd::mikrovius::detail::phaserStageFreqHz(
                        base, (n - 1) / 2, n)) *
                        ((n % 2) == 1 ? 1.0 : std::sqrt(ratio)),
                    static_cast<double>(base),
                    n > 1 ? static_cast<double>(abd::mikrovius::detail::phaserStageFreqHz(base, 1, n)) /
                                static_cast<double>(abd::mikrovius::detail::phaserStageFreqHz(base, 0, n))
                          : 1.0,
                    n, n > 1 ? ratio : 1.0);
    }

    // 7. Muesca en el llamador. Se procesa un impulso con processVirusPhaser y se
    //    busca la muesca del peine; tiene que caer donde dice phaserStageFreqHz
    //    con el numero de etapas del modo. Si el llamador deja de usar el helper,
    //    usa otro N o reparte las etapas de otra forma, la muesca se mueve y esto
    //    falla. La prueba 6 sola no lo veria: solo mira el helper.
    namespace det = abd::mikrovius::detail;
    namespace par = abd::mikrovius::param;

    auto impulseResponse = [](int mode, std::vector<float>& out, float fs) {
        std::array<std::uint8_t, abd::mikrovius::kPatchSize> b {};
        b[par::kPhaserMode] = static_cast<std::uint8_t>(mode);
        b[par::kPhaserMix] = 64;      // 50/50: la muesca se ve entera
        b[par::kPhaserRate] = 0;
        b[par::kPhaserDepth] = 0;
        b[par::kPhaserFreq] = 127;
        b[par::kPhaserFeedback] = 64;
        b[par::kPhaserSpread] = 0;
        const std::size_t n = 16384;
        std::vector<float> l(n, 0.0f), r(n, 0.0f);
        l[0] = 1.0f;
        det::VirusPhaserState st {};
        det::processVirusPhaser(st, l.data(), r.data(), static_cast<int>(n), b, fs, 1.0f / fs,
                                abd::mikrovius::MikroViusSharedTables::instance());
        out = l;
    };

    // Referencia independiente: las mismas formulas de etapa, pero escritas en la
    // prueba y con las frecuencias sacadas de phaserStageFreqHz con el numero de
    // etapas del modo. Si el llamador usa otro N, otro reparto o deja de pasar por
    // el helper, su respuesta impulsiva deja de coincidir y esto falla.
    auto referenceIr = [](int mode, float fs) {
        namespace tune = abd::mikrovius::tuning;
        const int n = std::min(mode + 1, det::kFxMaxStages);
        const float fLim = tune::kPhaserCeil * fs * 0.5f;
        const float f = std::min(
            tune::kPhaserBaseHz * std::pow(2.0f, (128.0f - 64.0f) / tune::kPhaserExp) *
                tune::kPhaserCenterFactor[std::min(mode, det::kPhaserMaxModeIndex)],
            fLim);
        const float q = std::pow(2.0f, 1.5510f); // Spread 0
        std::array<float, det::kFxMaxStages> b0 {}, b1 {};
        for (int k = 0; k < n; ++k)
        {
            const float fk = std::min(det::phaserStageFreqHz(f, k, n), fLim);
            const float wk = 6.2831853f * fk / fs;
            const float al = std::sin(wk) / (2.0f * q);
            const float ia = 1.0f / (1.0f + al);
            b0[k] = (1.0f - al) * ia;
            b1[k] = -2.0f * std::cos(wk) * ia;
        }
        const std::size_t total = 16384;
        std::vector<float> x(total, 0.0f), z(2 * det::kFxMaxStages, 0.0f);
        x[0] = 1.0f;
        for (std::size_t i = 0; i < total; ++i)
        {
            const float in = x[i];
            float y = in;
            for (int k = 0; k < n; ++k)
            {
                const int zi = k * 2;
                const float o = b0[k] * y + z[zi];
                z[zi] = b1[k] * y - b1[k] * o + z[zi + 1];
                z[zi + 1] = y - b0[k] * o;
                y = o;
            }
            x[i] = 0.698f * in + 0.698f * y;
        }
        return x;
    };

    for (int mode = 0; mode <= 5; ++mode)
    {
        std::vector<float> ir;
        impulseResponse(mode, ir, 48000.0f);
        const std::vector<float> ref = referenceIr(mode, 48000.0f);
        float d = 0.0f;
        for (std::size_t i = 0; i < ir.size(); ++i)
            d = std::max(d, std::fabs(ir[i] - ref[i]));
        std::printf("Phaser modo %d (N=%d): respuesta impulsiva contra la referencia %.3g\n",
                    mode + 1, std::min(mode + 1, det::kFxMaxStages), static_cast<double>(d));
        CHECK(d < 1e-5f);
    }

    std::printf("[PASS] MikroViusPhaserTest (pico %.4f, modos 0-5 distintos, 5==6)\n", static_cast<double>(peak));
    return 0;
}
