# ABDMikroVius

Sintetizador Virtual Analog / Wavetable en **C++20 puro (libre de JUCE en DSP)**, **WebAssembly AudioWorklet**, **Plugin DRY (`IPluginEngine` / `abd_add_synth_plugin`)** y **WebUI UnitKit v2**, inspirado en la arquitectura Access Virus A/B/C/TI dentro del ecosistema **ABDSynths**.

- **Repositorio:** <https://github.com/ajabadia/ABDMikroVius>
- **Identificador de motor (`ISoundEngine`):** `mikrovius_synth` (`ABDMikroVius VA`, índice `19` en `McxEngineRegistry`)
- **Ubicación del núcleo compartido:** `ABDShared/Code/SynthEngines/MikroVius/` + `ABDShared/Components/SynthEngines/MikroVius/`
- **Contrato hardware MIDI:** `ABDShared/Contracts/access_virus_bc.json` + `access_virus_bc_parameter_spec.json`

## Hosts y modos de ejecución

1. **Standalone Web + Audio WASM real (`http://localhost:5340`):**
   - `start.bat` (`start.bat nobrowser`): servidor Vite en puerto `5340` sirviendo la WebUI standalone, los bancos compartidos (`/banks/mikrovius/` vía `serveSharedBanksPlugin.js`) y el módulo AudioWorklet WASM (`mikrovius_dsp.wasm` + `mikrovius_dsp.js`).
   - `build.bat` (`build.bat nopause`): pipeline en 4 etapas (`cmake` headless -> `ctest` -> `vite build` en `WebUI\dist` -> `wasm\build_wasm.bat` desplegando WASM a `WebUI\src\wasm\` y `WebUI\dist\wasm\`).
2. **Wrapper Plugin / DAW DRY (`dry/CMakeLists.txt`):**
   - `ABDMikroViusPluginEngine` (`Source/Plugin/MikroViusPluginAdapter.cpp`) implementa `abd::plugin::IPluginEngine` (`146` `ParamDescriptor` automatizables, `ccToParamKey()`, `handleRawMidi()` y serialización DAW) y enlaza `abd_add_synth_plugin` (`ABDShared::PluginWrapper`).
3. **Host multi-motor (`ABDMCX0X`):**
   - Slot `19` en `McxEngineRegistry`, compartiendo exactamente el mismo DSP C++20 y el mismo panel `MikroViusEnginePanel.js`.

## Características principales

- **Osciladores:** OSC 1 y OSC 2 con morph Wave/Sine/Saw/Pulse (`PolyBLEP`), sub-oscilador (`Square`/`Triangle`), Sync, FM lineal/positiva/ruido, Ring Mod, ruido filtrado (`NoiseColor`), Unison estéreo (hasta 16 voces) y OSC 3.
- **Wavetables y saturación reales de ROM (`ABDShared`):**
  - 64 wavetables espectrales DFT band-limited con 7 niveles mip (`abd::synth::VirusSpectralWavetables`).
  - 12 modos de saturación por voz y bus maestro (`Off`, `Light`, `Soft`, `Middle`, `Hard`, `Digital`, `Shaper`, `Rectifier`, `BitReduce`, `RateReduce`, `LowPass`, `HighPass`) usando las 4 curvas asimétricas de 513 puntos extraídas de ROM (`abd::dsp::DspVirusSaturation`).
- **Doble filtro + Punch:** SVF TPT 12 dB (`FilterTpt`: LP/HP/BP/Notch) + Ladder Moog ZDF 1P/2P/3P/4P (`DspMoogLadder.h::MoogLadderVCF`, modos `Analog 1P..4P`), ruteos `Ser4`, `Ser6`, `Par`, `Split`, suavizado por muestra (`LinearSmoother`) y transitorio `Punch`.
- **Modulación y arpegiador:** 2 envolventes ADSTR, 3 LFOs, matriz de modulación extendida, y `abd::synth::GrooveArpeggiator` con 64 patrones rítmicos extraídos de la ROM de Virus C (`abd::synth::VirusArpPatterns`).
- **Cadena FX:** distorsión maestra (`DspVirusSaturation` / `DspOversamplingDistortion`), `Analog Boost` en subgraves, `DspStereoChorus`, `DspStereoDelay` modulado, `DspFdnReverb` por modos de sala con *Shimmer*, `DspPhaser` de 6 etapas, `DspVocoderBank<32>` y EQ de 3 bandas.
- **Interfaz WebUI Standalone (`WebUI/`):**
  - `SynthNavBar` con las **11 familias de temas** de `ABDShared`, conmutador **Claro / Oscuro** e **i18n de 2 niveles** (`ES` / `EN`, `DEFAULT_STORAGE_KEY`).
  - **Paletas auténticas Access Virus TI** actualizadas sobre el tema existente: oscuro estilo **Virus TI Desktop** (`virus-snow-dark.css`: chasis *gunmetal* + módulos negro carbón + acentos rojo carmesí + remate lateral caoba + LCD acero-plata) y claro estilo **Virus TI Polar** (`virus-snow.css`: blanco Polar + módulos aluminio cepillado + acentos carbón acromáticos sin azules + LCD blanco), compartiendo el fondo de grano e iluminación cenital `.abd-theme-bg` (`backgrounds.css`) y knobs `.abd-ms2000-knob__*` unificados (`#4a515b` con marca blanca).
  - **Top LCD Bar** (`createLcdPanel` en `topLcdBar.js`), centro responsive con scroll vertical, **cajón deslizable derecho** (`blockDrawer.js`, `expandMode: 'drawer'`) mostrando parámetros principales + extendidos, modal **Audio & MIDI Settings** (`Ctrl+,`), botón + auto-desbloqueo **WASM AudioWorklet** y **teclado inferior colapsable** (`keyboardMount.js`, barra compacta de `38px` al minimizar).
- **SysEx y biblioteca compartida de bancos (`ABDShared/Assets/banks/mikrovius/`):**
  - Codec `267B` (`MikroViusSysEx.h` / `mikroViusSysexCodec.js`) + capa de abstracción MIDI (`MikroViusMidiContractRouter.js` + `MidiTranslationEngine.ts`).
  - **`127` bancos (11.469 patches)** normalizados a SysEx estricto de `267` bytes con checksum verificado: `17` bancos RAM/Init/Factory (`Virus TI RAM Bank A–D`, `Virus A/B Init Bank A`, `bcOS4`, `bcsounds`), `12` bancos ROM (`Virus B Bank C–H`, `Virus C Bank C–H`) y `98` soundsets signature/terceros.

## Inicio rápido

```powershell
# Levantar WebUI standalone en http://localhost:5340
.\start.bat

# Pipeline completo: C++ smoke test + Vite dist + WASM build/deploy
.\build.bat nopause

# Pruebas WebUI (Vitest)
.\node_modules\.bin\vitest.cmd run
```

## Estructura de documentación

| Documento | Contenido |
| :--- | :--- |
| [HANDOFF.md](HANDOFF.md) | Inventario actual en `ABDMikroVius` / `ABDShared`, verificaciones recientes y próximos pasos |
| [CHANGELOG.md](CHANGELOG.md) | Historial de cambios (`v0.2.0` Standalone + WASM + TI Themes + 127 bancos; `v0.1.0` Base DSP) |
| [ROADMAP.md](ROADMAP.md) | Estado de fases y próximos hitos (VST3 nativo completo, reverb DSP56362, sidechain) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Capas DSP/DRY, capa de abstracción de contrato MIDI, WASM AudioWorklet y WebUI Standalone |
| [docs/ROM_ANALYSIS_AND_ASSETS.md](docs/ROM_ANALYSIS_AND_ASSETS.md) | Mapa Flash ROM (`4v9`/`6v6`), segmentos DSP56362 y catálogo compartido de `127` bancos `.syx` |
| [docs/SYSEX_AND_PARAMS.md](docs/SYSEX_AND_PARAMS.md) | Tramas SysEx `267B`, normalización TI `524B->267B`, contrato MIDI CC/NRPN y JSON DAW |
| [docs/STANDALONE_PLAN.md](docs/STANDALONE_PLAN.md) | Arquitectura e implementación actual del host Standalone Web/WASM y adaptador DRY VST3 |

## Verificación reciente

- **Vitest (`ABDMikroVius/WebUI/src/main.test.js`):** `1 passed (1)` (i18n ES/EN, 11 familias de temas, Top LCD Bar, cajón derecho, modal Audio/MIDI y teclado).
- **Vite production build:** `385 modules transformed` en `WebUI\dist` (incluyendo `bg_tile512` y copia automática de `mikrovius_dsp.{js,wasm}`).
- **Validación estricta de bancos (`mikroViusSysexCodec.js`):** `127` bancos y `11.469` patches verificados (`size == count * 267`, checksum y parseo).
- **Standalone C++ + WASM (`build.bat` / `MikroViusStandaloneSmoke`) y Navegador (`http://localhost:5340`):** compilación MSVC/Emscripten limpia (`0` errores de consola en WebUI).
