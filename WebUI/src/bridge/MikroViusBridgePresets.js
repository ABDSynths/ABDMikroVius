/**
 * ABDMikroVius -- bridge/MikroViusBridgePresets.js
 * Presets, instantáneas de estado y lectura de estado desde el host.
 */
import { MIKROVIUS_MANIFEST } from '@abdsynths/shared/components/synth-engines';
import { migrateMikroViusParams } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusSysexCodec.js';

export function applyPresetSnapshot(bridge, params = {}, name = '')
{
  // Restores a preset saved as key -> value; old files still use retired keys.
  for (const [key, value] of Object.entries(migrateMikroViusParams(params))) bridge.setParam(key, Number(value));
  if (name) bridge.setPresetName(name);
  return true;
}

export function getPresetName(bridge)
{
  return bridge.presetName;
}

export function setPresetName(bridge, name)
{
  bridge.presetName = name || 'User Patch';
  bridge._emitState();
}

export function listFactoryPresets(bridge)
{
  return MIKROVIUS_MANIFEST.factoryPresets;
}

export async function refreshStateFromHost(bridge)
{
  // Reads the patch from the engine and puts it in the controls. The native
  // host answers every patch load with this same JSON.
  try
  {
    const raw = await bridge.nativeClient?.call?.('getStateJson', {});
    if (!raw || bridge.destroyed) return null;
    bridge._applyStateJson(typeof raw === 'string' ? raw : JSON.stringify(raw));
    return raw;
  }
  catch { return null; }
}

export function loadFactoryPreset(bridge, index)
{
  if (index < 0 || index >= MIKROVIUS_MANIFEST.factoryPresets.length) return false;
  bridge.presetName = MIKROVIUS_MANIFEST.factoryPresets[index];
  if (bridge.nativeClient)
  {
    // The engine answers with the whole patch. Apply it, or the controls keep
    // the old values: a key_mode 3 or sat_type 12 patch showed Poly or Off.
    void Promise.resolve(bridge.nativeClient.call('loadFactoryPreset', { index }))
      .then((raw) => (raw
        ? bridge._applyStateJson(typeof raw === 'string' ? raw : JSON.stringify(raw))
        : bridge._refreshStateFromHost()))
      .catch(() => {});
  }
  else
  {
    if (!bridge.ready) { bridge._pendingPresetIndex = index; bridge._pendingStateJson = null; }
    bridge._postWasm({ type: 'LOAD_PRESET', index });
  }
  bridge._emitState();
  return true;
}

export function setEngineStateJson(bridge, stateJson)
{
  bridge._applyStateJson(stateJson);
  if (bridge.nativeClient)
  {
    // Apply what the engine really holds: it trims the name to 10 bytes and
    // keeps the alias bytes, and the controls must show that, not our copy.
    // Always read back: if the engine refused the patch, the controls must
    // show the patch that is really loaded, not the one we just sent.
    void Promise.resolve(bridge.nativeClient.call('setStateJson', { stateJson }))
      .then(() => bridge._refreshStateFromHost())
      .catch(() => {});
  }
  else
  {
    if (!bridge.ready) { bridge._pendingStateJson = stateJson; bridge._pendingPresetIndex = null; }
    bridge._postWasm({ type: 'SET_STATE_JSON', stateJson });
  }
}

export function savePreset(bridge, name)
{
  bridge.setPresetName(name);
}
