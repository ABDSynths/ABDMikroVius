#pragma once

#include <PluginWrapper/IPluginEngine.h>

#include <array>
#include <cstdint>

namespace abd::mikrovius::plugin
{

struct ParamSpecInit
{
    std::uint32_t id;
    const char* key;
    const char* name;
    const char* module;
    std::uint32_t groupId;
    float minVal;
    float maxVal;
    float defVal;
    std::uint32_t flags;
};

using abd::plugin::kParamAutomatable;
using abd::plugin::kParamBoolean;
using abd::plugin::kParamStepped;

// min/max de cada entrada siguen la tabla de la UI (mikroViusBlocks.js).
// Tests/mikroViusPluginRanges.test.js compara las dos tablas y falla si se separan.
inline constexpr std::array kSpecs = {
    // >>> GENERATED kSpecs: tools/gen_mv_tables.mjs (no editar a mano) >>>
// min/max de cada entrada siguen la tabla de la UI (mikroViusBlocks.js).
// Tests/mikroViusPluginRanges.test.js compara las dos tablas y falla si se separan.
    ParamSpecInit{ 0, "osc1_shape",        "Osc 1 Shape",                   "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 1, "osc1_wave",         "Osc 1 Wavetable",               "OSC",   1, 0, 63, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 2, "osc1_semi",         "Osc 1 Semitone",                "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 3, "osc1_pw",           "Osc 1 PW",                      "OSC",   1, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 4, "osc2_shape",        "Osc 2 Shape",                   "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 5, "osc2_detune",       "Osc 2 Detune",                  "OSC",   1, 0, 127, 32, kParamAutomatable },
    ParamSpecInit{ 6, "osc2_fm",           "Osc 2 FM",                      "OSC",   1, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 7, "osc2_sync",         "Osc 2 Sync",                    "OSC",   1, 0, 1, 0, kParamAutomatable | kParamBoolean },
    ParamSpecInit{ 8, "osc_balance",       "Osc Balance",                   "MIX",   2, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 9, "sub_vol",           "Sub Volume",                    "MIX",   2, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 10, "noise_vol",         "Noise Volume",                  "MIX",   2, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 11, "cutoff1",           "Filter 1 Cutoff",               "VCF",   3, 0, 127, 127, kParamAutomatable },
    ParamSpecInit{ 12, "reso1",             "Filter 1 Reso",                 "VCF",   3, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 13, "filter1_mode",      "Filter 1 Mode",                 "VCF",   3, 0, 7, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 14, "cutoff2",           "Filter 2 Cutoff",               "VCF",   3, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 15, "reso2",             "Filter 2 Reso",                 "VCF",   3, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 16, "filter_balance",    "Filter Balance",                "VCF",   3, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 17, "sat_type",          "Saturation Type",               "VCF",   3, 0, 13, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 18, "amp_attack",        "Amp Attack",                    "ENV",   4, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 19, "amp_decay",         "Amp Decay",                     "ENV",   4, 0, 127, 127, kParamAutomatable },
    ParamSpecInit{ 20, "amp_sustain",       "Amp Sustain",                   "ENV",   4, 0, 127, 127, kParamAutomatable },
    ParamSpecInit{ 21, "amp_release",       "Amp Release",                   "ENV",   4, 0, 127, 12, kParamAutomatable },
    ParamSpecInit{ 22, "fenv_attack",       "Filter Attack",                 "ENV",   4, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 23, "fenv_decay",        "Filter Decay",                  "ENV",   4, 0, 127, 46, kParamAutomatable },
    ParamSpecInit{ 24, "fenv_sustain",      "Filter Sustain",                "ENV",   4, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 25, "fenv_release",      "Filter Release",                "ENV",   4, 0, 127, 127, kParamAutomatable },
    ParamSpecInit{ 26, "lfo1_rate",         "LFO 1 Rate",                    "LFO",   5, 0, 127, 48, kParamAutomatable },
    ParamSpecInit{ 27, "lfo2_rate",         "LFO 2 Rate",                    "LFO",   5, 0, 127, 48, kParamAutomatable },
    ParamSpecInit{ 28, "lfo3_rate",         "LFO 3 Rate",                    "LFO",   5, 0, 127, 92, kParamAutomatable },
    ParamSpecInit{ 29, "unison",            "Unison Voices",                 "VOICE", 6, 0, 16, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 30, "unison_detune",     "Unison Detune",                 "VOICE", 6, 0, 127, 48, kParamAutomatable },
    ParamSpecInit{ 31, "portamento",        "Portamento",                    "VOICE", 6, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 32, "patch_volume",      "Master Volume",                 "OUT",   7, 0, 127, 100, kParamAutomatable },
    ParamSpecInit{ 33, "chorus_mix",        "Chorus Mix",                    "FX",    8, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 34, "fx_mode",           "FX Mode",                       "FX",    8, 0, 7, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 35, "fx_send",           "FX Send",                       "FX",    8, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 36, "shimmer_amount",    "Shimmer Amount",                "FX",    8, 0, 127, 0, kParamAutomatable },
    // Pagina B: mismos byte crudo que el patch (128 + desplazamiento) y el
    // mismo nombre que usa el motor en su tabla de claves, para que el mando
    // tenga titulo y mueva el byte. Antes salian todos como "MIDI/controller".
    ParamSpecInit{ 169, "osc3_mode",         "Osc 3 Mode",                    "OSC",   1, 0, 3, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 170, "osc3_vol",          "Osc 3 Volume",                  "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 171, "osc3_semi",         "Osc 3 Semitone",                "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 172, "osc3_detune",       "Osc 3 Detune",                  "OSC",   1, 0, 127, 40, kParamAutomatable },
    ParamSpecInit{ 129, "arp_mode",          "Arp Mode",                      "ARP",   10, 0, 6, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 130, "arp_pattern",       "Arp Pattern",                   "ARP",   10, 0, 63, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 131, "arp_octaves",       "Arp Octaves",                   "ARP",   10, 0, 3, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 132, "arp_hold",          "Arp Hold",                      "ARP",   10, 0, 1, 0, kParamAutomatable | kParamBoolean },
    ParamSpecInit{ 133, "arp_length",        "Arp Note Length",               "ARP",   10, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 134, "arp_swing",         "Arp Swing",                     "ARP",   10, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 145, "arp_clock",         "Arp Clock",                     "ARP",   10, 0, 15, 3, kParamAutomatable },
    ParamSpecInit{ 148, "delay_clock",       "Delay Clock",                   "FX",    8, 0, 19, 0, kParamAutomatable },
    ParamSpecInit{ 164, "punch",             "Punch",                         "ENV",   4, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 167, "vocoder_mode",      "Vocoder Mode",                  "FX",    8, 0, 1, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 225, "analog_boost",      "Analog Boost",                  "VCF",   3, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 226, "analog_boost_tune", "Analog Boost Tune",             "VCF",   3, 0, 127, 32, kParamAutomatable },
    ParamSpecInit{ 136, "lfo3_shape",        "LFO 3 Shape",                   "LFO",   5, 0, 67, 1, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 139, "lfo3_dest",         "LFO 3 Dest",                    "LFO",   5, 0, 2, 1, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 140, "lfo3_amount",       "LFO 3 Amount",                  "LFO",   5, 0, 127, 0, kParamAutomatable },
    // Phaser: el id es el byte crudo (212..218) y el nombre lleva la unidad del
    // valor que sale del mando, como en el EQ. Rate va en Hz porque la tabla
    // LfoHz la convierte; Mix, Depth, Feedback y Spread son el byte 0..127 en %.
    ParamSpecInit{ 212, "phaser_mode",       "Phaser Mode",                   "FX",    8, 0, 5, 5, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 213, "phaser_mix",        "Phaser Mix (%)",                "FX",    8, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 214, "phaser_rate",       "Phaser Rate (Hz)",              "FX",    8, 0, 127, 36, kParamAutomatable },
    ParamSpecInit{ 215, "phaser_depth",      "Phaser Depth (%)",              "FX",    8, 0, 127, 112, kParamAutomatable },
    ParamSpecInit{ 216, "phaser_freq",       "Phaser Freq (Hz)",              "FX",    8, 0, 127, 48, kParamAutomatable },
    ParamSpecInit{ 217, "phaser_feedback",   "Phaser Feedback (%)",           "FX",    8, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 218, "phaser_spread",     "Phaser Spread (%)",             "FX",    8, 0, 127, 127, kParamAutomatable },
    // Reverb: Decay (byte 116) da el T60 en segundos (MikroViusTuning.h);
    // Damping (byte 119, "delay_color") sigue curva en U centrada en 64 (minimo amortiguado).
    ParamSpecInit{ 116, "reverb_decay",      "Reverb Decay (s)",              "FX",    8, 0, 127, 16, kParamAutomatable },
    ParamSpecInit{ 119, "delay_color",       "Reverb Damping (%)",            "FX",    8, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 228, "dist_type",         "Distortion Type",               "FX",    8, 0, 14, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 229, "dist_intensity",    "Distortion Amount",             "FX",    8, 0, 127, 0, kParamAutomatable },
    // EQ: el id es el byte crudo del patch (pagina B = 128 + desplazamiento),
    // no el desplazamiento. Antes los seis salian como "MIDI/controller".
    ParamSpecInit{ 173, "eq_low_freq",       "EQ Low Freq (Hz)",              "EQ",    9, 0, 127, 43, kParamAutomatable },
    ParamSpecInit{ 174, "eq_high_freq",      "EQ High Freq (Hz)",             "EQ",    9, 0, 127, 85, kParamAutomatable },
    ParamSpecInit{ 220, "eq_mid_gain",       "EQ Mid Gain (dB)",              "EQ",    9, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 221, "eq_mid_freq",       "EQ Mid Freq (Hz)",              "EQ",    9, 0, 127, 71, kParamAutomatable },
    ParamSpecInit{ 223, "eq_low_gain",       "EQ Low Gain (dB)",              "EQ",    9, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 224, "eq_high_gain",      "EQ High Gain (dB)",             "EQ",    9, 0, 127, 64, kParamAutomatable },
    // Resto del mapa de la UI. Se anaden AL FINAL con ids nuevos (230..302) y
    // no con su byte: 37 entradas de arriba usan ids secuenciales 0..36, asi que
    // un id por byte chocaria 13 veces (part_volume 7 con osc2_sync, pan 10 con
    // noise_vol, osc_vol 36 con shimmer_amount...). El indice de automatizacion
    // es la posicion en el array, no el id: anadir al final no mueve los indices
    // ya guardados en las sesiones de los hosts.
    ParamSpecInit{ 230, "lfo1_shape",        "LFO 1 Shape",                   "LFO",   5, 0, 67, 1, kParamAutomatable },
    ParamSpecInit{ 231, "lfo1_osc1",         "LFO 1 -> Osc 1",                "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 232, "lfo1_osc2",         "LFO 1 -> Osc 2",                "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 233, "lfo1_pw",           "LFO 1 -> PW",                   "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 234, "lfo1_reso",         "LFO 1 -> Reso",                 "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 235, "lfo1_fgain",        "LFO 1 F.Gain",                  "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 236, "lfo1_keyfollow",    "LFO 1 Keyfollow",               "LFO",   5, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 237, "lfo1_sym",          "LFO 1 Symmetry",                "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 238, "lfo1_env_mode",     "LFO 1 Env Mode",                "LFO",   5, 0, 1, 0, kParamAutomatable | kParamBoolean },
    ParamSpecInit{ 239, "lfo1_trig",         "LFO 1 Trigger",                 "LFO",   5, 0, 1, 0, kParamAutomatable | kParamBoolean },
    ParamSpecInit{ 240, "lfo2_shape",        "LFO 2 Shape",                   "LFO",   5, 0, 67, 1, kParamAutomatable },
    ParamSpecInit{ 241, "lfo2_cut1",         "LFO 2 -> Cut 1",                "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 242, "lfo2_cut2",         "LFO 2 -> Cut 2",                "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 243, "lfo2_pan",          "LFO 2 -> Pan",                  "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 244, "lfo2_fm",           "LFO 2 -> FM",                   "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 245, "lfo2_shape_amt",    "LFO 2 Shape Amt",               "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 246, "lfo2_sym",          "LFO 2 Symmetry",                "LFO",   5, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 247, "lfo2_env_mode",     "LFO 2 Env Mode",                "LFO",   5, 0, 1, 0, kParamAutomatable | kParamBoolean },
    ParamSpecInit{ 248, "lfo2_trig",         "LFO 2 Trigger",                 "LFO",   5, 0, 1, 0, kParamAutomatable | kParamBoolean },
    ParamSpecInit{ 249, "lfo3_fade",         "LFO 3 Fade",                    "LFO",   5, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 250, "unison_spread",     "Unison Spread",                 "VOICE", 6, 0, 127, 127, kParamAutomatable },
    ParamSpecInit{ 251, "max_voices",        "Max Voices",                    "VOICE", 6, 1, 32, 16, kParamAutomatable },
    ParamSpecInit{ 252, "unison_lfo_phase",  "Unison LFO Phase",              "VOICE", 6, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 253, "transpose",         "Transpose",                     "VOICE", 6, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 254, "bend_up",           "Bend Up",                       "VOICE", 6, 0, 127, 66, kParamAutomatable },
    ParamSpecInit{ 255, "bend_down",         "Bend Down",                     "VOICE", 6, 0, 127, 62, kParamAutomatable },
    ParamSpecInit{ 256, "part_volume",       "Part Volume",                   "VOICE", 6, 0, 127, 127, kParamAutomatable },
    ParamSpecInit{ 257, "key_mode",          "Key Mode",                      "VOICE", 6, 0, 4, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 258, "osc_vol",           "Osc Volume",                    "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 259, "sub_shape",         "Sub Shape",                     "OSC",   1, 0, 1, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 260, "noise_color",       "Noise Color",                   "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 261, "ring_vol",          "Ring Volume",                   "OSC",   1, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 262, "osc1_keyfollow",    "Osc 1 Keyfollow",               "OSC",   1, 0, 127, 96, kParamAutomatable },
    ParamSpecInit{ 263, "osc2_wave",         "Osc 2 Wavetable",               "OSC",   1, 0, 63, 0, kParamAutomatable },
    ParamSpecInit{ 264, "osc2_semi",         "Osc 2 Semitone",                "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 265, "osc2_pw",           "Osc 2 PW",                      "OSC",   1, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 266, "osc2_keyfollow",    "Osc 2 Keyfollow",               "OSC",   1, 0, 127, 96, kParamAutomatable },
    ParamSpecInit{ 267, "osc2_fenv_pitch",   "Osc 2 Fenv Pitch",              "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 268, "osc2_fenv_fm",      "Osc 2 Fenv FM",                 "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 269, "init_phase",        "Init Phase",                    "OSC",   1, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 270, "vel_osc1_shape",    "Vel Osc 1 Shape",               "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 271, "vel_osc2_shape",    "Vel Osc 2 Shape",               "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 272, "vel_pw",            "Vel PW",                        "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 273, "vel_fm",            "Vel FM",                        "OSC",   1, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 274, "filter_routing",    "Filter Routing",                "VCF",   3, 0, 3, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 275, "cutoff_link",       "Cutoff Link",                   "VCF",   3, 0, 1, 1, kParamAutomatable | kParamBoolean },
    ParamSpecInit{ 276, "kf_base_note",      "Keyfollow Base",                "VCF",   3, 0, 127, 36, kParamAutomatable },
    ParamSpecInit{ 277, "fm_mode",           "FM Mode",                       "VCF",   3, 0, 3, 0, kParamAutomatable },
    ParamSpecInit{ 278, "fenv1_amt",         "Filter 1 Env Amt",              "VCF",   3, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 279, "filter_kf1",        "Filter 1 Keyfollow",            "VCF",   3, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 280, "fenv_pol1",         "Filter 1 Env Polarity",         "VCF",   3, 0, 1, 1, kParamAutomatable | kParamBoolean },
    ParamSpecInit{ 281, "fenv2_amt",         "Filter 2 Env Amt",              "VCF",   3, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 282, "filter2_mode",      "Filter 2 Mode",                 "VCF",   3, 0, 3, 0, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 283, "filter_kf2",        "Filter 2 Keyfollow",            "VCF",   3, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 284, "fenv_pol2",         "Filter 2 Env Polarity",         "VCF",   3, 0, 1, 1, kParamAutomatable | kParamBoolean },
    ParamSpecInit{ 285, "vel_reso1",         "Vel Reso 1",                    "VCF",   3, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 286, "vel_reso2",         "Vel Reso 2",                    "VCF",   3, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 287, "amp_slope",         "Amp Slope",                     "ENV",   4, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 288, "fenv_slope",        "Filter Slope",                  "ENV",   4, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 289, "vel_amp",           "Vel Amp",                       "ENV",   4, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 290, "chorus_rate",       "Chorus Rate",                   "FX",    8, 0, 127, 69, kParamAutomatable },
    ParamSpecInit{ 291, "chorus_depth",      "Chorus Depth",                  "FX",    8, 0, 127, 16, kParamAutomatable },
    ParamSpecInit{ 292, "chorus_delay",      "Chorus Delay",                  "FX",    8, 0, 127, 127, kParamAutomatable },
    ParamSpecInit{ 293, "chorus_feedback",   "Chorus Feedback",               "FX",    8, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 294, "chorus_shape",      "Chorus Shape",                  "FX",    8, 0, 127, 1, kParamAutomatable },
    ParamSpecInit{ 295, "delay_time",        "Delay Time",                    "FX",    8, 0, 127, 64, kParamAutomatable },
    ParamSpecInit{ 296, "delay_feedback",    "Delay Feedback",                "FX",    8, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 297, "reverb_damping",    "Delay Mode",                    "FX",    8, 0, 3, 1, kParamAutomatable | kParamStepped },
    ParamSpecInit{ 298, "delay_depth",       "Delay Depth",                   "FX",    8, 0, 127, 12, kParamAutomatable },
    ParamSpecInit{ 299, "shimmer_mod",       "Shimmer Mod",                   "FX",    8, 0, 127, 0, kParamAutomatable },
    ParamSpecInit{ 300, "shimmer_layers",    "Shimmer Layers",                "FX",    8, 0, 1, 0, kParamAutomatable | kParamBoolean },
    ParamSpecInit{ 301, "eq_mid_q",          "EQ Mid Q",                      "EQ",    9, 0, 127, 51, kParamAutomatable },
    ParamSpecInit{ 302, "pan",               "Pan",                           "OUT",   7, 0, 127, 64, kParamAutomatable },
    // <<< END GENERATED kSpecs <<<
};

inline const char* ccToParamKey(std::uint8_t cc) noexcept
{
    switch (cc)
    {
        case 5:   return "portamento";
        case 7:   return "part_volume";
        case 10:  return "pan";
        case 17:  return "osc1_shape";
        case 18:  return "osc1_pw";
        case 19:  return "osc1_wave";
        case 20:  return "osc1_semi";
        case 22:  return "osc2_shape";
        case 26:  return "osc2_detune";
        case 27:  return "osc2_fm";
        case 28:  return "osc2_sync";
        case 33:  return "osc_balance";
        case 34:  return "sub_vol";
        case 37:  return "noise_vol";
        case 40:  return "cutoff1";
        // CC 74 es el brillo/cutoff estandar y Osirus lo usa para el corte del
        // filtro 1 (medido: CC 74 = 0 deja el pico de resonancia en 61 Hz y 127
        // en 1563 Hz). Faltaba en la tabla y el CC no hacia nada.
        case 74:  return "cutoff1";
        case 41:  return "cutoff2";
        case 42:  return "reso1";
        case 43:  return "reso2";
        case 44:  return "fenv1_amt";
        case 48:  return "filter_balance";
        case 49:  return "sat_type";
        case 51:  return "filter1_mode";
        case 53:  return "filter_routing";
        case 54:  return "fenv_attack";
        case 55:  return "fenv_decay";
        case 56:  return "fenv_sustain";
        case 58:  return "fenv_release";
        case 59:  return "amp_attack";
        case 60:  return "amp_decay";
        case 61:  return "amp_sustain";
        case 63:  return "amp_release";
        case 67:  return "lfo1_rate";
        case 68:  return "lfo1_shape";
        case 79:  return "lfo2_rate";
        case 80:  return "lfo2_shape";
        case 91:  return "patch_volume";
        case 97:  return "unison";
        case 98:  return "unison_detune";
        case 105: return "chorus_mix";
        case 112: return "fx_mode";
        case 113: return "fx_send";
        default:  return nullptr;
    }
}

} // namespace abd::mikrovius::plugin
