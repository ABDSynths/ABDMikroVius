/**
 * ABDMikroVius -- bridge/MikroViusBridgeMessages.js
 * Manejo de mensajes del host nativo, del puente WASM y aplicación de estado JSON.
 * Recibe la instancia del bridge y accede a su estado/métodos públicos.
 */
import { flattenRomplerStateJson } from '@abdsynths/shared/components/synth-engines';
import { migrateMikroViusParams } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusSysexCodec.js';

/** Aplica un JSON de estado al bridge y actualiza el preset name si viene. */
export function applyStateJson(bridge, jsonText) {
  bridge.patchRevision += 1;
  Object.assign(bridge.state, migrateMikroViusParams(flattenRomplerStateJson(jsonText, 'mikrovius_synth')));
  try
  {
    const parsed = JSON.parse(jsonText);
    if (parsed?.presetName) bridge.presetName = parsed.presetName;
  }
  catch { /* ignore */ }
  bridge._emitState();
}

/** Mensaje del host nativo (WebView/CHOC). */
export function onHostMessage(bridge, msg)
{
  const type = msg?.type || '';
  const p = msg?.payload ?? msg;
  if ((type === 'onParamChanged' || type === 'onParameterChanged') && p)
  {
    const k = p.key || p.id;
    const v = Number(p.value);
    if (k && Number.isFinite(v))
    {
      bridge._hostTouched = true;
      bridge.state[k] = v;
      bridge._emitState();
    }
  }
  else if (type === 'onStateRestored' && p)
  {
    bridge._hostTouched = true;
    bridge._applyStateJson(typeof p === 'string' ? p : JSON.stringify(p));
    // The payload can be an older host chunk. The engine decides the values.
    void bridge._refreshStateFromHost();
  }
  else if (type === 'onTelemetry' && p)
  {
    bridge.telemetryListeners.forEach((cb) => cb(p));
  }
  else if (type === 'onMidiIn' && p)
  {
    // The native host has the MIDI port. It sends each controller message
    // here so MIDI Learn works inside the plugin too.
    bridge._emitMidiBytes('', p.data);
  }
}

/** Mensaje del puente WASM (AudioWorklet). */
export function onWasmMessage(bridge, m)
{
  if (!m) return;
  if (m.type === 'WASM_READY')
  {
    bridge.ready = true;
    bridge._setStatus('ready', `${m.sampleRate || 48000} Hz`);
    if (bridge._pendingStateJson)
    {
      bridge._postWasm({ type: 'SET_STATE_JSON', stateJson: bridge._pendingStateJson });
      bridge._pendingStateJson = null;
      bridge._pendingPresetIndex = null;
      bridge._dirtyBeforeReady = false;
    }
    else if (bridge._pendingPresetIndex !== null)
    {
      bridge._postWasm({ type: 'LOAD_PRESET', index: bridge._pendingPresetIndex });
      bridge._pendingPresetIndex = null;
      bridge._dirtyBeforeReady = false;
    }
    else if (bridge._dirtyBeforeReady)
    {
      for (const [k, v] of Object.entries(bridge.state))
      {
        if (Number.isFinite(Number(v))) bridge._postWasm({ type: 'SET_PARAM', key: k, value: Number(v) });
      }
      bridge._dirtyBeforeReady = false;
    }
  }
  else if (m.type === 'WASM_ERROR') bridge._setStatus('error', m.message || 'WASM error');
  else if (m.type === 'STATE_JSON' && m.stateJson)
  {
    if (!bridge._pendingStateJson && bridge._pendingPresetIndex === null && !bridge._dirtyBeforeReady) bridge._applyStateJson(m.stateJson);
  }
}
