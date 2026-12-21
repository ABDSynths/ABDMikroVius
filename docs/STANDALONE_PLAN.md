# Arquitectura y Guía de Build Standalone / Plugin — ABDMikroVius

`ABDShared::MikroViusSynth` y `MikroViusEnginePanel.js` alimentan tanto al host **Standalone Web + AudioWorklet WASM** como al adaptador **Plugin DAW DRY (`IPluginEngine` / `abd_add_synth_plugin`)** sin duplicar código DSP ni interfaz WebUI.

## 1. Estructura real de `ABDMikroVius`

```text
ABDMikroVius/
├── CMakeLists.txt                   # Compila MikroViusStandaloneSmoke contra ABDShared::MikroViusSynth
├── dry/
│   └── CMakeLists.txt               # Target DRY VST3/Standalone vía ABDShared::PluginWrapper (abd_add_synth_plugin)
├── Source/
│   ├── Plugin/
│   │   └── MikroViusPluginAdapter.cpp # ABDMikroViusPluginEngine : IPluginEngine (146 params, MIDI, JSON)
│   └── Wasm/
│       └── MikroViusWasmBridge.cpp    # Exports Emscripten C para AudioWorklet (initEngine, processAudio...)
├── Tests/
│   └── MikroViusStandaloneSmoke.cpp   # Test C++20 headless (ctest)
├── wasm/
│   ├── CMakeLists.txt               # Compila mikrovius_dsp.{js,wasm}
│   └── build_wasm.bat               # Compila y despliega WASM a WebUI\src\wasm\ y WebUI\dist\wasm\
├── WebUI/
│   ├── index.html                   # <body class="chassis abd-theme-bg">
│   ├── vite.config.js               # Sirve/copia /assets, /wasm y bancos compartidos (serveSharedBanksPlugin.js)
│   └── src/
│       ├── main.js                  # Shell standalone 100vh + 11 temas + i18n 2 niveles + auto-unlock audio
│       ├── main.test.js             # Test de integración Vitest
│       ├── bridge/
│       │   ├── MikroViusWasmBridge.js        # Cliente AudioWorklet + estado WASM/audio
│       │   └── MikroViusMidiContractRouter.js # Abstracción MIDI CC/NRPN/SysEx (access_virus_bc_parameter_spec.json)
│       ├── i18n/                    # Locales EN/ES + wrapper de @abdsynths/shared/i18n
│       ├── styles/
│       │   └── mikrovius-standalone.css # Layout 100vh, teclado colapsable 38px (0 #hex/rgb)
│       ├── ui/
│       │   ├── blockDrawer.js       # Cajón derecho con controles básicos + extendidos
│       │   ├── keyboardMount.js     # @abdsynths/midi-keyb + ruedas PITCH/MOD + collapse
│       │   ├── navBarConfig.js      # Menús File/Edit/View/Help + HUD WASM/VOCES/MIDI/Tema/Idioma
│       │   └── topLcdBar.js         # Top LCD Bar + botones rápidos (Init, Rnd, Cmp, Mod, Fx, SysEx, Panic)
│       └── wasm/
│           ├── mikroViusWorklet.js  # AudioWorkletProcessor
│           └── mikrovius_dsp.{js,wasm}
├── start.bat                        # Levanta servidor dev Vite en http://localhost:5340
├── build.bat                        # Pipeline completo [1/4..4/4] (CMake + CTest + Vite dist + WASM deploy)
└── docs/                            # Documentación técnica del repositorio
```

## 2. Pipeline de compilación y desarrollo

### Modo WebUI + WASM Standalone
- **Desarrollo en vivo (`http://localhost:5340`):** ejecutar `start.bat` (o `start.bat nobrowser`). Verifica y libera el puerto `5340`, avisa si falta `mikrovius_dsp.wasm` y arranca Vite sirviendo `/banks/mikrovius/` directamente desde `ABDShared/Assets/banks/mikrovius/` vía `serveSharedBanksPlugin.js`.
- **Build completo (`build.bat nopause`):**
  1. `[1/4]` Configura y compila `build_headless` (`CMakeLists.txt`).
  2. `[2/4]` Ejecuta `ctest --test-dir build_headless -C Release --output-on-failure` (`MikroViusStandaloneSmoke`).
  3. `[3/4]` Compila el bundle offline `WebUI\dist` (`vite build`, copiando assets y bancos compartidos).
  4. `[4/4]` Ejecuta `wasm\build_wasm.bat` y despliega `mikrovius_dsp.{js,wasm}` tanto en `WebUI\src\wasm\` como en `WebUI\dist\wasm\`.

## 3. Contrato DRY para Plugin DAW (`dry/CMakeLists.txt`)

1. **DSP y parámetros DAW:** `ABDMikroViusPluginEngine` (`Source/Plugin/MikroViusPluginAdapter.cpp`) envuelve `abd::engines::MikroViusSoundEngine`, expone `146` descriptores `ParamDescriptor` automatizables (OSC, Mix, VCF, Env, LFO, Voice, Master, FX, EQ, ARP) e implementa `getStateInformation` / `setStateInformation` delegando en `serializeStateJson()` / `deserializeStateJson()`.
2. **Empaquetado:** `dry/CMakeLists.txt` enlaza `ABDShared::MikroViusSynth`, `ABDShared::SynthEngines`, `ABDShared::SynthCore` y `ABDShared::PluginWrapper`, invocando `abd_add_synth_plugin(TARGET ABDMikroVius ... WEBUI_DIST_DIR "${MVIU_ROOT}/WebUI/dist")` (`MVIU`).
3. **Vocoder Sidechain (pendiente Fase 4):** en builds VST3 con bus auxiliar estéreo de entrada, enrutar las muestras de entrada externa hacia la rama moduladora de `DspVocoderBank<32>`.
