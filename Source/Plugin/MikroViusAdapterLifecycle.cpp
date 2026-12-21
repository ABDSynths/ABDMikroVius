#include "MikroViusPluginAdapter.h"

#ifdef ABDMikroVius_HAS_WORKSPACE_SEEDER
#include "PluginWrapper/BanksWorkspaceSeeder.h"
#endif

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <string>
#include <string_view>

namespace abd::mikrovius::plugin {

// ---------------------------------------------------------------------------
// Constructor
// ---------------------------------------------------------------------------
ABDMikroViusPluginEngine::ABDMikroViusPluginEngine()
{
    // Registrar grupos de parámetros (10 grupos)
    groups_.addGroup({ 1, "Oscillators", 0 });
    groups_.addGroup({ 2, "Mixer", 0 });
    groups_.addGroup({ 3, "Filter & Saturation", 0 });
    groups_.addGroup({ 4, "Envelopes", 0 });
    groups_.addGroup({ 5, "LFOs", 0 });
    groups_.addGroup({ 6, "Voice & Unison", 0 });
    groups_.addGroup({ 7, "Master Output", 0 });
    groups_.addGroup({ 8, "Effects", 0 });
    groups_.addGroup({ 9, "EQ", 0 });
    groups_.addGroup({ 10, "Arpeggiator", 0 });

    for (std::size_t i = 0; i < kSpecs.size(); ++i)
    {
        const auto& s = kSpecs[i];
        descriptors_[i] = { s.id, s.key, s.name, s.module, s.minVal, s.maxVal, s.defVal, s.flags };
        paramStore_.registerSlot(abd::synth::FlatParamSlotMeta {
            s.key, s.minVal, s.maxVal, s.defVal, (s.flags & (kParamStepped | kParamBoolean)) != 0u
        });
        groups_.assignParam(s.id, s.groupId);
    }
    syncStoreFromEngine();
    engine_.prepare(48000.0, 512);
#ifdef ABDMikroVius_HAS_WORKSPACE_SEEDER
    if (abd::plugin::isSuiteWorkspaceConfigured())
        (void)abd::plugin::ensureModelWorkspace("ABDMikroVius", {});
#endif
    writeDryDiagLog("init", "ABDMikroViusPluginEngine creado, " + std::to_string(kSpecs.size()) + " parámetros, 10 grupos");
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
void ABDMikroViusPluginEngine::prepare(double sampleRate, int maxBlockSize) noexcept
{
    sampleRate_ = sampleRate > 1000.0 ? sampleRate : 48000.0;
    engine_.prepare(sampleRate_, maxBlockSize);
}

void ABDMikroViusPluginEngine::reset() noexcept { engine_.reset(); }

const char* ABDMikroViusPluginEngine::getEngineTypeId() const noexcept
{
    return engine_.getEngineTypeId();
}
const char* ABDMikroViusPluginEngine::getEngineDisplayName() const noexcept
{
    return engine_.getEngineDisplayName();
}

const abd::engines::EngineControlInputDescriptor*
ABDMikroViusPluginEngine::getControlInputDescriptors(std::size_t& outCount) const noexcept
{
    return engine_.getControlInputDescriptors(outCount);
}
void ABDMikroViusPluginEngine::setControlInputs(const float* v, std::size_t n) noexcept
{
    engine_.setControlInputs(v, n);
}
void ABDMikroViusPluginEngine::clearControlInputs() noexcept { engine_.clearControlInputs(); }
void ABDMikroViusPluginEngine::setTransportContext(const abd::engines::EngineTransportContext& ctx) noexcept
{
    engine_.setTransportContext(ctx);
}

} // namespace abd::mikrovius::plugin
