cmake_minimum_required(VERSION 3.22)
project(ABDMikroVius VERSION 0.2.0 LANGUAGES C CXX)

if(MSVC)
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
endif()

if(DEFINED ENV{ABDSHARED_CODE_DIR} AND NOT DEFINED ABDSHARED_CODE_DIR)
    set(ABDSHARED_CODE_DIR "$ENV{ABDSHARED_CODE_DIR}")
endif()
if(NOT DEFINED ABDSHARED_CODE_DIR)
    set(ABDSHARED_CODE_DIR "${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/Code")
endif()
set(ABDSHARED_CODE_DIR "${ABDSHARED_CODE_DIR}" CACHE PATH "Path to ABDShared Code directory")

include("${ABDSHARED_CODE_DIR}/PluginWrapper/PluginWrapper.cmake")
abd_init_dry_project()
add_subdirectory("${ABDSHARED_CODE_DIR}" "${CMAKE_BINARY_DIR}/ABDShared_build")
include("${ABDSHARED_CODE_DIR}/PluginWrapper/SynthFactory.cmake")

set(MVIU_ROOT "${CMAKE_CURRENT_LIST_DIR}/..")

abd_declare_synth_engine(
    TARGET abdmikrovius_engine
    ROOT_DIR "${MVIU_ROOT}"
    SOURCES
        "${MVIU_ROOT}/Source/Plugin/MikroViusPluginAdapter.cpp"
        "${MVIU_ROOT}/Source/Plugin/MikroViusAdapterLifecycle.cpp"
        "${MVIU_ROOT}/Source/Plugin/MikroViusAdapterPresets.cpp"
        "${MVIU_ROOT}/Source/Plugin/MikroViusAdapterMidiRender.cpp"
        "${MVIU_ROOT}/Source/Plugin/MikroViusPluginRpc.cpp"
    COMPILE_DEFS ABDMikroVius_HAS_WORKSPACE_SEEDER=1
    LINK_LIBS ABDShared::MikroViusSynth ABDShared::SynthEngines ABDShared::SynthCore ABDShared::PluginWrapper
)

abd_declare_synth_plugin_from_manifest(
    TARGET ABDMikroVius
    ROOT_DIR "${MVIU_ROOT}"
    ENGINE_LIB abdmikrovius_engine
    VERSION "0.2.0"
)

enable_testing()
add_executable(ABDMikroVius_DrySmoke "${MVIU_ROOT}/Tests/ABDMikroVius_DrySmoke.cpp")
target_link_libraries(ABDMikroVius_DrySmoke PRIVATE abdmikrovius_engine)
target_include_directories(ABDMikroVius_DrySmoke PRIVATE
    "${MVIU_ROOT}"
    "${ABDSHARED_CODE_DIR}"
    "${ABDSHARED_CODE_DIR}/../SDKs/choc")
add_test(NAME ABDMikroVius_DrySmoke COMMAND ABDMikroVius_DrySmoke)
abd_add_synth_tier1_gate(
    TARGET ABDMikroVius_Tier1Gate
    PLUGIN_TARGET ABDMikroVius
    ENGINE_LIB abdmikrovius_engine
    GOLDEN_FILE "${MVIU_ROOT}/Tests/fixtures/golden_audio.json"
)
