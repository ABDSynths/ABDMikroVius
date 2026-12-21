/**
 * ABDMikroVius -- ui/midiLearn.js
 * MIDI Learn over the shared @abdsynths/shared MIDI Learn module: learn a CC
 * with one click, keep the map with its patch, and show the map in a table.
 * Los helpers de parámetros, mensaje, almacenamiento y cajón viven en submódulos.
 */

import {
  createMidiLearnStore,
  attachMidiLearnUI,
  createMidiLearnPersistence,
} from '@abdsynths/shared/components/midiLearn.js';

import { MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/synth-engines';
import {
  midiLearnParameters,
  paramValueFromNorm,
  annotateParamIndexes,
  getParamSpec,
} from './midiLearnParams.js';
import { midiMessageToLearnInput } from './midiLearnMessage.js';
import {
  MIDI_LEARN_STORAGE_PREFIX,
  midiLearnStorageKey,
} from './midiLearnStorage.js';
import { createMidiLearnDrawer, onContextMenuCapture } from './midiLearnDrawer.js';

export {
  MIDI_LEARN_STORAGE_PREFIX,
  midiLearnStorageKey,
  midiLearnParameters,
  paramValueFromNorm,
  annotateParamIndexes,
  midiMessageToLearnInput,
};

/** Crea la instancia de MIDI Learn vinculada a un bridge. */
export function createMikroViusMidiLearn(bridge, options = {}) {
  const doc = options.document || (typeof document !== 'undefined' ? document : null);
  const getLocale = options.getLocale || (() => 'es');
  const synthName = options.synthName || 'ABDMikroVius';

  let presetName = bridge?.getPresetName?.() || '';
  let persistence = createMidiLearnPersistence({ storageKey: midiLearnStorageKey(presetName) });
  let savedJson = '';

  const store = createMidiLearnStore({
    persist: false,
    learnTimeoutMs: options.learnTimeoutMs ?? 10000,
    onApplyParam: (index, key, norm) => {
      const spec = (key && getParamSpec(key)) || MIKROVIUS_PARAM_SPECS[index];
      if (!spec) return;
      bridge?.setParam?.(spec.key, paramValueFromNorm(spec, norm));
    },
  });

  function loadMapForPatch(name) {
    presetName = name;
    persistence = createMidiLearnPersistence({ storageKey: midiLearnStorageKey(name) });
    const saved = persistence.loadLocal();
    const list = Array.isArray(saved) ? saved : (Array.isArray(saved?.mappings) ? saved.mappings : []);
    if (list.length > 0) store.importJson({ mappings: list });
    else store.clearAll();
    savedJson = JSON.stringify(store.getState().mappings);
  }

  const unsubscribeStore = store.subscribe((state) => {
    const json = JSON.stringify(state.mappings);
    if (json === savedJson) return;
    savedJson = json;
    persistence.save(state.mappings);
  });

  const unsubscribeState = bridge?.onStateChange?.((snap) => {
    const name = snap?.presetName;
    if (name && name !== presetName) loadMapForPatch(name);
  });

  const unsubscribeMidi = bridge?.onMidiBytes?.(({ data }) => {
    const input = midiMessageToLearnInput(data);
    if (!input) return false;
    return store.handleIncomingMidi(input).consumed === true;
  });

  // ---- Drawer -------------------------------------------------------------
  const drawer = createMidiLearnDrawer(doc, {
    store,
    parameters: midiLearnParameters(),
    focusParamIndex: -1,
    synthName,
    locale: getLocale(),
    onClose: () => {},
  });

  function openDrawer(focusParamIndex = -1) {
    if (!doc) return;
    annotateParamIndexes(doc);
    drawer.openDrawer(focusParamIndex);
  }

  function closeDrawer() {
    drawer.closeDrawer();
  }

  function toggleDrawer() {
    drawer.toggleDrawer();
  }

  // ---- Start / stop -------------------------------------------------------
  let ui = null;
  let observer = null;

  function start() {
    if (!doc?.body) return;
    annotateParamIndexes(doc);
    doc.body.addEventListener('contextmenu', (e) => onContextMenuCapture(e, doc), true);
    ui = attachMidiLearnUI({
      store,
      root: doc.body,
      getParamMeta: (index) => {
        const spec = MIKROVIUS_PARAM_SPECS[index];
        return spec
          ? { name: spec.label || spec.key, group: spec.tab || '', key: spec.key }
          : { name: `Param ${index}`, group: '', key: `param_${index}` };
      },
      onOpenDrawer: (focusIndex) => openDrawer(Number.isFinite(focusIndex) ? focusIndex : -1),
    });
    // Tabs and drawers rebuild controls, so new nodes need their index again.
    if (typeof MutationObserver === 'function') {
      observer = new MutationObserver(() => annotateParamIndexes(doc));
      observer.observe(doc.body, { childList: true, subtree: true });
    }
  }

  function destroy() {
    unsubscribeStore?.();
    unsubscribeState?.();
    unsubscribeMidi?.();
    observer?.disconnect();
    observer = null;
    doc?.body?.removeEventListener('contextmenu', (e) => onContextMenuCapture(e, doc), true);
    ui?.destroy?.();
    ui = null;
    drawer.destroy();
  }

  return {
    store,
    start,
    destroy,
    openDrawer,
    closeDrawer,
    toggleDrawer,
    loadMapForPatch,
    getPresetName: () => presetName,
    getStorageKey: () => midiLearnStorageKey(presetName),
  };
}
