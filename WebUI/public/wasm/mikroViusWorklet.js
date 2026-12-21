/** ABDMikroVius -- AudioWorkletProcessor running ABDShared::MikroViusSynth WASM. (<120 lines) */
class MikroViusWorkletProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.isReady = false;
    this.wasm = null;
    this.HEAPU8 = null;
    this.HEAPF32 = null;
    this.outLPtr = 0;
    this.outRPtr = 0;
    this.keyBufPtr = 0;
    this.jsonBufPtr = 0;
    this.telCounter = 0;
    this.sr = 48000;
    this.port.onmessage = (ev) => this.handleMessage(ev.data);
  }

  _syncViews() {
    const b = this.wasm.memory.buffer;
    this.HEAPU8 = new Uint8Array(b);
    this.HEAPF32 = new Float32Array(b);
  }

  _readCStr(ptr) {
    if (!ptr) return '';
    if (this.HEAPU8.buffer !== this.wasm.memory.buffer) this._syncViews();
    let end = ptr;
    while (end < this.HEAPU8.length && this.HEAPU8[end] !== 0) ++end;
    const slice = this.HEAPU8.subarray(ptr, end);
    let out = '';
    for (let i = 0; i < slice.length; ++i) out += String.fromCharCode(slice[i]);
    return out;
  }

  _writeText(ptr, maxBytes, txt) {
    if (!ptr) return 0;
    if (this.HEAPU8.buffer !== this.wasm.memory.buffer) this._syncViews();
    const s = String(txt || ''), len = Math.min(maxBytes - 1, s.length);
    for (let i = 0; i < len; ++i) this.HEAPU8[ptr + i] = s.charCodeAt(i) & 0x7F;
    this.HEAPU8[ptr + len] = 0;
    return ptr;
  }

  _emitStateJson() {
    if (!this.wasm?.getStateJson) return;
    this.port.postMessage({ type: 'STATE_JSON', stateJson: this._readCStr(this.wasm.getStateJson()) });
  }

  async initWasm(wasmBinary, sr) {
    try {
      this.sr = sr || 48000;
      const base = {
        __cxa_throw: (p) => console.error('[MikroViusWorklet] C++ exception ptr=' + p),
        _abort_js: () => console.error('[MikroViusWorklet] WASM abort'),
        abort: () => console.error('[MikroViusWorklet] WASM abort()'),
        emscripten_notify_memory_growth: () => this._syncViews(),
        emscripten_resize_heap: (r) => {
          const o = this.HEAPU8 ? this.HEAPU8.length : 0;
          const p = Math.max(1, ((r - o + 65535) / 65536) | 0);
          try { this.wasm.memory.grow(p); this._syncViews(); return 1; } catch { return 0; }
        },
        clock_time_get: (_c, _p, pt) => {
          if (this.wasm?.memory && pt) new DataView(this.wasm.memory.buffer).setBigUint64(pt, BigInt(Math.floor((currentTime || 0) * 1e9)), true);
          return 0;
        },
      };
      const proxy = new Proxy(base, { get: (t, p) => (p in t ? t[p] : () => 0) });
      const compiled = await WebAssembly.compile(wasmBinary);
      const importObj = { env: proxy, wasi_snapshot_preview1: proxy, a: proxy };
      for (const imp of WebAssembly.Module.imports(compiled)) if (!(imp.module in importObj)) importObj[imp.module] = proxy;
      const instance = await WebAssembly.instantiate(compiled, importObj);
      this.wasm = instance.exports;
      if (!this.wasm?.memory || typeof this.wasm.initEngine !== 'function') throw new Error('WASM missing exports');
      if (this.wasm.__wasm_call_ctors) this.wasm.__wasm_call_ctors(); else this.wasm._initialize?.();
      this._syncViews();
      this.wasm.initEngine(this.sr);
      this.outLPtr = this.wasm.malloc(2048);
      this.outRPtr = this.wasm.malloc(2048);
      this.keyBufPtr = this.wasm.malloc(128);
      this.jsonBufPtr = this.wasm.malloc(4096);
      this._syncViews();
      this.isReady = true;
      this.port.postMessage({ type: 'WASM_READY', sampleRate: this.sr });
      this._emitStateJson();
    } catch (err) {
      this.port.postMessage({ type: 'WASM_ERROR', message: String(err?.message || err) });
    }
  }

  handleMessage(d) {
    if (!d) return;
    if (d.type === 'INIT_WASM') { void this.initWasm(d.binary, d.sampleRate); return; }
    const w = this.wasm;
    if (!this.isReady || !w) return;
    const nv = (v, fb = 0) => (Number.isFinite(Number(v)) ? Number(v) : fb);
    if (d.type === 'NOTE_ON') w.noteOn(d.note | 0, nv(d.velocity, 0.85));
    else if (d.type === 'NOTE_OFF') w.noteOff(d.note | 0);
    else if (d.type === 'ALL_NOTES_OFF') w.allNotesOff();
    else if (d.type === 'SUSTAIN') w.setSustainPedal?.(d.down ? 1 : 0);
    else if (d.type === 'PITCH_BEND') w.setPitchBend?.(nv(d.value, 0));
    else if (d.type === 'MOD_WHEEL') w.setModWheel?.(nv(d.value, 0));
    else if (d.type === 'SET_TEMPO') w.setTempoBPM?.(nv(d.bpm, 120));
    else if (d.type === 'SET_PARAM') w.setParamByKey(this._writeText(this.keyBufPtr, 128, d.key), nv(d.value, 0));
    else if (d.type === 'LOAD_PRESET') { w.loadFactoryPreset(d.index | 0); this._emitStateJson(); }
    else if (d.type === 'GET_STATE_JSON') this._emitStateJson();
    else if (d.type === 'SET_STATE_JSON') {
      const txt = String(d.stateJson || '');
      const ptr = txt.length >= 4096 ? w.malloc(txt.length + 1) : this.jsonBufPtr;
      if (ptr) {
        w.setStateJson(this._writeText(ptr, txt.length + 1, txt));
        if (ptr !== this.jsonBufPtr) w.free(ptr);
        this._emitStateJson();
      }
    }
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!this.isReady || !out || out.length === 0) return true;
    const outL = out[0], outR = out.length > 1 ? out[1] : null, n = outL.length;
    if (n <= 0 || n > 512) return true;
    this.wasm.processAudio(this.outLPtr, this.outRPtr, n);
    if (this.HEAPF32.buffer !== this.wasm.memory.buffer) this._syncViews();
    const oL = this.outLPtr >> 2, oR = this.outRPtr >> 2;
    const f32 = this.HEAPF32;
    for (let i = 0; i < n; ++i) {
      outL[i] = f32[oL + i];
      if (outR) outR[i] = f32[oR + i];
    }
    if (++this.telCounter >= 12) {
      this.telCounter = 0;
      const activeVoices = this.wasm.getActiveVoiceCount ? this.wasm.getActiveVoiceCount() : 0;
      this.port.postMessage({ type: 'TELEMETRY', peakL: this.wasm.getPeakL(), peakR: this.wasm.getPeakR(), activeVoices });
    }
    return true;
  }
}
registerProcessor('mikrovius-worklet-processor', MikroViusWorkletProcessor);
