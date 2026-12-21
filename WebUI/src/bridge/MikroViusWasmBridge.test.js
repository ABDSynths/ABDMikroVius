import { describe, expect, it, vi } from 'vitest';
import { MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusBlocks.js';
import { mountKitSegmented } from '@abdsynths/shared/components/UnitKit/unitKitControls.js';
import { createMikroViusBridge } from './MikroViusWasmBridge.js';

// A 256-byte patch with key_mode (94) = 3 and sat_type (49) = 12, the twin of LP.
function stateWithModeAndSat(satByte = 12) {
  const bytes = new Array(256).fill(0);
  bytes[94] = 3;
  bytes[49] = satByte;
  const hex = bytes.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('');
  return { schemaVersion: 2, typeId: 'mikrovius_synth', presetName: 'Mono Twin', name: 'Mono Twin', virusSyxHex: hex, bytes, shim: [] };
}

describe('MikroViusWasmBridge preset snapshot', () => {
  it('writes the live keys of a preset saved with retired names', () => {
    // Old files carry cutoff / resonance / volume / attack. applyPresetSnapshot must
    // put the value in the key the engine reads, not in the retired one.
    const bridge = createMikroViusBridge({ win: null });
    const posted = [];
    vi.spyOn(bridge, '_postWasm').mockImplementation((msg) => posted.push(msg));

    const ok = bridge.applyPresetSnapshot({ cutoff: 96, resonance: 20, volume: 90, attack: 42 }, 'Old Patch');

    expect(ok).toBe(true);
    const written = Object.fromEntries(
      posted.filter((m) => m.type === 'SET_PARAM').map((m) => [m.key, m.value]),
    );
    expect(written).toEqual({ cutoff1: 96, reso1: 20, patch_volume: 90, amp_attack: 42 });
    const state = bridge.getState();
    expect(state.cutoff1).toBe(96);
    expect(state.reso1).toBe(20);
    expect(state.patch_volume).toBe(90);
    expect(state.amp_attack).toBe(42);
    expect(state.cutoff).toBeUndefined();
    expect(state.resonance).toBeUndefined();
    expect(state.volume).toBeUndefined();
    expect(state.attack).toBeUndefined();
    expect(bridge.getPresetName()).toBe('Old Patch');
  });

  it('maps a host state restore into the parameter keys, string or object', () => {
    const bridge = createMikroViusBridge({ win: null });
    const state = stateWithModeAndSat();

    // The host sends the parsed object.
    bridge._onHostMessage({ type: 'onStateRestored', payload: state });
    expect(bridge.getParam('key_mode')).toBe(3);
    expect(bridge.getParam('sat_type')).toBe(12);
    expect(bridge.getPresetName()).toBe('Mono Twin');

    // The host sends the JSON text.
    const other = stateWithModeAndSat();
    other.bytes[94] = 2;
    other.bytes[49] = 13;
    other.virusSyxHex = other.bytes.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('');
    bridge._onHostMessage({ type: 'onStateRestored', payload: JSON.stringify(other) });
    expect(bridge.getParam('key_mode')).toBe(2);
    expect(bridge.getParam('sat_type')).toBe(13);
  });

  it('puts the patch the engine loads into the controls', async () => {
    // The native host answers loadFactoryPreset with the whole patch. The bridge
    // must apply it, or the selects keep the old bytes (Poly instead of Mono 3).
    const state = stateWithModeAndSat();
    const calls = [];
    const win = {
      __ABD_BRIDGE__: {
        isNative: true,
        on: () => () => {},
        post: () => {},
        setParameter: () => {},
        beginGesture: () => {},
        endGesture: () => {},
        call: async (method) => {
          calls.push(method);
          if (method === 'loadFactoryPreset') return state;
          if (method === 'getStateJson') return JSON.stringify(state);
          return { ok: true };
        },
      },
    };
    const bridge = createMikroViusBridge({ win });
    expect(bridge.getParam('key_mode')).toBe(0);

    bridge.loadFactoryPreset(3);
    await new Promise((r) => setTimeout(r, 0));

    expect(calls).toContain('loadFactoryPreset');
    expect(bridge.getParam('key_mode')).toBe(3);
    expect(bridge.getParam('sat_type')).toBe(12);
    expect(bridge.getPresetName()).toBe('Mono Twin');
  });

  it('a second patch with byte 11 makes Off and LP send 11, not the 12 of the first patch', () => {
    // Byte 12 and byte 11 both show LP, so the control cannot see which patch is
    // loaded. It remembers the twin byte per patch and must drop the memo when a
    // whole new patch arrives. This test drives the real bridge counter, not a
    // fake: if the memo is not reset, the last write is 12 and the test fails.
    const bridge = createMikroViusBridge({ win: null });
    vi.spyOn(bridge, '_postWasm').mockImplementation(() => {});
    const writes = [];
    vi.spyOn(bridge, 'setParam').mockImplementation((key, value) => {
      writes.push([key, Number(value)]);
      bridge.state[key] = Number(value);
    });

    const callbacks = new Map();
    const scope = { register(key, control, onEngine) { callbacks.set(key, onEngine); } };
    const host = document.createElement('div');
    document.body.appendChild(host);
    const spec = MIKROVIUS_PARAM_SPECS.find((s) => s.key === 'sat_type');
    const { cell } = mountKitSegmented(host, scope, bridge, spec);
    const buttons = () => [...cell.querySelectorAll('button[data-index]')];
    const shownIdx = () => buttons().findIndex((b) => b.getAttribute('aria-checked') === 'true');
    const LP = buttons().findIndex((b) => (b.textContent || '').trim() === 'LP');
    const echo = () => callbacks.get('sat_type')(bridge.getParam('sat_type'));

    // Patch 1: sat_type 12, the twin of LP.
    bridge.setEngineStateJson(JSON.stringify(stateWithModeAndSat(12)));
    echo();
    expect(bridge.getParam('sat_type')).toBe(12);
    expect(shownIdx()).toBe(LP);
    const revisionAfterFirst = bridge.patchRevision;

    // Patch 2: sat_type 11, same LP entry, other byte.
    bridge.setEngineStateJson(JSON.stringify(stateWithModeAndSat(11)));
    echo();
    expect(bridge.patchRevision).toBeGreaterThan(revisionAfterFirst);
    expect(bridge.getParam('sat_type')).toBe(11);
    expect(shownIdx()).toBe(LP);

    buttons()[0].click(); // Off
    expect(writes).toEqual([['sat_type', 0]]);
    echo();
    buttons()[LP].click(); // LP again

    expect(writes).toEqual([['sat_type', 0], ['sat_type', 11]]);
  });
});
