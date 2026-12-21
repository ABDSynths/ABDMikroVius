// @vitest-environment node
/**
 * @file Tests/mikroViusPluginRanges.test.js
 * Source/Plugin/MikroViusParamSpecs.h drives host automation; the UI table drives
 * the controls. A range that only one of them knows sends the host a value the
 * control cannot show (fx_mode reached 26, arp_mode 127). Compare the two tables.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusBlocks.js';

const header = readFileSync(new URL('../Source/Plugin/MikroViusParamSpecs.h', import.meta.url), 'utf8');

const plugin = [...header.matchAll(
  /ParamSpecInit\{\s*(\d+),\s*"([a-z0-9_]+)",\s*"([^"]*)",\s*"[^"]*",\s*(\d+),\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+),/g,
)].map((m) => ({ id: Number(m[1]), key: m[2], name: m[3], min: Number(m[5]), max: Number(m[6]) }));

const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();

const ui = new Map(MIKROVIUS_PARAM_SPECS.map((s) => [s.key, s]));

describe('MikroVius plugin parameter ranges', () => {
  it('the plugin and the UI expose the same keys', () => {
    expect(plugin.length).toBe(146);
    expect(ui.size).toBe(146);
    expect(plugin.map((p) => p.key).sort()).toEqual([...ui.keys()].sort());
  });

  it('every plugin range matches the UI range', () => {
    const wrong = [];
    for (const p of plugin) {
      const spec = ui.get(p.key);
      if (p.min !== spec.min) wrong.push(`${p.key}: min ${p.min} != UI ${spec.min}`);
      if (p.max !== spec.max) wrong.push(`${p.key}: max ${p.max} != UI ${spec.max}`);
    }
    expect(wrong).toEqual([]);
  });

  it('parameter ids are unique', () => {
    const ids = plugin.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every parameter has a name and no two share it', () => {
    const bad = plugin.filter((p) => !p.name.trim() || p.name !== p.name.trim()).map((p) => `${p.key}: "${p.name}"`);
    expect(bad).toEqual([]);
    const seen = new Map();
    const dup = [];
    for (const p of plugin) {
      const n = norm(p.name);
      if (seen.has(n)) dup.push(`${seen.get(n)} and ${p.key} are both "${p.name}"`);
      else seen.set(n, p.key);
    }
    expect(dup).toEqual([]);
  });

  it('no name hides another in a host list', () => {
    // A longer name may only extend a shorter one with a new word ("Analog Boost"
    // vs "Analog Boost Tune"). A unit or punctuation alone would read the same.
    const hidden = [];
    for (const a of plugin) {
      for (const b of plugin) {
        const na = norm(a.name);
        const nb = norm(b.name);
        if (a === b || !nb.startsWith(na)) continue;
        const extra = nb.slice(na.length).trim();
        if (!/^[a-z][a-z0-9 ()%./-]*$/i.test(extra) || extra.length < 2) hidden.push(`${a.key} "${a.name}" hides ${b.key} "${b.name}"`);
      }
    }
    expect(hidden).toEqual([]);
  });
});
