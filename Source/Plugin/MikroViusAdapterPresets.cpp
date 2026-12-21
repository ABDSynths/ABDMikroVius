#include "MikroViusPluginAdapter.h"

#include <cmath>
#include <cstdint>
#include <string>
#include <string_view>

namespace abd::mikrovius::plugin {

// ---------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------
int ABDMikroViusPluginEngine::getFactoryPresetCount() const noexcept
{
    return engine_.getFactoryPresetCount();
}
const char* ABDMikroViusPluginEngine::getFactoryPresetName(int i) const noexcept
{
    return engine_.getFactoryPresetName(i);
}
int ABDMikroViusPluginEngine::getFactoryPresetCategory(int i) const noexcept
{
    return engine_.getFactoryPresetCategory(i);
}
bool ABDMikroViusPluginEngine::loadFactoryPreset(int index) noexcept
{
    const bool ok = engine_.loadFactoryPreset(index);
    if (ok) syncStoreFromEngine();
    return ok;
}
const char* ABDMikroViusPluginEngine::getCurrentPresetName() const noexcept
{
    return engine_.getCurrentPresetName();
}

// ---------------------------------------------------------------------------
// Parámetros indexados (O(1), RT-safe)
// ---------------------------------------------------------------------------
bool ABDMikroViusPluginEngine::setParamByKey(std::string_view key, float value) noexcept
{
    if (!std::isfinite(value)) return false;
    const bool ok = engine_.setParamByKey(key, value);
    for (std::size_t i = 0; i < kSpecs.size(); ++i)
    {
        if (key == kSpecs[i].key)
        {
            paramStore_.setSlot(i, value);
            break;
        }
    }
    return ok;
}

bool ABDMikroViusPluginEngine::getParamByKey(std::string_view key, float& outValue) const noexcept
{
    return engine_.getParamByKey(key, outValue);
}

std::size_t ABDMikroViusPluginEngine::getParamCount() const noexcept
{
    return descriptors_.size();
}

const abd::plugin::ParamDescriptor*
ABDMikroViusPluginEngine::getParamDescriptors() const noexcept
{
    return descriptors_.data();
}

float ABDMikroViusPluginEngine::getParamByIndex(std::uint32_t index) const noexcept
{
    if (index >= descriptors_.size()) return 0.0f;
    return paramStore_.getSlot(index);
}

void ABDMikroViusPluginEngine::setParamByIndex(std::uint32_t index, float plainValue) noexcept
{
    if (index >= descriptors_.size() || !std::isfinite(plainValue)) return;
    const auto& d = descriptors_[index];
    float clamped = std::clamp(plainValue, d.minValue, d.maxValue);
    if ((d.flags & (kParamStepped | kParamBoolean)) != 0u)
        clamped = std::clamp(std::round(clamped), d.minValue, d.maxValue);
    paramStore_.setSlot(index, clamped);
    (void)engine_.setParamByKey(d.key, clamped);
}

// ---------------------------------------------------------------------------
// Estado JSON
// ---------------------------------------------------------------------------
std::string ABDMikroViusPluginEngine::serializeStateJson() const
{
    return engine_.serializeStateJson();
}

bool ABDMikroViusPluginEngine::deserializeStateJson(std::string_view jsonText)
{
    const bool ok = engine_.deserializeStateJson(jsonText);
    if (ok) syncStoreFromEngine();
    return ok;
}

void ABDMikroViusPluginEngine::syncStoreFromEngine() noexcept
{
    for (std::size_t i = 0; i < kSpecs.size(); ++i)
    {
        float v = kSpecs[i].defVal;
        (void)engine_.getParamByKey(kSpecs[i].key, v);
        paramStore_.setSlot(i, v);
    }
}

} // namespace abd::mikrovius::plugin
