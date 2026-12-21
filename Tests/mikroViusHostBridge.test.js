// @vitest-environment jsdom
/**
 * @file Tests/mikroViusHostBridge.test.js
 * The plugin host (ChocWebViewHost.cpp) injects window.__ABD_BRIDGE__ and pushes
 * events through window.__ABD_BRIDGE_DISPATCH__. The other panel tests use a fake
 * bridge and call sync() by hand, so they passed while the host delivered
 * nothing. This test runs the real injected script, the real bridge client and
 * the real panel, and fails when a patch load or a parameter change stops
 * before the engine or before a control.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { MikroViusWasmBridge } from '../WebUI/src/bridge/MikroViusWasmBridge.js';
import { MikroViusEnginePanel } from '@abdsynths/shared/components/SynthEngines/MikroVius/MikroViusEnginePanel.js';

// jsdom hands back its own URL class, so fs gets a plain path here.
const HOST_CPP = resolve(
  process.cwd(), 'node_modules/@abdsynths/shared/Code/PluginWrapper/ChocWebViewHost.cpp',
);
const BRIDGE_EMIT_H = resolve(
  process.cwd(), 'node_modules/@abdsynths/shared/Code/PluginWrapper/BridgeEmitScript.h',
);

// The script the host injects before the page loads: R"JS( ... )JS".
function hostShimSource() {
  const src = readFileSync(HOST_CPP, 'utf8');
  const start = src.indexOf('R"JS(');
  const end = src.indexOf(')JS"', start);
  if (start < 0 || end < 0) throw new Error('ChocWebViewHost: kBridgeInitScript not found');
  return src.slice(start + 5, end);
}

// Stands in for the C++ side: it keeps the 256 patch bytes the engine holds.
function installHost() {
  const engine = { bytes: new Array(256).fill(0), name: 'Init Saw', params: {} };
  window.__abdIsStandalone = () => Promise.resolve(true);
  window.__abdCallEngine = (method, argsJson) => {
    const args = JSON.parse(argsJson || '{}');
    if (method === 'setStateJson') {
      const state = JSON.parse(args.stateJson || '{}');
      if (!Array.isArray(state.bytes)) return JSON.stringify({ ok: false });
      for (let i = 0; i < 256; i += 1) engine.bytes[i] = state.bytes[i];
      engine.name = state.presetName || engine.name;
      return JSON.stringify({ ok: true });
    }
    if (method === 'getStateJson' || method === 'getSynthState') {
      return JSON.stringify({ presetName: engine.name, bytes: engine.bytes });
    }
    return JSON.stringify({ ok: false });
  };
  window.__abdGetState = () => JSON.stringify({ presetName: engine.name, bytes: engine.bytes });
  window.__abdSetParameter = (key, value) => { engine.params[key] = value; };
  new Function(hostShimSource())();
  return engine;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

const segmentsOf = (group) => [...group.querySelectorAll('.abd-segmented__segment')];

const selectByOptions = (first, last, count) => [...document.querySelectorAll('.abd-segmented__group')]
  .find((g) => {
    const segs = segmentsOf(g);
    return segs.length === count
      && segs[0].textContent.trim() === first
      && segs[count - 1].textContent.trim() === last;
  });

const chosen = (group) => segmentsOf(group)
  .find((b) => b.getAttribute('aria-checked') === 'true' || b.classList.contains('is-active'))
  ?.textContent.trim();

const pick = async (group, index) => {
  segmentsOf(group)[index].click();
  await tick();
};

const keyModeSelect = () => selectByOptions('Poly', 'Mono 4', 5);
const satSelect = () => selectByOptions('Off', 'HP', 12);

describe('MikroVius native host bridge', () => {
  let engine;
  let bridge;
  let panel;

  const mountPanel = () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    bridge = new MikroViusWasmBridge({ win: window });
    panel = new MikroViusEnginePanel(host, bridge, { locale: 'en', showHeaderBar: false });
  };

  beforeEach(() => {
    document.body.innerHTML = '';
    delete window.__ABD_BRIDGE__;
    delete window.__ABD_BRIDGE_DISPATCH__;
    engine = installHost();
  });

  it('the injected script gives the WebUI a way to call the engine and post messages', async () => {
    // Without these two the client cannot reach the engine at all.
    expect(typeof window.__ABD_BRIDGE__.call).toBe('function');
    expect(typeof window.__ABD_BRIDGE__.post).toBe('function');
    const state = await window.__ABD_BRIDGE__.call('getStateJson', {});
    expect(state.presetName).toBe('Init Saw');
    window.__ABD_BRIDGE__.post({ type: 'PARAM_SET', key: 'cutoff1', value: 42 });
    expect(engine.params.cutoff1).toBe(42);
  });

  it('the controls show the engine patch when the window starts', async () => {
    engine.bytes[94] = 3;  // key_mode Mono 3
    engine.bytes[49] = 12; // sat_type 12, the twin of 11 (LP)
    engine.name = 'MonoPatch';
    mountPanel();
    await tick();
    expect(bridge.getParam('key_mode')).toBe(3);
    expect(bridge.getParam('sat_type')).toBe(12);
    expect(chosen(keyModeSelect())).toBe('Mono 3');
    expect(chosen(satSelect())).toBe('LP');
  });

  it('a host parameter change reaches the control', async () => {
    mountPanel();
    expect(chosen(satSelect())).toBe('Off');
    window.__ABD_BRIDGE_DISPATCH__('onParamChanged', { key: 'sat_type', value: 7 });
    await tick();
    expect(chosen(satSelect())).toBe('Rect');
    window.__ABD_BRIDGE_DISPATCH__('onParamChanged', { key: 'sat_type', value: 12 });
    await tick();
    expect(chosen(satSelect())).toBe('LP');
    expect(bridge.getParam('sat_type')).toBe(12);
  });

  it('the host emitter for a parameter change reaches the control', async () => {
    // ChocWebViewHost::emitParamChanged calls window.__ABD_BRIDGE_HOST__.paramChanged.
    // A wrong key or a wrong payload shape must fail here, not only in a live WebView.
    mountPanel();
    window.__ABD_BRIDGE_HOST__.paramChanged('sat_type', 7);
    await tick();
    expect(chosen(satSelect())).toBe('Rect');
    window.__ABD_BRIDGE_HOST__.paramChanged('sat_type', 12);
    await tick();
    expect(chosen(satSelect())).toBe('LP');
    expect(bridge.getParam('sat_type')).toBe(12);
  });

  it('the host emitter for a restored state reaches the controls', async () => {
    // ChocWebViewHost::emitStateRestored sends the state JSON; the same path runs
    // when the host swaps the whole patch.
    mountPanel();
    await tick();
    const bytes = new Array(256).fill(0);
    bytes[94] = 3;   // key_mode Mono 3
    bytes[49] = 12;  // sat_type 12, the twin of 11 (LP)
    // The page reads the engine after the event, so the engine must hold the patch.
    engine.bytes[94] = 3;
    engine.bytes[49] = 12;
    engine.name = 'EmitPatch';
    const hex = bytes.map((v) => v.toString(16).padStart(2, '0')).join('');
    window.__ABD_BRIDGE_HOST__.stateRestored({
      schemaVersion: 1, typeId: 'mikrovius_synth', presetName: 'EmitPatch', virusSyxHex: hex, bytes,
    });
    await tick();
    expect(chosen(keyModeSelect())).toBe('Mono 3');
    expect(chosen(satSelect())).toBe('LP');
    expect(bridge.getParam('key_mode')).toBe(3);
    expect(bridge.getParam('sat_type')).toBe(12);
  });

  it('the C++ emitters call the shim entry points', () => {
    // The shim tests above prove the page side. This check binds the native side
    // to those names, so a rename or a missing call fails in the suite. The JS
    // text itself is built in BridgeEmitScript.h.
    const cpp = readFileSync(HOST_CPP, 'utf8');
    const emit = readFileSync(BRIDGE_EMIT_H, 'utf8');
    expect(cpp).toContain('bridgeEmitParamChangedJs(key, value)');
    expect(cpp).toContain('bridgeEmitStateRestoredJs(stateJson)');
    expect(cpp).toContain('bridgeEmitEventJs(eventName, jsonPayload)');
    expect(cpp).not.toContain("__ABD_BRIDGE_DISPATCH__?.(");
    expect(emit).toContain('__ABD_BRIDGE_HOST__?.paramChanged(');
    expect(emit).toContain('__ABD_BRIDGE_HOST__?.stateRestored(');
    expect(emit).toContain('__ABD_BRIDGE_HOST__?.event(');
  });

  it('loading a patch sends its bytes to the engine', async () => {
    mountPanel();
    const bytes = new Array(256).fill(0);
    bytes[94] = 3;   // key_mode Mono 3
    bytes[49] = 12;  // sat_type 12
    const hex = bytes.map((v) => v.toString(16).padStart(2, '0')).join('');
    bridge.setEngineStateJson(JSON.stringify({
      schemaVersion: 1, typeId: 'mikrovius_synth', presetName: 'PatchUnderTest',
      virusSyxHex: hex, bytes,
    }));
    await tick();
    expect(engine.name).toBe('PatchUnderTest');
    expect(engine.bytes[94]).toBe(3);
    expect(engine.bytes[49]).toBe(12);
  });

  it('a select writes the byte the engine holds, not a neighbour', async () => {
    engine.bytes[94] = 3;
    engine.bytes[49] = 12;
    mountPanel();
    await tick();
    const sel = keyModeSelect();
    await pick(sel, 0); // Poly
    expect(engine.params.key_mode).toBe(0);
    await pick(sel, 3); // Mono 3
    expect(engine.params.key_mode).toBe(3);
    const sat = satSelect();
    const lpIndex = segmentsOf(sat).findIndex((o) => o.textContent.trim() === 'LP');
    await pick(sat, 0); // Off
    await pick(sat, lpIndex); // LP, the twin of the byte 12 the engine holds
    expect(engine.params.sat_type).toBe(12);
  });

  it('unmounting removes the host listeners', async () => {
    engine.bytes[49] = 0;
    mountPanel();
    await tick();
    bridge.destroy();
    window.__ABD_BRIDGE_DISPATCH__('onParamChanged', { key: 'sat_type', value: 7 });
    await tick();
    expect(chosen(satSelect())).toBe('Off');
  });
});
