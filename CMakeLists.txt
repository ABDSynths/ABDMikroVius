cmake_minimum_required(VERSION 3.22)
project(ABDMikroVius LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

enable_testing()

set(ABDSHARED_CODE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../ABDShared/Code")
set(ABDSHARED_BUILD_SYNTHCORE_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_SYNTHENGINES_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_DSPCORE_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_DSPEFFECTS_TESTS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREDRIVERS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_HARDWAREMIDIDETECT OFF CACHE BOOL "" FORCE)
add_subdirectory("${ABDSHARED_CODE_DIR}" "${CMAKE_BINARY_DIR}/ABDShared_build")

add_executable(MikroViusStandaloneSmoke
    Tests/MikroViusStandaloneSmoke.cpp
    Source/Plugin/MikroViusPluginAdapter.cpp
    Source/Plugin/MikroViusAdapterLifecycle.cpp
    Source/Plugin/MikroViusAdapterPresets.cpp
    Source/Plugin/MikroViusAdapterMidiRender.cpp
    Source/Plugin/MikroViusPluginRpc.cpp
)
target_link_libraries(MikroViusStandaloneSmoke PRIVATE
    ABDShared::MikroViusSynth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DspCore
    ABDShared::DspEffects
    ABDShared::Testing
)
target_include_directories(MikroViusStandaloneSmoke PRIVATE
    "${ABDSHARED_CODE_DIR}"
    "${ABDSHARED_CODE_DIR}/../SDKs/choc"
)
if(MSVC)
    target_compile_options(MikroViusStandaloneSmoke PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(MikroViusStandaloneSmoke PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME MikroViusStandaloneSmoke COMMAND MikroViusStandaloneSmoke)

add_executable(MikroViusPhaserTest
    Tests/MikroViusPhaserTest.cpp
)
target_link_libraries(MikroViusPhaserTest PRIVATE
    ABDShared::MikroViusSynth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DspCore
    ABDShared::DspEffects
    ABDShared::Testing
)
target_include_directories(MikroViusPhaserTest PRIVATE "${ABDSHARED_CODE_DIR}")
if(MSVC)
    target_compile_options(MikroViusPhaserTest PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(MikroViusPhaserTest PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME MikroViusPhaserTest COMMAND MikroViusPhaserTest)

add_executable(MikroViusTuningTest
    Tests/MikroViusTuningTest.cpp
)
target_link_libraries(MikroViusTuningTest PRIVATE
    ABDShared::MikroViusSynth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DspCore
    ABDShared::DspEffects
    ABDShared::Testing
)
target_include_directories(MikroViusTuningTest PRIVATE "${ABDSHARED_CODE_DIR}")
if(MSVC)
    target_compile_options(MikroViusTuningTest PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(MikroViusTuningTest PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME MikroViusTuningTest COMMAND MikroViusTuningTest)

add_executable(MikroViusEqTest
    Tests/MikroViusEqTest.cpp
)
target_link_libraries(MikroViusEqTest PRIVATE
    ABDShared::MikroViusSynth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DspCore
    ABDShared::DspEffects
    ABDShared::Testing
)
target_include_directories(MikroViusEqTest PRIVATE "${ABDSHARED_CODE_DIR}")
if(MSVC)
    target_compile_options(MikroViusEqTest PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(MikroViusEqTest PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME MikroViusEqTest COMMAND MikroViusEqTest)

add_executable(MikroViusLfoPhaseTest
    Tests/MikroViusLfoPhaseTest.cpp
)
target_link_libraries(MikroViusLfoPhaseTest PRIVATE
    ABDShared::MikroViusSynth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DspCore
    ABDShared::DspEffects
    ABDShared::Testing
)
target_include_directories(MikroViusLfoPhaseTest PRIVATE "${ABDSHARED_CODE_DIR}")
if(MSVC)
    target_compile_options(MikroViusLfoPhaseTest PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(MikroViusLfoPhaseTest PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME MikroViusLfoPhaseTest COMMAND MikroViusLfoPhaseTest)

add_executable(MikroViusAliasEngineTest
    Tests/MikroViusAliasEngineTest.cpp
)
target_link_libraries(MikroViusAliasEngineTest PRIVATE
    ABDShared::MikroViusSynth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DspCore
    ABDShared::DspEffects
    ABDShared::Testing
)
target_include_directories(MikroViusAliasEngineTest PRIVATE "${ABDSHARED_CODE_DIR}")
if(MSVC)
    target_compile_options(MikroViusAliasEngineTest PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(MikroViusAliasEngineTest PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME MikroViusAliasEngineTest COMMAND MikroViusAliasEngineTest)

find_program(ABD_NODE_EXECUTABLE NAMES node)
add_executable(BridgeEmitScriptTest
    Tests/BridgeEmitScriptTest.cpp
)
target_compile_definitions(BridgeEmitScriptTest PRIVATE
    BRIDGE_EMIT_NODE_SCRIPT="${CMAKE_CURRENT_SOURCE_DIR}/Tests/bridgeEmitScriptNodeCheck.mjs"
)
if(ABD_NODE_EXECUTABLE)
    target_compile_definitions(BridgeEmitScriptTest PRIVATE BRIDGE_EMIT_NODE="${ABD_NODE_EXECUTABLE}")
else()
    # The test fails at run time without Node, because a SKIP would hide the JS
    # parser check. Say it at configure time too.
    message(WARNING
        "Node no encontrado: BridgeEmitScriptTest fallara porque no puede comprobar "
        "el parser JS. Instala Node o pasa -DABD_NODE_EXECUTABLE=<ruta a node>.")
endif()
target_include_directories(BridgeEmitScriptTest PRIVATE "${ABDSHARED_CODE_DIR}")
if(MSVC)
    target_compile_options(BridgeEmitScriptTest PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(BridgeEmitScriptTest PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME BridgeEmitScriptTest COMMAND BridgeEmitScriptTest
    WORKING_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}")

add_executable(MikroViusMpeTest
    Tests/MikroViusMpeTest.cpp
)
target_link_libraries(MikroViusMpeTest PRIVATE
    ABDShared::MikroViusSynth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DspCore
    ABDShared::DspEffects
    ABDShared::Testing
)
target_include_directories(MikroViusMpeTest PRIVATE "${ABDSHARED_CODE_DIR}")
if(MSVC)
    target_compile_options(MikroViusMpeTest PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(MikroViusMpeTest PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME MikroViusMpeTest COMMAND MikroViusMpeTest)

add_executable(MikroViusAudioRenderTest
    Tests/MikroViusAudioRenderTest.cpp
)
target_link_libraries(MikroViusAudioRenderTest PRIVATE
    ABDShared::MikroViusSynth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::DspCore
    ABDShared::DspEffects
    ABDShared::Testing
)
target_include_directories(MikroViusAudioRenderTest PRIVATE "${ABDSHARED_CODE_DIR}")
if(MSVC)
    target_compile_options(MikroViusAudioRenderTest PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(MikroViusAudioRenderTest PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_test(NAME MikroViusAudioRenderTest COMMAND MikroViusAudioRenderTest)
