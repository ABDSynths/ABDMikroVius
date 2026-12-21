/**
 * @file mikroViusUnifiedBankModal.js
 * @brief Función openMikroViusUnifiedBankModal: monta UnifiedBankModal con scopeModels
 *        de la familia MikroVius y metadatos reales de access_virus_bc.json.
 * Strictly < 200 lines.
 */

import { createWorkspacePropertiesSaver, openWorkspaceBackupModal, UnifiedBankModal } from '@abdsynths/shared/components/BankManager/index.js';
import { createWorkspaceStorageDriver } from '@abdsynths/shared/utils/BanksStorage/index.js';
import { createWorkspaceBackup, inspectBackupRestorePlan, applyWorkspaceBackup, encodeCoverToWebpDataUrl, storeCoverDataUrl } from '@abdsynths/bank-manager-workspace';
import { createMikroViusWorkspaceDriver } from './mikroViusWorkspaceDriver.js';
import { createMikroViusUnifiedBankBridge } from './mikroViusUnifiedBankBridge.js';

const MIKROVIUS_MODEL_IDS = ['access-virus-b', 'access-virus-c', 'abd-mikrovius'];
const MIKROVIUS_MODEL_NAMES = ['Access Virus B', 'Access Virus C', 'ABDMikroVius'];

export function openMikroViusUnifiedBankModal({ modelId = 'abd-mikrovius', wasmBridge, locale = 'es', onClose } = {}) {
  const storageDriver = createWorkspaceStorageDriver({});
  const wsDriver = createMikroViusWorkspaceDriver({ driver: storageDriver, bridge: wasmBridge });
  const bridge = createMikroViusUnifiedBankBridge({ wasmBridge, locale, onHostStateChanged: undefined });
  let modal = null;
  const propertiesSaver = createWorkspacePropertiesSaver({
    storageDriver,
    defaultModelId: modelId,
    encodeCover: encodeCoverToWebpDataUrl,
    storeCoverDataUrl,
    onSaved: async () => {
      const b = await wsDriver.listBanks(MIKROVIUS_MODEL_IDS);
      modal?.setWorkspaceData({ banks: b });
    },
  });

  modal = new UnifiedBankModal({
    modelId,
    locale,
    badge: 'MIKROVIUS',
    title: 'ABDMikroVius — BANK MANAGER',
    size: 'xl',
    mode: 'modal',
    closedby: 'any',
    closeLabel: locale === 'es' ? 'Cerrar' : 'Close',
    scopeModels: MIKROVIUS_MODEL_IDS,
    modelCatalog: MIKROVIUS_MODEL_IDS.map((mid, i) => ({
      modelId: mid,
      modelName: MIKROVIUS_MODEL_NAMES[i],
      brand: 'Access Music',
    })),
    banks: [],
    onLoadSlot: bridge.onLoadSlot,
    onLoadBank: bridge.onLoadBank,
    ...propertiesSaver,
    onOpenBackup: () => openWorkspaceBackupModal({
      banks: [],
      scopeModels: MIKROVIUS_MODEL_IDS,
      models: MIKROVIUS_MODEL_IDS.map((mid, i) => ({
        modelId: mid,
        modelName: MIKROVIUS_MODEL_NAMES[i],
        brand: 'Access Music',
      })),
      locale,
      onCreateBackup: ({ selectedModels, scopeModels }) => createWorkspaceBackup({ driver: storageDriver, scopeModels: MIKROVIUS_MODEL_IDS, selectedModels }),
      onInspectBackupPlan: (backupBytes) => inspectBackupRestorePlan({ driver: storageDriver, backupBytes, scopeModels: MIKROVIUS_MODEL_IDS }),
      onApplyBackup: ({ backupBytes, selectedRelPaths, conflictStrategy }) => applyWorkspaceBackup({ driver: storageDriver, backupBytes, selectedRelPaths, conflictStrategy, scopeModels: MIKROVIUS_MODEL_IDS }),
      onRestored: async () => {
        const b = await wsDriver.listBanks(MIKROVIUS_MODEL_IDS);
        modal.setWorkspaceData({ banks: b });
      },
    }),
    onClose: () => { onClose?.(); },
  });

  wsDriver.listBanks(MIKROVIUS_MODEL_IDS).then((b) => modal.setWorkspaceData({ banks: b })).catch(() => modal.setWorkspaceData({ banks: [] }));

  modal.open();

  return {
    modal,
    close: () => modal.close(),
  };
}
