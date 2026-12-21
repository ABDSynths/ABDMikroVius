/**
 * @file mikroViusUnifiedBankBridge.js
 * @brief Puente puro entre UnifiedBankModal y el host de ABDMikroVius.
 * Usa MikroViusWasmBridge para loadFactoryPreset / setEngineStateJson.
 * Carga SysEx vía parseMikroViusSyxBuffer + wb.setEngineStateJson.
 * Strictly < 200 lines.
 */

import { parseMikroViusSyxBuffer } from '@abdsynths/shared/components/synth-engines';

export function createMikroViusUnifiedBankBridge(options = {}) {
  const { wasmBridge, locale = 'es', onHostStateChanged } = options;

  const wb = wasmBridge || null;

  async function onLoadSlot(preset, slotIdx, bank) {
    const p = preset || {};
    const raw = p.rawData || p.bytes || null;

    if (raw && raw instanceof Uint8Array && raw.length > 0 && wb && typeof wb.setEngineStateJson === 'function') {
      const name = sanitizeText(p.name || 'Virus Patch', 32);
      wb.setEngineStateJson(JSON.stringify({
        schemaVersion: 1,
        typeId: 'mikrovius_synth',
        presetName: name,
        virusSyxHex: Array.from(raw).map(b => b.toString(16).padStart(2, '0')).join(''),
      }));
      onHostStateChanged?.();
      return true;
    }

    const factoryIdx = Number.isFinite(Number(p.factoryIndex ?? slotIdx)) ? Number(p.factoryIndex ?? slotIdx) : 0;
    if (wb && typeof wb.loadFactoryPreset === 'function') {
      wb.loadFactoryPreset(factoryIdx);
      onHostStateChanged?.();
      return true;
    }

    return false;
  }

  async function onLoadBank(bank) {
    const b = bank || {};
    try {
      if (wb && typeof wb.setEngineStateJson === 'function' && b.stateJson) {
        wb.setEngineStateJson(typeof b.stateJson === 'string' ? b.stateJson : JSON.stringify(b.stateJson));
        onHostStateChanged?.();
        return true;
      }
      if (wb && typeof wb.loadFactoryPreset === 'function' && Number.isFinite(Number(b.factoryIndex))) {
        wb.loadFactoryPreset(Number(b.factoryIndex));
        onHostStateChanged?.();
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  async function onImportSyx(bytesOrFile) {
    if (!bytesOrFile) return { success: false, error: 'No data provided' };
    try {
      let raw = bytesOrFile;
      if (typeof bytesOrFile === 'object' && bytesOrFile.arrayBuffer) {
        raw = new Uint8Array(await bytesOrFile.arrayBuffer());
      } else if (bytesOrFile instanceof Uint8Array) {
        raw = new Uint8Array(bytesOrFile);
      } else {
        return { success: false, error: 'Unsupported input type' };
      }
      const patches = parseMikroViusSyxBuffer(raw);
      if (!patches?.length) return { success: false, error: 'No valid Virus SysEx patches found' };
      const p = patches[0];

      if (wb && typeof wb.setEngineStateJson === 'function') {
        wb.setEngineStateJson(JSON.stringify({
          schemaVersion: 1,
          typeId: 'mikrovius_synth',
          presetName: p.name || 'Virus Patch',
          virusSyxHex: p.syxHex,
        }));
      }

      onHostStateChanged?.();
      return { success: true };
    } catch (e) {
      console.error('[mikroViusUnifiedBankBridge] onImportSyx failed:', e);
      return { success: false, error: String(e) };
    }
  }

  return {
    onLoadSlot,
    onLoadBank,
    onImportSyx,
  };
}

function sanitizeText(v, maxLen = 32) {
  return String(v ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, maxLen) || 'Virus Patch';
}
