// @vitest-environment node
/**
 * @file Tests/mikroViusRetiredKeys.test.js
 * Old JSON presets use key names that left kParamMap (docs/SYSEX_AND_PARAMS.md 3.2).
 * Loading them must keep every value: either move it to the live control, or keep
 * it in the raw patch byte when the byte has no control (lfo1_mode, lfo2_mode).
 */

import { describe, expect, it } from 'vitest';
import { MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusBlocks.js';
import { BYTE_TO_KEY } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusByteKeys.js';
import {
  MIKROVIUS_RETIRED_KEYS, encodeMikroViusSingleSyx, migrateMikroViusParams, parseMikroViusSyxBuffer,
} from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusSysexCodec.js';

const liveKeys = new Set(MIKROVIUS_PARAM_SPECS.map((s) => s.key));
const keyByByte = new Map(BYTE_TO_KEY);
const entries = Object.entries(MIKROVIUS_RETIRED_KEYS);

// Every retired key with a value the preset can carry, both kinds in one object.
const oldPreset = {
  cutoff: 96, resonance: 20, volume: 100,
  attack: 3, decay: 44, sustain: 88, release: 33,
  lfo1_mode: 45, lfo2_mode: 71,
};

describe('retired key migration table', () => {
  it('names every retired key once and never a live one', () => {
    expect(entries.map(([old]) => old)).toEqual([
      'cutoff', 'resonance', 'volume', 'attack', 'decay', 'sustain', 'release', 'lfo1_mode', 'lfo2_mode',
    ]);
    for (const [old] of entries) expect(liveKeys.has(old), old).toBe(false);
  });

  it('points to a live control, or to a byte that no control owns', () => {
    for (const [old, target] of entries) {
      const raw = /^byte_(\d+)$/.exec(target);
      if (raw) {
        const idx = Number(raw[1]);
        expect(idx, target).toBeLessThan(256);
        expect(keyByByte.has(idx), `${old} -> ${target} is owned by ${keyByByte.get(idx)}`).toBe(false);
      } else {
        expect(liveKeys.has(target), `${old} -> ${target}`).toBe(true);
      }
    }
  });

  it('moves every value and drops the old names', () => {
    const out = migrateMikroViusParams(oldPreset);
    expect(out).toEqual({
      cutoff1: 96, reso1: 20, patch_volume: 100,
      amp_attack: 3, amp_decay: 44, amp_sustain: 88, amp_release: 33,
      byte_70: 45, byte_82: 71,
    });
  });

  it('keeps a value already stored under the new name', () => {
    const out = migrateMikroViusParams({ cutoff: 96, cutoff1: 12, lfo1_mode: 45, byte_70: 9 });
    expect(out.cutoff1).toBe(12);
    expect(out.byte_70).toBe(9);
    expect(out.cutoff).toBeUndefined();
    expect(out.lfo1_mode).toBeUndefined();
  });

  it('is stable when it runs twice', () => {
    const once = migrateMikroViusParams(oldPreset);
    expect(migrateMikroViusParams(once)).toEqual(once);
  });

  it('leaves keys it does not know', () => {
    expect(migrateMikroViusParams({ gate: 1, cutoff: 12 })).toEqual({ gate: 1, cutoff1: 12 });
  });
});

describe('retired bytes survive a patch save', () => {
  it('writes lfo1_mode to byte 70 and lfo2_mode to byte 82', () => {
    const msg = encodeMikroViusSingleSyx('Old Preset', migrateMikroViusParams(oldPreset));
    const [patch] = parseMikroViusSyxBuffer(msg);
    expect(patch.bytes[70]).toBe(45);
    expect(patch.bytes[82]).toBe(71);
    expect(patch.params.lfo1_mode).toBeUndefined();
    expect(patch.name).toBe('Old Preset');
  });

  it('loads and saves back the same bytes', () => {
    const first = parseMikroViusSyxBuffer(
      encodeMikroViusSingleSyx('Old Preset', migrateMikroViusParams(oldPreset)),
    )[0];
    const second = parseMikroViusSyxBuffer(
      encodeMikroViusSingleSyx(first.name, migrateMikroViusParams(first.params)),
    )[0];
    expect(second.bytes).toEqual(first.bytes);
  });

  it('reads a retired control back through its new name', () => {
    const msg = encodeMikroViusSingleSyx('Old Preset', migrateMikroViusParams({ cutoff: 99, volume: 77 }));
    const [patch] = parseMikroViusSyxBuffer(msg);
    expect(patch.params.cutoff1).toBe(99);
    expect(patch.params.patch_volume).toBe(77);
  });
});
