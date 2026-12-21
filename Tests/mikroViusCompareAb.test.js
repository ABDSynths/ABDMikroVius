// @vitest-environment jsdom
/**
 * @file Tests/mikroViusCompareAb.test.js
 * A/B compare and undo/redo. Compare keeps the patch as loaded (A) and the edits
 * (B), and the Edit menu names the key that swaps them. Undo puts back the value
 * a change replaced, and redo puts the change back.
 */

import { describe, expect, it, beforeEach } from 'vitest';
import { createMemoryEngineBridge } from '@abdsynths/shared/contracts/enginePanelBridge.ts';
import { MikroViusEnginePanel } from '@abdsynths/shared/components/SynthEngines/MikroVius/MikroViusEnginePanel.js';
import { buildMikroViusNavMenus } from '../WebUI/src/ui/navBarConfig.js';
import { createMikroViusPatchHistory } from '../WebUI/src/ui/patchHistory.js';

const noop = () => {};
HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => noop });

const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = () => new Promise((r) => setTimeout(r, 450));

function mountPanel(values = {}) {
  const bridge = createMemoryEngineBridge(
    {
      typeId: 'mikrovius_synth', displayName: 'ABDMikroVius VA',
      supportsDrumMode: false, supportsBankArchives: true, maxRecommendedInstances: 64,
    },
    { osc1_shape: 64, cutoff1: 100, key_mode: 3, sat_type: 12, ...values },
    ['Init Saw'],
  );
  const host = document.createElement('div');
  document.body.appendChild(host);
  const panel = new MikroViusEnginePanel(host, bridge, { locale: 'en', showHeaderBar: false });
  return { bridge, panel };
}

describe('MikroVius A/B compare', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('shows the key in the Edit menu', () => {
    const menus = buildMikroViusNavMenus();
    const item = menus.flatMap((m) => m.items || []).find((i) => i.action === 'compare');
    expect(item?.shortcut).toBe('Ctrl+Shift+B');
  });

  it('A brings back the patch as loaded and B brings back the edits', async () => {
    const { bridge, panel } = mountPanel();
    await tick();
    bridge.setParam('key_mode', 0);
    bridge.setParam('sat_type', 9);
    panel.syncFromBridge();

    const btn = panel.el.querySelector('[data-el="compare-btn"]');
    btn.click(); // to A
    await tick();
    expect(bridge.getParam('key_mode')).toBe(3);
    expect(bridge.getParam('sat_type')).toBe(12);
    expect(btn.getAttribute('aria-pressed')).toBe('true');

    btn.click(); // back to B
    await tick();
    expect(bridge.getParam('key_mode')).toBe(0);
    expect(bridge.getParam('sat_type')).toBe(9);
    expect(btn.getAttribute('aria-pressed')).toBe('false');
  });

  it('a loaded patch replaces the A side', async () => {
    const { bridge, panel } = mountPanel();
    await tick();
    bridge.setParam('cutoff1', 20);
    panel.syncFromBridge();
    bridge.applyPresetSnapshot({ osc1_shape: 64, cutoff1: 30, key_mode: 0, sat_type: 0 }, 'HyperSaw Lead');
    panel.syncFromBridge();
    bridge.setParam('cutoff1', 70);
    panel.syncFromBridge();

    const btn = panel.el.querySelector('[data-el="compare-btn"]');
    btn.click();
    await tick();
    // A is the patch as the new preset arrived, not the edits before the load.
    expect(bridge.getParam('cutoff1')).toBe(30);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('MikroVius undo history', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  function fakeBridge(values) {
    const state = { ...values };
    const listeners = new Set();
    let presetName = 'Init Saw';
    return {
      state,
      getState: () => ({ ...state }),
      getParam: (k) => state[k] ?? 0,
      setParam: (k, v) => { state[k] = v; listeners.forEach((cb) => cb({ ...state, presetName })); },
      beginGesture: noop,
      endGesture: noop,
      getPresetName: () => presetName,
      setPresetName: (n) => { presetName = n; },
      onStateChange: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
      emit: () => listeners.forEach((cb) => cb({ ...state, presetName })),
    };
  }

  it('undo puts back the old value and redo puts the change back', async () => {
    const bridge = fakeBridge({ cutoff1: 100, reso1: 20 });
    const history = createMikroViusPatchHistory(bridge, {});
    await tick();

    bridge.setParam('cutoff1', 40);
    await settle();
    expect(history.undo()).toBe(true);
    expect(bridge.getParam('cutoff1')).toBe(100);

    expect(history.redo()).toBe(true);
    expect(bridge.getParam('cutoff1')).toBe(40);
    history.destroy();
  });
});
