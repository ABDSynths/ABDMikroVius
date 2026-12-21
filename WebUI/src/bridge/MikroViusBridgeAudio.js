/**
 * ABDMikroVius -- bridge/MikroViusBridgeAudio.js
 * Audio, dispositivos y ajustes de muestra/búfer del bridge.
 */
export function initAudio(bridge)
{
  if (bridge.isNative) { bridge.ready = true; bridge._setStatus('ready', 'Native'); return true; }
  if (!bridge.wasmBridge) return false;
  bridge._setStatus('loading', 'WASM...');
  const ok = bridge.wasmBridge.initAudio();
  if (!ok) bridge._setStatus('error', 'WASM init failed');
  return ok;
}

export function getAudioMidiDevices(bridge)
{
  if (bridge.win?.__ABD_BRIDGE__?.getAudioMidiDevices) return bridge.win.__ABD_BRIDGE__.getAudioMidiDevices();
  if (bridge.webMidi && !bridge.webMidi.initialized) void bridge.webMidi.init();
  const midiInputPorts = (bridge.webMidi?.getInputs() || []).map((p, idx) => ({ index: idx, name: p.name }));
  return {
    isStandalone: true,
    audioDevices: [{ index: 0, name: 'Web AudioWorklet (WASM)', isDefault: true }],
    currentAudioDevice: 0,
    sampleRates: [44100, 48000],
    currentSampleRate: bridge.wasmBridge?.audioContext?.sampleRate || bridge.desiredSampleRate,
    bufferSizes: [128, 256], currentBufferSize: 128,
    midiInputPorts,
    enabledMidiInputs: bridge.enabledMidiInputs || midiInputPorts.map((p) => p.name),
  };
}

export function setAudioMidiSettings(bridge, cfg = {})
{
  if (bridge.win?.__ABD_BRIDGE__?.setAudioMidiSettings) return bridge.win.__ABD_BRIDGE__.setAudioMidiSettings(cfg);
  if (Array.isArray(cfg.enabledMidiInputs)) bridge.enabledMidiInputs = [...cfg.enabledMidiInputs];
  if (Number.isFinite(cfg.sampleRate)) bridge.desiredSampleRate = cfg.sampleRate;
  return initAudio(bridge);
}
