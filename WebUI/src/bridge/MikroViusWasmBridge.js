/**
 * @file MikroViusWasmBridge.js
 * @brief Puente dual-host unificado para ABDMikroVius (PluginWrapper nativo CHOC/WebView2 o AudioWorklet WASM + WebMIDI).
 * La lógica se reparte en submódulos de responsabilidad única (todos < 200 líneas).
 */

import { MIKROVIUS_MANIFEST, MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/synth-engines';
import { createWasmAudioBridge, createWebMidiService, createWebViewBridgeClient, detectHostKind } from '@abdsynths/shared/utils';
import { createMikroViusMidiRouter } from './MikroViusMidiContractRouter.js';
import { applyStateJson, onHostMessage, onWasmMessage } from './MikroViusBridgeMessages.js';
import { initAudio, getAudioMidiDevices, setAudioMidiSettings } from './MikroViusBridgeAudio.js';
import { noteOn, noteOff, allNotesOff, auditionNote, setPitchBend, setModWheel, setSustainPedal, setTempo } from './MikroViusBridgeMidi.js';
import { applyPresetSnapshot, getPresetName, setPresetName, listFactoryPresets, refreshStateFromHost, loadFactoryPreset, setEngineStateJson, savePreset } from './MikroViusBridgePresets.js';

export class MikroViusWasmBridge {
  constructor(options = {}) {
    this.win = options.win !== undefined ? options.win : (typeof window !== 'undefined' ? window : null);
    this.hostKind = detectHostKind(this.win);
    this.isNative = this.hostKind !== 'wasm';
    this.ready = this.isNative;
    this.state = {};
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

  // ---------------------------------------------------------------------------
  // Mensajes (delegados a MikroViusBridgeMessages.js)
  // ---------------------------------------------------------------------------
  _onHostMessage(msg) { onHostMessage(this, msg); }
  _onWasmMessage(m) { onWasmMessage(this, m); }
  _applyStateJson(jsonText) { applyStateJson(this, jsonText); }

  // ---------------------------------------------------------------------------
  // Emisores (mantenidos aquí por ser spieados/testing y por acceso directo)
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // Audio / dispositivos (delegados a MikroViusBridgeAudio.js)
  // ---------------------------------------------------------------------------
  async initAudio() { return initAudio(this); }
  async getAudioMidiDevices() { return getAudioMidiDevices(this); }
  async setAudioMidiSettings(cfg = {}) { return setAudioMidiSettings(this, cfg); }

  // ---------------------------------------------------------------------------
  // Descriptor y parámetros (API pública)
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // Listeners
  // ---------------------------------------------------------------------------
  onStateChange(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  onAudioStatus(cb) { this.statusListeners.add(cb); cb(...this.lastStatus); return () => this.statusListeners.delete(cb); }
  onTelemetry(cb) { this.telemetryListeners.add(cb); return () => this.telemetryListeners.delete(cb); }
  onMidiActivity(cb) { this.midiActivityListeners.add(cb); return () => this.midiActivityListeners.delete(cb); }
  // Raw MIDI bytes (WebMIDI port or the native host). Return true to consume them.
  onMidiBytes(cb) { this.midiByteListeners.add(cb); return () => this.midiByteListeners.delete(cb); }

  // ---------------------------------------------------------------------------
  // Presets (delegados a MikroViusBridgePresets.js)
  // ---------------------------------------------------------------------------
  applyPresetSnapshot(params = {}, name = '') { return applyPresetSnapshot(this, params, name); }
  getPresetName() { return getPresetName(this); }
  setPresetName(name) { setPresetName(this, name); }
  listFactoryPresets() { return listFactoryPresets(this); }
  async _refreshStateFromHost() { return refreshStateFromHost(this); }
  loadFactoryPreset(index) { return loadFactoryPreset(this, index); }
  setEngineStateJson(stateJson) { setEngineStateJson(this, stateJson); }
  savePreset(name) { savePreset(this, name); }

  // ---------------------------------------------------------------------------
  // MIDI / notas (delegados a MikroViusBridgeMidi.js)
  // ---------------------------------------------------------------------------
  noteOn(note, vel = 0.85) { noteOn(this, note, vel); }
  noteOff(note) { noteOff(this, note); }
  allNotesOff() { allNotesOff(this); }
  auditionNote(note = 60, vel = 0.85, ms = 360) { auditionNote(this, note, vel, ms); }
  setPitchBend(value) { setPitchBend(this, value); }
  setModWheel(value) { setModWheel(this, value); }
  setSustainPedal(down) { setSustainPedal(this, down); }
  setTempo(bpm) { setTempo(this, bpm); }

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
