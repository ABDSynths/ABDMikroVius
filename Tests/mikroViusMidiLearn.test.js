// @vitest-environment jsdom
/**
 * @file Tests/mikroViusMidiLearn.test.js
 * MIDI Learn: one click learns a CC, the learned CC drives its parameter, the
 * map is saved per patch, and the drawer shows the map as a table.
 */

import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/synth-engines';
import {
  annotateParamIndexes,
  createMikroViusMidiLearn,
  midiLearnStorageKey,
  midiMessageToLearnInput,
  paramValueFromNorm,
} from '../WebUI/src/ui/midiLearn.js';

const CUTOFF_INDEX = MIKROVIUS_PARAM_SPECS.findIndex((sp) => sp.key === 'cutoff1');

function fakeBridge(preset = 'Init Saw') {
  const stateListeners = new Set();
  const byteListeners = new Set();
  const bridge = {
    presetName: preset,
    params: {},
    getPresetName: () => bridge.presetName,
    setParam: (key, value) => {
      bridge.params[key] = value;
    },
    onStateChange: (cb) => {
      stateListeners.add(cb);
      return () => stateListeners.delete(cb);
    },
    onMidiBytes: (cb) => {
      byteListeners.add(cb);
      return () => byteListeners.delete(cb);
    },
    setPreset(name) {
      bridge.presetName = name;
      stateListeners.forEach((cb) => cb({ ...bridge.params, presetName: name }));
    },
    sendBytes(data) {
      let consumed = false;
      byteListeners.forEach((cb) => {
        if (cb({ portName: '', data }) === true) consumed = true;
      });
      return consumed;
    },
  };
  return bridge;
}

let learn = null;

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
});

afterEach(() => {
  learn?.destroy();
  learn = null;
});

describe('MikroVius MIDI Learn', () => {
  it('learns a CC with one message and stops learning', () => {
    const bridge = fakeBridge();
    learn = createMikroViusMidiLearn(bridge, { learnTimeoutMs: 0 });
    learn.start();

    learn.store.startLearning(CUTOFF_INDEX, 'cutoff1', 'replace');
    expect(learn.store.getState().isLearning).toBe(true);

    expect(bridge.sendBytes([0xb0, 74, 64])).toBe(true);

    const state = learn.store.getState();
    expect(state.isLearning).toBe(false);
    expect(state.mappings).toHaveLength(1);
    expect(state.mappings[0].number).toBe(74);
    expect(state.mappings[0].targetKey).toBe('cutoff1');
  });

  it('drives the parameter from the learned CC and consumes the message', () => {
    const bridge = fakeBridge();
    learn = createMikroViusMidiLearn(bridge, { learnTimeoutMs: 0 });
    learn.start();
    bridge.sendBytes([0xb0, 74, 0]); // nothing learned yet: goes to the contract map
    learn.store.upsertMapping({ sourceType: 0, number: 74, targetIndex: CUTOFF_INDEX, targetKey: 'cutoff1' });

    expect(bridge.sendBytes([0xb0, 74, 100])).toBe(true);
    const spec = MIKROVIUS_PARAM_SPECS[CUTOFF_INDEX];
    expect(bridge.params.cutoff1).toBe(paramValueFromNorm(spec, 100 / 127));
  });

  it('keeps a separate map for each patch', () => {
    const bridge = fakeBridge('Patch A');
    learn = createMikroViusMidiLearn(bridge, { learnTimeoutMs: 0 });
    learn.start();
    learn.store.upsertMapping({ sourceType: 0, number: 71, targetIndex: CUTOFF_INDEX, targetKey: 'cutoff1' });
    expect(localStorage.getItem(midiLearnStorageKey('Patch A'))).toBeTruthy();

    bridge.setPreset('Patch B');
    expect(learn.store.getState().mappings).toHaveLength(0);

    learn.store.upsertMapping({ sourceType: 0, number: 72, targetIndex: CUTOFF_INDEX, targetKey: 'cutoff1' });
    expect(learn.store.getState().mappings[0].number).toBe(72);

    bridge.setPreset('Patch A');
    expect(learn.store.getState().mappings).toHaveLength(1);
    expect(learn.store.getState().mappings[0].number).toBe(71);
  });

  it('shows the map as a table in the drawer', () => {
    const bridge = fakeBridge();
    learn = createMikroViusMidiLearn(bridge, { learnTimeoutMs: 0 });
    learn.start();
    learn.store.upsertMapping({ sourceType: 0, number: 74, targetIndex: CUTOFF_INDEX, targetKey: 'cutoff1' });

    learn.openDrawer();
    const overlay = document.querySelector('.abd-midi-drawer-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay.querySelectorAll('.abd-midi-row')).toHaveLength(1);
    expect(overlay.textContent).toContain('CC 74');
    expect(overlay.textContent).toContain('Cutoff 1');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(overlay.style.display).toBe('none');
  });

  it('gives synth controls a parameter index for the right-click menu', () => {
    const spec = MIKROVIUS_PARAM_SPECS[CUTOFF_INDEX];
    document.body.innerHTML = `<div data-param-id="${spec.key}"></div>`;
    expect(annotateParamIndexes(document)).toBe(1);
    expect(document.querySelector('[data-param-id]').getAttribute('data-param-index')).toBe(String(CUTOFF_INDEX));
  });

  it('reads CC, channel pressure and pitch bend into learn inputs', () => {
    expect(midiMessageToLearnInput([0xb3, 74, 12])).toMatchObject({ sourceType: 0, channel: 4, number: 74, rawValue: 12 });
    expect(midiMessageToLearnInput([0xd0, 90])).toMatchObject({ sourceType: 2, number: 0, rawValue: 90 });
    expect(midiMessageToLearnInput([0xe1, 0x00, 0x40]).sourceType).toBe(3);
    expect(midiMessageToLearnInput([0xb0, 99, 1])).toBeNull();
  });
});
