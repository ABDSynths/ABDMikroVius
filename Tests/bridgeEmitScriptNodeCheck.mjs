#!/usr/bin/env node
/**
 * bridgeEmitScriptNodeCheck.mjs — checks the JS the host builds with a real
 * JavaScript parser (Node), not with a hand-written reader.
 *
 *   node Tests/bridgeEmitScriptNodeCheck.mjs <cases.ndjson>
 *
 * BridgeEmitScriptTest writes one JSON line per case: the kind of call, the
 * original values and the script the C++ host would send to the page. This file
 * compiles every script with `vm.Script`, runs it with a fake
 * `window.__ABD_BRIDGE_HOST__`, and checks that the page receives exactly the
 * original values. A quote, a backslash or a control character that the host did
 * not escape breaks the script here, which is the point of the check.
 */

import fs from 'node:fs';
import vm from 'node:vm';

const file = process.argv[2];
if (!file) {
  console.error('[FAIL] uso: node bridgeEmitScriptNodeCheck.mjs <cases.ndjson>');
  process.exit(2);
}
if (!fs.existsSync(file)) {
  console.error(`[FAIL] no existe ${file}`);
  process.exit(2);
}

const lines = fs.readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
if (lines.length === 0) {
  console.error('[FAIL] el fichero de casos esta vacio');
  process.exit(1);
}

let failures = 0;
const fail = (msg) => { failures += 1; console.error(`[FAIL] ${msg}`); };

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

for (const [index, line] of lines.entries()) {
  let testCase;
  try {
    testCase = JSON.parse(line);
  } catch (err) {
    fail(`caso ${index + 1}: la linea no es JSON (${err.message})`);
    continue;
  }
  const { kind, first = '', second = '', value = 0, js } = testCase;
  const label = `${kind}(${JSON.stringify(first)}${second ? `, ${JSON.stringify(second)}` : ''})`;

  // 1. Node's own parser must accept the script.
  let script;
  try {
    script = new vm.Script(js, { filename: `case-${index + 1}.js` });
  } catch (err) {
    fail(`${label}: JS invalido: ${err.message}`);
    continue;
  }

  // 2. Run it. The page side records what the shim is given.
  const calls = [];
  const host = {
    paramChanged: (key, val) => calls.push(['paramChanged', key, val]),
    stateRestored: (state) => calls.push(['stateRestored', state]),
    event: (name, payload) => calls.push(['event', name, payload]),
  };
  const context = vm.createContext({ window: { __ABD_BRIDGE_HOST__: host } });
  try {
    script.runInContext(context);
  } catch (err) {
    fail(`${label}: el script falla al ejecutarse: ${err.message}`);
    continue;
  }

  if (calls.length !== 1) {
    fail(`${label}: la pagina recibio ${calls.length} llamadas, se esperaba 1`);
    continue;
  }
  const call = calls[0];

  // 3. The page must get exactly the original values.
  if (kind === 'paramChanged') {
    if (call[0] !== 'paramChanged') fail(`${label}: llamada ${call[0]}`);
    else if (call[1] !== first) fail(`${label}: clave ${JSON.stringify(call[1])} != ${JSON.stringify(first)}`);
    else if (Math.abs(Number(call[2]) - Number(value)) > 1e-6) fail(`${label}: valor ${call[2]} != ${value}`);
  } else if (kind === 'stateRestored') {
    let expected;
    try { expected = JSON.parse(first); } catch (err) { fail(`${label}: el caso no es JSON valido: ${err.message}`); continue; }
    if (call[0] !== 'stateRestored') fail(`${label}: llamada ${call[0]}`);
    else if (!sameJson(call[1], expected)) fail(`${label}: estado ${JSON.stringify(call[1])} != ${JSON.stringify(expected)}`);
  } else if (kind === 'event') {
    let expected;
    try { expected = JSON.parse(second); } catch (err) { fail(`${label}: el payload no es JSON valido: ${err.message}`); continue; }
    if (call[0] !== 'event') fail(`${label}: llamada ${call[0]}`);
    else if (call[1] !== first) fail(`${label}: nombre ${JSON.stringify(call[1])} != ${JSON.stringify(first)}`);
    else if (!sameJson(call[2], expected)) fail(`${label}: payload ${JSON.stringify(call[2])} != ${JSON.stringify(expected)}`);
  } else {
    fail(`${label}: tipo desconocido ${kind}`);
  }
}

if (failures > 0) {
  console.error(`[FAIL] bridgeEmitScriptNodeCheck: ${failures} fallo(s) en ${lines.length} caso(s)`);
  process.exit(1);
}
console.log(`[PASS] bridgeEmitScriptNodeCheck: ${lines.length} scripts validos y con el payload intacto (parser de Node)`);
