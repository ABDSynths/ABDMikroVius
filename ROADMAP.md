# ROADMAP — ABDMikroVius

## Fase 1 — Completada (Base multi-motor en `ABDShared` + `ABDMCX0X`)
- [x] Reinterpretación limpia en C++20 (`MikroViusSoundEngine`, `mikrovius_synth`) basada en arquitectura Virus + `InfeKt-FM1`.
- [x] Integración canónica en `ABDMCX0X` (índice `19`, serialización JSON/SysEx, `McxBankManagerBridge`).
- [x] Panel WebUI UnitKit compartido (`MikroViusEnginePanel.js`) y pruebas Vitest/CTest.

## Fase 2 — Completada (Refactor DRY y activos reales de ROM)
- [x] Refactorización hacia módulos canónicos `ABDShared::DspCore` / `SynthCore` / `DspEffects`.
- [x] Extracción offline de los 12 bancos `.syx` ROM (Virus B `4v9` y Virus C `6v6`).
- [x] Extracción a `ABDShared` de 64 wavetables (`VirusSpectralWavetables`), 4 curvas asimétricas + 12 modos (`DspVirusSaturation`) y 64 patrones de arpegio (`VirusArpPatterns` en `GrooveArpeggiator`).
- [x] Implementación de `Analog 1P–4P` en `DspMoogLadder.h`, `Punch`, `Analog Boost`, `ModDelay`, modos de sala y `DspVocoderBank<32>`.

## Fase 3 — Completada (Standalone WebUI + WASM, Contrato MIDI, Plugin Adapter DRY y Biblioteca de Bancos)
- [x] Shell WebUI Standalone completa (`start.bat` puerto `5340`): `SynthNavBar` (11 temas, Claro/Oscuro, i18n 2 niveles ES/EN), `TopLcdBar`, cajón deslizable derecho (controles básicos + expandidos), modal `Audio & MIDI Settings` y teclado colapsable.
- [x] Motor de audio real en navegador mediante WebAssembly AudioWorklet (`Source/Wasm/MikroViusWasmBridge.cpp`, `wasm/build_wasm.bat`, integrado en `build.bat`).
- [x] Capa de abstracción de contrato MIDI (`ABDShared/Contracts/access_virus_bc*.json` + `MikroViusMidiContractRouter.js` + `MidiTranslationEngine.ts`).
- [x] Adaptador de plugin/DAW DRY (`Source/Plugin/MikroViusPluginAdapter.cpp` + `dry/CMakeLists.txt` usando `abd_add_synth_plugin`) y test headless (`Tests/MikroViusStandaloneSmoke.cpp`).
- [x] Actualización visual de temas existentes hacia **Virus TI Desktop** (oscuro) y **Virus TI Polar** (claro sin azules) + fondo compartido `.abd-theme-bg` con grano e iluminación cenital + knobs `.abd-ms2000-knob__*` unificados.
- [x] Biblioteca compartida normalizada (`267B` estricto) de **`127` bancos / `11.469` patches** en `ABDShared/Assets/banks/mikrovius/` (incluyendo `Virus TI RAM Bank A–D`, `Virus A/B Init Bank A`, `Virus B/C Bank C–H` y `98` soundsets).

## Fase 4 — Siguiente (Binarios nativos VST3 / Standalone, Audición y Sidechain)
- [ ] Compilar y validar en DAW el binario nativo completo **VST3 / Standalone** desde `dry/CMakeLists.txt` (`ABDMikroVius`) y audicionar presets emblemáticos de `Virus TI RAM Bank A–D` y `Virus B/C Bank C–H`.
- [ ] Unificar la apariencia cromática de las ruedas `PITCH`/`MOD` de `@abdsynths/midi-keyb` bajo temas claros acromáticos como **Virus TI Polar**.
- [ ] Evaluar captura A/B de la reverb del DSP56362 original (segmentos `P:0x000000` / `P:0x027F80`); si aporta mejora perceptible frente a `DspFdnReverb`, extraer topología/longitudes hacia `ABDShared::DspEffects`.
- [ ] Enrutamiento de audio externo hacia la entrada moduladora del `DspVocoderBank<32>` en builds VST3 con bus sidechain.
