@echo off
setlocal enabledelayedexpansion

echo =======================================================
echo        ABDMikroVius - Standalone Build Pipeline
echo =======================================================

where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    if exist "%LOCALAPPDATA%\nvm\v24.21.0\node.exe" (
        set "PATH=%LOCALAPPDATA%\nvm\v24.21.0;%PATH%"
    ) else if exist "C:\Program Files\nodejs\node.exe" (
        set "PATH=C:\Program Files\nodejs;%PATH%"
    )
)

REM [1/4] Configure & build C++20 Headless Smoke Test
echo [1/4] Configuring ^& building C++20 Headless Smoke Test...
cmake -B build_headless -S .
if !ERRORLEVEL! neq 0 goto error_exit
cmake --build build_headless --config Release
if !ERRORLEVEL! neq 0 goto error_exit

REM [2/4] Run CTest Headless Smoke Suite
echo [2/4] Running CTest suite...
ctest --test-dir build_headless -C Release --output-on-failure
if !ERRORLEVEL! neq 0 goto error_exit

REM [3/4] Build offline WebUI bundle (WebUI\dist)
if defined SKIP_WEBUI (
    echo [3/4] WebUI build skipped ^(SKIP_WEBUI=1^).
) else (
    if not exist "node_modules\.bin\vite.cmd" (
        echo [ERROR] node_modules\.bin\vite.cmd not found. Run 'pnpm install' in D:\desarrollos\ABDSynths.
        goto error_exit
    )
    echo [3/4] Building WebUI bundle ^(WebUI\dist^)...
    call "node_modules\.bin\vite.cmd" build
    if !ERRORLEVEL! neq 0 goto error_exit
    if exist "..\ABDShared\Scripts\webui\build_webui.mjs" (
        node "..\ABDShared\Scripts\webui\build_webui.mjs" --dist "WebUI\dist"
        if !ERRORLEVEL! neq 0 goto error_exit
    )
)

REM [4/4] Compile WebAssembly DSP module and deploy to WebUI
if defined SKIP_WASM (
    echo [4/4] WASM skipped ^(SKIP_WASM=1^).
) else if exist "wasm\build_wasm.bat" (
    echo [4/4] Compiling WebAssembly ^(WASM^) and deploying to WebUI...
    pushd wasm
    call build_wasm.bat
    set WASM_ERR=!ERRORLEVEL!
    popd
    if !WASM_ERR! neq 0 goto error_exit
) else (
    echo [4/4] wasm\build_wasm.bat not found.
    goto error_exit
)

echo [5/5] Building native PluginWrapper targets ^(CLAP / VST3 / VST2 / Standalone^)...
taskkill /F /IM ABDMikroVius.exe >nul 2>nul
cmake -S dry -B build_dry -G "Visual Studio 18 2026" -A x64
if !ERRORLEVEL! neq 0 goto error_exit
cmake --build build_dry --config Release --target ABDMikroVius_CLAP ABDMikroVius_VST3 ABDMikroVius_VST2 ABDMikroVius_Standalone --parallel
if !ERRORLEVEL! neq 0 goto error_exit
if exist "..\ABDShared\Scripts\webui\verify_embedded_bundle.mjs" if exist "build_dry\Release\ABDMikroVius.exe" (
    node "..\ABDShared\Scripts\webui\verify_embedded_bundle.mjs" --binary "build_dry\Release\ABDMikroVius.exe" --require index.html --require assets/
    if !ERRORLEVEL! neq 0 goto error_exit
)

echo =======================================================
echo  [OK] ABDMikroVius Build ^& WASM Deploy Succeeded!
echo =======================================================
if /I "%1"=="nopause" exit /b 0
if /I "%2"=="nopause" exit /b 0
pause
exit /b 0

:error_exit
echo [ERROR] ABDMikroVius build pipeline failed.
if /I "%1"=="nopause" exit /b 1
if /I "%2"=="nopause" exit /b 1
pause
exit /b 1
