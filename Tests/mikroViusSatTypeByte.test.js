// @vitest-environment jsdom
/**
 * @file Tests/mikroViusSatTypeByte.test.js
 * A patch can hold sat_type (byte 49) = 12, the twin of the 'LP' entry (byte 11).
 * The host reads a stepped value back from its normalized form, so the control sees
 * the twin 11 again. Choosing Off and coming back to LP must write 12, not 11.
 */

import { describe, expect, it } from 'vitest';
import { MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusBlocks.js';
import { mountKitSegmented, mountKitSelect } from '@abdsynths/shared/components/UnitKit/unitKitControls.js';

const spec = (key) => MIKROVIUS_PARAM_SPECS.find((s) => s.key === key);

function mountSelect(key) {
  const writes = [];
  const callbacks = new Map();
  const scope = { register(k, control, onEngine) { callbacks.set(k, onEngine); } };
  // patchRevision stands in for the bridge counter that rises on a patch load.
  const bridge = { patchRevision: 1, setParam(k, v) { writes.push([k, v]); } };
  const host = document.createElement('div');
  document.body.appendChild(host);
  const { control } = mountKitSelect(host, scope, bridge, spec(key));
  return { control, writes, bridge, sync: (raw) => callbacks.get(key)(raw) };
}

const shown = (control) => control.field.options[control.field.selectedIndex].textContent.trim();

// The control the plugin really draws for sat_type is the segmented group.
function mountSegment(key) {
  const writes = [];
  const callbacks = new Map();
  const scope = { register(k, control, onEngine) { callbacks.set(k, onEngine); } };
  const bridge = { patchRevision: 1, setParam(k, v) { writes.push([k, v]); } };
  const host = document.createElement('div');
  document.body.appendChild(host);
  const { cell, control } = mountKitSegmented(host, scope, bridge, spec(key));
  const buttons = () => [...cell.querySelectorAll('button[data-index]')];
  return {
    control,
    writes,
    bridge,
    sync: (raw) => callbacks.get(key)(raw),
    click: (idx) => buttons()[idx].click(),
    shownIdx: () => buttons().findIndex((b) => b.getAttribute('aria-checked') === 'true'),
  };
}

describe('MikroVius sat_type keeps the patch byte', () => {
  it('a patch with byte 12 keeps 12 after Off and back to LP', () => {
    const sel = mountSelect('sat_type');
    const pick = (idx) => {
      sel.control.field.value = `${idx}`;
      sel.control.field.dispatchEvent(new Event('change'));
    };

    sel.sync(12);
    expect(shown(sel.control)).toBe('LP');
    // The host reads the stepped value back: a float, then the twin byte 11.
    sel.sync(11.999999);
    expect(shown(sel.control)).toBe('LP');
    sel.sync(11);
    expect(shown(sel.control)).toBe('LP');

    pick(0); // Off
    expect(sel.writes).toEqual([['sat_type', 0]]);
    sel.sync(0); // the engine echoes the new byte
    pick(10); // the LP entry
    expect(sel.writes).toEqual([['sat_type', 0], ['sat_type', 12]]);
    expect(shown(sel.control)).toBe('LP');
  });

  it('the segmented control keeps 12 too, even when the host echoes 11', () => {
    const seg = mountSegment('sat_type');
    seg.sync(12);
    expect(seg.shownIdx()).toBe(10); // LP
    seg.sync(11); // the host read the stepped value back: the twin byte
    expect(seg.shownIdx()).toBe(10);
    seg.click(0); // Off
    expect(seg.writes).toEqual([['sat_type', 0]]);
    seg.sync(0);
    seg.click(10); // LP
    expect(seg.writes).toEqual([['sat_type', 0], ['sat_type', 12]]);
    expect(seg.shownIdx()).toBe(10);
  });

  it('the segmented control of a patch with byte 11 writes 11', () => {
    const seg = mountSegment('sat_type');
    seg.sync(11);
    expect(seg.shownIdx()).toBe(10);
    seg.click(0);
    seg.sync(0);
    seg.click(10);
    expect(seg.writes).toEqual([['sat_type', 0], ['sat_type', 11]]);
  });

  it('a patch with byte 11 still writes 11 when the alias entry comes back', () => {
    const sel = mountSelect('sat_type');
    const pick = (idx) => {
      sel.control.field.value = `${idx}`;
      sel.control.field.dispatchEvent(new Event('change'));
    };

    sel.sync(11);
    expect(shown(sel.control)).toBe('LP');
    pick(0);
    sel.sync(0);
    pick(10);
    expect(sel.writes).toEqual([['sat_type', 0], ['sat_type', 11]]);
  });

  it('a second patch with byte 11 forgets the 12 of the first patch', () => {
    // Load a patch with 12, then another with 11. Byte 11 and byte 12 both show
    // LP, so the second load may bring no echo for this control.
    const sel = mountSelect('sat_type');
    const pick = (idx) => {
      sel.control.field.value = `${idx}`;
      sel.control.field.dispatchEvent(new Event('change'));
    };

    sel.sync(12);
    expect(shown(sel.control)).toBe('LP');

    sel.bridge.patchRevision += 1; // the second patch arrives
    sel.sync(11);
    expect(shown(sel.control)).toBe('LP');

    pick(0); // Off
    sel.sync(0); // the engine echoes the new byte
    pick(10); // LP
    expect(sel.writes).toEqual([['sat_type', 0], ['sat_type', 11]]);
  });

  it('a second patch forgets the twin byte even with no echo for this control', () => {
    // Same load, but the control gets no value from the host before the click.
    const sel = mountSelect('sat_type');
    const pick = (idx) => {
      sel.control.field.value = `${idx}`;
      sel.control.field.dispatchEvent(new Event('change'));
    };

    sel.sync(12);
    sel.bridge.patchRevision += 1;
    pick(0);
    pick(10);
    expect(sel.writes).toEqual([['sat_type', 0], ['sat_type', 11]]);
  });

  it('the segmented control also forgets the twin byte on a new patch', () => {
    const seg = mountSegment('sat_type');
    seg.sync(12);
    expect(seg.shownIdx()).toBe(10);
    seg.bridge.patchRevision += 1;
    seg.sync(11);
    seg.click(0);
    seg.sync(0);
    seg.click(10);
    expect(seg.writes).toEqual([['sat_type', 0], ['sat_type', 11]]);
  });
});
