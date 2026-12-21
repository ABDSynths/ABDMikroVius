// @vitest-environment node
/**
 * @file Tests/mikroViusParamMap.test.js
 * Guard for the ABDMikroVius map: patch byte (read by the DSP) <-> patch key
 * (MikroViusPatch.cpp kParamMap) <-> UI control (MIKROVIUS_PARAM_SPECS).
 * It reads the engine sources directly, so a hole in the map fails here.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIKROVIUS_BLOCK_ROWS, MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusBlocks.js';
import { MIKROVIUS_RETIRED_KEYS, SHIM_KEYS, migrateMikroViusParams } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusSysexCodec.js';
import { BYTE_TO_KEY, SHIM_KEYS } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusByteKeys.js';
import { auditSelectRanges } from '../tools/mv_ui_param_audit.mjs';

const CODE_DIR = new URL('../node_modules/@abdsynths/shared/Code/SynthEngines/MikroVius/', import.meta.url);
// Bytes the engine owns instead of the patch: version, name, tempo and the page-B base.
// kLfo2Keyfollow (byte 84) is read by the DSP for LFO2 keyfollow (calcKfMul in
// MikroViusVoiceMod.cpp) but is not exposed as a patch parameter with a kParamMap
// entry / UI control, so it is treated like the other internal engine bytes.
const IGNORE = new Set(['kVersion', 'kNameStart', 'kTempo', 'kPageB', 'kLfo2Keyfollow']);
// Engine-level keys (not patch bytes) the UI may legitimately control.
const ENGINE_KEYS = new Set(['max_voices']);

// Constant -> byte offset (MikroViusPatch.h), following one alias level (kX = kY).
function readConstBytes() {
  const src = readFileSync(new URL('MikroViusPatch.h', CODE_DIR), 'utf8');
  const out = new Map();
  for (const [, name, raw] of src.matchAll(/inline constexpr int (k\w+)\s*=\s*([^;]+);/g)) {
    const expr = raw.trim().replace(/kPageB/g, '128');
    const alias = expr.match(/^(k\w+)$/);
    if (alias && out.has(alias[1])) out.set(name, out.get(alias[1]));
    else if (/^[\d\s+*-]+$/.test(expr)) out.set(name, Function(`return (${expr})`)());
  }
  return out;
}

// Default per key in Source/Plugin/MikroViusParamSpecs.h, the table the host reads.
const PLUGIN_DEFAULTS = new Map([...readFileSync(
  new URL('../Source/Plugin/MikroViusParamSpecs.h', import.meta.url), 'utf8',
).matchAll(/ParamSpecInit\{\s*\d+,\s*"([a-z0-9_]+)",\s*"[^"]*",\s*"[^"]*",\s*\d+,\s*-?[\d.]+,\s*-?[\d.]+,\s*(-?[\d.]+),/g)]
  .map((m) => [m[1], Number(m[2])]));

// Bytes the engine touches: b[param::kX], patch.bytes[param::kX], [param::kX].
function readEngineBytes() {
  const out = new Map(); // constName -> source files
  for (const file of readdirSync(CODE_DIR).filter((f) => /\.(cpp|h)$/.test(f))) {
    const src = readFileSync(new URL(file, CODE_DIR), 'utf8');
    for (const [, name] of src.matchAll(/(?:bytes\[|b\[|\[|::)param::(k\w+)\]?/g)) {
      if (!out.has(name)) out.set(name, new Set());
      out.get(name).add(file);
    }
  }
  return out;
}

// Key -> byte (kParamMap in MikroViusPatch.cpp). Shimmer bytes live in patch.shim.
function readParamKeys(byteOf) {
  const src = readFileSync(new URL('MikroViusPatch.cpp', CODE_DIR), 'utf8');
  const keyOf = new Map(); // constName -> key
  const byteOfKey = new Map();
  for (const [, key, ns, name] of src.matchAll(/\{\s*"([a-z0-9_]+)"\s*,\s*(param|shimmer)::(\w+)/g)) {
    if (ns === 'shimmer') { byteOfKey.set(key, 'shim'); continue; }
    keyOf.set(name, key);
    byteOfKey.set(key, byteOf.get(name));
  }
  return { keyOf, byteOfKey };
}

function buildReport() {
  const byteOf = readConstBytes();
  const reads = readEngineBytes();
  const { keyOf, byteOfKey } = readParamKeys(byteOf);
  const uiKeys = new Set(MIKROVIUS_PARAM_SPECS.map((s) => s.key));

  const rows = [];
  for (const [name, files] of reads) {
    if (IGNORE.has(name)) continue;
    rows.push({ name, byte: byteOf.get(name), key: keyOf.get(name), files: [...files].join(',') });
  }
  rows.sort((a, b) => (a.byte ?? 999) - (b.byte ?? 999));

  return {
    rows,
    specCount: MIKROVIUS_PARAM_SPECS.length,
    // DSP reads a byte that kParamMap cannot name.
    noKey: rows.filter((r) => !r.key),
    // kParamMap names a byte that no UI control writes.
    noUi: rows.filter((r) => r.key && !uiKeys.has(r.key)),
    // UI control writes a key the patch rejects.
    deadUi: MIKROVIUS_PARAM_SPECS.filter((s) => !ENGINE_KEYS.has(s.key)
      && !s.key.startsWith('byte_') && !s.key.startsWith('shim_') && byteOfKey.get(s.key) === undefined),
    // kParamMap key for a byte the engine never touches.
    unread: [...keyOf].filter(([name]) => !reads.has(name))
      .map(([name, key]) => ({ key, name, byte: byteOf.get(name) })),
  };
}

const report = buildReport();
const label = (r) => `${r.key ?? r.name} (byte ${r.byte})`;
const spec = (key) => MIKROVIUS_PARAM_SPECS.find((s) => s.key === key);
const dspSource = (file) => readFileSync(new URL(file, CODE_DIR), 'utf8');

describe('MikroVius DSP <-> patch key <-> UI control map', () => {
  it('parses the patch, the engine and the UI specs', () => {
    // If a regex stops matching, the lists below go quiet instead of failing.
    expect(report.rows.length).toBeGreaterThan(100);
    expect(report.specCount).toBeGreaterThan(100);
  });

  it('has a kParamMap key for every byte the DSP reads', () => {
    expect(report.noKey.map(label)).toEqual([]);
  });

  it('has a UI control for every patch key', () => {
    expect(report.noUi.map(label)).toEqual([]);
  });

  it('has no control and no key that go nowhere', () => {
    expect(report.deadUi.map((s) => s.key)).toEqual([]);
    expect(report.unread.map(label)).toEqual([]);
  });
});

// Keys shown in more than one block. Each one carries its canonical tab/block, so the
// flat list and every card agree on where the control lives.
const SHARED_KEYS = Object.freeze({
  dist_type: { tab: 'fx', block: 'dist_cho' },
  chorus_mix: { tab: 'fx', block: 'dist_cho' },
  fx_send: { tab: 'fx', block: 'space' },
  shimmer_amount: { tab: 'fx', block: 'space' },
});

describe('MikroVius shared specs report their canonical block', () => {
  it.each(Object.entries(SHARED_KEYS))('%s reports %j in MIKROVIUS_PARAM_SPECS', (key, where) => {
    const s = spec(key);
    expect({ tab: s.tab, block: s.block }).toEqual(where);
  });

  it('every copy of a shared key carries the same block', () => {
    const seen = [];
    for (const row of MIKROVIUS_BLOCK_ROWS) {
      for (const sec of row.sections) {
        const lists = [
          sec.basic, sec.expanded, sec.sharedBasic, sec.sharedExpanded,
          ...(sec.instances || []).flatMap((inst) => [inst.basic, inst.expanded]),
        ];
        for (const list of lists) {
          for (const s of list || []) {
            if (!SHARED_KEYS[s.key]) continue;
            // A copy must name its home itself; falling back to the section is the drift.
            seen.push({ key: s.key, where: { tab: s.tab, block: s.block }, expected: SHARED_KEYS[s.key] });
          }
        }
      }
    }
    expect(seen.length).toBeGreaterThanOrEqual(Object.keys(SHARED_KEYS).length * 2);
    const wrong = seen.filter((e) => e.where.tab !== e.expected.tab || e.where.block !== e.expected.block)
      .map((e) => `${e.key}: ${e.where.tab}/${e.where.block} is not ${e.expected.tab}/${e.expected.block}`);
    expect(wrong).toEqual([]);
  });
});

const selectSpecs = MIKROVIUS_PARAM_SPECS.filter((spec) => spec.role === 'select');
const choiceLabels = (spec) => (spec.choices || []).map((c) => String(typeof c === 'object' ? c.label : c).trim());

describe('MikroVius select labels', () => {
  it('never repeats a label and never hides one inside another', () => {
    expect(selectSpecs.length).toBeGreaterThan(10);
    const problems = [];
    for (const spec of selectSpecs) {
      const labels = choiceLabels(spec);
      const seen = new Set();
      for (const label of labels) {
        const low = label.toLowerCase();
        if (seen.has(low)) problems.push(`${spec.key}: "${label}" repeats`);
        seen.add(low);
        // 'LP' next to 'LP 11' hides which one is the plain mode: a label that
        // starts a numbered variant must carry its own number. 'Dist 1' /
        // 'Dist 10' pass (the digit follows at once) and 'Mono' / 'Mono (3)'
        // pass too (the suffix is a note, not a variant).
        for (const other of labels) {
          if (other.length > label.length && other.toLowerCase().startsWith(low)
            && /^\s+\d/.test(other.slice(label.length))) {
            problems.push(`${spec.key}: "${label}" hides inside "${other}"`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('retired keys migrate when a preset loads', () => {
  const liveKeys = new Set(MIKROVIUS_PARAM_SPECS.map((s) => s.key));

  it('maps every retired key to a live control or to a free raw byte', () => {
    const keyByByte = new Map(BYTE_TO_KEY);
    for (const [oldKey, target] of Object.entries(MIKROVIUS_RETIRED_KEYS)) {
      expect(liveKeys.has(oldKey), oldKey).toBe(false);
      const raw = /^byte_(\d+)$/.exec(target);
      if (raw) expect(keyByByte.has(Number(raw[1])), target).toBe(false);
      else expect(liveKeys.has(target), target).toBe(true);
    }
  });

  it('no retired key is back in kParamMap or in the UI table', () => {
    const { byteOfKey } = readParamKeys(readConstBytes());
    for (const oldKey of Object.keys(MIKROVIUS_RETIRED_KEYS)) {
      expect(byteOfKey.has(oldKey), `${oldKey} is back in kParamMap`).toBe(false);
      expect(liveKeys.has(oldKey), `${oldKey} is back in the UI table`).toBe(false);
    }
  });

  it('the parameter doc only names keys that exist', () => {
    const doc = readFileSync(new URL('../docs/SYSEX_AND_PARAMS.md', import.meta.url), 'utf8');
    const known = new Set([...liveKeys, ...Object.keys(MIKROVIUS_RETIRED_KEYS), ...SHIM_KEYS]);
    const lines = doc.split('\n');
    const tables = [];
    let current = null;
    for (const line of lines) {
      if (line.trim().startsWith('|')) {
        if (current === null) { current = []; tables.push(current); }
        current.push(line);
      } else current = null;
    }
    const unknown = [];
    const documented = new Set();
    for (const table of tables) {
      // Column 2 of the map table (page A/B), column 1 of the retired table.
      const column = /Claves WebUI/.test(table[0]) ? 1 : (/Clave retirada/.test(table[0]) ? 0 : -1);
      if (column < 0) continue;
      for (const row of table.slice(2)) {
        // split() leaves the empty ends of "| a | b |": drop them so the index is the column.
        const cells = row.split('|').slice(1, -1).map((c) => c.trim());
        for (const [, key] of (cells[column] ?? '').matchAll(/`([a-z][a-z0-9_]*)`/g)) {
          documented.add(key);
          if (!known.has(key)) unknown.push(key);
        }
      }
    }
    expect(unknown).toEqual([]);
    // The doc lists every retired key, so the table cannot grow in silence.
    for (const oldKey of Object.keys(MIKROVIUS_RETIRED_KEYS)) {
      expect(documented.has(oldKey), `${oldKey} is missing from the retired table`).toBe(true);
    }
  });

  it('a preset saved with retired keys keeps its values', () => {
    const saved = { cutoff: 96, resonance: 20, volume: 100, attack: 3, patch_volume: 90, gate: 1 };
    const migrated = migrateMikroViusParams(saved);
    const applied = {};
    for (const [key, value] of Object.entries(migrated)) if (liveKeys.has(key)) applied[key] = value;
    expect(applied).toEqual({ cutoff1: 96, reso1: 20, patch_volume: 90, amp_attack: 3 });
    expect(migrated.cutoff).toBeUndefined();
    expect(migrated.attack).toBeUndefined();
  });
});

describe('MikroVius plugin table', () => {
  it('every plugin default matches the UI default', () => {
    // A host creates the instance with the plugin defaults, before any patch arrives;
    // the panel starts from its own table. They must be the same number.
    const wrong = MIKROVIUS_PARAM_SPECS
      .filter((s) => PLUGIN_DEFAULTS.get(s.key) !== (s.default ?? 0))
      .map((s) => `${s.key}: plugin ${PLUGIN_DEFAULTS.get(s.key)} != UI ${s.default}`);
    expect(PLUGIN_DEFAULTS.size).toBe(MIKROVIUS_PARAM_SPECS.length);
    expect(wrong).toEqual([]);
  });
});

describe('MikroVius shimmer bytes', () => {
  it('SHIM_KEYS follows the shimmer enum of MikroViusPatch.h', () => {
    // The audit reads `p.shim = { ... }` in source order and pairs value i with
    // SHIM_KEYS[i]. A reorder on one side would compare a byte with the wrong control.
    const read = (name) => readFileSync(new URL(
      `../node_modules/@abdsynths/shared/Code/SynthEngines/MikroVius/${name}`,
      import.meta.url,
    ), 'utf8');
    const header = read('MikroViusPatch.h');
    const enumBlock = header.slice(header.indexOf('namespace shimmer'), header.indexOf('} // namespace shimmer'));
    const indexOfConst = new Map(
      [...enumBlock.matchAll(/inline constexpr int (k\w+) = (\d+);/g)].map((m) => [m[1], Number(m[2])]),
    );
    // `{ "shimmer_mod", shimmer::kModulation, true }` in kParamMap.
    const keyOfIndex = new Map(
      [...read('MikroViusPatch.cpp').matchAll(/\{\s*"([a-z0-9_]+)"\s*,\s*shimmer::(k\w+)\s*,\s*true/g)]
        .map((m) => [indexOfConst.get(m[2]), m[1]]),
    );
    const order = [...keyOfIndex.keys()].sort((a, b) => a - b);
    expect(order).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(order.map((i) => keyOfIndex.get(i))).toEqual([...SHIM_KEYS]);
  });
});

describe('MikroVius UI ranges follow the DSP', () => {
  it('the audit script exits 0 when there is no gap', () => {
    // The CI uses the exit code, not the printed text: 1 means a gap or a factory
    // byte outside its control, anything else would make the guard useless.
    const out = execFileSync(process.execPath, ['tools/mv_ui_param_audit.mjs'], {
      cwd: new URL('..', import.meta.url),
      encoding: 'utf8',
    });
    expect(out).toMatch(/\b0 short\b/);
    expect(out).toMatch(/\b0 outside their control\b/);
    expect(out).toMatch(/\b0 defaults off the Init patch\b/);
  });

  it('every spec default matches its Init byte', async () => {
    // A default the Init patch does not write, or writes with another number, makes a
    // fresh instance and the Init preset disagree.
    const { defaultGaps } = await auditSelectRanges();
    expect(defaultGaps.map((d) => `${d.key}: ${d.why}`)).toEqual([]);
  });

  it('every control covers the values the DSP compares', async () => {
    const { rows, gaps } = await auditSelectRanges();
    // FX Mode now reaches the pattern delays (5..7), so no control stops short of
    // the values the DSP compares. A new gap must show up here.
    expect(gaps.map((g) => `${g.key}: control ${g.control}, dsp ${g.dsp}, open ${g.openFrom}`))
      .toEqual([]);
    // A numeric control is checked too when the DSP compares its byte with numbers.
    const fm = rows.find((r) => r.key === 'fm_mode');
    expect(`${fm.key} ${fm.control} ${fm.dsp} ${fm.covered}`).toBe('fm_mode 0..3 1..3 true');
    // The dsp column shows the open part of the range: fx_mode continues right above
    // its closed high, and osc1_keyfollow has a hole between 0 and 127.
    const byK = (k) => rows.find((r) => r.key === k).dsp;
    expect(byK('fx_mode')).toBe('0..4+');
    expect(byK('osc1_keyfollow')).toBe('0..0,127..');
  });

  it('every Init and factory preset byte sits inside its control', async () => {
    const { presetChecked, presetGaps } = await auditSelectRanges();
    // Includes the shimmer arrays and the bytes written through a constant.
    expect(presetChecked).toBeGreaterThan(200);
    expect(presetGaps).toEqual([]);
  });

  it('every alias points to a value the select shows', () => {
    const problems = [];
    for (const s of selectSpecs) {
      const values = new Set(s.choices.map((c, i) => (typeof c === 'object' ? (c.value ?? i) : i)));
      for (const [from, to] of Object.entries(s.aliases ?? {})) {
        if (!values.has(Number(to))) problems.push(`${s.key}: alias ${from} -> ${to} is not shown`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('sat_type offers the 12 hardware types and leaves the DSP repeats out', () => {
    const sat = spec('sat_type');
    // The DSP repeats Rate at 10, LP at 12 and HP at 14 (applySaturation).
    expect(sat.aliases).toEqual({ 10: 9, 12: 11, 14: 13 });
    expect(dspSource('MikroViusVoiceRenderSetup.cpp')).not.toContain('case 15:');
  });

  it('filter2_mode offers only the 4 modes the DSP masks with & 3', () => {
    const filter2 = spec('filter2_mode');
    expect(filter2.choices).toEqual(['LP', 'HP', 'BP', 'BS']);
    expect(filter2.max).toBe(3);
    expect(dspSource('MikroViusVoiceRenderSetup.cpp')).toContain('kFilter2Mode] & 3');
  });

  // The byte each option writes, not how many options there are: a select with gaps
  // must be fixed by value. Each row: UI key, bytes in order, source file, DSP markers.
  const bytes = (n) => Array.from({ length: n }, (_, i) => i);
  const choiceValues = (s) => s.choices.map((c, i) => (typeof c === 'object' ? (c.value ?? i) : i));
  it.each([
    ['dist_type', bytes(15), 'MikroViusFx.cpp', ['kDistTrim[15]', 'std::clamp(distType, 0, 14)']],
    ['filter1_mode', bytes(8), 'MikroViusVoiceRenderSetup.cpp', ['std::min<int>(7, b[param::kFilter1Mode])']],
    ['filter_routing', bytes(4), 'MikroViusVoiceRenderSetup.cpp', ['b[param::kFilterRouting] & 3']],
    ['osc3_mode', bytes(4), 'MikroViusVoiceRender.cpp', ['o3Mode == 3']],
    // Byte 6 comes in the Init Saw dump; the DSP clamps it to the top mode, so it
    // is an alias of 5 and not a seventh option (checked below).
    ['phaser_mode', bytes(6), 'MikroViusFxInternal.h', ['kPhaserMaxModeIndex = 5', 'kFxMaxStages == 6']],
    ['key_mode', [0, 1, 2, 3, 4], 'MikroViusCoreNotes.cpp', ['keyMode >= 1 && keyMode <= 4', 'keyMode == 2 || keyMode == 4']],
    ['sat_type', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13], 'MikroViusVoiceRenderSetup.cpp', ['case 10: return Sat::processModeSample(x, Sat::Mode::RateReduce', 'case 11: case 12:', 'case 13: case 14:']],
  ])('%s offers exactly the bytes the DSP handles', (key, expected, file, markers) => {
    const s = spec(key);
    expect(s.role).toBe('select');
    expect(choiceValues(s)).toEqual(expected);
    expect([s.min, s.max]).toEqual([Math.min(...expected), Math.max(...expected)]);
    const dsp = dspSource(file);
    for (const marker of markers) expect(dsp).toContain(marker);
  });

  it('phaser_mode keeps byte 6 as an alias of 5', () => {
    const phaser = spec('phaser_mode');
    expect(phaser.aliases).toEqual({ 6: 5 });
    // Both bytes are six stages, so the select shows one entry and writes nothing.
    expect(dspSource('MikroViusFxInternal.h')).toContain('kPhaserMaxModeIndex = 5');
  });

  it('fm_mode stays inside the 4 values the DSP compares', () => {
    const fm = spec('fm_mode');
    expect(fm.role).toBe('continuous');
    expect([fm.min, fm.max]).toEqual([0, 3]);
    expect(dspSource('MikroViusVoiceRender.cpp')).toContain('fmMode == 3');
  });

  it('lfo3_dest has the 3 destinations the DSP checks', () => {
    const dest = spec('lfo3_dest');
    expect(dest.role).toBe('select');
    expect(dest.choices).toHaveLength(3);
    expect(dest.max).toBe(2);
    expect(dspSource('MikroViusVoiceMod.cpp')).toContain('d == 2');
  });

  it('delay_clock stops at the 19 clock divisions the mapper accepts', () => {
    const clock = spec('delay_clock');
    expect([clock.min, clock.max]).toEqual([0, 19]);
    expect(dspSource('MikroViusParamMapper.h')).toContain('clockByte <= 19');
  });
});

describe('plugin specs and UI controls share min and max', () => {
  const header = readFileSync(new URL('../Source/Plugin/MikroViusParamSpecs.h', import.meta.url), 'utf8');
  const plugin = [...header.matchAll(
    /ParamSpecInit\{\s*\d+,\s*"([a-z0-9_]+)",\s*"[^"]*",\s*"[^"]*",\s*\d+,\s*(-?[\d.]+),\s*(-?[\d.]+),/g,
  )].map((m) => ({ key: m[1], min: Number(m[2]), max: Number(m[3]) }));

  it('lists the same 146 keys on both sides', () => {
    expect(plugin).toHaveLength(146);
    expect(MIKROVIUS_PARAM_SPECS).toHaveLength(146);
    expect(plugin.map((p) => p.key).sort()).toEqual(MIKROVIUS_PARAM_SPECS.map((s) => s.key).sort());
  });

  it('matches min and max on every key', () => {
    const wrong = [];
    for (const p of plugin) {
      const ui = MIKROVIUS_PARAM_SPECS.find((s) => s.key === p.key);
      if (!ui) continue;
      if (p.min !== ui.min || p.max !== ui.max) {
        wrong.push(`${p.key}: plugin ${p.min}..${p.max} != UI ${ui.min}..${ui.max}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
