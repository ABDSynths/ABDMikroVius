/**
 * ABDMikroVius -- bridge/MikroViusMidiContractRouter.js
 * Contract-driven abstraction layer: MIDI (CC / NRPN / SysEx) <-> MidiTranslationEngine <-> DSP (< 95 lines).
 */

import { MidiTranslationEngine } from '@abdsynths/shared/contracts/MidiTranslationEngine.ts';
import virusSpec from '@abdsynths/shared/contracts/access_virus_bc_parameter_spec.json';
import { parseMikroViusSyxBuffer } from '@abdsynths/shared/components/synth-engines';

export function createMikroViusMidiRouter(target) {
  const ccMap = new Map();
  const nrpnMap = new Map();
  let nrpnMsb = 0;
  let nrpnLsb = 0;

  for (const raw of virusSpec.parameters || []) {
    const meta = MidiTranslationEngine.normalizeEntry(raw);
    if (Number.isInteger(meta.cc)) ccMap.set(meta.cc, meta);
    if (Number.isInteger(meta.nrpnMsb) && Number.isInteger(meta.nrpnLsb)) {
      nrpnMap.set((meta.nrpnMsb << 7) | meta.nrpnLsb, meta);
    }
  }

  const applyMeta = (meta, wireVal) => {
    if (!meta || !target?.setParam) return false;
    const value = MidiTranslationEngine.evalWireToDomain(meta, wireVal);
    target.setParam(meta.id, value);
    target.onContractParam?.(meta.id, value);
    return true;
  };

  function handleMidiBytes(data) {
    if (!data || !data.length) return false;
    if (data[0] === 0xf0) {
      const patches = parseMikroViusSyxBuffer(data instanceof Uint8Array ? data : new Uint8Array(data));
      if (patches?.length && typeof target?.setEngineStateJson === 'function') {
        const p = patches[0];
        target.setEngineStateJson(JSON.stringify({ typeId: 'mikrovius_synth', presetName: p.name, virusSyxHex: p.syxHex }));
        return true;
      }
      return false;
    }
    if (data.length < 2) return false;
    const status = data[0] & 0xf0;
    const d1 = data[1] & 0x7f;
    const d2 = data.length > 2 ? (data[2] & 0x7f) : 0;

    if (status === 0x90 && d2 > 0) { target.noteOn?.(d1, d2 / 127); return true; }
    if (status === 0x80 || (status === 0x90 && d2 === 0)) { target.noteOff?.(d1); return true; }
    if (status === 0xe0 && data.length >= 3) {
      target.setPitchBend?.(Math.max(-1, Math.min(1, (((d2 << 7) | d1) - 8192) / 8192)));
      return true;
    }
    if (status !== 0xb0) return false;

    if (d1 === 1) { target.setModWheel?.(d2 / 127); return true; }
    if (d1 === 64) { target.setSustainPedal?.(d2 >= 64); return true; }
    if (d1 === 123) { target.allNotesOff?.(); return true; }
    if (d1 === 99) { nrpnMsb = d2; return true; }
    if (d1 === 98) { nrpnLsb = d2; return true; }
    if (d1 === 6) return applyMeta(nrpnMap.get((nrpnMsb << 7) | nrpnLsb), d2);

    return applyMeta(ccMap.get(d1), d2);
  }

  return { handleMidiBytes, ccCount: ccMap.size, nrpnCount: nrpnMap.size };
}
