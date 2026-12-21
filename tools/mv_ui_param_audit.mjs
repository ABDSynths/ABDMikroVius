#!/usr/bin/env node
/**
 * @file tools/mv_ui_param_audit.mjs
 * Audit for the range of the MikroVius select controls and of the numeric
 * controls whose byte the DSP compares with discrete values. This tool does not
 * check the byte -> key -> control map; Tests/mikroViusParamMap.test.js does that.
 *
 * The DSP evidence is read from masks (`b[kX] & 3`), clamps, bounds, open bounds
 * (`kX >= 5`), switch cases, and the body of a helper that receives the byte
 * (`toDelayMode(b[kDelayShape])`).
 * The bytes that MikroViusFactoryPresets.cpp writes (`b[param::kX] = 6;`) in the
 * Init patch and in every factory preset must also fall inside their control.
 * A control is short, or a preset byte is outside it, when the DSP can reach a
 * value the control cannot show. Either case makes this tool exit with 1.
 *
 * Usage: node tools/mv_ui_param_audit.mjs [--json]
 */

import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const engineDir = new URL('../node_modules/@abdsynths/shared/Code/SynthEngines/MikroVius/', import.meta.url);
const specsUrl = new URL('../node_modules/@abdsynths/shared/Components/SynthEngines/MikroVius/mikroViusBlocks.js', import.meta.url);
const codecUrl = new URL('../node_modules/@abdsynths/shared/Components/SynthEngines/MikroVius/mikroViusSysexCodec.js', import.meta.url);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nameRe = (name) => (/^\w+$/.test(name) ? `\\b${name}\\b` : escapeRe(name));
const mentions = (text, name) => new RegExp(nameRe(name)).test(text);

const readSources = () => readdirSync(engineDir)
  .filter((f) => /\.(?:cpp|h)$/.test(f))
  .map((name) => ({ name, src: readFileSync(new URL(name, engineDir), 'utf8') }));

// Patch key -> param const (`{ "key_mode", param::kKeyMode }`).
function readKeyMap(files) {
  const out = new Map();
  for (const { src } of files) {
    for (const [, key, name] of src.matchAll(/\{\s*"([a-z0-9_]+)"\s*,\s*param::(k\w+)/g)) out.set(name, key);
  }
  return out;
}

// `inline constexpr int kX = 5;` and `constexpr std::uint8_t kNeutral = 64;`.
function readConsts(files) {
  const out = new Map();
  for (const { src } of files) {
    for (const [, name, expr] of src.matchAll(/(?:inline )?constexpr (?:std::uint8_t|int) (k\w+)\s*=\s*([\d\s+*-]+);/g)) {
      out.set(name, Function(`return (${expr})`)());
    }
  }
  return out;
}

// Name -> param const for every assignment from a patch byte:
// `fmMode = b[param::kFmMode]`, `p.o3Mode = patch.bytes[param::kO3Mode]`.
function readAssignments(src) {
  const out = new Map();
  for (const [, lhs, key] of src.matchAll(/([\w.]+)\s*=\s*(?:static_cast<[^>]*>\(\s*)?(?:\w+\.?bytes|b)\[param::(k\w+)\]/g)) {
    out.set(lhs.split('.').pop(), key);
  }
  return out;
}

// Struct field -> param const (`p.fmMode = b[param::kFmMode]`), from every file, so a
// file that only reads the field still finds the byte.
function readFieldKeys(files) {
  const out = new Map();
  for (const { src } of files) for (const [lhs, key] of readAssignments(src)) out.set(lhs, key);
  return out;
}

// Names that hold a parameter byte in one file, plus the locals built from a struct
// field (`const int fmMode = p.fmMode, o3Mode = p.o3Mode;`).
function readNames(src, fields) {
  const names = readAssignments(src);
  for (const [, list] of src.matchAll(/(?:const\s+)?(?:int|auto|float)\s+([^;{}]+);/g)) {
    for (const [, lhs, field] of list.matchAll(/(\w+)\s*=\s*p\.(\w+)/g)) {
      if (fields.has(field)) names.set(lhs, fields.get(field));
    }
  }
  return names;
}

// Bytes MikroViusFactoryPresets.cpp writes in the Init patch or in a factory preset:
// `b[param::kX] = 6;`, `= kNeutral;` and `p.shim = { ... }`.
function readPresetBytes(files, consts, shimKeys) {
  const out = [];
  const file = files.find((f) => f.name === 'MikroViusFactoryPresets.cpp');
  if (!file) return out;
  const factoryAt = file.src.indexOf('getFactoryPreset(int');
  const names = [...file.src.matchAll(/p\.setName\("([^"]+)"\)/g)].map((m) => ({ at: m.index, name: m[1] }));
  const presetOf = (at) => (factoryAt < 0 || at < factoryAt
    ? 'Init'
    : names.filter((n) => n.at < at).pop()?.name ?? 'preset');
  const lineOf = (at) => file.src.slice(0, at).split('\n').length;
  for (const m of file.src.matchAll(/b\[param::(k\w+)\]\s*=\s*(\w+)\s*;/g)) {
    const value = /^\d+$/.test(m[2]) ? Number(m[2]) : consts.get(m[2]);
    if (value === undefined) continue;
    out.push({ const: m[1], value, preset: presetOf(m.index), line: lineOf(m.index) });
  }
  for (const m of file.src.matchAll(/p\.shim\s*=\s*\{([^}]*)\}/g)) {
    m[1].split(',').map((v) => v.trim()).forEach((v, i) => {
      if (!/^\d+$/.test(v) || !shimKeys[i]) return;
      out.push({ key: shimKeys[i], value: Number(v), preset: presetOf(m.index), line: lineOf(m.index) });
    });
  }
  return out;
}

const matchingBrace = (src, open) => {
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}' && --depth === 0) return i;
  }
  return src.length;
};

// Top-level arguments of the call whose `(` is at `open`.
function callArgs(src, open) {
  const args = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open; i < src.length; i += 1) {
    const c = src[i];
    if (c === '(') depth += 1;
    else if (c === ')' && --depth === 0) { args.push(src.slice(start, i).trim()); return args; }
    else if (c === ',' && depth === 1) { args.push(src.slice(start, i).trim()); start = i + 1; }
  }
  return args;
}

const NOT_A_FUNCTION = new Set(['if', 'for', 'while', 'switch', 'return', 'static_assert', 'sizeof', 'clamp', 'min', 'max']);

// Simple `name(args) ... { body }` definitions, keyed by name.
function collectFunctions(files) {
  const out = new Map();
  for (const { src } of files) {
    for (const m of src.matchAll(/\b(\w+)\s*\(([^;{)]*)\)[^;{)]*\{/g)) {
      const [, name, signature] = m;
      if (out.has(name) || NOT_A_FUNCTION.has(name)) continue;
      const param = signature.match(/(\w+)\s*$/)?.[1];
      if (!param || param === 'void') continue;
      const open = src.indexOf('{', m.index);
      out.set(name, { param, body: src.slice(open + 1, matchingBrace(src, open)) });
    }
  }
  return out;
}

// Range of each comparison, keyed by operator. `null` leaves the bound open.
const RANGE = { '==': (n) => [n, n], '<=': (n) => [0, n], '<': (n) => [0, n - 1], '>=': (n) => [n, null], '>': (n) => [n + 1, null] };

// Every value a select shows, plus the bytes it shows as another value (aliases).
const shownValues = (spec) => new Set([
  ...(spec.choices ?? []).map((c, i) => (typeof c === 'object' ? (c.value ?? i) : i)),
  ...Object.keys(spec.aliases ?? {}).map(Number),
]);

// Bounds the DSP puts on the value: masks, comparisons, clamp/min helpers,
// switch cases and the body of a helper that receives the byte.
function readEvidence(src, names, ctx, inHelper = false) {
  const out = [];
  const num = (token) => (ctx.consts.has(token) ? ctx.consts.get(token) : (/^\d+$/.test(token) ? Number(token) : null));
  for (const [name, key] of names) {
    for (const m of src.matchAll(new RegExp(nameRe(name), 'g'))) {
      const after = src.slice(m.index + name.length, m.index + name.length + 24);
      const mask = after.match(/^\s*&\s*(\d+)/);
      if (mask) { out.push({ key, min: 0, max: Number(mask[1]), how: `${name} & ${mask[1]}` }); continue; }
      const cmp = after.match(/^\s*(==|<=|>=|<|>)\s*(\d+)/);
      if (!cmp) continue;
      const [, op, digits] = cmp;
      const [lo, hi] = RANGE[op](Number(digits));
      // The byte domain is 0..127, so `x < 0` and `x > 127` never hold and `x <= 200`
      // reads as `x <= 127`.
      if (lo > 127 || (hi !== null && hi < 0)) continue;
      const min = Math.max(0, lo);
      const max = hi === null ? null : Math.min(127, hi);
      out.push({ key, min, max, open: max === null, how: `${name} ${op} ${digits}` });
    }
    for (const m of src.matchAll(/\bclamp\s*\(/g)) {
      const args = callArgs(src, m.index + m[0].length - 1);
      const [lo, hi] = [num(args[1]), num(args[2])];
      if (args.length === 3 && lo !== null && hi !== null && args.some((a) => mentions(a, name))) {
        out.push({ key, min: lo, max: hi, how: `clamp(${args.join(', ')})` });
      }
    }
    for (const m of src.matchAll(/\bmin<[^>]*>\s*\(\s*(\d+)\s*,\s*([^)]+)\)/g)) {
      if (m[2].trim() === name) out.push({ key, min: 0, max: Number(m[1]), how: `min(${m[1]}, ${name})` });
    }
    if (!inHelper) for (const m of src.matchAll(/\b(\w+)\s*\(/g)) {
      const fn = ctx.defs.get(m[1]);
      if (!fn) continue;
      const args = callArgs(src, m.index + m[0].length - 1);
      if (!args.includes(name)) continue;
      const inner = readEvidence(fn.body, new Map([[fn.param, key]]), ctx, true);
      out.push(...inner.map((e) => ({ ...e, how: `${m[1]}(): ${e.how}` })));
    }
    for (const m of src.matchAll(/switch\s*\(([^)]*)\)/g)) {
      if (!mentions(m[1], name)) continue;
      const open = src.indexOf('{', m.index);
      if (open < 0) continue;
      for (const [, digits] of src.slice(open, matchingBrace(src, open)).matchAll(/case\s+(\d+)\s*:/g)) {
        const v = Number(digits);
        out.push({ key, min: v, max: v, how: `switch (${m[1].trim()}) case ${v}` });
      }
    }
  }
  return out;
}

/**
 * Compare every select control with the values the DSP compares for its byte.
 * @returns {Promise<{rows: Array<object>, gaps: Array<object>, noEvidence: string[]}>}
 */
export async function auditSelectRanges() {
  const { MIKROVIUS_PARAM_SPECS } = await import(specsUrl.href);
  const { SHIM_KEYS } = await import(codecUrl.href);
  const files = readSources();
  const ctx = { consts: readConsts(files), defs: collectFunctions(files) };
  const keyOf = readKeyMap(files);
  const fields = readFieldKeys(files);

  // Every byte read straight from the patch: `b[param::kX]`, `patch.bytes[param::kX]`.
  const direct = new Map();
  for (const { src } of files) {
    for (const [, key] of src.matchAll(/param::(k\w+)/g)) {
      direct.set(`b[param::${key}]`, key);
      direct.set(`patch.bytes[param::${key}]`, key);
    }
  }

  const evidence = new Map();
  for (const { src } of files) {
    for (const ev of readEvidence(src, new Map([...readNames(src, fields), ...direct]), ctx)) {
      const key = keyOf.get(ev.key);
      if (!key) continue;
      if (!evidence.has(key)) evidence.set(key, []);
      evidence.get(key).push(ev);
    }
  }

  const presetGaps = [];
  const defaultGaps = [];
  const specsByKey = new Map(MIKROVIUS_PARAM_SPECS.map((s) => [s.key, s]));
  const presetBytes = readPresetBytes(files, ctx.consts, SHIM_KEYS)
    .filter((b) => specsByKey.has(b.key ?? keyOf.get(b.const)));
  const initBytes = new Map();
  for (const b of presetBytes) {
    const key = b.key ?? keyOf.get(b.const);
    const spec = specsByKey.get(key);
    const inside = spec.role === 'select' ? shownValues(spec).has(b.value) : b.value >= spec.min && b.value <= spec.max;
    if (!inside) presetGaps.push({ key, value: b.value, preset: b.preset, line: b.line, control: `${spec.min}..${spec.max}` });
    // The Init patch is what a new instance starts with, so the spec default must be
    // both inside the control and the same number.
    if (b.preset === 'Init') initBytes.set(key, b);
  }
  for (const [key, b] of initBytes) {
    const spec = specsByKey.get(key);
    const inside = spec.role === 'select' ? shownValues(spec).has(spec.default) : spec.default >= spec.min && spec.default <= spec.max;
    // An alias byte sounds the same as its twin, so `phaser_mode` 6 matches default 5.
    const same = b.value === spec.default || spec.aliases?.[b.value] === spec.default;
    if (!inside) defaultGaps.push({ key, why: `default ${spec.default} is outside ${spec.min}..${spec.max}`, line: b.line });
    else if (!same) defaultGaps.push({ key, why: `default ${spec.default}, Init ${b.value}`, line: b.line });
  }

  const rows = [];
  const gaps = [];
  const noEvidence = [];
  for (const spec of MIKROVIUS_PARAM_SPECS) {
    // A numeric control is checked only when the DSP compares its byte with a
    // number; a select is checked always.
    const select = spec.role === 'select';
    if (!select && spec.role !== 'continuous') continue;
    const ev = evidence.get(spec.key) ?? [];
    if (!ev.length) { if (select) noEvidence.push(spec.key); continue; }
    const dspMin = Math.min(...ev.map((e) => e.min));
    const closed = ev.filter((e) => !e.open).map((e) => e.max);
    const dspMax = closed.length ? Math.max(...closed) : null;
    // `kX >= n` handles n and up. The bound is real only above the closed top:
    // in `kX >= 2 && kX <= 4` the `<= 4` already limits the value.
    const opens = ev.filter((e) => e.open && (dspMax === null || e.min > dspMax)).map((e) => e.min);
    const openFrom = opens.length ? Math.max(...opens) : null;
    // A select may carry its own values (`{ value, label }`) and aliases for bytes it
    // shows as another value, so the check runs over the values, not over the range.
    // A numeric control shows every whole value of its range.
    const values = select ? spec.choices.map((c, i) => (typeof c === 'object' ? (c.value ?? i) : i)) : [];
    const lo = select ? Math.min(...values) : spec.min;
    const top = select ? Math.max(...values) : spec.max;
    const shown = select ? shownValues(spec) : new Set();
    // Only the closed range can hold a value the control cannot show; the open part
    // is checked by `openShort` below.
    const missing = [];
    for (let v = dspMin; dspMax !== null && v <= dspMax; v += 1) {
      if (select ? !shown.has(v) : v < lo || v > top) missing.push(v);
    }
    // An open bound above the control top is short: the DSP takes more values
    // than the control can show (`fx_mode`: control 0..4, DSP 5 and up).
    const openShort = openFrom !== null && openFrom > top ? openFrom : null;
    const covered = missing.length === 0 && openShort === null;
    const contiguous = values.every((v, i) => i === 0 || v === values[i - 1] + 1);
    // The dsp column must show every part the DSP reads: an open bound that starts
    // at the control top and a closed bound share the range but not the values
    // (`osc1_keyfollow`: `byte <= 0` and `byte >= 127`, so 0..0 would hide 127).
    const dspText = dspMax === null
      ? `${openFrom ?? dspMin}..`
      : openFrom === null
        ? `${dspMin}..${dspMax}`
        : openFrom === dspMax + 1
          ? `${dspMin}..${dspMax}+`
          : `${dspMin}..${dspMax},${openFrom}..`;
    const row = {
      key: spec.key,
      control: select && !contiguous ? `${lo}..${top} (${values.length})` : `${lo}..${top}`,
      dsp: dspText,
      missing,
      openFrom: openShort,
      covered,
      how: ev.map((e) => e.how),
    };
    rows.push(row);
    if (!covered) gaps.push(row);
  }
  return { rows, gaps, defaultGaps, noEvidence, presetGaps, presetChecked: presetBytes.length };
}

async function main() {
  const { rows, gaps, defaultGaps, noEvidence, presetGaps, presetChecked } = await auditSelectRanges();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ rows, gaps, defaultGaps, noEvidence, presetGaps, presetChecked }, null, 2));
  } else {
    for (const r of rows) {
      const missing = [r.missing.join(','), r.openFrom === null ? '' : `${r.openFrom}..`].filter(Boolean).join(',');
      console.log(`${r.covered ? 'ok   ' : 'SHORT'} ${r.key.padEnd(16)} control ${r.control.padEnd(7)} dsp ${r.dsp.padEnd(7)} ${missing ? `missing ${missing}` : r.how.join('; ')}`);
    }
    for (const key of noEvidence) console.log(`info  ${key.padEnd(16)} no discrete value in the DSP (not checked)`);
    for (const p of presetGaps) console.log(`OUT   ${p.key.padEnd(16)} byte ${p.value} in "${p.preset}" (line ${p.line}) is outside control ${p.control}`);
    for (const d of defaultGaps) console.log(`DEF   ${d.key.padEnd(16)} ${d.why} (Init line ${d.line})`);
    console.log(`\n${rows.length} controls, ${gaps.length} short, ${noEvidence.length} selects without evidence, ${presetChecked} Init and factory bytes checked, ${presetGaps.length} outside their control, ${defaultGaps.length} defaults off the Init patch.`);
  }
  if (gaps.length || presetGaps.length || defaultGaps.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
