/**
 * ABDMikroVius -- ui/midiLearnDrawer.js
 * Creación y control del cajón (drawer) de MIDI Learn sobre el DOM.
 */
import { createMidiLearnDrawerContent } from '@abdsynths/shared/components/midiLearn.js';

/** Crea (o reusa) el overlay del cajón y lo abre opcionalmente enfocando un parámetro. */
export function createMidiLearnDrawer(doc, { store, parameters, focusParamIndex, synthName, locale, onClose }) {
  let overlay = null;
  let drawerEl = null;

  function isOpen() {
    return Boolean(overlay && overlay.style.display !== 'none');
  }

  function closeDrawer() {
    if (!doc || !overlay) return;
    drawerEl?._destroyMidiLearnDrawer?.();
    overlay.innerHTML = '';
    overlay.style.display = 'none';
    drawerEl = null;
    doc.removeEventListener('keydown', onKeyDown, true);
  }

  function onKeyDown(e) {
    if (e.key === 'Escape' && isOpen()) {
      e.preventDefault();
      closeDrawer();
    }
  }

  function openDrawer(focusParamIndex = -1) {
    if (!doc || !doc.body) return;
    if (!overlay) {
      overlay = doc.createElement('div');
      overlay.className = 'abd-midi-drawer-overlay';
      overlay.style.display = 'none';
      doc.body.appendChild(overlay);
    }
    overlay.innerHTML = '';
    const panel = doc.createElement('div');
    panel.className = 'synth-panel-card abd-midi-drawer__panel';
    drawerEl = createMidiLearnDrawerContent({
      store,
      parameters,
      focusParamIndex,
      synthName,
      locale,
      onClose: closeDrawer,
    });
    panel.appendChild(drawerEl);
    overlay.appendChild(panel);
    overlay.style.display = 'flex';
    doc.addEventListener('keydown', onKeyDown, true);
  }

  function toggleDrawer() {
    if (isOpen()) closeDrawer();
    else openDrawer();
  }

  function destroy() {
    closeDrawer();
    overlay?.remove?.();
    overlay = null;
  }

  return { openDrawer, closeDrawer, toggleDrawer, isOpen, destroy };
}

/**
 * Re-raise un clic contextual sobre un control SVG hacia el propio elemento
 * HTMLElement, para que el menú compartido encuentre el target.
 */
export function onContextMenuCapture(e, doc) {
  const target = e.target;
  if (!target || typeof HTMLElement === 'undefined' || target instanceof HTMLElement) return;
  const node = target.closest?.('[data-param-index], [data-param-x], [data-midi-learn-index]');
  if (!node || !(node instanceof HTMLElement)) return;
  e.preventDefault();
  e.stopPropagation();
  node.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true, cancelable: true, button: 2, clientX: e.clientX, clientY: e.clientY,
  }));
}
