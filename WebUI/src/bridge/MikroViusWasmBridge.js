/**
 * @file MikroViusWasmBridge.js
 * @brief Puente dual-host unificado para ABDMikroVius (PluginWrapper nativo CHOC/WebView2 o AudioWorklet WASM + WebMIDI).
 */

import { MIKROVIUS_MANIFEST, MIKROVIUS_PARAM_SPECS, flattenRomplerStateJson } from '@abdsynths/shared/components/synth-engines';
import { migrateMikroViusParams } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusSysexCodec.js';
import { createWasmAudioBridge, createWebMidiService, createWebViewBridgeClient, detectHostKind } from '@abdsynths/shared/utils';
import { createMikroViusMidiRouter } from './MikroViusMidiContractRouter.js';

export class MikroViusWasmBridge {
  constructor(options = {}) {
    this.win = options.win !== undefined ? options.win : (typeof window !== 'undefined' ? window : null);
    this.hostKind = detectHostKind(this.win);
    this.isNative = this.hostKind !== 'wasm';
    this.ready = this.isNative;
    this.state = {};
    this.presetName = MIKROVIUS_MANIFEST.defaultPresetName;
    this.listeners = new Set();
    this.statusListeners = new Set();
    this.telemetryListeners = new Set();
    this.midiActivityListeners = new Set();
    this.midiByteListeners = new Set();
    this.lastStatus = this.isNative ? ['ready', 'Native'] : ['idle', ''];
    this.enabledMidiInputs = null;
    this.desiredSampleRate = 48000;
    this.destroyed = false;
    this._pendingPresetIndex = null;
    this._pendingStateJson = null;
    this._dirtyBeforeReady = false;
    // Counts whole patches (host state, preset load). Controls that remember a
    // twin byte (sat_type 12 -> 11) drop that memo when this number changes.
    this.patchRevision = 0;

    for (const sp of MIKROVIUS_PARAM_SPECS) this.state[sp.key] = sp.defaultValue ?? 0;
    this.midiRouter = createMikroViusMidiRouter(this);
    this.nativeClient = this.isNative ? createWebViewBridgeClient({ win: this.win, guardOrphanGestures: true }) : null;
    this.wasmBridge = this.isNative ? null : createWasmAudioBridge({
      win: this.win,
      workletUrls: ['./src/wasm/mikroViusWorklet.js', './wasm/mikroViusWorklet.js'],
      wasmUrls: ['./wasm/mikrovius_dsp.wasm', './src/wasm/mikrovius_dsp.wasm'],
      processorName: 'mikrovius-worklet-processor',
    });
    this.webMidi = this.isNative ? null : createWebMidiService({ sysex: true });
    this._unsubs = [];
    this._wireTransports();
    // The host holds the patch. Pull it once, or every control starts at its default
    // and a patch with byte 3 or 12 shows Poly or Off until the host sends an event.
    if (this.isNative) void this._pullHostState();
  }

  async _pullHostState() {
    try {
      const raw = await this.nativeClient?.call?.('getStateJson', {});
      // A host event may arrive while this call is in flight. Keep it: it is newer.
      if (!raw || this.destroyed || this._hostTouched) return;
      this._applyStateJson(typeof raw === 'string' ? raw : JSON.stringify(raw));
    } catch { /* host without getStateJson: keep the defaults */ }
  }

  _wireTransports() {
    if (this.nativeClient) {
      this._unsubs.push(this.nativeClient.onMessage((msg) => this._onHostMessage(msg)));
      return;
    }
    if (this.wasmBridge) {
      this._unsubs.push(this.wasmBridge.onMessage((m) => this._onWasmMessage(m)));
      this._unsubs.push(this.wasmBridge.onTelemetry((t) => this.telemetryListeners.forEach((cb) => cb(t))));
    }
    if (this.webMidi?.isSupported) {
      this._unsubs.push(this.webMidi.onMidiInput((portIdx, data) => {
        const port = this.webMidi.getInputs().find((p) => p.portIndex === portIdx);
        if (Array.isArray(this.enabledMidiInputs) && port && !this.enabledMidiInputs.includes(port.name)) return;
        this._emitMidiActivity({ kind: 'midi', portName: port?.name || '' });
        // MIDI Learn sees the bytes first. A learned CC does not also hit the
        // fixed contract map, so one controller never moves two things.
        if (!this._emitMidiBytes(port?.name || '', data)) this.midiRouter.handleMidiBytes(data);
      }));
      void this.webMidi.init();
    }
  }

  _onHostMessage(msg) {
    const type = msg?.type || '';
    const p = msg?.payload ?? msg;
    if ((type === 'onParamChanged' || type === 'onParameterChanged') && p) {
      const k = p.key || p.id;
      const v = Number(p.value);
      if (k && Number.isFinite(v)) { this._hostTouched = true; this.state[k] = v; this._emitState(); }
    } else if (type === 'onStateRestored' && p) {
      this._hostTouched = true;
      // The host sends the whole state JSON, as a string or as a parsed object.
      // Both must go through the flatten step: copying the object straight into
      // state leaves the parameter keys stale, so a patch with key_mode 3 or
      // sat_type 12 showed Poly or Off, and the next select pick wrote that byte.
      this._applyStateJson(typeof p === 'string' ? p : JSON.stringify(p));
      // The payload can be an older host chunk. The engine decides the values.
      void this._refreshStateFromHost();
    } else if (type === 'onTelemetry' && p) {
      this.telemetryListeners.forEach((cb) => cb(p));
    } else if (type === 'onMidiIn' && p) {
      // The native host has the MIDI port. It sends each controller message
      // here so MIDI Learn works inside the plugin too.
      this._emitMidiBytes('', p.data);
    }
  }

  _onWasmMessage(m) {
    if (!m) return;
    if (m.type === 'WASM_READY') {
      this.ready = true;
      this._setStatus('ready', `${m.sampleRate || 48000} Hz`);
      if (this._pendingStateJson) {
        this._postWasm({ type: 'SET_STATE_JSON', stateJson: this._pendingStateJson });
        this._pendingStateJson = null;
        this._pendingPresetIndex = null;
        this._dirtyBeforeReady = false;
      } else if (this._pendingPresetIndex !== null) {
        this._postWasm({ type: 'LOAD_PRESET', index: this._pendingPresetIndex });
        this._pendingPresetIndex = null;
        this._dirtyBeforeReady = false;
      } else if (this._dirtyBeforeReady) {
        for (const [k, v] of Object.entries(this.state)) {
          if (Number.isFinite(Number(v))) this._postWasm({ type: 'SET_PARAM', key: k, value: Number(v) });
        }
        this._dirtyBeforeReady = false;
      }
    }
    else if (m.type === 'WASM_ERROR') this._setStatus('error', m.message || 'WASM error');
    else if (m.type === 'STATE_JSON' && m.stateJson) {
      if (!this._pendingStateJson && this._pendingPresetIndex === null && !this._dirtyBeforeReady) this._applyStateJson(m.stateJson);
    }
  }

  _applyStateJson(jsonText) {
    this.patchRevision += 1;
    Object.assign(this.state, migrateMikroViusParams(flattenRomplerStateJson(jsonText, 'mikrovius_synth')));
    try { const parsed = JSON.parse(jsonText); if (parsed?.presetName) this.presetName = parsed.presetName; } catch { /* ignore */ }
    this._emitState();
  }

  _setStatus(st, detail) { this.lastStatus = [st, detail]; this.statusListeners.forEach((cb) => cb(st, detail)); }
  _emitState() { const snap = { ...this.state, presetName: this.presetName }; this.listeners.forEach((cb) => cb(snap)); }
  _emitMidiActivity(meta) { this.midiActivityListeners.forEach((cb) => cb(meta)); }
  _emitMidiBytes(portName, data) {
    if (!data || !data.length) return false;
    let consumed = false;
    for (const cb of this.midiByteListeners) {
      try {
        if (cb({ portName, data }) === true) consumed = true;
      } catch (err) {
        console.error('[MidiBytes listener error]', err);
      }
    }
    return consumed;
  }
  _postWasm(msg) { if (!this.destroyed && this.wasmBridge) this.wasmBridge.post(msg); }

  async initAudio() {
    if (this.isNative) { this.ready = true; this._setStatus('ready', 'Native'); return true; }
    if (!this.wasmBridge) return false;
    this._setStatus('loading', 'WASM...');
    const ok = await this.wasmBridge.initAudio();
    if (!ok) this._setStatus('error', 'WASM init failed');
    return ok;
  }

  async getAudioMidiDevices() {
    if (this.win?.__ABD_BRIDGE__?.getAudioMidiDevices) return this.win.__ABD_BRIDGE__.getAudioMidiDevices();
    if (this.webMidi && !this.webMidi.initialized) await this.webMidi.init();
    const midiInputPorts = (this.webMidi?.getInputs() || []).map((p, idx) => ({ index: idx, name: p.name }));
    return {
      isStandalone: true, audioDevices: [{ index: 0, name: 'Web AudioWorklet (WASM)', isDefault: true }],
      currentAudioDevice: 0, sampleRates: [44100, 48000],
      currentSampleRate: this.wasmBridge?.audioContext?.sampleRate || this.desiredSampleRate,
      bufferSizes: [128, 256], currentBufferSize: 128, midiInputPorts,
      enabledMidiInputs: this.enabledMidiInputs || midiInputPorts.map((p) => p.name),
    };
  }

  async setAudioMidiSettings(cfg = {}) {
    if (this.win?.__ABD_BRIDGE__?.setAudioMidiSettings) return this.win.__ABD_BRIDGE__.setAudioMidiSettings(cfg);
    if (Array.isArray(cfg.enabledMidiInputs)) this.enabledMidiInputs = [...cfg.enabledMidiInputs];
    if (Number.isFinite(cfg.sampleRate)) this.desiredSampleRate = cfg.sampleRate;
    return this.initAudio();
  }

  getDescriptor() { return { typeId: 'mikrovius_synth', displayName: 'ABDMikroVius VA', supportsDrumMode: false, supportsBankArchives: true, maxRecommendedInstances: 32, libraryMode: 'sysex' }; }
  getParam(key) { return this.state[key] ?? 0; }
  setParam(key, value) {
    const n = Number(value);
    if (!key || !Number.isFinite(n)) return;
    this.state[key] = n;
    if (this.nativeClient) this.nativeClient.setParameter(key, n);
    else {
      if (!this.ready) this._dirtyBeforeReady = true;
      this._postWasm({ type: 'SET_PARAM', key, value: n });
    }
    this._emitState();
  }
  beginGesture(id) { return this.nativeClient ? this.nativeClient.beginGesture(id) : true; }
  endGesture(id) { return this.nativeClient ? this.nativeClient.endGesture(id) : true; }
  endAllGestures() { return this.nativeClient ? this.nativeClient.endAllGestures() : 0; }
  onContractParam() { this._emitState(); }
  getState() { return { ...this.state }; }
  // Restores a preset saved as key -> value; old files still use retired keys.
  applyPresetSnapshot(params = {}, name = '') {
    for (const [key, value] of Object.entries(migrateMikroViusParams(params))) this.setParam(key, Number(value));
    if (name) this.setPresetName(name);
    return true;
  }
  onStateChange(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  onAudioStatus(cb) { this.statusListeners.add(cb); cb(...this.lastStatus); return () => this.statusListeners.delete(cb); }
  onTelemetry(cb) { this.telemetryListeners.add(cb); return () => this.telemetryListeners.delete(cb); }
  onMidiActivity(cb) { this.midiActivityListeners.add(cb); return () => this.midiActivityListeners.delete(cb); }
  // Raw MIDI bytes (WebMIDI port or the native host). Return true to consume them.
  onMidiBytes(cb) { this.midiByteListeners.add(cb); return () => this.midiByteListeners.delete(cb); }
  getPresetName() { return this.presetName; }
  setPresetName(name) { this.presetName = name || 'User Patch'; this._emitState(); }
  listFactoryPresets() { return MIKROVIUS_MANIFEST.factoryPresets; }
  // Reads the patch from the engine and puts it in the controls. The native
  // host answers every patch load with this same JSON.
  async _refreshStateFromHost() {
    try {
      const raw = await this.nativeClient?.call?.('getStateJson', {});
      if (!raw || this.destroyed) return null;
      this._applyStateJson(typeof raw === 'string' ? raw : JSON.stringify(raw));
      return raw;
    } catch { return null; }
  }
  loadFactoryPreset(index) {
    if (index < 0 || index >= MIKROVIUS_MANIFEST.factoryPresets.length) return false;
    this.presetName = MIKROVIUS_MANIFEST.factoryPresets[index];
    if (this.nativeClient) {
      // The engine answers with the whole patch. Apply it, or the controls keep
      // the old values: a key_mode 3 or sat_type 12 patch showed Poly or Off.
      void Promise.resolve(this.nativeClient.call('loadFactoryPreset', { index }))
        .then((raw) => (raw
          ? this._applyStateJson(typeof raw === 'string' ? raw : JSON.stringify(raw))
          : this._refreshStateFromHost()))
        .catch(() => {});
    } else {
      if (!this.ready) { this._pendingPresetIndex = index; this._pendingStateJson = null; }
      this._postWasm({ type: 'LOAD_PRESET', index });
    }
    this._emitState();
    return true;
  }
  setEngineStateJson(stateJson) {
    this._applyStateJson(stateJson);
    if (this.nativeClient) {
      // Apply what the engine really holds: it trims the name to 10 bytes and
      // keeps the alias bytes, and the controls must show that, not our copy.
      // Always read back: if the engine refused the patch, the controls must
      // show the patch that is really loaded, not the one we just sent.
      void Promise.resolve(this.nativeClient.call('setStateJson', { stateJson }))
        .then(() => this._refreshStateFromHost())
        .catch(() => {});
    } else {
      if (!this.ready) { this._pendingStateJson = stateJson; this._pendingPresetIndex = null; }
      this._postWasm({ type: 'SET_STATE_JSON', stateJson });
    }
  }
  savePreset(name) { this.setPresetName(name); }
  noteOn(note, vel = 0.85) {
    if (!this.isNative) void this.initAudio();
    this.state.gate = 1;
    this._emitMidiActivity({ kind: 'note' });
    if (this.win?.__ABD_BRIDGE__?.pianoNoteOn) void this.win.__ABD_BRIDGE__.pianoNoteOn(note, vel);
    else this._postWasm({ type: 'NOTE_ON', note, velocity: vel });
    this._emitState();
  }
  noteOff(note) {
    this.state.gate = 0;
    if (this.win?.__ABD_BRIDGE__?.pianoNoteOff) void this.win.__ABD_BRIDGE__.pianoNoteOff(note);
    else this._postWasm({ type: 'NOTE_OFF', note });
    this._emitState();
  }
  allNotesOff() {
    this.state.gate = 0;
    if (this.nativeClient) void this.nativeClient.call('allNotesOff', {});
    else this._postWasm({ type: 'ALL_NOTES_OFF' });
    this._emitState();
  }
  auditionNote(note = 60, vel = 0.85, ms = 360) { this.noteOn(note, vel); setTimeout(() => this.noteOff(note), ms); }
  setPitchBend(value) { if (this.nativeClient) void this.nativeClient.call('setPitchBend', { value }); else this._postWasm({ type: 'PITCH_BEND', value }); }
  setModWheel(value) { if (this.nativeClient) void this.nativeClient.call('setModWheel', { value }); else this._postWasm({ type: 'MOD_WHEEL', value }); }
  setSustainPedal(down) { if (this.nativeClient) void this.nativeClient.call('setSustainPedal', { down }); else this._postWasm({ type: 'SUSTAIN', down }); }
  setTempo(bpm) { if (this.nativeClient) void this.nativeClient.call('setTempoBPM', { bpm }); else this._postWasm({ type: 'SET_TEMPO', bpm }); }
  destroy() {
    this.destroyed = true;
    for (const unsub of this._unsubs) { try { unsub?.(); } catch { /* ignore */ } }
    this._unsubs = [];
    this.nativeClient?.dispose?.();
    void this.wasmBridge?.dispose?.();
    this.webMidi?.dispose?.();
    this.listeners.clear();
    this.statusListeners.clear();
    this.telemetryListeners.clear();
    this.midiActivityListeners.clear();
    this.midiByteListeners.clear();
  }
}

export const createMikroViusBridge = (options = {}) => new MikroViusWasmBridge(options);
