/**
 * ABDMikroVius -- ui/arpModal.js
 * Wires @abdsynths/shared GrooveArpeggiatorModal to MikroViusCore arp_* parameters (< 95 lines).
 */

import {
  ARP_LATCH_MODES, ARP_MOTIFS, ARP_SYNC_RATES_16, ARP_VIRUS_PATTERNS, GrooveArpeggiatorModal,
} from '@abdsynths/shared/components';
import { safeSetBridgeParam } from '@abdsynths/shared/components/unit-kit';

const VIRUS_MOTIF_IDS = [0, 1, 2, 6, 4, 5]; // arp_mode 1..6 -> Up, Down, Up/Down, As Played, Random, Chord
const VIRUS_MOTIFS = VIRUS_MOTIF_IDS.map((id) => ARP_MOTIFS.find((m) => m.id === id)).filter(Boolean);
const MOTIF_TO_MODE = new Map(VIRUS_MOTIF_IDS.map((id, idx) => [id, idx + 1]));
const RATE_TO_CLOCK = new Map(ARP_SYNC_RATES_16.map((r) => [r.id, r.clockIdx]));

const clamp = (v, lo, hi, fb) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fb;
};

export function createMikroViusArpModal(bridge, options = {}) {
  let modal = null;
  let lastMotif = 0;
  let internalEdit = false;

  const readState = () => {
    const g = (key, fb) => bridge?.getParam?.(key) ?? fb;
    const arpMode = Math.round(clamp(g('arp_mode', 0), 0, 6, 0));
    const motif = arpMode > 0 ? (VIRUS_MOTIF_IDS[arpMode - 1] ?? 0) : lastMotif;
    if (arpMode > 0) lastMotif = motif;
    const clockIdx = Math.round(clamp(g('arp_clock', 3), 0, 15, 3));
    return {
      enabled: arpMode > 0,
      motif,
      pattern: Math.round(clamp(g('arp_pattern', 0), 0, 63, 0)),
      rate: ARP_SYNC_RATES_16[clockIdx]?.id || '1/16',
      octaves: 1 + (Math.round(clamp(g('arp_octaves', 0), 0, 3, 0)) & 3),
      gate: Math.round(15 + (clamp(g('arp_length', 64), 0, 127, 64) / 127) * 85),
      swing: Math.round((clamp(g('arp_swing', 0), 0, 127, 0) / 127) * 75),
      latch: clamp(g('arp_hold', 0), 0, 1, 0) >= 0.5 ? 1 : 0,
    };
  };

  const applyParam = (key, val) => {
    internalEdit = true;
    try {
      if (key === 'enabled') safeSetBridgeParam(bridge, 'arp_mode', val ? (MOTIF_TO_MODE.get(lastMotif) ?? 1) : 0);
      else if (key === 'motif') {
        lastMotif = Number(val) || 0;
        if ((bridge?.getParam?.('arp_mode') ?? 0) > 0) safeSetBridgeParam(bridge, 'arp_mode', MOTIF_TO_MODE.get(lastMotif) ?? 1);
      } else if (key === 'pattern') safeSetBridgeParam(bridge, 'arp_pattern', Math.round(clamp(val, 0, 63, 0)));
      else if (key === 'rate') safeSetBridgeParam(bridge, 'arp_clock', RATE_TO_CLOCK.get(val) ?? 3);
      else if (key === 'octaves') safeSetBridgeParam(bridge, 'arp_octaves', Math.round(clamp(val, 1, 4, 1)) - 1);
      else if (key === 'gate') safeSetBridgeParam(bridge, 'arp_length', Math.round(clamp(((val - 15) / 85) * 127, 0, 127, 64)));
      else if (key === 'swing') safeSetBridgeParam(bridge, 'arp_swing', Math.round(clamp((val / 75) * 127, 0, 127, 0)));
      else if (key === 'latch') safeSetBridgeParam(bridge, 'arp_hold', Number(val) > 0 ? 1 : 0);
      options.onSync?.();
    } finally {
      internalEdit = false;
    }
  };

  const resetDefaults = () => {
    internalEdit = true;
    try {
      lastMotif = 0;
      const defaults = { arp_mode: 0, arp_pattern: 0, arp_octaves: 0, arp_hold: 0, arp_length: 64, arp_swing: 0, arp_clock: 3 };
      for (const [k, v] of Object.entries(defaults)) safeSetBridgeParam(bridge, k, v);
      modal?.syncPart?.(0, readState());
      options.onSync?.();
    } finally {
      internalEdit = false;
    }
  };

  const ensureModal = () => {
    if (modal) return modal;
    modal = new GrooveArpeggiatorModal({
      partIndex: 0,
      locale: options.getLocale?.() || 'es',
      maxOctaves: 4,
      showStepGrid: false,
      showPatternSelects: true,
      showVelGate: false,
      swingMin: 0,
      swingMax: 75,
      motifs: VIRUS_MOTIFS,
      rates: ARP_SYNC_RATES_16,
      patterns: ARP_VIRUS_PATTERNS,
      latchModes: ARP_LATCH_MODES.slice(0, 2),
      initialState: readState(),
      onParamChange: (_p, k, v) => applyParam(k, v),
      onReset: () => resetDefaults(),
    });
    return modal;
  };

  return {
    open: () => { ensureModal().syncPart(0, readState()); modal.open(0); },
    close: () => modal?.close?.(),
    toggle: () => { ensureModal(); if (modal.isOpen()) modal.close(); else { modal.syncPart(0, readState()); modal.open(0); } },
    sync: () => { if (!internalEdit && modal?.isOpen?.()) modal.syncPart(0, readState()); },
    setLocale: (loc) => modal?.setLocale?.(loc),
    destroy: () => { modal?.destroy?.(); modal = null; },
  };
}
