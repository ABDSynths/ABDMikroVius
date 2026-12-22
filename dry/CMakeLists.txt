cmake_minimum_required(VERSION 3.22)

if(APPLE AND NOT DEFINED CMAKE_OSX_ARCHITECTURES)
    set(CMAKE_OSX_ARCHITECTURES "x86_64;arm64" CACHE STRING "Build Universal Binary for macOS" FORCE)
endif()

project(ABDMikroVius VERSION 0.2.0 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(MSVC)
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
endif()

set(ABDSHARED_BUILD_HARDWAREDRIVERS OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_BANKMANAGER OFF CACHE BOOL "" FORCE)
set(ABDSHARED_BUILD_PLUGINWRAPPER ON CACHE BOOL "" FORCE)

add_subdirectory("${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/Code" "${CMAKE_BINARY_DIR}/ABDShared_build")

set(MVIU_ROOT "${CMAKE_CURRENT_LIST_DIR}/..")

add_library(abdmikrovius_engine STATIC
    "${MVIU_ROOT}/Source/Plugin/MikroViusPluginAdapter.cpp"
    "${MVIU_ROOT}/Source/Plugin/MikroViusAdapterLifecycle.cpp"
    "${MVIU_ROOT}/Source/Plugin/MikroViusAdapterPresets.cpp"
    "${MVIU_ROOT}/Source/Plugin/MikroViusAdapterMidiRender.cpp"
    "${MVIU_ROOT}/Source/Plugin/MikroViusPluginRpc.cpp"
)
target_include_directories(abdmikrovius_engine PUBLIC
    "${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/Code"
    "${CMAKE_CURRENT_LIST_DIR}/../../ABDShared/SDKs/choc"
)
target_compile_definitions(abdmikrovius_engine PRIVATE ABDMikroVius_HAS_WORKSPACE_SEEDER=1)
if(MSVC)
    target_compile_options(abdmikrovius_engine PRIVATE /W4 /wd4324 /permissive- /Zc:__cplusplus /Zc:inline)
else()
    target_compile_options(abdmikrovius_engine PRIVATE -Wall -Wextra -Wpedantic)
endif()
target_link_libraries(abdmikrovius_engine PUBLIC
    ABDShared::MikroViusSynth
    ABDShared::SynthEngines
    ABDShared::SynthCore
    ABDShared::PluginWrapper
)

abd_add_synth_plugin(
    TARGET ABDMikroVius
    OUTPUT_NAME "ABDMikroVius"
    ENGINE_LIB abdmikrovius_engine
    WEBUI_DIST_DIR "${MVIU_ROOT}/WebUI/dist"
    WEBUI_SOURCE_DIR "${MVIU_ROOT}/WebUI"
    BUNDLE_IDENTIFIER "com.abdsynths.abdmikrovius"
    BUNDLE_VERSION "0.2.0"
    VST3_TUID "414244534D494B520000000000000002"
    AU_MANUFACTURER_NAME "ABD Synths"
    AU_MANUFACTURER_CODE "ABDS"
    AU_SUBTYPE_CODE "MVIU"
)

set(MVIU_ROM_BANK_SIDECAR "${MVIU_ROOT}/Roland_D50.abdbank")
if(NOT EXISTS "${MVIU_ROM_BANK_SIDECAR}")
    set(MVIU_ROM_BANK_SIDECAR "${MVIU_ROOT}/Tests/fixtures/Roland_D50.abdbank")
endif()
if(EXISTS "${MVIU_ROM_BANK_SIDECAR}")
    foreach(_tgt IN ITEMS ABDMikroVius_Standalone ABDMikroVius_VST3 ABDMikroVius_CLAP)
        if(TARGET ${_tgt})
            add_custom_command(TARGET ${_tgt} POST_BUILD
                COMMAND ${CMAKE_COMMAND} -E make_directory "$<TARGET_FILE_DIR:${_tgt}>/FactoryBanks/ABDMikroVius"
                COMMAND ${CMAKE_COMMAND} -E copy_if_different "${MVIU_ROM_BANK_SIDECAR}" "$<TARGET_FILE_DIR:${_tgt}>/FactoryBanks/ABDMikroVius/Roland_D50.abdbank"
                COMMENT "Staging Roland_D50.abdbank sidecar seed next to ${_tgt}"
            )
        endif()
    endforeach()
endif()

if(WIN32 AND TARGET ABDMikroVius_Standalone AND EXISTS "${MVIU_ROOT}/Assets/icons/abdmikrovius.rc")
    target_sources(ABDMikroVius_Standalone PRIVATE "${MVIU_ROOT}/Assets/icons/abdmikrovius.rc")
endif()
