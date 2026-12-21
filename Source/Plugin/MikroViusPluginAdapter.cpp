#include "MikroViusPluginAdapter.h"

// Implementaciones divididas en módulos de responsabilidad única:
//   MikroViusAdapterLifecycle.cpp  (constructor, prepare, reset, getters de motor)
//   MikroViusAdapterPresets.cpp    (presets, parámetros indexados, estado JSON)
//   MikroViusAdapterMidiRender.cpp (MIDI, renderBlock, puntos de registro del plugin)
// Este archivo se mantiene vacío de definiciones para evitar símbolos duplicados.
// Límite < 300 líneas por archivo .cpp.
