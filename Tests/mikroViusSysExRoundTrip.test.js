// @vitest-environment node
/**
 * @file Tests/mikroViusSysExRoundTrip.test.js
 * Pack a patch to SysEx, load it again and compare every byte kParamMap maps
 * (MikroViusPatch.cpp) plus the 8 shimmer bytes. This catches offset and alias
 * errors that reading the tables cannot see: the value must land on the same
 * byte the engine reads.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  VIRUS_PATCH_SIZE, encodeMikroViusSingleSyx, parseMikroViusSyxBuffer,
} from '@abdsynths/shared/components/SynthEngines/MikroVius/mikroViusSysexCodec.js';

const CODE_DIR = new URL('../node_modules/@abdsynths/shared/Code/SynthEngines/MikroVius/', import.meta.url);
const source = (file) => readFileSync(new URL(file, CODE_DIR), 'utf8');

// Constant -> byte offset (MikroViusPatch.h), following one alias level.
function patchConsts() {
  const out = new Map();
  for (const [, name, raw] of source('MikroViusPatch.h').matchAll(/inline constexpr int (k\w+)\s*=\s*([^;]+);/g)) {
    const expr = raw.trim().replace(/kPageB/g, '128');
    const alias = expr.match(/^(k\w+)$/);
    if (alias && out.has(alias[1])) out.set(name, out.get(alias[1]));
    else if (/^[\d\s+*-]+$/.test(expr)) out.set(name, Function(`return (${expr})`)());
  }
  return out;
}

// kParamMap: `{ "key", param::kX }` for a patch byte, `{ "key", shimmer::kX, true }` for shimmer.
function keyMap() {
  const consts = patchConsts();
  const shimmer = new Map([...source('MikroViusPatch.h')
    .split('namespace shimmer')[1].split('} // namespace shimmer')[0]
    .matchAll(/constexpr int (k\w+)\s*=\s*(\d+);/g)].map((m) => [m[1], Number(m[2])]));
  const bytes = [];
  const shim = [];
  for (const m of source('MikroViusPatch.cpp')
    .matchAll(/\{\s*"([a-z0-9_]+)"\s*,\s*(param|shimmer)::(k\w+)(?:\s*,\s*true)?\s*\}/g)) {
    const index = (m[2] === 'shimmer' ? shimmer : consts).get(m[3]);
    if (index === undefined) continue;
    (m[2] === 'shimmer' ? shim : bytes).push({ key: m[1], index });
  }
  return { bytes, shim };
}

const { bytes: byteKeys, shim: shimKeys } = keyMap();
// A distinct value per byte, so a swapped offset shows up as a wrong number.
const value = (index) => (index * 3 + 37) & 0x7f;

describe('MikroVius SysEx round trip', () => {
  it('kParamMap maps 142 patch bytes and 8 shimmer bytes', () => {
    expect(byteKeys.length).toBe(142);
    expect(shimKeys.length).toBe(8);
    expect(byteKeys.length + shimKeys.length).toBe(150);
  });

  it('every mapped byte keeps its value after encode -> parse', () => {
    const params = {};
    for (const { key, index } of byteKeys) params[key] = value(index);
    const [patch] = parseMikroViusSyxBuffer(encodeMikroViusSingleSyx('Round Trip', params));
    const wrong = [];
    for (const { key, index } of byteKeys) {
      const want = value(index);
      if (patch.params[key] !== want) wrong.push(`${key}: params ${patch.params[key]} != ${want}`);
      if (patch.bytes[index] !== want) wrong.push(`${key}: byte ${index} = ${patch.bytes[index]} != ${want}`);
    }
    expect(wrong).toEqual([]);
  });

  it('a full 256-byte patch and its 8 shimmer bytes come back unchanged', () => {
    // Every byte carries its own value, name included (empty name, so nothing is
    // written after): a wrong offset anywhere in the 256 shows up as a number.
    const params = {};
    for (let i = 0; i < VIRUS_PATCH_SIZE; i += 1) params[`byte_${i}`] = value(i);
    const syx = encodeMikroViusSingleSyx('', params);
    const packed = new Uint8Array(VIRUS_PATCH_SIZE + 9);
    packed.set(syx.subarray(9, 9 + VIRUS_PATCH_SIZE));
    for (let i = 0; i < 8; i += 1) packed[VIRUS_PATCH_SIZE + i] = value(i + 200);

    const [patch] = parseMikroViusSyxBuffer(packed);
    const wantBytes = Array.from({ length: VIRUS_PATCH_SIZE }, (_, i) => value(i));
    expect(patch.bytes).toEqual(wantBytes);
    expect(patch.shim).toEqual(Array.from({ length: 8 }, (_, i) => value(i + 200)));
    // And the packed frame itself, before parsing, carries those same 256 bytes.
    const raw = Array.from(syx.subarray(9, 9 + VIRUS_PATCH_SIZE));
    expect(raw).toEqual(wantBytes);
  });

  it('the 8 shimmer bytes keep their value after pack -> parse', () => {
    const params = {};
    for (const { key, index } of byteKeys) params[key] = value(index);
    const syx = encodeMikroViusSingleSyx('Round Trip', params);
    const packed = new Uint8Array(VIRUS_PATCH_SIZE + 9); // 256 bytes + 8 shimmer + pad
    packed.set(syx.subarray(9, 9 + VIRUS_PATCH_SIZE));
    for (const { index } of shimKeys) packed[VIRUS_PATCH_SIZE + index] = value(index + 200) & 0x7f;

    const [patch] = parseMikroViusSyxBuffer(packed);
    const wrong = [];
    for (const { key, index } of shimKeys) {
      const want = value(index + 200) & 0x7f;
      if (patch.shim[index] !== want) wrong.push(`${key}: shim ${patch.shim[index]} != ${want}`);
      if (patch.params[key] !== want) wrong.push(`${key}: params ${patch.params[key]} != ${want}`);
    }
    expect(wrong).toEqual([]);
  });
});
