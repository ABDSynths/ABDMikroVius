// @vitest-environment jsdom
/**
 * @file Tests/mikroViusAliasRoundTrip.test.js
 * A SysEx patch can carry bytes the UI does not show: sat_type 10/12/14 (Rate/LP/HP
 * repeats). Loading one must show the twin label and must not rewrite the patch, so
 * decode -> show -> encode gives back the same 256 bytes. key_mode follows the
 * Schwung reference: Poly and Mono 1..4, bytes 0..4, each its own entry and no
 * alias, so 3 shows as Mono 3 and writes 3.
 */

import { describe, expect, it } from 'vitest';
import { MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusBlocks.js';
import {
  VIRUS_PATCH_SIZE, encodeMikroViusSingleSyx, parseMikroViusSyxBuffer,
} from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusSysexCodec.js';
import { mountKitSelect } from '@abdsynths/shared/components/UnitKit/unitKitControls.js';

const spec = (key) => MIKROVIUS_PARAM_SPECS.find((s) => s.key === key);

// Mounts the real select with a bridge that records every write.
function mountSelect(key) {
  const writes = [];
  const callbacks = new Map();
  const scope = { register(k, control, onEngine) { callbacks.set(k, onEngine); } };
  const bridge = { setParam(k, v) { writes.push([k, v]); } };
  const host = document.createElement('div');
  document.body.appendChild(host);
  const { control } = mountKitSelect(host, scope, bridge, spec(key));
  return { control, writes, sync: (raw) => callbacks.get(key)(raw) };
}

function patchWith(bytesAt) {
  const bytes = new Uint8Array(VIRUS_PATCH_SIZE);
  for (const [i, v] of Object.entries(bytesAt)) bytes[i] = v;
  return encodeMikroViusSingleSyx('', bytes);
}

const shown = (control) => control.field.options[control.field.value].textContent;

describe('MikroVius SysEx alias round trip', () => {
  it.each([
    [3, 11, 'Mono 3', 'LP'],
    [4, 12, 'Mono 4', 'LP'],
    [3, 14, 'Mono 3', 'HP'],
    [4, 11, 'Mono 4', 'LP'],
  ])('key_mode %i and sat_type %i show %s / %s and keep the patch', (km, sat, kmText, satText) => {
    const syx = patchWith({ 94: km, 49: sat });
    const [patch] = parseMikroViusSyxBuffer(syx);
    const keySel = mountSelect('key_mode');
    const satSel = mountSelect('sat_type');

    keySel.sync(patch.params.key_mode);
    satSel.sync(patch.params.sat_type);

    expect(shown(keySel.control)).toBe(kmText);
    expect(shown(satSel.control)).toBe(satText);
    expect(keySel.writes).toEqual([]);
    expect(satSel.writes).toEqual([]);

    const back = encodeMikroViusSingleSyx('', patch.params);
    const changed = [];
    for (let i = 0; i < VIRUS_PATCH_SIZE; i += 1) {
      if (back[9 + i] !== syx[9 + i]) changed.push(`${i}: ${syx[9 + i]} -> ${back[9 + i]}`);
    }
    expect(changed).toEqual([]);
    expect(back[9 + 94]).toBe(km);
    expect(back[9 + 49]).toBe(sat);
  });

  it('phase mode 6 (Init Saw) shows 6 St and keeps its byte', () => {
    // Stages = clamp(byte, 0, 5) + 1, so byte 6 and byte 5 are both six stages.
    // Byte 6 is an alias of 5: it shows as '6 St' and is never rewritten.
    const sel = mountSelect('phaser_mode');
    expect(sel.control.field.options).toHaveLength(6);
    sel.sync(6);
    expect(shown(sel.control)).toBe('6 St');
    expect(sel.control.field.value).toBe('5');
    expect(sel.writes).toEqual([]);
  });

  it('a byte the list does not show picks the nearest value, not the index', () => {
    const sel = mountSelect('phaser_mode');
    sel.sync(9);
    expect(shown(sel.control)).toBe('6 St');
    expect(sel.writes).toEqual([]);
  });

  it('a sat_type byte beyond the aliases shows the nearest value and writes nothing', () => {
    // sat_type holds 0..9, 11 and 13, and aliases 10/12/14. Byte 15 is none of those,
    // so the nearest value is 13 (HP) and the patch byte stays as it came in.
    const sel = mountSelect('sat_type');
    sel.sync(15);
    expect(shown(sel.control)).toBe('HP');
    expect(sel.control.field.value).toBe('11');
    expect(sel.writes).toEqual([]);
  });

  it('a key_mode byte that is not listed falls to the nearest entry', () => {
    // key_mode shows 0..4. Byte 9 is past the end, so the nearest value is Mono 4
    // (4), not the index 9 clamped to the end of the list.
    const sel = mountSelect('key_mode');
    sel.sync(9);
    expect(shown(sel.control)).toBe('Mono 4');
    expect(sel.control.field.value).toBe('4');
    expect(sel.writes).toEqual([]);
  });

  it('fx_mode shows OFF..PAT 3 and never rewrites the byte', () => {
    // Bytes 5..7 are the pattern delays: (mode & 1) picks ping-pong or cross and
    // (mode - 5) % 3 picks the left/right factor pair (MikroViusFxSpace.cpp).
    const sel = mountSelect('fx_mode');
    const labels = ['OFF', 'DLY', 'REV2', 'REV3', 'REV4', 'PAT 1', 'PAT 2', 'PAT 3'];
    for (let byte = 0; byte < labels.length; byte += 1) {
      sel.sync(byte);
      expect(shown(sel.control)).toBe(labels[byte]);
    }
    expect(sel.writes).toEqual([]);
  });

  it('a byte between two options falls to the nearest value, not the position', () => {
    // sat_type holds 0..9, 11 and 13, so byte 12 is not in the list. By value the
    // nearest is 11 ('LP'); by position it would be index 11 ('HP').
    const sel = mountSelect('sat_type');
    sel.sync(12);
    expect(shown(sel.control)).toBe('LP');
    expect(sel.writes).toEqual([]);
  });

  it('picking another phaser mode writes the entry value, not the position', () => {
    const sel = mountSelect('phaser_mode');
    sel.sync(6);
    sel.control.field.value = '2';
    sel.control.field.dispatchEvent(new Event('change'));
    expect(sel.writes).toEqual([['phaser_mode', 2]]);
  });

  it('touching the 6 St entry leaves the byte 6 of the patch alone', () => {
    // The list shows byte 6 as '6 St' (the same six stages as byte 5). Picking the
    // entry already on screen is not a change, so the patch keeps its 6.
    const sel = mountSelect('phaser_mode');
    sel.sync(6);
    sel.control.field.value = '5';
    sel.control.field.dispatchEvent(new Event('change'));
    expect(sel.writes).toEqual([]);
    expect(shown(sel.control)).toBe('6 St');
    // A different mode still writes its own byte.
    sel.control.field.value = '4';
    sel.control.field.dispatchEvent(new Event('change'));
    expect(sel.writes).toEqual([['phaser_mode', 4]]);
  });

  it('coming back to the 6 St entry writes the byte 6 the patch had', () => {
    const sel = mountSelect('phaser_mode');
    const pick = (idx) => {
      sel.control.field.value = `${idx}`;
      sel.control.field.dispatchEvent(new Event('change'));
    };
    sel.sync(6);
    pick(2);
    expect(sel.writes).toEqual([['phaser_mode', 2]]);
    sel.sync(2); // the engine echoes the new byte
    pick(5); // back to the '6 St' entry
    expect(sel.writes).toEqual([['phaser_mode', 2], ['phaser_mode', 6]]);
    expect(shown(sel.control)).toBe('6 St');
  });

  it.each([
    ['key_mode', 3, 3, 'Mono 3', 0, 0],
    ['key_mode', 4, 4, 'Mono 4', 1, 1],
    ['sat_type', 10, 9, 'Rate', 0, 0],
    // sat_type skips bytes 10 and 12, so its list has 10 entries for 0..9 and
    // then 'LP' (11) at index 10 and 'HP' (13) at index 11.
    ['sat_type', 12, 10, 'LP', 2, 2],
    ['sat_type', 14, 11, 'HP', 4, 4],
  ])('%s: choosing another entry and coming back writes the alias byte %i', (key, aliasByte, aliasIdx, aliasText, otherIdx, otherVal) => {
    // The same round trip as phaser_mode, on the other two selects with aliases:
    // sat_type 10/12/14 (Rate/LP/HP repeats).
    const sel = mountSelect(key);
    const pick = (idx) => {
      sel.control.field.value = `${idx}`;
      sel.control.field.dispatchEvent(new Event('change'));
    };
    sel.sync(aliasByte);
    expect(shown(sel.control)).toBe(aliasText);
    expect(sel.control.field.value).toBe(`${aliasIdx}`);
    pick(otherIdx);
    expect(sel.writes).toEqual([[key, otherVal]]);
    sel.sync(otherVal); // the engine echoes the new byte
    pick(aliasIdx); // back to the alias entry
    expect(sel.writes).toEqual([[key, otherVal], [key, aliasByte]]);
    expect(shown(sel.control)).toBe(aliasText);
  });

  it.each([
    ['key_mode', 1, 1, 'Mono 1'],
    ['sat_type', 9, 9, 'Rate'],
  ])('%s: a patch that came with byte %i keeps it when the alias entry comes back', (key, plainByte, plainIdx, plainText) => {
    // Nothing to restore here: the patch never had the alias byte.
    const sel = mountSelect(key);
    const pick = (idx) => {
      sel.control.field.value = `${idx}`;
      sel.control.field.dispatchEvent(new Event('change'));
    };
    sel.sync(plainByte);
    expect(shown(sel.control)).toBe(plainText);
    pick(0);
    expect(sel.writes).toEqual([[key, 0]]);
    sel.sync(0);
    pick(plainIdx);
    expect(sel.writes).toEqual([[key, 0], [key, plainByte]]);
  });

  it('a patch that came with byte 5 keeps 5 when the 6 St entry comes back', () => {
    // Nothing to restore here: the patch never had the alias byte.
    const sel = mountSelect('phaser_mode');
    const pick = (idx) => {
      sel.control.field.value = `${idx}`;
      sel.control.field.dispatchEvent(new Event('change'));
    };
    sel.sync(5);
    pick(2);
    sel.sync(2);
    pick(5);
    expect(sel.writes).toEqual([['phaser_mode', 2], ['phaser_mode', 5]]);
  });

  it('key_mode follows the Schwung reference: Poly and Mono 1..4, no alias, range 0..4', () => {
    // The reference lists five values with no alias, so byte 3 has its own entry
    // (Mono 3). Leaving to Poly and coming back writes 3 again. A byte past 4 is
    // clamped by the parameter range, not kept as an alias.
    const keySpec = spec('key_mode');
    expect(keySpec.choices.map((c) => c.value)).toEqual([0, 1, 2, 3, 4]);
    expect(keySpec.choices.map((c) => c.label)).toEqual(['Poly', 'Mono 1', 'Mono 2', 'Mono 3', 'Mono 4']);
    expect(keySpec.min).toBe(0);
    expect(keySpec.max).toBe(4);
    expect(keySpec.aliases).toBeUndefined();

    const sel = mountSelect('key_mode');
    const pick = (idx) => {
      sel.control.field.value = `${idx}`;
      sel.control.field.dispatchEvent(new Event('change'));
    };
    sel.sync(3);
    expect(shown(sel.control)).toBe('Mono 3');
    pick(0);
    sel.sync(0);
    pick(3);
    expect(sel.writes).toEqual([['key_mode', 0], ['key_mode', 3]]);
    expect(shown(sel.control)).toBe('Mono 3');
  });

  it('a byte with no entry in the list keeps its byte when the shown entry is picked', () => {
    // phaser_mode shows 0..5, so byte 9 falls to the last entry ('6 St'). Picking the
    // entry already on screen is not a change; the patch keeps its 9.
    const sel = mountSelect('phaser_mode');
    const pick = (idx) => {
      sel.control.field.value = `${idx}`;
      sel.control.field.dispatchEvent(new Event('change'));
    };
    sel.sync(9);
    expect(shown(sel.control)).toBe('6 St');
    pick(sel.control.field.value);
    expect(sel.writes).toEqual([]);
    // Choosing another entry does write its value.
    pick(0);
    expect(sel.writes).toEqual([['phaser_mode', 0]]);
  });
});
