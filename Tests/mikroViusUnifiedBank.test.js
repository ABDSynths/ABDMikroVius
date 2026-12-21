// @vitest-environment node
/**
 * @file Tests/mikroViusUnifiedBank.test.js
 * Tests: mikroViusWorkspaceDriver (scanWorkspace real), mikroViusUnifiedBankBridge,
 *        openMikroViusUnifiedBankModal. Strictly < 200 lines.
 */

import { describe, expect, it, vi } from 'vitest';
import { writeZipStoreEntries, parseAbdbankBytes, bytesToBase64 } from '@abdsynths/bank-manager-workspace';
import { UnifiedBankModal, openWorkspaceBackupModal } from '@abdsynths/shared/components/BankManager/index.js';

globalThis.window = globalThis.window || {};
globalThis.window.juce = {
  menuAction: vi.fn(),
  setParameter: vi.fn(),
  loadPreset: vi.fn(),
  selectLibrary: vi.fn(),
};

vi.mock('@abdsynths/shared/utils/BanksStorage/index.js', () => ({
  createWorkspaceStorageDriver: (options = {}) => options.driver || {
    kind: 'mock',
    listTree: async () => ({ items: [] }),
    readFile: async () => ({ ok: false }),
    writeFileAtomic: async () => ({ ok: true }),
    pickBanksRootDir: async () => ({}),
  },
}));

vi.mock('@abdsynths/shared/components/BankManager/index.js', () => ({
  UnifiedBankModal: vi.fn().mockImplementation(() => ({
    open: vi.fn(),
    close: vi.fn(),
    setWorkspaceData: vi.fn(),
  })),
  openWorkspaceBackupModal: vi.fn(),
  createWorkspacePropertiesSaver: vi.fn(() => ({})),
}));

import { createMikroViusWorkspaceDriver } from '../WebUI/src/bank/mikroViusWorkspaceDriver.js';
import { createMikroViusUnifiedBankBridge } from '../WebUI/src/bank/mikroViusUnifiedBankBridge.js';

const enc = new TextEncoder();

function makeVirusAbdbank(modelId, revision, contentHash, baseContentHash) {
  const manifest = { schemaVersion: 2, modelId, revision, contentHash, baseContentHash, bankName: 'Virus Bank' };
  return writeZipStoreEntries(new Map([
    ['manifest.json', enc.encode(JSON.stringify(manifest))],
    ['patches/bank.json', enc.encode('[]')],
  ]));
}

function createMemoryDriver() {
  const files = new Map();
  let tick = 1000;
  return {
    kind: 'memory',
    files,
    async listTree({ scopeModels = [] } = {}) {
      const items = [];
      for (const [relPath, rec] of files.entries()) {
        if (relPath.startsWith('_meta/')) continue;
        const fname = relPath.split('/').pop();
        if (fname === 'library.json' || fname.endsWith('.webp') || fname.endsWith('.meta.json')) continue;
        const parts = relPath.split('/');
        const modelId = parts.length >= 2 ? parts[1] : '';
        if (scopeModels.length && modelId && !scopeModels.includes(modelId)) continue;
        const dot = fname.lastIndexOf('.');
        items.push({ relPath, name: fname, ext: dot >= 0 ? fname.slice(dot) : '', sizeBytes: rec.bytes.length, mtimeMs: rec.mtimeMs, modelId });
      }
      return { ok: true, items };
    },
    async readFile(relPath, encoding = 'base64') {
      const rec = files.get(relPath);
      if (!rec) return { ok: false, error: 'Not found' };
      const content = encoding === 'utf8' ? new TextDecoder().decode(rec.bytes) : bytesToBase64(rec.bytes);
      return { ok: true, relPath, encoding, content };
    },
    async writeFileAtomic(relPath, content, encoding = 'utf8') {
      const bytes = encoding === 'utf8' ? new TextEncoder().encode(String(content)) : Uint8Array.from(atob(content), (c) => c.charCodeAt(0));
      files.set(relPath, { bytes, mtimeMs: ++tick, modelId: relPath.split('/')[1] || '' });
      return { ok: true, relPath };
    },
    async pickBanksRootDir() { return { ok: true }; },
  };
}

describe('mikroViusUnifiedBank', () => {
  describe('mikroViusWorkspaceDriver', () => {
    it('listBanks filtra .abdbank con rutas reales y respeta scopeModels', async () => {
      const mem = createMemoryDriver();
      const bank1 = makeVirusAbdbank('access-virus-b', '1', 'hash-A', '');
      await mem.writeFileAtomic('Access/access-virus-b/Banks/Factory/Test01.abdbank', bytesToBase64(bank1), 'base64');
      const bank2 = makeVirusAbdbank('access-virus-c', '1', 'hash-B', '');
      await mem.writeFileAtomic('Access/access-virus-c/Banks/User/Test02.abdbank', bytesToBase64(bank2), 'base64');
      const drv = createMikroViusWorkspaceDriver({ driver: mem });
      const banks = await drv.listBanks(['access-virus-b']);
      expect(banks.length).toBe(1);
      expect(banks[0].relPath).toBe('Access/access-virus-b/Banks/Factory/Test01.abdbank');
      expect(banks[0].modelId).toBe('access-virus-b');
    });

    it('listBanks con scopeModels vacío devuelve todos los .abdbank MikroVius', async () => {
      const mem = createMemoryDriver();
      const bank1 = makeVirusAbdbank('access-virus-b', '1', 'hash-A', '');
      await mem.writeFileAtomic('Access/access-virus-b/Banks/Factory/A.abdbank', bytesToBase64(bank1), 'base64');
      const bank2 = makeVirusAbdbank('access-virus-c', '1', 'hash-B', '');
      await mem.writeFileAtomic('Access/access-virus-c/Banks/User/B.abdbank', bytesToBase64(bank2), 'base64');
      const drv = createMikroViusWorkspaceDriver({ driver: mem });
      const banks = await drv.listBanks([]);
      expect(banks.length).toBe(2);
    });

    it('readAbdbank / writeAbdbank round-trip y archivo inexistente -> null', async () => {
      const mem = createMemoryDriver();
      const drv = createMikroViusWorkspaceDriver({ driver: mem });
      const original = new Uint8Array([0xF0, 0x00, 0x20, 0x33, 0x01, 0x10, 0x10, 0xF7]);
      await expect(drv.writeAbdbank('Access/access-virus-b/Banks/Factory/T.abdbank', original)).resolves.toBe(true);
      const readBack = await drv.readAbdbank('Access/access-virus-b/Banks/Factory/T.abdbank');
      expect(readBack).toEqual(original);
      const missing = await drv.readAbdbank('no-existe.abdbank');
      expect(missing).toBeNull();
    });
  });

  describe('mikroViusUnifiedBankBridge', () => {
    it('onLoadSlot carga factory preset y retorna true', async () => {
      const wasmBridge = { loadFactoryPreset: vi.fn(), setEngineStateJson: vi.fn() };
      const bridge = createMikroViusUnifiedBankBridge({ wasmBridge });
      const ok = await bridge.onLoadSlot({ factoryIndex: 0 }, 0, {});
      expect(ok).toBe(true);
      expect(wasmBridge.loadFactoryPreset).toHaveBeenCalledWith(0);
    });

    it('onLoadSlot envía virusSyxHex a setEngineStateJson con rawData SysEx', async () => {
      const wasmBridge = { loadFactoryPreset: vi.fn(), setEngineStateJson: vi.fn() };
      const bridge = createMikroViusUnifiedBankBridge({ wasmBridge });
      const rawPatch = new Uint8Array(256);
      rawPatch[0] = 0x40; rawPatch[17] = 0x01; rawPatch[17] = 0x01;
      const ok = await bridge.onLoadSlot({ rawData: rawPatch, slot: 3 }, 3, {});
      expect(ok).toBe(true);
      expect(wasmBridge.setEngineStateJson).toHaveBeenCalled();
      const callArg = wasmBridge.setEngineStateJson.mock.calls[0][0];
      const parsed = JSON.parse(callArg);
      expect(parsed.typeId).toBe('mikrovius_synth');
      expect(parsed.virusSyxHex).toBeDefined();
      expect(typeof parsed.virusSyxHex).toBe('string');
      expect(parsed.virusSyxHex.length).toBe(512); // 256 bytes * 2 hex chars
    });

    it('onLoadSlot rechaza payload sin rawData ni factoryIndex', async () => {
      const bridge = createMikroViusUnifiedBankBridge({ wasmBridge: {} });
      const ok = await bridge.onLoadSlot({ rawData: new Uint8Array([1, 2, 3]) }, 0, {});
      expect(ok).toBe(false);
    });

    it('onLoadBank llama setEngineStateJson del wasmBridge', async () => {
      const wasmBridge = { setEngineStateJson: vi.fn(), loadFactoryPreset: vi.fn() };
      const bridge = createMikroViusUnifiedBankBridge({ wasmBridge });
      const ok = await bridge.onLoadBank({
        relPath: 'Access/access-virus-b/Banks/Factory/T.abdbank',
        stateJson: { typeId: 'mikrovius_synth', presetName: 'Test' },
      });
      expect(ok).toBe(true);
      expect(wasmBridge.setEngineStateJson).toHaveBeenCalled();
    });

    it('onImportSyx envía virusSyxHex al bridge', async () => {
      const wasmBridge = { setEngineStateJson: vi.fn() };
      const bridge = createMikroViusUnifiedBankBridge({ wasmBridge });
      const syxBytes = new Uint8Array([0xF0, 0x00, 0x20, 0x33, 0x01, 0x10, 0x00, 0x00]);
      // Rellenar a 267 bytes para que parseMikroViusSyxBuffer lo detecte
      const fullSyx = new Uint8Array(267);
      fullSyx.set(syxBytes);
      fullSyx[0] = 0xF0; fullSyx[1] = 0x00; fullSyx[2] = 0x20; fullSyx[3] = 0x33;
      fullSyx[4] = 0x01; fullSyx[6] = 0x10; fullSyx[266] = 0xF7;
      const file = new File([fullSyx], 'virus.syx', { type: 'application/octet-stream' });
      const r = await bridge.onImportSyx(file);
      expect(r.success).toBe(true);
      expect(wasmBridge.setEngineStateJson).toHaveBeenCalled();
      const callArg = wasmBridge.setEngineStateJson.mock.calls[0][0];
      const parsed = JSON.parse(callArg);
      expect(parsed.virusSyxHex).toBeDefined();
      expect(typeof parsed.virusSyxHex).toBe('string');
    });
  });

  describe('openMikroViusUnifiedBankModal', () => {
    it('monta modal con scopeModels de familia MikroVius y cierra limpio', async () => {
      const mod = await import('../WebUI/src/bank/mikroViusUnifiedBankModal.js');
      const handle = mod.openMikroViusUnifiedBankModal({ modelId: 'abd-mikrovius', wasmBridge: {}, locale: 'es' });
      expect(handle.modal).toBeDefined();
      expect(typeof handle.close).toBe('function');
      handle.close();
    });

    it('onOpenBackup existe y respeta scopeModels de familia MikroVius', async () => {
      const mod = await import('../WebUI/src/bank/mikroViusUnifiedBankModal.js');
      const handle = mod.openMikroViusUnifiedBankModal({ modelId: 'abd-mikrovius', wasmBridge: {}, locale: 'es' });
      expect(handle.modal).toBeDefined();
      const opts = UnifiedBankModal.mock.calls[0][0];
      expect(typeof opts.onOpenBackup).toBe('function');
      await opts.onOpenBackup();
      expect(openWorkspaceBackupModal).toHaveBeenCalledWith(expect.objectContaining({ scopeModels: ['access-virus-b', 'access-virus-c', 'abd-mikrovius'] }));
      handle.close();
    });

    it('openWorkspaceBackupModal recibe models y carga inicial llama listBanks', async () => {
      vi.clearAllMocks();
      const mod = await import('../WebUI/src/bank/mikroViusUnifiedBankModal.js');
      const handle = mod.openMikroViusUnifiedBankModal({ modelId: 'abd-mikrovius', wasmBridge: {}, locale: 'es' });
      expect(handle.modal).toBeDefined();
      // Esperar a que la promesa async de listBanks (carga inicial) se resuelva
      await new Promise((r) => setTimeout(r, 0));
      expect(handle.modal.setWorkspaceData).toHaveBeenCalled();
      const opts = UnifiedBankModal.mock.calls[0][0];
      expect(typeof opts.onOpenBackup).toBe('function');
      await opts.onOpenBackup();
      expect(openWorkspaceBackupModal).toHaveBeenCalled();
      const backupOpts = openWorkspaceBackupModal.mock.calls[0][0];
      expect(Array.isArray(backupOpts.models)).toBe(true);
      expect(backupOpts.models[0].modelId).toBe('access-virus-b');
      expect(backupOpts.models[1].modelId).toBe('access-virus-c');
      expect(backupOpts.models[2].modelId).toBe('abd-mikrovius');
      handle.close();
    });
  });
});
