import { createDiagnosticProbeModal } from '@abdsynths/shared/diagnostic-probe';

let probeModal = null;

export function openMikroViusDiagnosticProbe({ locale = 'es', onChange } = {}) {
  if (!probeModal) {
    probeModal = createDiagnosticProbeModal({
      locale,
      destinations: [{ id: 1, label: 'Main Out (440 Hz)', enabled: false }],
      onChange: (mask, ids) => onChange?.(mask, ids),
    });
  } else {
    probeModal.setLocale?.(locale);
  }
  probeModal.open?.();
  return probeModal;
}
