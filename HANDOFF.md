# HANDOFF — ABDMikroVius

**Fecha:** 2026-12-09  
**Repositorio:** <https://github.com/ajabadia/ABDMikroVius>  
**Estado:** Motor C++20, WebUI Standalone + AudioWorklet WASM (`start.bat` / `build.bat`), capa de contrato MIDI (`access_virus_bc.json`), adaptador `IPluginEngine` (`dry/CMakeLists.txt`), temas **Virus TI Desktop / TI Polar** y biblioteca compartida de `127` bancos (`11.469` patches) en `ABDShared` operativos y verificados.

## 1. Inventario de archivos integrados

### En `ABDMikroVius` (`D:\desarrollos\ABDSynths\ABDMikroVius`)
- **Raíz y automatización:**
  - `start.bat` — servidor Vite dev (`http://localhost:5340`, `start.bat nobrowser` para modo headless).
  - `build.bat` — pipeline `[1/4]` CMake headless, `[2/4]` `ctest`, `[3/4]` `vite build` (`WebUI\dist`), `[4/4]` `wasm\build_wasm.bat`.
  - `CMakeLists.txt` — build headless (`MikroViusStandaloneSmoke`) contra `ABDShared::MikroViusSynth`.
  - `dry/CMakeLists.txt` — build DRY del plugin VST3/Standalone vía `ABDShared::PluginWrapper` (`abd_add_synth_plugin`).
- **C++ nativo y WebAssembly (`Source/` + `wasm/` + `Tests/`):**
  - `Source/Plugin/MikroViusPluginAdapter.cpp` — `ABDMikroViusPluginEngine : IPluginEngine` (`146` `ParamDescriptor`, `ccToParamKey()`, `handleRawMidi()`, serialización JSON y telemetry).
  - `Source/Wasm/MikroViusWasmBridge.cpp` — puente Emscripten C (`initEngine`, `processAudio`, `noteOn`/`noteOff`, `setParamByKey`, `loadFactoryPreset`, `getStateJson`/`setStateJson`).
  - `wasm/CMakeLists.txt` + `wasm/build_wasm.bat` — compilación Emscripten y despliegue de `mikrovius_dsp.{js,wasm}` a `WebUI/src/wasm/` y `WebUI/dist/wasm/`.
  - `Tests/MikroViusStandaloneSmoke.cpp` — prueba de humo C++20 del motor headless.
- **WebUI Standalone (`WebUI/`):**
  - `WebUI/index.html` — `<body class="chassis abd-theme-bg">`, idioma inicial `es`, tema inicial `virus-snow-dark`.
  - `WebUI/src/main.js` — shell `100vh` (`createStandaloneSynthShell`), persistencia de tema/polaridad (`abdmikrovius.*`), auto-desbloqueo de AudioWorklet, menú File/Edit/View/Help y puente con `MikroViusWasmBridge`.
  - `WebUI/src/ui/navBarConfig.js`, `topLcdBar.js`, `blockDrawer.js`, `keyboardMount.js` — barra superior (11 temas + Claro/Oscuro + ES/EN + HUD `WASM`/`VOCES`/`MIDI`), `TopLcdBar` (`createLcdPanel`), cajón derecho (`Principales` + `Ajuste fino`) y teclado colapsable `@abdsynths/midi-keyb`.
  - `WebUI/src/bridge/MikroViusWasmBridge.js` & `MikroViusMidiContractRouter.js` — cliente AudioWorklet WASM + router MIDI dirigido por `access_virus_bc_parameter_spec.json` (`MidiTranslationEngine.ts`).
  - `WebUI/src/wasm/mikroViusWorklet.js` — `AudioWorkletProcessor` cargando `mikrovius_dsp.js`/`.wasm`.
  - `WebUI/src/i18n/{index,locales/en,locales/es}.js` — i18n de 2 niveles consumiendo `@abdsynths/shared/i18n` (`DEFAULT_STORAGE_KEY`).
  - `WebUI/src/styles/mikrovius-standalone.css` — estilos de shell `100vh`, fondo transparente sobre `.abd-theme-bg`, barra compacta `38px` del teclado colapsado (`0` literales `#hex`/`rgb`).
  - `WebUI/src/main.test.js` — test de integración Vitest del shell standalone.

### En `ABDShared` (`D:\desarrollos\ABDSynths\ABDShared`)
- **Núcleo DSP (`Code/SynthEngines/MikroVius/` + `SynthCore/` + `DspCore/` + `DspEffects/`):** `MikroViusSoundEngine`, `MikroViusCore`, `MikroViusVoice`, `MikroViusFx`, `MikroViusTables`, `MikroViusParamMapper`, `MikroViusPatch`, `MikroViusSysEx`, `VirusSpectralWavetables`, `VirusArpPatterns`, `GrooveArpeggiator`, `DspMoogLadder.h`, `DspVirusSaturation.h`.
- **Contratos y bancos compartidos (DRY):**
  - `Contracts/access_virus_bc.json` & `Contracts/access_virus_bc_parameter_spec.json` — definición formal de CC, NRPN y SysEx Virus A/B/C.
  - `Assets/banks/mikrovius/` — **`127` bancos `.syx` (`11.469` patches)** + `index.json`, servidos y copiados al build con `Assets/banks/serveSharedBanksPlugin.js`.
- **UI y Estilos (`Components/SynthEngines/MikroVius/` + `Assets/styles/`):**
  - `MikroViusEnginePanel.js`, `mikroViusBlocks.js`, `mikroViusModMatrixView.js`, `mikroViusSysexCodec.js`, `mikroViusSysexBankStore.js`, `mikroViusCuratedCatalog.js`.
  - `Assets/styles/themes/virus-snow-dark.css` (Access Virus TI Desktop) y `virus-snow.css` (Access Virus TI Polar), `Assets/styles/components/backgrounds.css` (`.abd-theme-bg` con `--abd-bg-lighting` cenital + `bg_tile512.webp`) y `Assets/styles/components/lcd.css` (`.abd-lcd-panel__*`).

### Mapa de parámetros DSP ↔ patch ↔ UI

- **Fuente de verdad de la UI:** `ABDShared/Components/SynthEngines/MikroVius/mikroViusBlocks.js` (`MIKROVIUS_BLOCK_ROWS` + `MIKROVIUS_PARAM_SPECS`, `146` entradas). Cada byte que lee el DSP tiene clave en `kParamMap` (`150` entradas) y control en la UI.
- **Tablas generadas:** las tres tablas — la tabla del host (`kSpecs` en `Source/Plugin/MikroViusParamSpecs.h`), el mapa de claves del patch (`kParamMap` en `ABDShared/Code/SynthEngines/MikroVius/MikroViusPatch.cpp`) y el patch Init (`MikroViusFactoryPresets.cpp`) — se escriben con `npm run gen:tables` (`tools/gen_mv_tables.mjs`). No se editan a mano. Los datos de presentación (ids y nombres de host, módulos, orden del mapa y los bytes que el Init escribe fuera del mapa) están en `Source/Plugin/MikroViusParamMeta.json`; rangos, valores por defecto y opciones se leen de `mikroViusBlocks.js`. `Tests/mikroViusGeneratedTables.test.js` ejecuta el generador en modo `--check` y falla si alguien edita un bloque generado a mano o si la UI cambió sin regenerar; los bloques generados van entre las marcas `>>> GENERATED ... (no editar a mano) >>>`.
- **Saturación (`sat_type`, byte 49):** `12` valores en la UI (`0..9`, `11`, `13`); `0..9` curvas, `11` paso bajo y `13` paso alto. El DSP repite `Rate` en `10`, paso bajo en `12` y paso alto en `14`; el select los muestra como su gemelo.
- **Key mode (`key_mode`, byte 94):** referencia de Schwung: `Poly` y `Mono 1..4`, `5` valores `0..4`, sin alias. Cada byte tiene su entrada, así que un patch con `3` se muestra como `Mono 3` y devuelve `3` al volver a su entrada. El rango del parámetro es `0..4`: un byte fuera de rango se recorta.
- **Bloque EQ (`eq`, `Output EQ` / `EQ de Salida`):** `eq_low_gain` 223, `eq_low_freq` 173, `eq_mid_gain` 220, `eq_mid_freq` 221, `eq_mid_q` 222, `eq_high_gain` 224, `eq_high_freq` 174.
- **Sin claves alias:** `cutoff`, `resonance`, `volume`, `attack`, `decay`, `sustain`, `release`, `lfo1_mode` y `lfo2_mode` ya no están en `kParamMap`; `setParamByKey` las rechaza. Sustitutos: `cutoff1`/`cutoff2`, `reso1`/`reso2`, `patch_volume` y `amp_attack`/`amp_decay`/`amp_sustain`/`amp_release` (los alias `attack`..`release` apuntaban a la envolvente de amplitud). `lfo1_mode` y `lfo2_mode` no tienen control: los bytes 70 y 82 no los lee el DSP, asi que la tabla de migracion guarda su valor en el byte crudo (`byte_70`, `byte_82`) y el patch lo conserva; `lfo1_env_mode` (69) y `lfo2_env_mode` (81) son otro parámetro. La tabla es `MIKROVIUS_RETIRED_KEYS` y su test es `Tests/mikroViusRetiredKeys.test.js`. `reverb_damping` se conserva como nombre heredado del byte 118 (modo del delay).
- **Guardas:** `Tests/mikroViusParamMap.test.js` (mapa y rangos), `Tests/mikroViusSysExRoundTrip.test.js` (los 142 bytes del mapa y los 8 de shimmer vuelven al mismo byte tras volcar y cargar), `Tests/mikroViusPluginRanges.test.js` (los rangos de `Source/Plugin/MikroViusParamSpecs.h` son los de la tabla de la UI) y `tools/mv_ui_param_audit.mjs` (cada select y cada control numérico con comparaciones discretas cubre los valores que compara el DSP, y cada byte de fábrica, incluidos los de shimmer, cae dentro de su control; sale con `1` si algo queda corto, fuera o si un valor por defecto de la UI no coincide con el byte de Init).
- **Valores por defecto:** cada `default` de la UI debe caer dentro de su control, o ser un alias que muestre lo mismo, y coincidir con el byte que el patch Init escribe para esa clave. La auditoría lo comprueba en las mismas condiciones que un byte de fábrica fuera de su control, con la línea `DEF` y el mismo código de salida `1`.
- **Código de salida de la auditoría:** sale con `0` hoy, sin ningún hueco conocido (`30 controls, 0 short`). Los dos únicos motivos de código `1` son un control que no cubre lo que compara el DSP y un byte de Init o de fábrica fuera de su control. No hay lista de huecos conocidos ni excepción en la CI: `npm test` ejecuta la auditoría dentro de `Tests/mikroViusParamMap.test.js`, que exige `gaps` y `presetGaps` vacíos, así que un hueco nuevo falla el test en vez de quedar tolerado. Una copia ajena al proyecto (`ABDNeuModMakr/vendor/@abdsynths/shared/...`) no tiene los patrones de `fx_mode` y daría `1`; este proyecto no la carga.

## 2. Estado de verificación observado

- **`npx vitest run` (en `ABDMikroVius`):** `3` archivos y `24` tests en verde (`WebUI/src/main.test.js`, `Tests/mikroViusParamMap.test.js`, `Tests/mikroViusUnifiedBank.test.js`).
- **`vite build` (en `ABDMikroVius`):** `385 modules transformed` sin errores.
- **Validación estrita de bancos (`node` + `mikroViusSysexCodec.js`):** `VALIDATED BANKS=127 PATCHES=11469` (longitud `count * 267` y checksum estricto por patch en los 127 bancos de `index.json`).
- **Inspección en navegador (`http://localhost:5340`):** `0` errores de consola, `0` peticiones HTTP fallidas; comprobados carga de `bg_tile512.webp` (`200 OK`), conmutación oscuro/claro TI Desktop y TI Polar, knobs `.abd-ms2000-knob__*` (`#4a515b` + indicador blanco), plegado/desplegado del teclado (`42px`/`155px`), y carga de `Virus TI RAM Bank A` (`128/128` patches) desde `Presets / SysEx`.
- **Compilación `dry/` JUCE-free (`build_dry\Release\`, 2026-12-10, `BUILD_EC=0` sin warnings):** `ABDMikroVius.clap` (`7,266,304` bytes), `ABDMikroVius.vst3` (`7,854,592` bytes), `ABDMikroVius.dll` (`7,278,080` bytes), `ABDMikroVius.exe` (`7,918,592` bytes); bundle embebido verificado (`VERIFY_EMBED_EC=0`); `ctest` headless `1/1` (`MikroViusStandaloneSmoke`); `npx vitest run` `3/3` (`VITEST_EC=0`).
- **Auditoría headless `ABDAudioLab_Cli.exe` sobre `ABDMikroVius.vst3` (build de 00:09):** `vst3 inspect` (`146` parámetros con nombre de `MikroViusParamSpecs.h`, `Osc 1 Shape`..`Pan`, ids `0..302`, más `2096` `MIDI/controller`: `2242` en total), `vst3 render --midi-note 60` (`96000` samples @ `48 kHz`), `gain_snr` (`peakDbfs=-20.973`, `rmsDbfs=-28.646`, `analyticsSnrDb=56.354`, `clippedSamples=0`), `vst3 audit --midi-note 60` (`deterministic=true`, `maxAbsDiff=0.0`). `pluginval` strictness 10 pasa con ese recuento. Standalone `ABDMikroVius.exe` verificado vivo en una pasada anterior (`ALIVE=True`, log `[init]` en `%TEMP%\ABDMikroVius_dry.log`).

## 3. Qué queda por hacer

1. Validar `ABDMikroVius.vst3` / `ABDMikroVius.dll` / `ABDMikroVius.clap` dentro de un **DAW real** (host VST2/VST3/CLAP, automatización de parámetros, preset recall y sesión interactiva en WebView2; lo anterior es auditoría headless + smoke Standalone, no validación DAW).
2. Compilar el target completo GUI/Audio de `ABDMCX0X` y audicionar A/B presets de `Virus TI RAM Bank A–D` y `Virus B/C Bank C–H`.
3. Opcional: evaluar port de la reverb del DSP56362 original (`P:0x000000` / `P:0x027F80`), añadir sidechain externo al vocoder en VST3 y alinear las ruedas `PITCH`/`MOD` del `@abdsynths/midi-keyb` bajo temas claros acromáticos.
