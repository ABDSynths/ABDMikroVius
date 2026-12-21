/**
 * @file patchHistory.js
 * @brief Undo/Redo history adapter for ABDMikroVius patch state (< 75 lines).
 */

import { createHistoryManager } from '@abdsynths/shared/components';
import { safeSetBridgeParam } from '@abdsynths/shared/components/unit-kit';

const stripTransient = (rawState = {}) => {
  const clean = {};
  for (const [k, v] of Object.entries(rawState)) {
    if (k !== 'gate') clean[k] = v;
  }
  return clean;
};

export function createMikroViusPatchHistory(bridge, { onRestored, onStatus } = {}) {
  const history = createHistoryManager({ maxSteps: 50, coalesceMs: 350 });
  const capture = () => ({
    presetName: bridge.getPresetName?.() || '',
    params: stripTransient(bridge.getState?.() || {}),
  });

  let applying = false;
  let lastSnap = capture();
  history.init(lastSnap);

  const unsubStatus = history.onChange((st) => onStatus?.(st));

  const unsubBridge = bridge.onStateChange?.(() => {
    if (applying) return;
    const next = capture();
    const changedKeys = Object.keys(next.params).filter((k) => next.params[k] !== lastSnap.params[k]);
    if (!changedKeys.length && next.presetName === lastSnap.presetName) return;
    const label = changedKeys.length === 1 ? changedKeys[0] : (next.presetName || 'patch');
    history.push(next, label, { coalesceKey: changedKeys.length === 1 ? changedKeys[0] : null });
    lastSnap = next;
  });

  const applySnapshot = (snap) => {
    if (!snap) return false;
    applying = true;
    try {
      if (snap.presetName && snap.presetName !== bridge.getPresetName?.()) {
        bridge.setPresetName?.(snap.presetName);
      }
      for (const [k, v] of Object.entries(snap.params || {})) {
        if (bridge.getParam?.(k) !== v) safeSetBridgeParam(bridge, k, v);
      }
      lastSnap = capture();
    } finally {
      applying = false;
    }
    onRestored?.();
    return true;
  };

  const undo = () => {
    const res = history.undo();
    return res ? applySnapshot(res.state) : false;
  };
  const redo = () => {
    const res = history.redo();
    return res ? applySnapshot(res.state) : false;
  };

  const onKeyDown = (e) => {
    const tag = e.target?.tagName?.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toUpperCase() === 'Z') {
      e.preventDefault();
      redo();
    }
  };
  if (typeof document !== 'undefined') document.addEventListener('keydown', onKeyDown);

  return {
    undo,
    redo,
    getStatus: () => history.getStatus(),
    destroy: () => {
      unsubStatus?.();
      unsubBridge?.();
      if (typeof document !== 'undefined') document.removeEventListener('keydown', onKeyDown);
    },
  };
}
