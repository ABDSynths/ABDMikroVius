@echo off
call "C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul 2>&1
cd /d D:\desarrollos\ABDSynths\ABDMikroVius\build_headless
cmake --build . --config Release 2>&1 | tail -20
