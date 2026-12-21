// Fija el SONIDO, no solo los bytes: un render corto por modo de FX (byte 112),
// por tipo de saturacion (byte 49) y por modo de phaser (byte 212). Cada caso
// guarda RMS, pico y huella (FNV-1a de las muestras cuantizadas). Si un cambio
// en el DSP altera el sonido de un modo, esto falla aunque las tablas, los
// mapeos y las etiquetas sigan en verde.
//
// Para regenerar la tabla tras un cambio de sonido querido:
//   MV_AUDIO_REF_UPDATE=1 MikroViusAudioRenderTest
// e imprimir las lineas nuevas en kReference.

#include "SynthEngines/MikroVius/MikroViusSoundEngine.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <string>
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
constexpr int kBlockSize = 128;
constexpr int kSettleBlocks = 8;
// Suficiente para que entren los ecos y la cola de reverb: con ventanas mas
// cortas el delay de los modos 5..26 caia fuera y sonaba igual que Off.
constexpr int kMeasuredBlocks = 200;

struct Render
{
    std::vector<float> l;
    std::vector<float> r;
};

struct Case
{
    const char* name;
    int satType;     // byte 49: 0..14
    int fxMode;      // byte 112: 0 off, 1 delay, 2..4 reverb, 5.. ping-pong
    int phaserMode;  // byte 212: 0..6
    bool phaserOn;   // phaser_mix > 0
};

// Un patch base fijo (Init Saw) y un solo mando distinto por caso. Asi el unico
// motivo de diferencia entre dos renders es el modo que se prueba.
Render renderCase(const Case& c)
{
    abd::engines::MikroViusSoundEngine engine;
    engine.prepare(kSampleRate, kBlockSize);
    CHECK(engine.loadFactoryPreset(0));

    // Base: filtro abierto, volumen de oscilador alto (es el drive de la
    // saturacion) y coro fuera para no tapar el efecto que se mide.
    CHECK(engine.setParamByKey("cutoff1", 127.0f));
    CHECK(engine.setParamByKey("reso1", 0.0f));
    CHECK(engine.setParamByKey("osc_vol", 110.0f));
    CHECK(engine.setParamByKey("chorus_mix", 0.0f));
    CHECK(engine.setParamByKey("patch_volume", 100.0f));

    CHECK(engine.setParamByKey("sat_type", static_cast<float>(c.satType)));
    CHECK(engine.setParamByKey("fx_mode", static_cast<float>(c.fxMode)));
    CHECK(engine.setParamByKey("fx_send", c.fxMode > 0 ? 90.0f : 0.0f));
    CHECK(engine.setParamByKey("delay_time", 40.0f));
    CHECK(engine.setParamByKey("delay_feedback", 64.0f));
    CHECK(engine.setParamByKey("delay_clock", 0.0f));
    CHECK(engine.setParamByKey("reverb_decay", 100.0f));

    // Phaser estatico: sin barrido, para que el render sea reproducible y la
    // unica diferencia entre modos sea el numero de etapas.
    CHECK(engine.setParamByKey("phaser_mode", static_cast<float>(c.phaserMode)));
    CHECK(engine.setParamByKey("phaser_mix", c.phaserOn ? 100.0f : 0.0f));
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

double rms(const Render& a)
{
    double acc = 0.0;
    for (float v : a.l)
        acc += static_cast<double>(v) * v;
    for (float v : a.r)
        acc += static_cast<double>(v) * v;
    return std::sqrt(acc / static_cast<double>(a.l.size() + a.r.size()));
}

float peakAbs(const Render& a)
{
    float p = 0.0f;
    for (float v : a.l)
        p = std::max(p, std::fabs(v));
    for (float v : a.r)
        p = std::max(p, std::fabs(v));
    return p;
}

// Huella: FNV-1a sobre las muestras cuantizadas a 1/32768 (~-90 dB). Estable
// entre ejecuciones del mismo build y sensible a cualquier cambio de forma de
// onda; el polvo de ultimo bit no la mueve.
std::uint64_t fingerprint(const Render& a)
{
    std::uint64_t h = 1469598103934665603ULL;
    auto mix = [&h](float v) {
        const auto q = static_cast<std::int32_t>(std::lround(static_cast<double>(v) * 32768.0));
        const auto u = static_cast<std::uint32_t>(q);
        for (int i = 0; i < 4; ++i)
        {
            h ^= static_cast<std::uint64_t>((u >> (i * 8)) & 0xFFu);
            h *= 1099511628211ULL;
        }
    };
    for (std::size_t i = 0; i < a.l.size(); ++i)
    {
        mix(a.l[i]);
        mix(a.r[i]);
    }
    return h;
}

struct Reference
{
    const char* name;
    int satType;
    int fxMode;
    int phaserMode;
    bool phaserOn;
    double rms;
    double peak;
    std::uint64_t hash;
};

constexpr int kSatMax = 14;
constexpr int kFxMax = 6;
constexpr int kPhaserMax = 6;

// Valores de referencia. Regenerar con MV_AUDIO_REF_UPDATE=1 solo cuando el
// cambio de sonido sea intencionado.
const std::array<Reference, (kSatMax + 1) + (kFxMax + 1) + (kPhaserMax + 1)> kReference { {
    { "sat 0", 0, 0, 0, false, 0.042830, 0.093285, 0xA26AA21668F5F4B8ULL },
    { "sat 1", 1, 0, 0, false, 0.044437, 0.107232, 0x7E7CBD1465ADA429ULL },
    { "sat 2", 2, 0, 0, false, 0.038435, 0.085238, 0xE4172E88488B89AEULL },
    { "sat 3", 3, 0, 0, false, 0.048924, 0.109344, 0x4426E73ECC869F82ULL },
    { "sat 4", 4, 0, 0, false, 0.050230, 0.130008, 0xCDF99CBBFD11983BULL },
    { "sat 5", 5, 0, 0, false, 0.048276, 0.105096, 0x25DAD1FCB01CD04FULL },
    { "sat 6", 6, 0, 0, false, 0.025331, 0.046446, 0x7C11BC2141221AF6ULL },
    { "sat 7", 7, 0, 0, false, 0.042798, 0.092832, 0xCA08995AA1C41D97ULL },
    { "sat 8", 8, 0, 0, false, 0.043580, 0.104591, 0xB050C812C7809547ULL },
    { "sat 9", 9, 0, 0, false, 0.042824, 0.093285, 0x7B568DE165AF74D6ULL },
    { "sat 10", 10, 0, 0, false, 0.042824, 0.093285, 0x7B568DE165AF74D6ULL },
    { "sat 11", 11, 0, 0, false, 0.043254, 0.081963, 0xF0DB745AC4F1DDEDULL },
    { "sat 12", 12, 0, 0, false, 0.043254, 0.081963, 0xF0DB745AC4F1DDEDULL },
    { "sat 13", 13, 0, 0, false, 0.043142, 0.253134, 0x7CA2418FE8FEF0C6ULL },
    { "sat 14", 14, 0, 0, false, 0.043142, 0.253134, 0x7CA2418FE8FEF0C6ULL },
    { "fx 0", 0, 0, 0, false, 0.042830, 0.093285, 0xA26AA21668F5F4B8ULL },
    { "fx 1", 0, 1, 0, false, 0.048789, 0.186147, 0xB107B11B4E3DA564ULL },
    // fx 2 con decay 100: cambia al reajustar el recorte del tramo alto del T60
    // con el metodo de nota larga (decayT60TrimDb) y al recortar el byte 117 a la
    // ultima sala (el patch de prueba lleva 12, que ahora suena como la sala 3;
    // medido, Osirus y Ostirus tambien la recortan). fx 3 lleva el lazo de Rev+Fb
    // encendido: con el byte 115 por debajo del umbral del 96 la ganancia vale 1
    // y suena igual que fx 2. fx 4 añade la ley de wet del modo 2 (-4.3 dB).
    { "fx 2", 0, 2, 0, false, 0.062888, 0.216972, 0x55F9857C715E5EF9ULL },
    { "fx 3", 0, 3, 0, false, 0.062888, 0.216972, 0x55F9857C715E5EF9ULL },
    { "fx 4", 0, 4, 0, false, 0.050346, 0.144501, 0xA564E36DA50BD3E3ULL },
    { "fx 5", 0, 5, 0, false, 0.048791, 0.186147, 0x80FC10996AECDD62ULL },
    { "fx 6", 0, 6, 0, false, 0.048003, 0.186147, 0x2D0FBD615003CF16ULL },
    { "phaser 0", 0, 0, 0, true, 0.048726, 0.130214, 0x8AB20F103AAA0DF4ULL },
    { "phaser 1", 0, 0, 1, true, 0.047509, 0.109478, 0x440AD1C278B6DF61ULL },
    { "phaser 2", 0, 0, 2, true, 0.046521, 0.121752, 0x0706062099D7FD84ULL },
    { "phaser 3", 0, 0, 3, true, 0.045599, 0.108647, 0xC245D14E5539064AULL },
    { "phaser 4", 0, 0, 4, true, 0.044723, 0.114262, 0x8C5D1D3F879AB8BFULL },
    { "phaser 5", 0, 0, 5, true, 0.043962, 0.109756, 0x348493D527E7613AULL },
    { "phaser 6", 0, 0, 6, true, 0.043962, 0.109756, 0x348493D527E7613AULL },
} };

constexpr double kRelTol = 5e-3; // 0.5% en RMS y pico

bool near(double got, double want)
{
    const double scale = std::max(1e-6, std::fabs(want));
    return std::fabs(got - want) / scale <= kRelTol;
}

} // namespace

int main()
{
    bool updateMode = false;
#if defined(_MSC_VER)
    {
        char* value = nullptr;
        std::size_t len = 0;
        if (_dupenv_s(&value, &len, "MV_AUDIO_REF_UPDATE") == 0 && value != nullptr)
        {
            updateMode = true;
            std::free(value);
        }
    }
#else
    updateMode = std::getenv("MV_AUDIO_REF_UPDATE") != nullptr;
#endif

    int failures = 0;
    for (const Reference& ref : kReference)
    {
        const Case c { ref.name, ref.satType, ref.fxMode, ref.phaserMode, ref.phaserOn };
        const Render r = renderCase(c);
        const double gotRms = rms(r);
        const float gotPeak = peakAbs(r);
        const std::uint64_t gotHash = fingerprint(r);

        if (updateMode)
        {
            std::printf("    { \"%s\", %d, %d, %d, %s, %.6f, %.6f, 0x%016llXULL },\n",
                        ref.name, ref.satType, ref.fxMode, ref.phaserMode,
                        ref.phaserOn ? "true" : "false", gotRms, static_cast<double>(gotPeak),
                        static_cast<unsigned long long>(gotHash));
            continue;
        }

        // 1. El caso suena: ni silencio ni desbordamiento.
        CHECK(gotRms > 0.001);
        CHECK(gotPeak > 0.005f);
        CHECK(gotPeak < 4.0f);

        const bool okRms = near(gotRms, ref.rms);
        const bool okPeak = near(static_cast<double>(gotPeak), ref.peak);
        const bool okHash = gotHash == ref.hash;
        if (!okRms || !okPeak || !okHash)
        {
            ++failures;
            std::fprintf(stderr,
                         "AUDIO DRIFT %-10s rms %.6f (ref %.6f)%s  pico %.6f (ref %.6f)%s  "
                         "huella %016llX (ref %016llX)%s\n",
                         ref.name, gotRms, ref.rms, okRms ? "" : " *",
                         static_cast<double>(gotPeak), ref.peak, okPeak ? "" : " *",
                         static_cast<unsigned long long>(gotHash),
                         static_cast<unsigned long long>(ref.hash), okHash ? "" : " *");
            continue;
        }
        std::printf("OK  %-10s rms %.6f  pico %.6f  huella %016llX\n", ref.name, gotRms,
                    static_cast<double>(gotPeak), static_cast<unsigned long long>(gotHash));
    }

    if (updateMode)
        return 0;

    // 2. Modos que deben sonar distinto. Los gemelos del DSP (10=Rate, 12=LP,
    //    14=HP) quedan fuera a proposito: suenan igual que 9, 11 y 13.
    auto byName = [](const char* name) -> const Reference& {
        for (const Reference& r : kReference)
            if (std::string(r.name) == name)
                return r;
        std::fprintf(stderr, "caso desconocido en la tabla: %s\n", name);
        std::exit(EXIT_FAILURE);
    };
    auto sameSound = [&byName](const char* a, const char* b) {
        return byName(a).hash == byName(b).hash;
    };
    CHECK(!sameSound("sat 0", "sat 4"));
    CHECK(!sameSound("sat 11", "sat 13"));
    CHECK(!sameSound("fx 0", "fx 1"));
    CHECK(!sameSound("fx 1", "fx 2"));
    CHECK(!sameSound("phaser 2", "phaser 3"));
    CHECK(sameSound("sat 9", "sat 10"));   // Rate y su gemelo del DSP
    CHECK(sameSound("sat 11", "sat 12"));  // paso bajo y su gemelo
    CHECK(sameSound("sat 13", "sat 14"));  // paso alto y su gemelo

    if (failures != 0)
    {
        std::fprintf(stderr, "[FAIL] MikroViusAudioRenderTest: %d casos cambiaron de sonido\n", failures);
        return EXIT_FAILURE;
    }

    std::printf("[PASS] MikroViusAudioRenderTest (%zu casos: RMS, pico y huella)\n", kReference.size());
    return 0;
}
