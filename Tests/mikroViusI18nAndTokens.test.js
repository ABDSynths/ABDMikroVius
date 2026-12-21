// @vitest-environment node
/**
 * @file Tests/mikroViusI18nAndTokens.test.js
 * Verifies ES/EN locale key parity, no translated synthesis acronyms in blocks,
 * and zero #hex/rgb/rgba literals in WebUI/src.
 */

import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import en from '../WebUI/src/i18n/locales/en.js';
import es from '../WebUI/src/i18n/locales/es.js';

function collectLocaleKeys(obj, prefix = '') {
  const keys = [];
  for (const [k, v] of Object.entries(obj || {})) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectLocaleKeys(v, full));
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}

function walkFiles(dir, exts) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'wasm') continue;
      out.push(...walkFiles(full, exts));
    } else if (exts.some((e) => entry.name.endsWith(e))) {
      out.push(full);
    }
  }
  return out;
}

describe('ABDMikroVius i18n & design token hygiene', () => {
  it('maintains 100% key parity between en.js and es.js', () => {
    expect(collectLocaleKeys(es)).toEqual(collectLocaleKeys(en));
  });

  it('does not translate Cutoff acronym in mikroViusBlocks.js', () => {
    const blocksPath = path.resolve(process.cwd(), '../ABDShared/Components/SynthEngines/MikroVius/mikroViusBlocks.js');
    const src = fs.readFileSync(blocksPath, 'utf8');
    expect(src).not.toMatch(/['"`](?:Corte|Enlace Corte)[^'"`]*['"`]/);
  });

  it('has zero #hex, rgb(), or rgba() literals in WebUI/src', () => {
    const srcDir = path.resolve(process.cwd(), 'WebUI/src');
    const files = walkFiles(srcDir, ['.js', '.ts', '.css']).filter((f) => !f.endsWith('.test.js'));
    const colorRe = /#[0-9a-fA-F]{3,8}\b|rgba?\(/;
    const violations = [];
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      if (colorRe.test(text)) violations.push(path.relative(srcDir, f));
    }
    expect(violations).toEqual([]);
  });
});
