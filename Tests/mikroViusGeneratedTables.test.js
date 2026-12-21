// @vitest-environment node
/**
 * @file Tests/mikroViusGeneratedTables.test.js
 * Three tables must agree with mikroViusBlocks.js: the host table
 * (Source/Plugin/MikroViusParamSpecs.h), the patch key map and the Init patch
 * of the DSP. tools/gen_mv_tables.mjs writes all three from that file plus
 * Source/Plugin/MikroViusParamMeta.json, and this test fails when a generated
 * block was edited by hand or when the UI moved on without a new generation.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusBlocks.js';
import { BYTE_TO_KEY } from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusByteKeys.js';
import { buildTables, check } from '../tools/gen_mv_tables.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const MARK = {
  header: ['// >>> GENERATED kSpecs: tools/gen_mv_tables.mjs (no editar a mano) >>>',
           '// <<< END GENERATED kSpecs <<<'],
  map: ['// >>> GENERATED kParamMap: tools/gen_mv_tables.mjs (no editar a mano) >>>',
        '// <<< END GENERATED kParamMap <<<'],
  init: ['// >>> GENERATED Init: tools/gen_mv_tables.mjs (no editar a mano) >>>',
         '// <<< END GENERATED Init <<<'],
};
const shared = 'node_modules/@abdsynths/shared/Code/SynthEngines/MikroVius/';

const block = (text, marks) => {
  const start = text.indexOf(marks[0]);
  const end = text.indexOf(marks[1]);
  return start < 0 || end < 0 ? '' : text.slice(start, end + marks[1].length);
};

describe('MikroVius generated tables', () => {
  it('the three generated blocks match mikroViusBlocks.js', async () => {
    // Regenerating in memory and comparing here is what fails when a value was
    // typed into a generated block instead of into the UI table.
    const problems = await check();
    expect(problems, 'run: node tools/gen_mv_tables.mjs').toEqual([]);
  });

  it('every file carries its generated block', async () => {
    const tables = await buildTables();
    expect(block(read('Source/Plugin/MikroViusParamSpecs.h'), MARK.header))
      .toBe(tables['Source/Plugin/MikroViusParamSpecs.h']);
    expect(block(read(`${shared}MikroViusPatch.cpp`), MARK.map))
      .toBe(tables[`${shared}MikroViusPatch.cpp`]);
    expect(block(read(`${shared}MikroViusFactoryPresets.cpp`), MARK.init))
      .toBe(tables[`${shared}MikroViusFactoryPresets.cpp`]);
  });

  it('the host table has one row per UI spec, with the UI range and default', () => {
    const header = read('Source/Plugin/MikroViusParamSpecs.h');
    const rows = [...header.matchAll(
      /ParamSpecInit\{\s*(\d+),\s*"([a-z0-9_]+)",\s*"[^"]*",\s*"[^"]*",\s*\d+,\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+),/g,
    )].map((m) => ({ id: Number(m[1]), key: m[2], min: Number(m[3]), max: Number(m[4]), def: Number(m[5]) }));
    expect(rows).toHaveLength(MIKROVIUS_PARAM_SPECS.length);
    const ui = new Map(MIKROVIUS_PARAM_SPECS.map((s) => [s.key, s]));
    const wrong = rows.filter((r) => {
      const s = ui.get(r.key);
      return !s || s.min !== r.min || s.max !== r.max || s.default !== r.def;
    }).map((r) => r.key);
    expect(wrong).toEqual([]);
  });

  it('the Init patch takes every mapped byte from the UI default', () => {
    // Bytes the UI owns follow the table; the four overrides and the non-mapped
    // bytes live in MikroViusParamMeta.json so the patch keeps its old sound.
    const meta = JSON.parse(read('Source/Plugin/MikroViusParamMeta.json'));
    const ui = new Map(MIKROVIUS_PARAM_SPECS.map((s) => [s.key, s]));
    const consts = new Map();
    const paramBlock = read(`${shared}MikroViusPatch.h`)
      .split('namespace param')[1].split('} // namespace param')[0];
    for (const m of paramBlock.matchAll(/inline constexpr int (k\w+) = ([^;]+);/g)) {
      const expr = m[2].replace(/\bkPageB\b/g, '128');
      if (/^[\d\s+*-]+$/.test(expr)) consts.set(m[1], Function(`return (${expr})`)());
    }
    const wrote = new Map();
    for (const m of block(read(`${shared}MikroViusFactoryPresets.cpp`), MARK.init)
      .matchAll(/b\[param::(k\w+)\] = (\d+);/g)) wrote.set(consts.get(m[1]), Number(m[2]));
    const wrong = [];
    for (const [byte, key] of new Map(BYTE_TO_KEY)) {
      const expected = meta.initOverrides[key] ?? ui.get(key)?.default;
      if (wrote.get(byte) !== expected) wrong.push(`${key} byte ${byte}: Init ${wrote.get(byte)}, expected ${expected}`);
    }
    expect(wrong).toEqual([]);
  });
});
