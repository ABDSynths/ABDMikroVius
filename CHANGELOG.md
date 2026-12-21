# CHANGELOG — ABDMikroVius

Todos los cambios relevantes del motor y repositorio se documentan aquí siguiendo formato Keep a Changelog.

## [Unreleased]

### Added
- **Auditoría y endurecimiento P0/P1/P2 (2026-12-21):**
  - **RT-safety y DSP (`ABDShared` & `Source/`):** `MikroViusPatch::getNameInto` zero-alloc en `loadSysExPatch()`/`deserializeStateJson()`, `ladder.reset()` en `MikroViusVoice::startNote()`, `ScopedFtzDaz` + sanitización de salida (`!isfinite`/`|x|>16.0f` + `flushDenorm`) en `MikroViusCore::render()`, telemetría de voces por `std::atomic`, drenado de `PatchController` (Program Change) en `renderBlock()`, mapeo de `NrpnDecoder` en `handleRawMidi()` y validación `std::isfinite` en `MikroViusWasmBridge.cpp`.
  - **Disk-First (`ADR-011`) y Contrato:** `BanksWorkspaceSeeder` (`ensureModelWorkspace`) en `dry/`, `createWorkspacePropertiesSaver` en `mikroViusUnifiedBankModal.js`, `WebUI/contracts/bridge-protocol.json` y `LiveSysExInspector` (`Ctrl+I`).
  - **WASM, CI y Tests:** `INITIAL_MEMORY=32MB` en `wasm/CMakeLists.txt`, CI ampliado a los 9 targets C++20 en `.github/workflows/ci.yml` y nuevo test `Tests/mikroViusI18nAndTokens.test.js`.

### Fixed
- **Drag & drop `.syx` y `midiLearnDrawer.js`:** corregido `selectTab('presets')` con importación real vía `importBankFile`, unificado `GlobalSettingsModal` como modal único, eliminados literales `#hex`/`rgba()` inline en `midiLearnDrawer.js`, restaurado `Cutoff` sin traducir en `mikroViusBlocks.js`, eliminado `mikrovius_dsp.js` sin consumidor y corregido `C4244` en `MikroViusFxSpace.cpp`.
- **`sat_type`: el byte gemelo 12 se perdía al cargar otro patch.** El memo del byte gemelo del select compartido (`ABDShared/Components/UnitKit/unitKitControls.js`) no se reiniciaba al llegar un patch nuevo, así que tras un patch con byte 12 el select seguía enviando 12 aunque el patch cargado tuviera 11. Ahora el puente publica `patchRevision`, que sube al cargar un estado completo (`_applyStateJson`), y el control borra el memo cuando cambia. El eco de un solo parámetro no sube el contador, así que un patch con 12 sigue enviando 12 mientras se edita.
  - Medido en la ventana del standalone: patch con byte 11 → Off → LP escribe **11** y el motor guarda 11; patch con byte 12 → Off → LP escribe **12** y el motor guarda 12. El control muestra «LP» en los dos casos. Antes del arreglo ese mismo patch de byte 11 escribía 12.

## [0.2.0] - 2026-12-09

### Added
- **Shell WebUI Standalone (`WebUI/` + `start.bat` en puerto `5340`):**
  - Shell bloqueado a `100vh` con `SynthNavBar` (todas las `11` familias de temas de `ABDShared`, conmutador Claro/Oscuro e **i18n de 2 niveles** `ES`/`EN` usando `DEFAULT_STORAGE_KEY`), `TopLcdBar` (`createLcdPanel`), zona central responsive con scroll vertical y **cajón deslizable derecho** (`blockDrawer.js`, `expandMode: 'drawer'`) que agrupa controles principales (`Principales`) y extendidos (`Ajuste fino`).
  - Modal **Audio & MIDI Settings** (`AudioMidiSettingsModal`, atajo `Ctrl+,` y botón `MIDI` en HUD) y footer inferior **colapsable** con `@abdsynths/midi-keyb` (`38px` en modo plegado manteniendo visible el botón para desplegar).
- **Audio WASM en navegador (`Source/Wasm/MikroViusWasmBridge.cpp` + `wasm/` + `WebUI/src/wasm/`):**
  - Puente Emscripten compilado con `wasm/build_wasm.bat` y ejecutado como `[4/4]` al final de `build.bat`, desplegando `mikrovius_dsp.wasm` y `mikrovius_dsp.js` a `WebUI/src/wasm/` y `WebUI/dist/wasm/`.
  - `MikroViusWasmBridge.js` + `mikroViusWorklet.js` con desbloqueo automático de audio al primer gesto (`pointerdown`/`keydown`) y botón explícito `WASM`.
- **Capa de abstracción de contrato MIDI + Adaptador Plugin DRY:**
  - Contratos `ABDShared/Contracts/access_virus_bc.json` y `access_virus_bc_parameter_spec.json`.
  - Router JS `WebUI/src/bridge/MikroViusMidiContractRouter.js` apoyado en `MidiTranslationEngine.ts` (CC, NRPN MSB/LSB + Data Entry y SysEx).
  - Adaptador C++ `Source/Plugin/MikroViusPluginAdapter.cpp` (`ABDMikroViusPluginEngine : IPluginEngine`, `146` parámetros automatizables, `ccToParamKey()`, `handleRawMidi()` y serialización DAW) y build DRY en `dry/CMakeLists.txt` (`abd_add_synth_plugin`).
- **Smoke test headless standalone (`Tests/MikroViusStandaloneSmoke.cpp` + `CMakeLists.txt`):** verificación C++20 y `ctest` integrada en `build.bat`.
- **Biblioteca compartida de `127` bancos SysEx (`11.469` patches) en `ABDShared/Assets/banks/mikrovius/`:**
  - Extracción, descompresión (incluyendo archivos `.zip` antiguos con compresión Shrink/Implode vía Shell), normalización a frames Virus `267B` con checksum estricto (incluyendo dumps compatibles Virus TI `523B/524B` y archivos SMF `.mid`) y deduplicación por SHA-256.
  - Incluye `Virus TI RAM Bank A–D`, `Virus A/B Init Bank A`, `Virus B/C Bank C–H`, `bcOS4`, `bcsounds` y `98` bancos signature/terceros servidos mediante `ABDShared/Assets/banks/serveSharedBanksPlugin.js`.

### Changed
- **Temas Access Virus TI Desktop y TI Polar en `ABDShared`:**
  - Actualizados [virus-snow-dark.css](../ABDShared/Assets/styles/themes/virus-snow-dark.css) (estilo **Virus TI Desktop**: faceplate *gunmetal*, módulos negro carbón, rojo carmesí `#e62429`, LCD acero-plata y remates caoba) y [virus-snow.css](../ABDShared/Assets/styles/themes/virus-snow.css) (estilo **Virus TI Polar**: blanco mate, módulos plata, acentos carbón acromáticos sin azules y LCD blanco), unificando en ambos los knobs `.abd-ms2000-knob__*` en gris oscuro `#4a515b` con marcador blanco `#ffffff`.
  - Mejorado `.abd-theme-bg` en `ABDShared/Assets/styles/components/backgrounds.css` para superponer iluminación cenital de estudio `--abd-bg-lighting` sobre `bg_tile512.webp` reutilizable por todos los sintes.
  - Centralizados los `.syx` fuera de `ABDMikroVius` hacia `ABDShared/Assets/banks/mikrovius/` (100% DRY).

## [0.1.0] - 2026-12-08

### Added
- **Núcleo C++20 `ABDShared::MikroViusSynth` (`mikrovius_synth`):** motor polifónico VA/Wavetable libre de JUCE con hasta 32 voces configurables (16 por defecto), auto-sleep en silencio y cero asignaciones dinámicas en audio.
- **Integración en `ABDMCX0X`:** registro canónico en `McxEngineRegistry` (`kMikroViusTypeIndex = 19`), lectura/escritura SysEx 267B, puente con `ABDBankManager` (`McxBankManagerBridge`) y serialización de proyecto JSON (`virusSyxHex`).
- **WebUI UnitKit (`ABDShared`):** `MikroViusEnginePanel.js`, `mikroViusParamSpecs.js`, `mikroViusSysexCodec.js` y `mikroViusSysexBankStore.js` con soporte para arrastrar/cargar `.syx` y los 12 modos/controles del Virus C.
- **Extractores offline desde ROM (`ABDMCX0X/Scripts/`):** `extract_virus_rom_banks.py` y `extract_virus_rom_assets.py`.
- **Arpegiador y efectos de Virus C:** `GrooveArpeggiator::loadVirusPattern`, `Analog Boost`, `Punch`, matriz extendida, delay modulado, reverb por sala + Shimmer y `DspVocoderBank<32>`.

### Changed
- **Arquitectura UnitKit v2 SSOT + Registro Unificado (`ABDShared` & `ABDMCX0X`)** y **Refactorización DRY en `ABDShared`** (`DspCore`, `SynthCore`, `DspEffects`, `DspMoogLadder.h` `1P–4P`).
