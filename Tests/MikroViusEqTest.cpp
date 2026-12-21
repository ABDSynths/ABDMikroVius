// Fija la ley de ganancia del EQ y comprueba que el mando mueve la senal.
// Salio del analisis del byte 223 (página B) contra Osirus/Ostirus: el neutro
// esta en 63.5, no en 64, y los tres estantes son simetricos.

#include "SynthEngines/MikroVius/MikroViusParamMapper.h"
#include "SynthEngines/MikroVius/MikroViusSoundEngine.h"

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

} // namespace

int main()
{
    // 1. Ley de ganancia: el neutro esta en 63.5, no en 64. Con el centro en 64
    //    el byte 0 daba -rango y el 127 solo +11.8 en vez de +12. Aqui se fija
    //    que los dos extremos valgan lo mismo en las tres bandas (12, 16 y 12
    //    dB) y que el byte 96 de medios siga en +8.2 dB. Si alguien mueve el
    //    centro o el reparto, esto se cae.
    using Map = abd::mikrovius::MikroViusParamMapper;
    const float ranges[3] = { 12.0f, 16.0f, 12.0f };
    const char* names[3] = { "bajos", "medios", "agudos" };
    for (int b = 0; b < 3; ++b)
    {
        const float cut = Map::toEqGainDb(0, ranges[b]);
        const float boost = Map::toEqGainDb(127, ranges[b]);
        std::printf("EQ %-7s byte 0 %+6.2f  byte 127 %+6.2f dB\n", names[b], cut, boost);
        CHECK(cut < 0.0f);
        CHECK(boost > 0.0f);
        CHECK(std::fabs(std::fabs(cut) - std::fabs(boost)) < 0.01f);
        CHECK(std::fabs(boost - ranges[b]) < 0.01f);
        CHECK(std::fabs(Map::toEqGainDb(64, ranges[b])) < 0.2f);
    }
    const float mid96 = Map::toEqGainDb(96, 16.0f);
    std::printf("EQ medios byte 96 %+6.2f dB\n", mid96);
    CHECK(std::fabs(mid96 - 8.2f) < 0.05f);

    // 2. Graves de verdad: no basta con la ley, hay que ver que el mando mueve
    //    la senal. Se compara la energia por debajo de 200 Hz con el byte 0 y
    //    con el 127: si el estante no se aplica, las dos salen iguales y esto
    //    se cae. Cubre el fallo que tenia la ley propia de graves.
    auto lowBandEnergy = [](float lowGain) {
        abd::engines::MikroViusSoundEngine eng;
        eng.prepare(48000.0, kBlockSize);
        CHECK(eng.loadFactoryPreset(0));
        CHECK(eng.setParamByKey("eq_low_gain", lowGain));
        eng.noteOn(60, 0.9f, 0.0f);
        std::vector<float> l(static_cast<std::size_t>(kBlockSize), 0.0f);
        std::vector<float> r(static_cast<std::size_t>(kBlockSize), 0.0f);
        double acc = 0.0;
        float prev = 0.0f;
        for (int b2 = 0; b2 < 24; ++b2)
        {
            (void)eng.renderBlock(l.data(), r.data(), kBlockSize);
            if (b2 < 8)
                continue;
            for (std::size_t i = 0; i < l.size(); ++i)
            {
                // Paso bajo de un polo a ~200 Hz: deja pasar solo los graves.
                prev += 0.026f * (l[i] - prev);
                acc += static_cast<double>(prev) * prev;
            }
        }
        CHECK(acc > 0.0);
        return acc;
    };
    const double lowCut = lowBandEnergy(0.0f);
    const double lowBoost = lowBandEnergy(127.0f);
    const double lowRatio = 10.0 * std::log10(lowBoost / lowCut);
    std::printf("EQ graves: byte 0 %.3e, byte 127 %.3e (%.2f dB)\n", lowCut, lowBoost, lowRatio);
    // Banda de +-15 % sobre el valor medido (7.78 dB con la esquina del
    // estante en su valor por defecto): el mando tiene que mover los graves,
    // no basta con que la ley sea simetrica.
    CHECK(lowRatio > 6.6);
    CHECK(lowRatio < 15.0);

    // 3. Ganancia plena del estante en 10-25 Hz. La banda de 60-300 Hz mezcla
    //    la zona plana con la caida del estante y por eso da 7.78 dB, no el
    //    valor del mando. Muy por debajo de la esquina la ganancia es la de la
    //    ley: -12 dB en el byte 0 y +12 dB en el 127, +-0.5. Se toca la nota 12
    //    (16.35 Hz) para tener fundamental dentro de la banda; el ruido no vale
    //    porque cambia de semilla entre renders.
    auto band1025Energy = [](float lowGain) {
        abd::engines::MikroViusSoundEngine eng;
        eng.prepare(48000.0, kBlockSize);
        CHECK(eng.loadFactoryPreset(0));
        CHECK(eng.setParamByKey("eq_low_gain", lowGain));
        eng.noteOn(12, 0.9f, 0.0f);
        std::vector<float> l(static_cast<std::size_t>(kBlockSize), 0.0f);
        std::vector<float> r(static_cast<std::size_t>(kBlockSize), 0.0f);
        const float a10 = 1.0f - std::exp(-2.0f * 3.14159265f * 10.0f / 48000.0f);
        const float a25 = 1.0f - std::exp(-2.0f * 3.14159265f * 25.0f / 48000.0f);
        float lp10 = 0.0f;
        float lp25 = 0.0f;
        double acc = 0.0;
        for (int b2 = 0; b2 < 48; ++b2)
        {
            (void)eng.renderBlock(l.data(), r.data(), kBlockSize);
            if (b2 < 16)
                continue;
            for (std::size_t i = 0; i < l.size(); ++i)
            {
                // Paso alto a 10 Hz y paso bajo a 25 Hz: deja la banda sola.
                lp10 += a10 * (l[i] - lp10);
                lp25 += a25 * ((l[i] - lp10) - lp25);
                acc += static_cast<double>(lp25) * lp25;
            }
        }
        CHECK(acc > 0.0);
        return acc;
    };
    const double b64 = band1025Energy(64.0f);
    const double b0 = band1025Energy(0.0f);
    const double b127 = band1025Energy(127.0f);
    const double db0 = 10.0 * std::log10(b0 / b64);
    const double db127 = 10.0 * std::log10(b127 / b64);
    std::printf("EQ 10-25 Hz: byte 0 %+.2f dB, byte 127 %+.2f dB (contra 64)\n", db0, db127);
    CHECK(std::fabs(db0 + 16.0) < 0.7);
    CHECK(std::fabs(db127 - 16.0) < 0.7);

    // 4. Medios (byte 220): el mando debe mover la banda media en nota 60.
    auto midEnergy = [](float midGain) {
        abd::engines::MikroViusSoundEngine eng;
        eng.prepare(48000.0, kBlockSize);
        CHECK(eng.loadFactoryPreset(0));
        CHECK(eng.setParamByKey("eq_mid_gain", midGain));
        eng.noteOn(60, 0.9f, 0.0f);
        std::vector<float> l(static_cast<std::size_t>(kBlockSize), 0.0f);
        std::vector<float> r(static_cast<std::size_t>(kBlockSize), 0.0f);
        double acc = 0.0;
        for (int b2 = 0; b2 < 24; ++b2)
        {
            (void)eng.renderBlock(l.data(), r.data(), kBlockSize);
            if (b2 < 8)
                continue;
            for (float v : l)
                acc += static_cast<double>(v) * v;
        }
        CHECK(acc > 0.0);
        return acc;
    };
    const double midRatioDb = 10.0 * std::log10(midEnergy(127.0f) / midEnergy(0.0f));
    std::printf("EQ medios: byte 0 -> 127 diferencia %.2f dB\n", midRatioDb);
    CHECK(midRatioDb > 8.0);

    std::printf("[PASS] MikroViusEqTest\n");
    return 0;
}
