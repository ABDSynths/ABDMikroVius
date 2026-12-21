/**
 * ABDMikroVius -- ui/midiLearnStorage.js
 * Clave de almacenamiento por parche: cada parche conserva su propio mapa de
 * controladores.
 */
export const MIDI_LEARN_STORAGE_PREFIX = 'abdmikrovius.midiLearn.';

/** One storage bucket per patch, so each patch keeps its own controller map. */
export function midiLearnStorageKey(presetName) {
  const slug = String(presetName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${MIDI_LEARN_STORAGE_PREFIX}${slug || 'untitled'}`;
}
