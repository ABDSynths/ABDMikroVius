#!/usr/bin/env node
/**
 * @file tools/gen_mv_tables.mjs
 * Writes the three tables of MikroVius from one source of truth:
 *   - the kSpecs block of Source/Plugin/MikroViusParamSpecs.h (host automation)
 *   - the kParamMap block of MikroViusPatch.cpp (patch key -> byte)
 *   - the Init block of MikroViusFactoryPresets.cpp (byte values of the Init patch)
 *
 * Ranges, defaults and choices come from mikroViusBlocks.js. What the UI does
 * not carry (parameter ids, host names, modules, key map order, bytes the Init
 * patch writes outside the map) lives in Source/Plugin/MikroViusParamMeta.json.
 *
 * Tests/mikroViusGeneratedTables.test.js runs this file in --check mode and
 * fails when a generated block was edited by hand or when the UI moved on.
 *
 * Usage: node tools/gen_mv_tables.mjs [--check]
 */

import { readFileSync, writeFileSync } from 'node:fs';

const repo = new URL('../', import.meta.url);
const shared = new URL('../node_modules/@abdsynths/shared/', import.meta.url);

const FILES = {
  header: new URL('Source/Plugin/MikroViusParamSpecs.h', repo),
  meta: new URL('Source/Plugin/MikroViusParamMeta.json', repo),
  map: new URL('Code/SynthEngines/MikroVius/MikroViusPatch.cpp', shared),
  init: new URL('Code/SynthEngines/MikroVius/MikroViusFactoryPresets.cpp', shared),
  patchH: new URL('Code/SynthEngines/MikroVius/MikroViusPatch.h', shared),
  ui: new URL('Components/SynthEngines/MikroVius/mikroViusBlocks.js', shared),
  byteKeys: new URL('Components/SynthEngines/MikroVius/mikroViusByteKeys.js', shared),
};

const MARK = {
  header: ['// >>> GENERATED kSpecs: tools/gen_mv_tables.mjs (no editar a mano) >>>',
           '// <<< END GENERATED kSpecs <<<'],
  map: ['// >>> GENERATED kParamMap: tools/gen_mv_tables.mjs (no editar a mano) >>>',
        '// <<< END GENERATED kParamMap <<<'],
  init: ['// >>> GENERATED Init: tools/gen_mv_tables.mjs (no editar a mano) >>>',
         '// <<< END GENERATED Init <<<'],
};

// param::kX values from MikroViusPatch.h (page B is written as kPageB + N).
// Only the param namespace: shimmer::kWidth reuses the number 5.
function readConsts(text) {
  const paramBlock = text.slice(text.indexOf('namespace param'), text.indexOf('} // namespace param'));
  const consts = new Map();
  for (const m of paramBlock.matchAll(/inline constexpr int (k\w+) = ([^;]+);/g)) {
    const expr = m[2].replace(/\bkPageB\b/g, '128');
    if (/^[\d\s+*-]+$/.test(expr)) consts.set(m[1], Function(`return (${expr})`)());
  }
  return consts;
}

const q = (s) => `"${s}"`;

function specRows(meta, specs) {
  const missing = [];
  const rows = [];
  for (const row of meta.specs) {
    const ui = specs.get(row.key);
    if (!ui) { missing.push(row.key); continue; }
    if (ui.min !== row.min || ui.max !== row.max) {
      // The UI range wins; the meta only carries what the UI does not know.
      rows.push({ ...row, min: ui.min, max: ui.max, def: ui.default });
    } else {
      rows.push({ ...row, def: ui.default });
    }
  }
  return { rows, missing };
}

function headerBlock(meta, specs) {
  const { rows, missing } = specRows(meta, specs);
  if (missing.length) throw new Error(`mikroViusBlocks.js has no spec for: ${missing.join(', ')}`);
  const out = [MARK.header[0]];
  for (const r of rows) {
    if (r.note) out.push(...r.note.split('\n'));
    // Host parsers split on these commas: keep one after every field.
    const key = `${q(r.key)},`.padEnd(20);
    const name = `${q(r.name)},`.padEnd(32);
    const module = `${q(r.module)},`.padEnd(8);
    out.push(`    ParamSpecInit{ ${r.id}, ${key} ${name} ${module} ${r.groupId}, ${r.min}, ${r.max}, ${r.def}, ${r.flags} },`);
  }
  out.push(`    ${MARK.header[1]}`);
  return out.join('\n');
}

function mapBlock(meta, byteOf, consts, shimKeys) {
  const byteByKey = new Map([...byteOf].map(([byte, key]) => [key, byte]));
  const constByValue = new Map();
  for (const [name, value] of consts) {
    if (!constByValue.has(value)) constByValue.set(value, []);
    constByValue.get(value).push(name);
  }
  const seen = new Set();
  const out = [MARK.map[0]];
  for (const key of meta.mapOrder) {
    if (seen.has(key)) throw new Error(`kParamMap lists ${key} twice`);
    seen.add(key);
    if (shimKeys.includes(key)) {
      out.push(`    { ${q(key)}, shimmer::${shimConst(key)}, true },`);
      continue;
    }
    const byte = byteByKey.get(key);
    if (byte === undefined) throw new Error(`kParamMap key ${key} has no byte in mikroViusByteKeys.js`);
    const names = constByValue.get(byte) ?? [];
    if (names.length !== 1) throw new Error(`byte ${byte} (${key}) matches ${names.length} param consts: ${names.join(', ')}`);
    const note = meta.mapNotes?.[key] ? ` ${meta.mapNotes[key]}` : '';
    out.push(`    { ${q(key)}, param::${names[0]} },${note}`);
  }
  const unknown = [...byteByKey.keys()].filter((k) => !seen.has(k));
  if (unknown.length) throw new Error(`mikroViusByteKeys.js has keys the map does not list: ${unknown.join(', ')}`);
  out.push(`    ${MARK.map[1]}`);
  return out.join('\n');
}

const shimConst = (key) => ({
  shimmer_amount: 'kAmount', shimmer_layers: 'kLayers', shimmer_grain: 'kGrain', shimmer_tone: 'kTone',
  shimmer_mod: 'kModulation', shimmer_width: 'kWidth', shimmer_tail: 'kTail', shimmer_swell: 'kSwell',
}[key]);

function initBlock(meta, byteOf, specs, consts) {
  const bytes = new Array(256).fill(0);
  for (const [byte, key] of byteOf) {
    const ui = specs.get(key);
    if (!ui) throw new Error(`Init byte ${byte}: mikroViusBlocks.js has no spec for ${key}`);
    bytes[byte] = meta.initOverrides[key] ?? ui.default;
  }
  for (const [byte, value] of Object.entries(meta.initExtras)) bytes[Number(byte)] = value;

  const constByValue = new Map();
  for (const [name, value] of consts) if (!constByValue.has(value)) constByValue.set(value, name);
  const line = (byte) => {
    const name = constByValue.get(byte) ?? `/* byte ${byte} */`;
    return `b[param::${name}] = ${bytes[byte]};`;
  };
  const out = [MARK.init[0]];
  const order = [...byteOf.keys()].sort((a, b) => a - b)
    .concat(Object.keys(meta.initExtras).map(Number).sort((a, b) => a - b));
  for (let i = 0; i < order.length; i += 4) {
    out.push(`    ${order.slice(i, i + 4).map(line).join(' ')}`);
  }
  out.push(`    p.shim = { ${meta.initShimmer.join(', ')} };`);
  out.push(`    ${MARK.init[1]}`);
  return out.join('\n');
}

function replaceBlock(text, marks, block, file) {
  const start = text.indexOf(marks[0]);
  const end = text.indexOf(marks[1]);
  if (start < 0 || end < 0) throw new Error(`${file}: generated markers not found`);
  return text.slice(0, start) + block + text.slice(end + marks[1].length);
}

function extractBlock(text, marks, file) {
  const start = text.indexOf(marks[0]);
  const end = text.indexOf(marks[1]);
  if (start < 0 || end < 0) throw new Error(`${file}: generated markers not found`);
  return text.slice(start, end + marks[1].length);
}

export async function buildTables() {
  const meta = JSON.parse(readFileSync(FILES.meta, 'utf8'));
  const { MIKROVIUS_PARAM_SPECS } = await import(FILES.ui);
  const { BYTE_TO_KEY, SHIM_KEYS } = await import(FILES.byteKeys);
  const specs = new Map(MIKROVIUS_PARAM_SPECS.map((s) => [s.key, s]));
  const consts = readConsts(readFileSync(FILES.patchH, 'utf8'));
  const byteOf = new Map(BYTE_TO_KEY);
  return {
    'Source/Plugin/MikroViusParamSpecs.h': headerBlock(meta, specs),
    'node_modules/@abdsynths/shared/Code/SynthEngines/MikroVius/MikroViusPatch.cpp':
      mapBlock(meta, byteOf, consts, [...SHIM_KEYS]),
    'node_modules/@abdsynths/shared/Code/SynthEngines/MikroVius/MikroViusFactoryPresets.cpp':
      initBlock(meta, byteOf, specs, consts),
  };
}

const TARGETS = [
  ['Source/Plugin/MikroViusParamSpecs.h', FILES.header, MARK.header],
  ['node_modules/@abdsynths/shared/Code/SynthEngines/MikroVius/MikroViusPatch.cpp', FILES.map, MARK.map],
  ['node_modules/@abdsynths/shared/Code/SynthEngines/MikroVius/MikroViusFactoryPresets.cpp', FILES.init, MARK.init],
];

export function check() {
  return buildTables().then((blocks) => {
    const problems = [];
    for (const [name, url, marks] of TARGETS) {
      const text = readFileSync(url, 'utf8');
      const current = extractBlock(text, marks, name);
      if (current !== blocks[name]) problems.push(name);
    }
    return problems;
  });
}

export function write() {
  return buildTables().then((blocks) => {
    for (const [name, url, marks] of TARGETS) {
      const text = readFileSync(url, 'utf8');
      writeFileSync(url, replaceBlock(text, marks, blocks[name], name));
    }
    return TARGETS.map(([name]) => name);
  });
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href;
if (isMain) {
  const checkOnly = process.argv.includes('--check');
  if (checkOnly) {
    const problems = await check();
    if (problems.length) {
      console.error('GENERATED TABLES ARE OUT OF DATE:');
      for (const p of problems) console.error(`  ${p}`);
      console.error('Run: node tools/gen_mv_tables.mjs');
      process.exit(1);
    }
    console.log('generated tables are up to date');
  } else {
    for (const name of await write()) console.log(`wrote ${name}`);
  }
}
