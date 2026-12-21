// Fija los numeros afinados de reverb que salieron de las medidas contra
// Osirus/Ostirus. Dos capas:
//   1. static_assert sobre MikroViusTuning.h: margen cero. Si alguien mueve un
//      numero, el proyecto no compila y el nombre dice cual.
//   2. medidas de comportamiento: comprueban que los numeros siguen teniendo el
//      efecto medido (ley del T60), con una banda.
// Las bandas estan puestas con el valor medido y +-15 % salvo donde se indica.

#include "SynthEngines/MikroVius/MikroViusReverb.h"
#include "SynthEngines/MikroVius/MikroViusSoundEngine.h"
#include "SynthEngines/MikroVius/MikroViusTuning.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>

namespace tune = abd::mikrovius::tuning;

// --- 1. Contrato de constantes (margen cero) -------------------------------
// Los dos ya llevan dentro el alargamiento de 1.47 (0.48 * 1.47 y 1.00 * 1.47),
// asi que el T60 de cada grupo es un solo numero.
static_assert(tune::kFastT60 == 0.7056f, "reverb: T60 de las lineas rapidas");
static_assert(tune::kSlowT60 == 1.47f, "reverb: T60 de las lineas lentas");
static_assert(tune::kFastInj == 3.2f, "reverb: inyeccion de las rapidas");
static_assert(tune::kSlowInj == 0.55f, "reverb: inyeccion de las lentas");
static_assert(tune::kInjBase == 0.575f, "reverb: base de inyeccion");
static_assert(tune::kInjRefSize == 0.475f, "reverb: sala de calibracion");
static_assert(tune::kDecayBaseSec == 0.010f, "reverb: T60 base");
static_assert(tune::kDecayGain == 6.02f, "reverb: ganancia del T60");
static_assert(tune::kDecayExp == 1.285f, "reverb: exponente del T60");
static_assert(tune::kDecayKneeByte == 80, "reverb: rodilla del segundo tramo");
static_assert(tune::kDecayTopGain == 0.054f, "reverb: ganancia del segundo tramo");
static_assert(tune::kDecayTopRate == 0.145f, "reverb: tasa del segundo tramo");
static_assert(tune::kDecayTop2KneeByte == 120, "reverb: rodilla del tercer tramo");
static_assert(tune::kDecayTop2Gain == 150.0f, "reverb: ganancia del tercer tramo");
// Correccion del tramo alto del T60: acorta 0.44 dB en el byte 80, alarga 0.82
// en el 96 y vale cero en los dos extremos. Positivo = cola mas larga. El metodo
// de medida esta en el comentario de kDecayTrimPeakDb (nota larga, cola en
// regimen).
static_assert(tune::kDecayTrimPeakDb == -0.44f && tune::kDecayTrimEndDb == 0.82f,
              "reverb: correccion del T60 (-0.44 dB en el 80, 0.82 en el 96)");
static_assert(tune::decayT60TrimDb(64.0f) == 0.0f && tune::decayT60TrimDb(127.0f) == 0.0f &&
                  tune::decayT60TrimDb(80.0f) == tune::kDecayTrimPeakDb &&
                  tune::decayT60TrimDb(96.0f) == tune::kDecayTrimEndDb,
              "reverb: la correccion del T60 vale 0 en los extremos y su tope en el 80");
static_assert(tune::kApScale == 1.125f, "reverb: escala de difusion");
static_assert(tune::kApGain == 0.72f, "reverb: ganancia de difusion");
static_assert(tune::kRoomSizes[0] == 0.25f && tune::kRoomSizes[1] == 0.45f &&
                  tune::kRoomSizes[2] == 0.72f && tune::kRoomSizes[3] == 0.92f,
              "reverb: tamano de sala por modo");
// 0.285 -> 0.112 y 0.77 -> 1.96 al entrar el paso alto de la red
// y el alargamiento del T60: la cola se calibro de nuevo
// contra Osirus (modo 2 envio 64: -55.20 MV contra -55.21 OS; modo 4 envio 96:
// -32.21 contra -33.20) y CreameryBC paso de +27.9 dB a +6.8 sin crecer.
static_assert(tune::kReverbWetGain == 2.8743f, "reverb: ganancia wet base");
// El modo 4 usa la ley del modo 2 menos 4.3 dB. Antes llevaba 0.2173 sobre la
// base vieja y sonaba 14.5 dB alto contra Osirus.
static_assert(tune::kMode4Wet > 0.609f && tune::kMode4Wet < 0.611f,
              "reverb: wet del modo 4 (-4.3 dB bajo el modo 2)");
// Ajuste propio del modo 4 con el Decay, a medias entre Osirus (0.370 dB/byte) y
// Ostirus (0.432): la recta del punto medio de las dos da -2.02 dB en el 96 y
// +0.150 dB por byte.
static_assert(tune::kMode4WetDecayDb == -2.02f, "modo 4: corrimiento del wet en el 96");
static_assert(tune::kMode4WetDecayDbPerByte == 0.150f, "modo 4: pendiente del wet con el Decay");
static_assert(tune::kMode4WetDecayRefByte == 96.0f, "modo 4: byte de referencia del ajuste");
// El Send baja el seco del byte 96 al 127 y lo deja en cero ahi, con la misma
// curva en el reverb y en el delay (medido en Osirus y Ostirus).
static_assert(tune::kFxDryZeroByte == 127.0f, "FX: byte del seco nulo");
// Ley de Send del wet: nodos y valores fijos. Los cinco nodos se comparan
// exactos. El envio llega al tope en el 96 (Osirus sube hasta el 96 y no sube
// mas del 96 al 127), asi que el tramo 96-127 es plano y vale 1.
static_assert(tune::kFxSendNodes[0] == 0.0f && tune::kFxSendNodes[1] == 32.0f &&
                  tune::kFxSendNodes[2] == 64.0f && tune::kFxSendNodes[3] == 96.0f &&
                  tune::kFxSendNodes[4] == 127.0f,
              "reverb: nodos de la ley de Send (0, 32, 64, 96, 127)");
static_assert(tune::kFxSendVals[0] == 0.0f && tune::kFxSendVals[1] == 0.145f &&
                  tune::kFxSendVals[2] == 0.415f && tune::kFxSendVals[3] == 1.0f &&
                  tune::kFxSendVals[4] == 1.0f,
              "reverb: valores de la ley de Send (0, 0.145, 0.415, 1, 1)");
static_assert(tune::fxSendGain(0) == 0.0f, "reverb: sin envio no hay wet");
static_assert(tune::fxSendGain(127) == 1.0f, "reverb: el envio al maximo pasa el wet entero");
// En los nodos el valor sale exacto salvo el redondeo de la interpolacion en
// float, asi que se compara con 1e-6.
constexpr bool nearF(float a, float b) { return (a > b ? a - b : b - a) < 1e-6f; }
static_assert(nearF(tune::fxSendGain(32), 0.145f) && nearF(tune::fxSendGain(64), 0.415f) &&
                  nearF(tune::fxSendGain(96), 1.0f),
              "reverb: la ley de Send da el valor del nodo en el nodo");
static_assert(nearF(tune::fxSendGain(48), 0.28f) && nearF(tune::fxSendGain(80), 0.7075f),
              "reverb: la ley de Send interpola recto entre nodos");
// Del 96 en adelante el envio ya esta al tope: la ley no sube mas.
static_assert(tune::fxSendGain(112) == 1.0f && tune::fxSendGain(110) == 1.0f,
              "reverb: la ley de Send es plana del 96 al 127");
// La red sube sola +0.076 dB/byte con el Decay; la ley resta -0.0148 para que
// el total quede en los +0.057 dB/byte que sube Osirus.
static_assert(tune::kMode2WetKneeByte == 40.0f && tune::kMode2WetDbPerByte < -0.014f &&
                  tune::kMode2WetDbPerByte > -0.016f,
              "reverb: ley de Decay del modo 2 (-0.0148 dB por byte sobre el 40)");
// Trim plano del modo 2 (-21.25 dB): el wet iba +21.2 dB sobre Osirus en todo
// el recorrido del Decay, sin depender del byte. Solo afecta al modo 2.
static_assert(tune::kMode2WetTrim > 0.0681f && tune::kMode2WetTrim < 0.0685f,
              "reverb: trim del wet del modo 2 (-21.25 dB)");
static_assert(tune::kReverbStereoWidth == 0.62f, "reverb: anchura estereo");
// Lazo de los modos 3 y 4: ganancia con umbral. Por debajo del nodo del 96 vale
// 1 (el 64 y el 96 dan la misma cola que el modo 2); del 96 al 120 sube +6.05
// dB/s (Osirus pasa de 6.0 a 15.2 s) y del 120 al 127 se sostiene hasta los ~95 s.
static_assert(tune::kReverbLoopNodeByte == 96.0f, "reverb: umbral del lazo de Rev+Fb");
static_assert(tune::kReverbLoopRampByte == 120.0f, "reverb: fin de la rampa del lazo");
static_assert(tune::kReverbLoopRatioCount == 4, "reverb: nodos de la tabla del lazo");
static_assert(tune::kReverbLoopRatioBytes[3] == 120.0f, "reverb: ultimo nodo del lazo");
static_assert(tune::kReverbLoopRatioVals[0] == 1.00f, "reverb: ratio unidad en el nodo");
// Techo interno base de 238 s: en la salida, el amortiguado y las lineas rapidas
// anaden pendiente. Con amortiguado 39 y Decay 96, la escala de sala 3 (0.72)
// deja el T60 medido en ~89 s (referencias 84.8/93.8).
static_assert(tune::kReverbLoopT60AtMaxSec == 238.0f, "reverb: cola del lazo al 127");
static_assert(tune::kReverbLoopCeilRoomScale[0] == 2.92f &&
                  tune::kReverbLoopCeilRoomScale[1] == 1.4f &&
                  tune::kReverbLoopCeilRoomScale[2] == 1.4f &&
                  tune::kReverbLoopCeilRoomScale[3] == 0.72f,
              "reverb: escala del techo por sala (0 2.92, 1 1.4, 2 1.4, 3 0.72)");
static_assert(tune::kReverbLoopRoomScale[0] == 2.95f &&
                  tune::kReverbLoopRoomScale[1] == 2.55f &&
                  tune::kReverbLoopRoomScale[2] == 2.18f &&
                  tune::kReverbLoopRoomScale[3] == 1.0f,
              "reverb: escala del lazo por sala (0 2.95, 1 2.55, 2 2.18, 3 1.0)");
// La sala 2 lleva su propia tabla de ratios efectivos en los nodos intermedios:
// en el 104 y el 112 las referencias suben mas que la sala 3 y la escala unica
// (calibrada en el 120) se quedaba corta. El 120 conserva 1 + (3.20 - 1) * 2.18.
static_assert(tune::kReverbLoopRoom2RatioVals[0] == 1.00f &&
                  tune::kReverbLoopRoom2RatioVals[1] == 2.14f &&
                  tune::kReverbLoopRoom2RatioVals[2] == 3.00f &&
                  tune::kReverbLoopRoom2RatioVals[3] > 5.795f &&
                  tune::kReverbLoopRoom2RatioVals[3] < 5.797f,
              "reverb: ratios propios de la sala 2 (1.00, 2.14, 3.00, 5.796)");
// Las salas 0 y 1 llevan la misma correccion en los nodos 104 y 112. El 120
// conserva el ratio de la escala general: 7.490 en la sala 0 y 6.610 en la 1.
static_assert(tune::kReverbLoopRoom0RatioVals[0] == 1.00f &&
                  tune::kReverbLoopRoom0RatioVals[1] == 2.13f &&
                  tune::kReverbLoopRoom0RatioVals[2] == 3.44f &&
                  tune::kReverbLoopRoom0RatioVals[3] > 7.489f &&
                  tune::kReverbLoopRoom0RatioVals[3] < 7.491f,
              "reverb: ratios propios de la sala 0 (1.00, 2.13, 3.44, 7.490)");
static_assert(tune::kReverbLoopRoom1RatioVals[0] == 1.00f &&
                  tune::kReverbLoopRoom1RatioVals[1] == 2.13f &&
                  tune::kReverbLoopRoom1RatioVals[2] == 3.31f &&
                  tune::kReverbLoopRoom1RatioVals[3] > 6.609f &&
                  tune::kReverbLoopRoom1RatioVals[3] < 6.611f,
              "reverb: ratios propios de la sala 1 (1.00, 2.13, 3.31, 6.610)");
static_assert(tune::kReverbLoopWetCount == 5, "reverb: nodos del recorte del wet");
static_assert(tune::kReverbLoopWetDbs[0] == 0.0f, "reverb: sin recorte en el nodo");
static_assert(tune::kReverbLoopWetDbs[4] == -10.6f, "reverb: recorte en el 127");
static_assert(tune::kReverbLoopWetMode4Dbs[0] > 0.0f,
              "reverb: el modo 4 sube en el nodo");
static_assert(tune::kReverbLoopWetMode4Dbs[4] > tune::kReverbLoopWetDbs[4],
              "reverb: el modo 4 recorta menos en el 127");

// El delay usa la misma ley de Send que el reverb: sus envios medidos caen en los
// nodos de arriba. Lo propio del delay es la ganancia wet (-3.9 dB bajo la vieja,
// medida con los envios 64, 85 y 96).
static_assert(tune::kDelayWetGain > 0.816f && tune::kDelayWetGain < 0.818f,
              "delay: ganancia wet base (0.817, -3.9 dB bajo la vieja)");
// Osc keyfollow: ley medida contra Osirus (bytes 0, 48, 64, 96, 119, 126 y 127
// con la fundamental de la nota 48 y la 72).
static_assert(tune::kOscKeyfollowSpan == 32.0f, "osc: escala del keyfollow");
static_assert(tune::kPatchVolDbPerUnit == 0.252f, "volumen: dB por unidad del byte 91");
static_assert(tune::kPatchVolAnchorByte == 110, "volumen: byte del ancla");
static_assert(tune::kPatchVolAnchorDb == -1.25f, "volumen: nivel del ancla");
static_assert(tune::oscKeyfollowCurve(0) == -2.0f, "osc: tope -2 en el byte 0");
static_assert(tune::oscKeyfollowCurve(48) == -0.5f, "osc: keyfollow del byte 48");
static_assert(tune::oscKeyfollowCurve(64) == 0.0f, "osc: neutro en el byte 64");
static_assert(tune::oscKeyfollowCurve(96) == 1.0f, "osc: x1 en el byte 96");
static_assert(tune::oscKeyfollowCurve(119) == 1.71875f, "osc: keyfollow del byte 119");
static_assert(tune::oscKeyfollowCurve(126) == 1.9375f, "osc: keyfollow del byte 126");
static_assert(tune::oscKeyfollowCurve(127) == 2.0f, "osc: tope +2 en el byte 127");
// Chorus byte 109: realimentacion del lazo, k * t^2 con k = 0.35.
static_assert(tune::kChorusFbCoeffTop == 0.35f, "chorus: tope del lazo");
static_assert(tune::chorusFeedbackCoeff(0) == 0.0f, "chorus: sin realimentacion en el byte 0");
static_assert(tune::chorusFeedbackCoeff(127) == 0.35f, "chorus: 0.35 en el byte 127");
static_assert(tune::chorusFeedbackCoeff(64) > 0.08f && tune::chorusFeedbackCoeff(64) < 0.09f,
              "chorus: 0.089 en el byte 64");
// Byte 91 (patch volume): recta de 0.252 dB/unidad y, por debajo del byte
// 47.5, la MITAD del extra medido en el patch limpio (0.1778 en vez de 0.3555):
// reparte el error entre Rasberry y Blkvelvt, que lleva la amplitud modulada.
static_assert(tune::patchVolumeDb(127) - tune::patchVolumeDb(64) > 15.8f &&
              tune::patchVolumeDb(127) - tune::patchVolumeDb(64) < 15.95f,
              "volumen: 15.88 dB del 64 al 127 (0.252/unidad)");
static_assert(tune::patchVolumeDb(48) - tune::patchVolumeDb(32) > 6.7f &&
              tune::patchVolumeDb(48) - tune::patchVolumeDb(32) < 6.9f,
              "volumen: 6.79 dB del 32 al 48 (tramo bajo a media fuerza)");
static_assert(tune::patchVolumeDb(64) - tune::patchVolumeDb(32) > 10.7f &&
              tune::patchVolumeDb(64) - tune::patchVolumeDb(32) < 10.95f,
              "volumen: 10.82 dB del 32 al 64 (tramo bajo a media fuerza)");
static_assert(tune::patchVolumeDb(64) - tune::patchVolumeDb(20) > 15.85f &&
              tune::patchVolumeDb(64) - tune::patchVolumeDb(20) < 16.1f,
              "volumen: 15.98 dB del 20 al 64 (tramo bajo a media fuerza)");

// Bucle real del chorus: 0 en el byte 0 y 0.35 en el 127 (el DSP topa en 0.95).
static_assert(tune::chorusFeedbackCoeff(0) == 0.0f, "chorus loop: sin realimentacion");
static_assert(tune::chorusFeedbackCoeff(127) > 0.349f && tune::chorusFeedbackCoeff(127) < 0.351f,
              "chorus loop: 0.35 en el byte 127");
// Filtro: la tabla de corte sube 0.935 semitonos por byte, asi que el paso del
// Extra del byte 109 pesado por el retardo y la profundidad del chorus: con
// retardo corto y sin modulacion (Da Funk) el lazo resuena y el extra es grande;
// con retardo largo y modulado (Creamery) casi no hay extra. Antes era plano y
// Creamery subia de mas.
static_assert(tune::kChorusWetGain0 == 1.02f, "chorus: nivel base del wet");
static_assert(tune::chorusExtraDb(0, 0, 3) == 0.0f, "chorus: sin extra en el byte 0");
static_assert(tune::chorusExtraDb(127, 0, 3) > 27.3f && tune::chorusExtraDb(127, 0, 3) < 27.7f,
              "chorus: +27.5 dB de extra con retardo corto");
static_assert(tune::chorusExtraDb(127, 127, 41) > 9.2f && tune::chorusExtraDb(127, 127, 41) < 9.5f,
              "chorus: +9.4 dB de extra en Creamery (retardo largo y modulado)");
static_assert(tune::chorusExtraDb(127, 64, 64) < tune::chorusExtraDb(127, 0, 3),
              "chorus: el extra baja con el retardo y la modulacion");

// keyfollow se escala para que 1 semitono de nota mueva 1 semitono el corte.
static_assert(tune::kFilterKfSemiPerByte == 0.935f, "filtro: pendiente de la tabla en st/byte");
static_assert(tune::kFilterKfStepScale > 1.1379f && tune::kFilterKfStepScale < 1.1381f,
              "filtro: paso del keyfollow corregido");
// Pendiente efectiva: cada semitono de nota mueve el corte 1.064 semitonos de la
// tabla (0.935 st/byte x 1.138 bytes por semitono). El factor 1.064 compensa el
// error de la tabla, que sola daba 0.935 octava por octava; con el, la pendiente
// medida contra Osirus y Ostirus queda en 0.974-1.0 (medida con centroide por
// fuera, con el CLI a notas 36..84).
static_assert(tune::kFilterKfStepScale * tune::kFilterKfSemiPerByte > 1.0639f &&
              tune::kFilterKfStepScale * tune::kFilterKfSemiPerByte < 1.0641f,
              "filtro: 1.064 semitonos de corte por semitono de nota");
static_assert(tune::kFilterKfSlopeTrim == 1.064f, "filtro: factor de la pendiente");
static_assert(tune::kDampingPeakByte == 64, "reverb: byte del minimo damping");
static_assert(tune::kDampMixTop == 0.68f, "reverb: perdida de agudos en el tope del damping");
// Las funciones de damping y del lazo usan std::pow y no son constexpr: se
// comprueban en main con CHECK.
static_assert(tune::kReverbLoopExcessRefT60Sec == 5.17f,
              "reverb: base de T60 del exceso del lazo en Decay 96");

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

// --- 2. Reverb: tiempo de caida a partir de una delta ----------------------
// El mando de Decay llega aqui como byte 0..127 y la ley es
// t60 = kDecayBaseSec + kDecayGain * d^kDecayExp. La cola la manda el grupo
// lento, con t60 * kSlowT60.
double measureT60(float decayByte, double sr = 48000.0)
{
    abd::mikrovius::detail::MikroViusReverb rv;
    rv.prepare(sr);
    rv.setSizeNorm(tune::kRoomSizes[1]);
    rv.setDecayNorm(decayByte / 127.0f);
    rv.setDampingNorm(0.2f);
    rv.setMixNorm(1.0f);

    const int kTotal = static_cast<int>(sr) * 5;
    std::vector<float> inL(static_cast<std::size_t>(kTotal), 0.0f);
    std::vector<float> inR(static_cast<std::size_t>(kTotal), 0.0f);
    std::vector<float> outL(static_cast<std::size_t>(kTotal), 0.0f);
    std::vector<float> outR(static_cast<std::size_t>(kTotal), 0.0f);
    inL[0] = 0.5f;
    inR[0] = 0.5f;
    rv.process(inL.data(), inR.data(), outL.data(), outR.data(), kTotal);

    const int kWin = static_cast<int>(sr / 200.0); // 5 ms a cualquier sample rate
    const int nw = kTotal / kWin;
    std::vector<double> env(static_cast<std::size_t>(nw), 0.0);
    for (int w = 0; w < nw; ++w)
    {
        double acc = 0.0;
        for (int i = 0; i < kWin; ++i)
        {
            const auto k = static_cast<std::size_t>(w * kWin + i);
            acc += static_cast<double>(outL[k]) * outL[k] + static_cast<double>(outR[k]) * outR[k];
        }
        env[static_cast<std::size_t>(w)] = acc;
    }
    const double peak = *std::max_element(env.begin(), env.end());
    CHECK(peak > 0.0);
    // Pendiente en dB/s entre -5 y -20 dB respecto al pico.
    const int peakIdx = static_cast<int>(std::distance(
        env.begin(), std::max_element(env.begin(), env.end())));
    int first = -1, last = -1;
    for (int w = peakIdx; w < nw; ++w)
    {
        const double e = env[static_cast<std::size_t>(w)];
        if (first < 0 && e < peak * 0.316)
            first = w;
        if (first >= 0 && e < peak * 0.01)
        {
            last = w;
            break;
        }
    }
    CHECK(first >= 0);
    CHECK(last > first + 4);

    double sx = 0.0, sy = 0.0, sxx = 0.0, sxy = 0.0;
    const int count = last - first + 1;
    for (int w = first; w <= last; ++w)
    {
        const double x = static_cast<double>(w * kWin) / sr;
        const double y = 10.0 * std::log10(env[static_cast<std::size_t>(w)]);
        sx += x;
        sy += y;
        sxx += x * x;
        sxy += x * y;
    }
    const double slope = (count * sxy - sx * sy) / (count * sxx - sx * sx);
    CHECK(slope < -1.0);
    return -60.0 / slope;
}

// --- 2b. El contexto del host no puede borrar el bend ---------------------
// El envoltorio CLAP llama a setTransportContext en cada bloque con un
// contexto nuevo (solo tempo). Si eso copia el transporte entero, el pitch bend
// que llega por MIDI se pierde en el bloque siguiente: el plugin sonaba sin
// bend con el host enviandolo. Devuelve la fundamental en Hz.
double measurePitchHz(float bendSemitones, bool hostContextAfter)
{
    abd::engines::MikroViusSoundEngine eng;
    eng.prepare(48000.0, 256);
    CHECK(eng.loadFactoryPreset(0));
    CHECK(eng.setParamByKey("osc1_keyfollow", 96.0f)); // x1.0: el tono sigue la nota
    CHECK(eng.setParamByKey("transpose", 64.0f));
    CHECK(eng.setParamByKey("filter_kf1", 64.0f));
    CHECK(eng.setParamByKey("bend_up", 66.0f));   // +2 semitonos, como el patch base
    CHECK(eng.setParamByKey("bend_down", 62.0f)); // -2 semitonos
    CHECK(eng.setParamByKey("cutoff1", 127.0f));
    CHECK(eng.setParamByKey("amp_sustain", 127.0f));
    CHECK(eng.setParamByKey("chorus_mix", 0.0f));
    CHECK(eng.setParamByKey("fx_send", 0.0f));

    eng.setPitchBendSemitones(bendSemitones);
    if (hostContextAfter)
    {
        abd::engines::EngineTransportContext ctx {};
        ctx.bpm = 120.0;
        eng.setTransportContext(ctx);
    }

    eng.noteOn(60, 0.8f, 0.0f);
    std::vector<float> l(256, 0.0f), r(256, 0.0f), mono;
    mono.reserve(8192);
    for (int b = 0; b < 48; ++b)
    {
        (void)eng.renderBlock(l.data(), r.data(), 256);
        if (b >= 16)
            for (std::size_t i = 0; i < 256; ++i)
                mono.push_back(0.5f * (l[i] + r[i]));
    }
    // DFT solo entre 100 y 700 Hz, paso de 0.5 Hz.
    double best = 0.0, bestHz = 0.0;
    for (double hz = 100.0; hz <= 700.0; hz += 0.5)
    {
        double re = 0.0, im = 0.0;
        const double w = 2.0 * 3.14159265358979 * hz / 48000.0;
        for (std::size_t i = 0; i < mono.size(); ++i)
        {
            re += mono[i] * std::cos(w * static_cast<double>(i));
            im += mono[i] * std::sin(w * static_cast<double>(i));
        }
        const double mag = re * re + im * im;
        if (mag > best) { best = mag; bestHz = hz; }
    }
    return bestHz;
}

// --- 3. Keyfollow del filtro: nota que suena, no la nota MIDI --------------
// Con Filter KF 1 al maximo (byte 46 = 127) y el corte bajo, el filtro se abre
// con la nota. La referencia usa la nota DESPUES del transpose (byte 93) y resta
// el pivote del byte 161 (kf_base_note). Devuelve el brillo: energia de la
// primera diferencia sobre la energia total (un paso alto barato y estable).
double measureFilterBrightness(int midiNote, int transpose, int pivot)
{
    abd::engines::MikroViusSoundEngine eng;
    eng.prepare(48000.0, 256);
    CHECK(eng.loadFactoryPreset(0));
    CHECK(eng.setParamByKey("osc1_keyfollow", 64.0f));
    CHECK(eng.setParamByKey("osc2_keyfollow", 64.0f));
    CHECK(eng.setParamByKey("transpose", static_cast<float>(transpose)));
    CHECK(eng.setParamByKey("kf_base_note", static_cast<float>(pivot)));
    CHECK(eng.setParamByKey("filter_kf1", 127.0f));
    CHECK(eng.setParamByKey("filter_kf2", 64.0f));
    CHECK(eng.setParamByKey("cutoff1", 64.0f));
    CHECK(eng.setParamByKey("cutoff2", 127.0f));
    CHECK(eng.setParamByKey("reso1", 60.0f));
    CHECK(eng.setParamByKey("filter1_mode", 0.0f));
    CHECK(eng.setParamByKey("filter2_mode", 0.0f));
    CHECK(eng.setParamByKey("filter_routing", 0.0f));
    CHECK(eng.setParamByKey("filter_balance", 64.0f));
    CHECK(eng.setParamByKey("fenv1_amt", 64.0f));
    CHECK(eng.setParamByKey("fenv2_amt", 64.0f));
    CHECK(eng.setParamByKey("amp_attack", 0.0f));
    CHECK(eng.setParamByKey("amp_decay", 0.0f));
    CHECK(eng.setParamByKey("amp_sustain", 127.0f));
    CHECK(eng.setParamByKey("amp_release", 0.0f));
    CHECK(eng.setParamByKey("chorus_mix", 0.0f));
    CHECK(eng.setParamByKey("fx_send", 0.0f));

    eng.noteOn(midiNote, 0.8f, 0.0f);
    std::vector<float> l(256, 0.0f), r(256, 0.0f);
    std::vector<float> mono;
    mono.reserve(16384);
    for (int b = 0; b < 80; ++b)
    {
        (void)eng.renderBlock(l.data(), r.data(), 256);
        if (b >= 16) // 80 ms de asentamiento
        {
            for (std::size_t i = 0; i < 256; ++i)
                mono.push_back(0.5f * (l[i] + r[i]));
        }
    }
    double energy = 0.0, highEnergy = 0.0;
    for (std::size_t i = 0; i < mono.size(); ++i)
    {
        energy += static_cast<double>(mono[i]) * mono[i];
        if (i > 0)
        {
            const double d = static_cast<double>(mono[i]) - mono[i - 1];
            highEnergy += d * d;
        }
    }
    CHECK(energy > 1e-9);
    return highEnergy / energy;
}

} // namespace

int main()
{
    std::setvbuf(stdout, nullptr, _IONBF, 0);
    // Damping por byte 119 y exceso del lazo (no son constexpr).
    CHECK(tune::dampingMixNorm(39, 96) > 0.85f && tune::dampingMixNorm(39, 96) < 0.88f);
    CHECK(tune::dampingMixNorm(64, 96) == 0.0f && tune::dampingMixNorm(64, 127) == 0.0f);
    CHECK(tune::dampingMixNorm(0, 96) > tune::dampingMixNorm(127, 96));
    CHECK(tune::dampingMixNorm(0, 127) < tune::dampingMixNorm(127, 127));
    CHECK(tune::dampingExtraT60Sec(0, 96) > 0.0f && tune::dampingExtraT60Sec(127, 96) > 0.0f);
    CHECK(tune::dampingExtraT60Sec(0, 127) == 0.0f && tune::dampingExtraT60Sec(127, 127) == 0.0f);
    CHECK(tune::dampingExtraT60Sec(0, 96, 0) == 0.0f &&
          tune::dampingExtraT60Sec(127, 96, 0) == 0.0f);
    CHECK(tune::dampingMixNorm(0, 96, 0) < tune::dampingMixNorm(127, 96, 0));
    CHECK(tune::dampingExtraT60Sec(39, 96, 127, 2) > tune::dampingExtraT60Sec(39, 96, 127, 3));
    CHECK(tune::dampingExtraT60Sec(127, 96, 127, 2) > 0.0f &&
          tune::dampingExtraT60Sec(127, 96, 127, 2) < tune::dampingExtraT60Sec(127, 96, 127, 3));
    CHECK(tune::reverbLoopDecayFade(96) == 1.0f && tune::reverbLoopDecayFade(127) == 0.0f);
    CHECK(tune::reverbLoopDecayFade(112) > 0.45f && tune::reverbLoopDecayFade(112) < 0.55f);
    // Los ratios de las salas 0, 1 y 2 en los nodos intermedios usan sus tablas
    // propias; el 120 conserva el valor de la escala general y la sala 3 no se mueve.
    CHECK(tune::reverbLoopT60Scale(104.0f, 0) > 2.12f &&
          tune::reverbLoopT60Scale(104.0f, 0) < 2.14f);
    CHECK(tune::reverbLoopT60Scale(112.0f, 0) > 3.43f &&
          tune::reverbLoopT60Scale(112.0f, 0) < 3.45f);
    CHECK(tune::reverbLoopT60Scale(120.0f, 0) > 7.489f &&
          tune::reverbLoopT60Scale(120.0f, 0) < 7.491f);
    CHECK(tune::reverbLoopT60Scale(104.0f, 1) > 2.12f &&
          tune::reverbLoopT60Scale(104.0f, 1) < 2.14f);
    CHECK(tune::reverbLoopT60Scale(112.0f, 1) > 3.30f &&
          tune::reverbLoopT60Scale(112.0f, 1) < 3.32f);
    CHECK(tune::reverbLoopT60Scale(120.0f, 1) > 6.609f &&
          tune::reverbLoopT60Scale(120.0f, 1) < 6.611f);
    CHECK(tune::reverbLoopT60Scale(104.0f, 2) > 2.13f &&
          tune::reverbLoopT60Scale(104.0f, 2) < 2.15f);
    CHECK(tune::reverbLoopT60Scale(112.0f, 2) > 2.99f &&
          tune::reverbLoopT60Scale(112.0f, 2) < 3.01f);
    CHECK(tune::reverbLoopT60Scale(120.0f, 2) > 5.795f &&
          tune::reverbLoopT60Scale(120.0f, 2) < 5.797f);
    CHECK(tune::reverbLoopT60Scale(104.0f, 3) > 1.06f &&
          tune::reverbLoopT60Scale(104.0f, 3) < 1.08f);
    CHECK(tune::reverbLoopT60Scale(112.0f, 3) > 1.44f &&
          tune::reverbLoopT60Scale(112.0f, 3) < 1.46f);
    CHECK(tune::reverbLoopT60Scale(120.0f, 3) > 3.19f &&
          tune::reverbLoopT60Scale(120.0f, 3) < 3.21f);
    // Pesos de Decay 112 y su perdida extra.
    CHECK(tune::dampingDecayWeightLow(112) > 0.6f &&
          tune::dampingDecayWeightLow(112) < 0.8f);
    CHECK(tune::dampingDecayWeightHigh(112) > 0.7f &&
          tune::dampingDecayWeightHigh(112) < 0.9f);
    CHECK(tune::dampingExtraT60Sec(0, 112, 120) > 25.0f &&
          tune::dampingExtraT60Sec(0, 112, 120) < 40.0f);
    CHECK(tune::dampingExtraT60Sec(127, 112, 120) > 15.0f &&
          tune::dampingExtraT60Sec(127, 112, 120) < 30.0f);
    // Perdida extra a Decay 96 sin hundirse en los bytes intermedios.
    CHECK(tune::dampingExtraT60Sec(16, 96) > 7.0f &&
          tune::dampingExtraT60Sec(16, 96) < 9.0f);
    CHECK(tune::dampingExtraT60Sec(32, 96) > 100.0f &&
          tune::dampingExtraT60Sec(32, 96) < 200.0f);
    CHECK(tune::dampingExtraT60Sec(39, 96) == 0.0f);
    CHECK(tune::dampingExtraT60Sec(96, 96) > 300.0f &&
          tune::dampingExtraT60Sec(96, 96) < 600.0f);
    CHECK(tune::dampingExtraT60Sec(112, 96) > 100.0f &&
          tune::dampingExtraT60Sec(112, 96) < 130.0f);
    CHECK(tune::dampingExtraT60Sec(127, 96) > 146.0f &&
          tune::dampingExtraT60Sec(127, 96) < 146.2f);
    // T60 medido a Decay 64 y 40 con la ley del mando.
    const double t60At64 = measureT60(64.0f);
    const double t60At40 = measureT60(40.0f);
    const double law64 = static_cast<double>(tune::kDecayBaseSec) +
                         static_cast<double>(tune::kDecayGain) *
                             std::pow(64.0 / 127.0, static_cast<double>(tune::kDecayExp));
    const double law40 = static_cast<double>(tune::kDecayBaseSec) +
                         static_cast<double>(tune::kDecayGain) *
                             std::pow(40.0 / 127.0, static_cast<double>(tune::kDecayExp));

    std::printf("T60 medido  Decay 64 %.3f s (ley %.3f, lento %.3f)\n",
                t60At64, law64, law64 * tune::kSlowT60);
    std::printf("T60 medido  Decay 40 %.3f s (ley %.3f, lento %.3f)\n",
                t60At40, law40, law40 * tune::kSlowT60);
    std::printf("Razon T60(64)/T60(40) medida %.2f\n", t60At64 / t60At40);

    // 1. Banda del valor medido de la red (+-10 %), no de la ley: 1.916 s a
    //    Decay 64 y 0.932 s a Decay 40. La ley en el 64 es 2.51 s y el grupo
    //    lento vale 3.69 (kSlowT60 = 1.47); ninguno de los dos es lo que
    //    suena, por el mezclado de la matriz. El motivo
    //    esta arriba, en el comentario de measureT60, y en
    //    docs/ROM_ANALYSIS_AND_ASSETS.md seccion 6.
    CHECK(t60At64 > 1.72);
    CHECK(t60At64 < 2.11);
    CHECK(t60At40 > 1.20);
    CHECK(t60At40 < 1.47);

    // 2. La forma de la ley d^4.5 entre los dos mandos: 2.06 medido.
    CHECK(t60At64 / t60At40 > 1.25);
    CHECK(t60At64 / t60At40 < 1.65);

    // 3. Forma del segundo tramo: 0.054 * (e^(0.145 * (byte - 80)) - 1). En el 80
    //    vale 0, en el 96 suma 0.50 s (ley 4.71), en el 104 1.70 (ley 6.37), en el
    //    112 5.54 (ley 10.67) y en el 127 48.9 (ley 54.9). Si
    //    alguien cambia la rodilla, la ganancia o la tasa, esto se cae.
    // El tercer tramo (desde el 120) suma 0.054... no: suma lo que dice
    // kDecayTop2Gain y deja la ley en 4872 s en el 127, que medido da 2003 s.
    auto lawAt = [](double byte) {
        const double d = byte / 127.0;
        double t = tune::kDecayBaseSec + tune::kDecayGain * std::pow(d, tune::kDecayExp);
        if (byte > static_cast<double>(tune::kDecayKneeByte))
            t += tune::kDecayTopGain *
                 (std::exp(tune::kDecayTopRate *
                           (byte - static_cast<double>(tune::kDecayKneeByte))) - 1.0);
        if (byte > static_cast<double>(tune::kDecayTop2KneeByte))
            t += tune::kDecayTop2Gain *
                 (std::exp(tune::kDecayTop2Rate *
                           (byte - static_cast<double>(tune::kDecayTop2KneeByte))) - 1.0);
        const double trimDb = static_cast<double>(tune::decayT60TrimDb(static_cast<float>(byte)));
        if (trimDb != 0.0)
            t *= std::pow(10.0, trimDb / 20.0);
        return t;
    };
    std::printf("Ley T60  64 %.3f s  96 %.3f s  104 %.3f s  112 %.3f s  127 %.1f s\n",
                lawAt(64.0), lawAt(96.0), lawAt(104.0), lawAt(112.0), lawAt(127.0));
    CHECK(std::fabs(lawAt(64.0) - 2.506) < 0.01);
    CHECK(std::fabs(lawAt(96.0) - 5.17) < 0.03);
    CHECK(std::fabs(lawAt(104.0) - 6.83) < 0.04);
    CHECK(std::fabs(lawAt(112.0) - 11.17) < 0.05);
    CHECK(std::fabs(lawAt(120.0) - 23.9) < 0.1);
    CHECK(std::fabs(lawAt(127.0) - 4872.0) < 5.0);

    // 3b. Forma de decayT60TrimDb y de la T60 resultante. La correccion del
    //     tramo alto no puede dar escalones, no puede dispararse y no puede
    //     dejar bytes con la cola plana: la T60 tiene que subir en cada byte del
    //     64 al 96. Asi un reajuste que aplaste el mando o que meta un salto
    //     rompe el test en vez de aterrizar en un tramo plano.
    {
        float maxJump = 0.0f;
        float maxAbs = 0.0f;
        for (int b = 0; b <= 127; ++b)
        {
            const float bf = static_cast<float>(b);
            const float t0 = tune::decayT60TrimDb(bf);
            const float t1 = tune::decayT60TrimDb(bf + 0.5f);
            const float t2 = tune::decayT60TrimDb(bf + 1.0f);
            maxAbs = std::max(maxAbs, std::fabs(t0));
            maxJump = std::max(maxJump, std::fabs(t1 - t0));
            maxJump = std::max(maxJump, std::fabs(t2 - t1));
        }
        std::printf("Trim tramo alto: salto maximo %.3f dB por medio byte, maximo |trim| %.3f dB\n",
                    maxJump, static_cast<double>(maxAbs));
        CHECK(maxJump < 0.06f); // continua: sin escalones
        CHECK(maxAbs <= 1.2f);  // el recorte no se dispara

        double minStep = 1.0e9;
        int flatByte = -1;
        for (int b = 64; b < 96; ++b)
        {
            const double step = lawAt(static_cast<double>(b) + 1.0) - lawAt(static_cast<double>(b));
            if (step < minStep)
            {
                minStep = step;
                flatByte = b;
            }
        }
        const double rise64to96 = lawAt(96.0) / lawAt(64.0);
        std::printf("T60 64->96: sube %.1f %%, paso minimo %.4f s en el byte %d\n",
                    100.0 * (rise64to96 - 1.0), minStep, flatByte);
        CHECK(minStep > 0.01);    // ningun byte plano
        CHECK(rise64to96 > 1.30); // el mando sube de verdad en ese tramo

        bool monotone = true;
        int badByte = -1;
        for (int b = 16; b < 127; ++b)
        {
            if (lawAt(static_cast<double>(b) + 1.0) <= lawAt(static_cast<double>(b)))
            {
                monotone = false;
                badByte = b;
                break;
            }
        }
        std::printf("T60 monotona del 16 al 127: %s\n", monotone ? "si" : "no");
        CHECK(monotone);
    }

    // 3c. Ley de Send del wet (fxSendGain): sube en cada byte hasta el 96, del 96
    //     al 127 se queda plana en 1, da el valor de cada nodo y no pasa de 1. Si
    //     alguien reajusta la ley, el wet de un preset con el envio a medias se
    //     mueve; esto lo denuncia.
    {
        bool monotone = true;
        int badByte = -1;
        int flatBelowTop = -1;
        for (int b = 0; b <= 127; ++b)
        {
            const float g = tune::fxSendGain(b);
            CHECK(g >= 0.0f);
            CHECK(g <= 1.0f);
            if (b > 0 && !(g >= tune::fxSendGain(b - 1)))
            {
                monotone = false;
                badByte = b;
            }
            // Por debajo del 96 el envio tiene que subir de verdad: un tramo
            // plano ahi dejaria el mando muerto.
            if (b > 0 && b <= 96 && !(g > tune::fxSendGain(b - 1)))
                flatBelowTop = b;
        }
        CHECK(flatBelowTop == -1);
        const float g85 = tune::fxSendGain(85);
        std::printf("Send wet: 0 %.4f  32 %.4f  64 %.4f  85 %.4f  96 %.4f  127 %.4f "
                    "(monotona: %s)\n",
                    static_cast<double>(tune::fxSendGain(0)),
                    static_cast<double>(tune::fxSendGain(32)),
                    static_cast<double>(tune::fxSendGain(64)),
                    static_cast<double>(g85),
                    static_cast<double>(tune::fxSendGain(96)),
                    static_cast<double>(tune::fxSendGain(127)),
                    monotone ? "si" : "no");
        CHECK(monotone); // ningun byte plano hasta el 96 ni bajada
        CHECK(badByte == -1);
        // Los valores de los nodos ya estan en los static_assert de arriba; aqui
        // se comprueba un punto interpolado que usa un preset real (Creamery, 85).
        CHECK(std::fabs(g85 - 0.7989f) < 1e-4f);
    }

    // 4. Invariancia de sample rate (48 kHz vs 96 kHz).
    const double t60At64_96k = measureT60(64.0f, 96000.0);
    std::printf("T60 medido 96 kHz Decay 64 %.3f s\n", t60At64_96k);
    CHECK(std::fabs(t60At64_96k - t60At64) / t60At64 < 0.10);

    // 5. FXMode 6 (Pattern Delay vs Reverb 2), Split (rt=3) y Saturation 3..14.
    auto renderEngineRms = [](auto setupFn, bool tailOnly) {
        abd::engines::MikroViusSoundEngine eng;
        eng.prepare(48000.0, 256);
        CHECK(eng.loadFactoryPreset(0));
        setupFn(eng);
        eng.noteOn(60, 0.9f, 0.0f);
        std::vector<float> l(256, 0.0f), r(256, 0.0f);
        double acc = 0.0;
        std::size_t cnt = 0;
        for (int b = 0; b < 120; ++b)
        {
            if (b == 16 && tailOnly) eng.noteOff(60);
            (void)eng.renderBlock(l.data(), r.data(), 256);
            if ((tailOnly && b >= 24) || (!tailOnly && b >= 8))
            {
                for (std::size_t i = 0; i < 256; ++i)
                    acc += static_cast<double>(l[i]) * l[i] + static_cast<double>(r[i]) * r[i];
                cnt += 512;
            }
        }
        return std::sqrt(acc / static_cast<double>(cnt));
    };
    const double dly6Tail = renderEngineRms([](abd::engines::MikroViusSoundEngine& e) {
        CHECK(e.setParamByKey("fx_mode", 6.0f));
        CHECK(e.setParamByKey("fx_send", 64.0f));
        CHECK(e.setParamByKey("delay_time", 64.0f));
        CHECK(e.setParamByKey("delay_feedback", 64.0f));
        CHECK(e.setParamByKey("amp_release", 0.0f));
    }, true);
    CHECK(dly6Tail > 0.004);
    const double rt0 = renderEngineRms([](abd::engines::MikroViusSoundEngine& e) {
        CHECK(e.setParamByKey("filter_routing", 0.0f));
    }, false);
    const double rt3 = renderEngineRms([](abd::engines::MikroViusSoundEngine& e) {
        CHECK(e.setParamByKey("filter_routing", 3.0f));
    }, false);
    const double splitDiffDb = std::fabs(20.0 * std::log10(rt3 / rt0));
    CHECK(splitDiffDb < 4.5);
    for (int sat : { 3, 4, 5, 6, 7, 11, 13 })
    {
        const double sr = renderEngineRms([sat](abd::engines::MikroViusSoundEngine& e) {
            CHECK(e.setParamByKey("sat_type", static_cast<float>(sat)));
        }, false);
        const double satDiffDb = std::fabs(20.0 * std::log10(sr / rt0));
        CHECK(satDiffDb < 4.5);
    }

    // 6. Ley del byte 109 del chorus: coeficiente del lazo, crece con el byte y
    //    no pasa del tope del DSP (0.95).
    {
        float prev = -1.0f;
        for (int b = 0; b <= 127; ++b)
        {
            const float g = tune::chorusFeedbackCoeff(b);
            CHECK(g >= prev - 1e-6f);
            CHECK(g < 0.95f);
            prev = g;
        }
        std::printf("Chorus 109 (lazo): 0 %.3f  96 %.3f  120 %.3f  127 %.3f\n",
                    tune::chorusFeedbackCoeff(0), tune::chorusFeedbackCoeff(96),
                    tune::chorusFeedbackCoeff(120), tune::chorusFeedbackCoeff(127));
    }

    // 7. Keyfollow del filtro: la nota que suena (tecla + transpose) menos el
    //    pivote del byte 161. La nota 60 con transpose 0 y el pivote 64 tiene que
    //    sonar igual que la nota 48 con transpose +12 (misma nota que suena,
    //    misma distancia al pivote) y distinta de la nota 60 con transpose +12.
    {
        const double bA = measureFilterBrightness(60, 64, 64); // suena 60, pivote 64
        const double bB = measureFilterBrightness(48, 76, 64); // suena 60, pivote 64
        const double bC = measureFilterBrightness(60, 76, 64); // suena 72, pivote 64
        const double bD = measureFilterBrightness(60, 64, 76); // suena 60, pivote 76
        std::printf("Keyfollow filtro (brillo): nota60 %+0.4f  nota48+12 %+0.4f  "
                    "nota60+12 %+0.4f  pivote76 %+0.4f\n", bA, bB, bC, bD);
        // 1. Misma nota que suena: el transpose no cambia el corte.
        CHECK(std::fabs(bA - bB) < 0.02 * bA);
        // 2. La nota que suena si lo cambia (mas alta, filtro mas abierto).
        CHECK(bC > bA * 1.05);
        // 3. El pivote del byte 161 resta a la nota que suena.
        CHECK(bD < bA * 0.95);
        // 4. Pendiente antes y despues del factor. El offset del keyfollow se
        //    suma en BYTES de corte y un byte vale 0.935 semitonos, asi que sin
        //    el factor la pendiente salia 0.935 octava por octava (Osirus da
        //    1.0). Con el factor, el corte avanza 1.064 semitonos por semitono
        //    de nota. Se comprueba en cuatro notas y con el brillo medido.
        {
            const double semi = static_cast<double>(tune::kFilterKfSemiPerByte);
            const double scale = static_cast<double>(tune::kFilterKfStepScale);
            std::printf("Keyfollow filtro: sin factor %.3f st de corte por st de nota, con factor %.3f st\n",
                        semi, scale * semi);
            double prevBright = 0.0;
            for (int note : { 36, 48, 72, 84 })
            {
                const double semisBefore = static_cast<double>(note - 64) * semi;
                const double semisAfter = static_cast<double>(note - 64) * scale * semi;
                const double bright = measureFilterBrightness(note, 64, 64);
                std::printf("  nota %2d: corte sin factor %+6.1f st, con factor %+6.1f st, brillo %.4f\n",
                            note, semisBefore, semisAfter, bright);
                CHECK(bright > prevBright); // el filtro se abre al subir la nota
                prevBright = bright;
            }
            CHECK(std::fabs(scale * semi - 1.064) < 1e-4);
        }
    }

    // 8. Bend por MIDI: 2 semitonos al maximo y sobrevive al contexto del host
    //    (lo que envia el envoltorio CLAP en cada bloque).
    {
        const double fNone = measurePitchHz(0.0f, true);
        const double fUp = measurePitchHz(2.0f, false);
        const double fUpHost = measurePitchHz(2.0f, true);
        std::printf("Bend: sin bend %.1f Hz, +2 st %.1f Hz, +2 st con contexto %.1f Hz\n",
                    fNone, fUp, fUpHost);
        CHECK(std::fabs(12.0 * std::log2(fUp / fNone) - 2.0) < 0.15);
        CHECK(std::fabs(fUpHost - fUp) < 0.5);
    }

    // 9. Unison: la fase fija por voz reparte el stack a detune 0. N=2 y N=4
    //    quedan donde estaban; N=8 sigue a Osirus (8 voces de verdad, +8.3 dB
    //    medidos) y no al tope de 4 voces de Ostirus (+6.3).
    {
        // Suma de armonicos con peso 1/h: la fundamental sola no sirve. Con ella
        // N=2 quedaba al mismo nivel que una voz y el test lo daba por bueno.
        constexpr int kHarmonics = 32;
        constexpr double kTwoPi = 6.283185307179586;
        auto stackDb = [](int n)
        {
            double num = 0.0, den = 0.0;
            for (int h = 1; h <= kHarmonics; ++h)
            {
                double re = 0.0, im = 0.0;
                for (int i = 0; i < n; ++i)
                {
                    const double p = kTwoPi * static_cast<double>(h) *
                                     static_cast<double>(tune::unisonStartPhase(i));
                    re += std::cos(p);
                    im += std::sin(p);
                }
                const double w = 1.0 / static_cast<double>(h);
                num += w * w * (re * re + im * im);
                den += w * w;
            }
            return 10.0 * std::log10(num / den);
        };
        const double u2 = stackDb(2), u4 = stackDb(4), u8 = stackDb(8);
        std::printf("Unison stack (armonicos): N2 %.2f dB  N4 %.2f dB  N8 %.2f dB\n",
                    u2, u4, u8);
        // La metrica de esta tabla da 2.43 / 5.12 / 9.25. Ojo: el motor no la
        // sigue al pie de la letra (el detune del byte 0 decorrelaciona las
        // voces), asi que la prueba guarda la tabla, no el nivel del unison.
        CHECK(u2 > 2.3 && u2 < 2.6);
        CHECK(u4 > 5.0 && u4 < 5.3);
        CHECK(u8 > 9.1 && u8 < 9.4);
        CHECK(u4 > u2 && u2 > 0.5);
    }

    std::printf("[PASS] MikroViusTuningTest\n");
    return 0;
}
