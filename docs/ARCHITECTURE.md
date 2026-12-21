# Arquitectura DSP, Contratos MIDI y UI — ABDMikroVius

## 1. Visión general de capas

`ABDMikroVius` sigue estrictamente el contrato modular y DRY de **ABDSynths**, ejecutando el mismo núcleo DSP y panel UI en tres hosts distintos:

```text
+-------------------------------------------------------------------+
| Hosts:                                                            |
|  1) WebUI Standalone + WASM AudioWorklet (start.bat / build.bat)  |
|  2) Plugin DRY VST3/Standalone (dry/CMakeLists.txt + Adapter)     |
|  3) ABDMCX0X Multi-Engine (slot 19 en McxEngineRegistry)          |
+-------------------------------+-----------------------------------+
                                | Contratos MIDI / IPluginEngine / WASM
                                v
+-------------------------------------------------------------------+
| Capa de Abstracción MIDI <-> DSP                                  |
|  - Contratos JSON: ABDShared/Contracts/access_virus_bc*.json      |
|  - JS Router     : MikroViusMidiContractRouter.js (Translation)   |
|  - C++ Adapter   : ABDMikroViusPluginEngine (ccToParamKey)        |
+-------------------------------+-----------------------------------+
                                | ISoundEngine / ControlInputs
                                v
+-------------------------------------------------------------------+
| ABDShared::MikroViusSynth (C++20 puro, 0 JUCE)                    |
|  - MikroViusSoundEngine : adapter ISoundEngine + JSON/SysEx       |
|  - MikroViusCore        : voces (1..32) + GrooveArpeggiator       |
|  - MikroViusVoice       : oscs, mod matrix, Punch, filtros/sat    |
|  - MikroViusFx          : FX bus en unique_ptr<FxBundle>          |
|  - MikroViusTables      : LUTs compartidas y mipmaps 64..1        |
|  - MikroViusParamMapper : conversores 0..127 -> ABDShared         |
+---------------+---------------------------------------------------+
                | Reutilización DRY
                v
+-------------------------------------------------------------------+
| ABDShared Primitives                                              |
|  - SynthCore  : PolyBLEP, LinearSmoother, GrooveArpeggiator,      |
|                 VirusSpectralWavetables, VirusArpPatterns         |
|  - DspCore    : FilterTpt, MoogLadderVCF (DspMoogLadder.h)        |
|  - DspEffects : DspVirusSaturation, DspOversamplingDistortion,    |
|                 DspStereoChorus, DspPhaser, DspStereoDelay,       |
|                 DspFdnReverb, DspVocoderBank<32>, ShelfFilter     |
+-------------------------------------------------------------------+
```

## 2. Contrato Real-Time Safety (RT) y Footprint de Memoria

- **Cero asignaciones en hilo de audio:** `noteOn()`, `noteOff()`, `allNotesOff()`, `setControlInputs()`, `setTransportContext()` y `renderBlock()` están verificados en `MikroViusSoundEngineTests` con hook global sobre `operator new` (`gAllocations == 0`).
- **Reserva en `prepare()`:** `MikroViusCore::prepare()` prepara las `32` instancias de `MikroViusVoice` (`kMaxConfigurableVoices`), `arp_.prepare(sampleRate_)` y `fx_.prepare(sampleRate_)`.
- **Pila reducida en entornos multi-instancia (64 partes en `ABDMCX0X`):** `MikroViusFx` aloja los efectos con buffers largos dentro de `std::unique_ptr<FxBundle>` creado una sola vez en `MikroViusFx::prepare()`.
- **Auto-sleep:** si las voces activas, el arpegiador y la cola de efectos permanecen por debajo del umbral durante 32 bloques, `renderBlock()` devuelve `false` (`0%` CPU en reposo).

## 3. Cadena de Voz (`MikroViusVoice`) y Matriz de Reutilización DRY

| Etapa | Implementación / Módulo canónico `ABDShared` |
| :--- | :--- |
| Antialiasing Saw / Pulse | `abd::synth::PolyBLEP::getResidual` |
| Wavetables espectrales (IDs `2..63`) | `abd::synth::VirusSpectralWavetables` -> DFT a 7 niveles mip en `MikroViusTables` |
| Arpegiador (64 patrones ROM) | `abd::synth::GrooveArpeggiator` + `abd::synth::VirusArpPatterns` (`kMaxPatternSteps = 64`) |
| Suavizado de filtro por muestra | `abd::synth::LinearSmoother<float>` (`cut1Smoother`, `cut2Smoother`, `res1Smoother`, `res2Smoother`) |
| Filter 1 (`LP/HP/BP/BS`) y Filter 2 | `abd::dsp::FilterTpt` (tap Notch `x - k * bp`) |
| Filter 1 (`Analog 1P/2P/3P/4P`) | `abd::dsp::MoogLadderVCF` (`DspMoogLadder.h`, `k = 4.20 * resonance` + `std::tanh(y4)`) |
| Saturación por voz y bus maestro (`sat_type`) | `abd::dsp::DspVirusSaturation` (4 curvas 513 pts ROM + modos Digital/Shaper/Rectifier/Bit/Rate/LP/HP). La UI ofrece 12 valores (`0..9`, `11`, `13`); el DSP repite `Rate` en `10`, `LP` en `12` y `HP` en `14` |
| Distorsión extendida (`dist_type >= 12`) | `abd::dsp::DspOversamplingDistortion` |
| Chorus / Phaser / Delay modulado | `DspStereoChorus`, `DspPhaser` (6 etapas), `DspStereoDelay` |
| Reverb + Shimmer | `DspFdnReverb` (tamaño/difusión por sala `0..3`) + feedback octave-up |
| Vocoder | `abd::dsp::DspVocoderBank<32>` (modulador interno + formantes ligados a `kCutoff2`) |
| Ecualización de salida | `abd::dsp::ShelfFilter` (Low y High) + peaking biquad de medios + Analog Boost |

## 4. Capa de Abstracción de Contrato MIDI y Plugin DAW

Entre los controles UI/MIDI externos (CC, NRPN, SysEx) y el motor C++ existe una capa desacoplada basada en contrato:
- **Contratos JSON (`ABDShared/Contracts/`):** `access_virus_bc.json` y `access_virus_bc_parameter_spec.json` definen los rangos de dominio, wire MIDI (`0..127`), números CC y pares NRPN MSB/LSB.
- **En navegador (`WebUI/src/bridge/MikroViusMidiContractRouter.js`):** `createMikroViusMidiRouter()` indexa `access_virus_bc_parameter_spec.json` con `MidiTranslationEngine.normalizeEntry()` y traduce CC, NRPN (`CC99`/`CC98` + Data Entry `CC6`), Pitch Bend, Mod Wheel, Sustain (`CC64`), All Notes Off (`CC123`) y SysEx `267B` (`parseMikroViusSyxBuffer`) hacia `target.setParam(meta.id, value)`.
- **En Plugin nativo (`Source/Plugin/MikroViusPluginAdapter.cpp`):** `ABDMikroViusPluginEngine` implementa `abd::plugin::IPluginEngine` exponiendo `146` `ParamDescriptor` automatizables para DAW (`kSpecs`; esquema de ids en `docs/SYSEX_AND_PARAMS.md` §3.3), mapeo directo `ccToParamKey()`, ingesta MIDI cruda `handleRawMidi()` y serialización completa vía `serializeStateJson()` / `deserializeStateJson()`.

### 4.1 Mapa de parámetros (UI ↔ `kParamMap` ↔ byte)

- **Fuente de verdad:** `mikroViusBlocks.js` (`MIKROVIUS_PARAM_SPECS`, `146` entradas). `kParamMap` (`MikroViusPatch.cpp`) tiene `150` claves y cada byte que lee el DSP tiene clave y control.
- **Tablas generadas:** las tres tablas — `kSpecs` (`Source/Plugin/MikroViusParamSpecs.h`), `kParamMap` (`ABDShared/Code/SynthEngines/MikroVius/MikroViusPatch.cpp`) y el patch Init (`MikroViusFactoryPresets.cpp`) — se generan juntas con `npm run gen:tables` (`tools/gen_mv_tables.mjs`) y no se editan a mano. Los datos de presentación están en `Source/Plugin/MikroViusParamMeta.json`; rangos, valores por defecto y opciones vienen de `mikroViusBlocks.js`. `Tests/mikroViusGeneratedTables.test.js` pasa el generador en modo `--check` y falla si un bloque generado se editó a mano o si la UI cambió sin regenerar.
- **Bloque EQ (`eq`, `Output EQ` / `EQ de Salida`):** `eq_low_gain` `223`, `eq_low_freq` `173`, `eq_mid_gain` `220`, `eq_mid_freq` `221`, `eq_mid_q` `222`, `eq_high_gain` `224`, `eq_high_freq` `174`.
- **Rangos de los selectores:** `sat_type` `0..9`, `11`, `13` (12 valores); `key_mode` `0..4`; `filter1_mode` `0..7`; `filter2_mode` `0..3`; `filter_routing` `0..3`; `dist_type` `0..14`; `osc3_mode` `0..3`; `fx_mode` `0..7` (incluye los delays por patrón `PAT 1..3`); `phaser_mode` `0..5` (el byte `6` es alias de `5` y no se reescribe); `delay_clock` `0..19`; `fm_mode` `0..3`; `lfo3_dest` `0..2`.
- **Bytes que el DSP repite:** `sat_type` `10` = `Rate`, `12` = `LP`, `14` = `HP`. El select los muestra como su gemelo y no reescribe el patch. `key_mode` no tiene bytes repetidos en la UI: `Poly` y `Mono 1..4`, `0..4`, sin alias.
- **Claves retiradas:** `cutoff`, `resonance`, `volume`, `attack`, `decay`, `sustain`, `release`, `lfo1_mode` y `lfo2_mode`. Los sustitutos están en `docs/SYSEX_AND_PARAMS.md` §3.2. La tabla `MIKROVIUS_RETIRED_KEYS` los migra al cargar un preset y `Tests/mikroViusRetiredKeys.test.js` la comprueba; `lfo1_mode` y `lfo2_mode` se guardan en los bytes crudos 70 y 82.
- **Guardas:** `Tests/mikroViusParamMap.test.js` (mapa, rangos y etiquetas), `Tests/mikroViusSysExRoundTrip.test.js` (vuelta SysEx de los 142 bytes del mapa y los 8 de shimmer), `Tests/mikroViusPluginRanges.test.js` (rangos del plugin iguales a los de la UI) y `tools/mv_ui_param_audit.mjs` (cada select y cada control numérico con comparaciones discretas cubre los valores que compara el DSP, y cada byte de fábrica cae dentro de su control). La auditoría sale con `0` y no tiene huecos conocidos: solo devuelve `1` si un control no cubre lo que compara el DSP, si un byte de Init o de fábrica queda fuera, o si el valor por defecto de una spec no coincide con el byte de Init (misma salida `1`, línea `DEF`). La CI no le pone excepciones; `npm test` la ejecuta desde `Tests/mikroViusParamMap.test.js` y falla si aparece un hueco.

## 5. Audio WebAssembly (`AudioWorklet`)

- `Source/Wasm/MikroViusWasmBridge.cpp` compila `ABDShared::MikroViusSynth` mediante Emscripten (`wasm/build_wasm.bat`) con exportación C (`initEngine`, `processAudio`, `noteOn`, `noteOff`, `setParamByKey`, `loadFactoryPreset`, `getStateJson`, `setStateJson`).
- `WebUI/src/wasm/mikroViusWorklet.js` ejecuta `processAudio()` dentro de `AudioWorkletProcessor`.
- `WebUI/src/bridge/MikroViusWasmBridge.js` ofrece auto-desbloqueo en el primer gesto (`pointerdown` / `keydown`) además del botón explícito `WASM` en el HUD.

## 6. Arquitectura WebUI (`UnitKit v2`), Shell Standalone y Temas

- **Panel compartido (`ABDShared/Components/SynthEngines/MikroVius/`):**
  - `mikroViusBlocks.js`: **Single Source of Truth** (`MIKROVIUS_MANIFEST`, `MIKROVIUS_BLOCK_ROWS` con `basic`/`expanded`, `graphicType`, `bipolar: true`). Los selectores llevan etiqueta: `filter1_mode` `LP..A4P`, `filter_routing` `SER4..SPLT`, `sat_type` con 12 valores `Off..HP`, `key_mode` con 5 valores `Poly, Mono 1..4`. El bloque `eq` (`Output EQ` / `EQ de Salida`) expone graves, medios y agudos, más frecuencia de cada banda y Q de medios.
  - `MikroViusEnginePanel.js`: monta `MIKROVIUS_BLOCK_ROWS` en `UnitEngineShell` (`expandMode: 'drawer'`) y se autorregistra vía `registerEngineDefinition`.
  - `mikroViusSysexBankStore.js` & `mikroViusCuratedCatalog.js`: carga perezosa desde `/banks/mikrovius/index.json` (`127` bancos, `11.469` patches) e integración con `ABDBankManager`.
- **Shell Standalone (`WebUI/`):**
  - `createStandaloneSynthShell` (`main.js`), `SynthNavBar` (`navBarConfig.js`: `11` familias de temas, Claro/Oscuro, i18n 2 niveles `ES`/`EN`), `TopLcdBar` (`createLcdPanel` en `topLcdBar.js`), cajón deslizable derecho (`blockDrawer.js`, pestañas/secciones básicas + extendidas), modal `AudioMidiSettingsModal` (`Ctrl+,`) y teclado inferior colapsable `@abdsynths/midi-keyb` (`keyboardMount.js`, `38px` en estado minimizado).
  - **Temas Virus TI y fondo compartido (`ABDShared/Assets/styles/`):** `backgrounds.css` (`.abd-theme-bg` con `--abd-bg-lighting` cenital sobre `bg_tile512.webp`), `virus-snow-dark.css` (Access Virus TI Desktop: *gunmetal* + carbón + rojo carmesí + LCD acero + remates caoba) y `virus-snow.css` (Access Virus TI Polar: blanco Polar + plata + carbón acromático sin azules + LCD blanco), con knobs `.abd-ms2000-knob__*` unificados (`#4a515b` + indicador blanco `#ffffff`).
