/**
 * @file mikroViusWorkspaceDriver.js
 * @brief Adaptador sobre createWorkspaceStorageDriver + scanWorkspace + parseAbdbankBytes
 *        con decodeFile SÍNCRONO y scopeModels de la familia MikroVius.
 * Strictly < 200 lines.
 */

import { createWorkspaceStorageDriver } from '@abdsynths/shared/utils/BanksStorage/index.js';
import { scanWorkspace, bytesToBase64, base64ToBytes } from '@abdsynths/bank-manager-workspace';

const MIKROVIUS_MODEL_IDS = ['access-virus-b', 'access-virus-c', 'abd-mikrovius'];
const MIKROVIUS_MODEL_NAMES = ['Access Virus B', 'Access Virus C', 'ABDMikroVius'];

export function createMikroViusWorkspaceDriver(options = {}) {
  const driver = options.driver || createWorkspaceStorageDriver({});

  const mikroViusRegistry = {
    decodeFile(_bytes, hints) {
      return {
        modelId: hints?.folderModelId || null,
        confidence: hints?.folderModelId ? 'high' : 'none',
        bankName: String(hints?.relPath || '').split('/').pop() || '',
        formatId: 'access_virus_bc',
      };
    },
  };

  const mikroViusModelCatalog = MIKROVIUS_MODEL_IDS.map((modelId, i) => ({
    modelId,
    modelName: MIKROVIUS_MODEL_NAMES[i],
    brand: 'Access Music',
  }));

  async function listBanks(scopeModels = MIKROVIUS_MODEL_IDS) {
    const result = await scanWorkspace({
      driver,
      registry: mikroViusRegistry,
      scopeModels,
      modelCatalog: mikroViusModelCatalog,
    });
    return result.banks.map((b) => ({
      relPath: b.relPath,
      name: b.name,
      modelId: b.modelId || '',
      brand: b.brand || '',
      modelName: b.modelName || '',
      kind: b.kind || 'Banks',
      origin: b.origin || 'user',
      coverHash: b.coverHash,
      coverDataUrl: b.coverDataUrl ?? null,
      revision: b.revision || 1,
      contentHash: b.contentHash,
      outOfPlace: b.outOfPlace,
    }));
  }

  async function readAbdbank(relPath) {
    const res = await driver.readFile?.(relPath, 'base64').catch(() => null);
    if (!res?.ok || !res.content) return null;
    return base64ToBytes(res.content);
  }

  async function writeAbdbank(relPath, bytes) {
    const res = await driver.writeFileAtomic?.(relPath, bytesToBase64(bytes), 'base64').catch(() => null);
    return Boolean(res?.ok);
  }

  async function pickBanksRootDir() {
    await driver.pickBanksRootDir?.().catch(() => null);
  }

  return {
    kind: driver.kind || 'unknown',
    listBanks,
    readAbdbank,
    writeAbdbank,
    pickBanksRootDir,
  };
}
