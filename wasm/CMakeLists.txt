cmake_minimum_required(VERSION 3.22)
project(ABDMikroVius_WASM LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

set(ABDSHARED_CODE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../../ABDShared/Code")
set(ABDSHARED_BUILD_SYNTHCORE_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_SYNTHENGINES_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_DSPCORE_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_DSPEFFECTS_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREDRIVERS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREMIDIDETECT OFF CACHE BOOL "" FORCE)
add_subdirectory("${ABDSHARED_CODE_DIR}" "${CMAKE_BINARY_DIR}/ABDShared_build")

add_executable(mikrovius_dsp ../Source/Wasm/MikroViusWasmBridge.cpp)

target_link_libraries(mikrovius_dsp PRIVATE
    ABDShared::MikroViusSynth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DspCore
    ABDShared::DspEffects
)

target_include_directories(mikrovius_dsp PRIVATE "${ABDSHARED_CODE_DIR}")
target_compile_definitions(mikrovius_dsp PRIVATE __EMSCRIPTEN__=1)
target_compile_options(mikrovius_dsp PRIVATE -ffp-contract=off)

set_target_properties(mikrovius_dsp PROPERTIES
    OUTPUT_NAME "mikrovius_dsp"
    SUFFIX ".js"
    LINK_FLAGS "-s WASM=1 -s MALLOC=emmalloc -s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=33554432 -s FILESYSTEM=0 -s EXPORTED_RUNTIME_METHODS=['ccall','cwrap','UTF8ToString','stringToUTF8','lengthBytesUTF8','HEAPF32','HEAPU8'] -s EXPORTED_FUNCTIONS=['_initEngine','_processAudio','_noteOn','_noteOff','_allNotesOff','_setSustainPedal','_setPitchBend','_setModWheel','_setTempoBPM','_loadFactoryPreset','_setParamByKey','_getParamByKey','_getStateJson','_setStateJson','_getPeakL','_getPeakR','_getActiveVoiceCount','_malloc','_free'] -O2"
)
