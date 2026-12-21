/**
 * ABDMikroVius -- ui/midiLearnParams.js
 * Helpers de parámetros para MIDI Learn: lista de controles, valor desde
 * normalizado y anotación de índices en el DOM.
 */
import { MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/synth-engines';

const KEY_TO_INDEX = new Map(MIKROVIUS_PARAM_SPECS.map((sp, i) => [sp.key, i]));
const KEY_TO_SPEC = new Map(MIKROVIUS_PARAM_SPECS.map((sp) => [sp.key, sp]));

/** Parameter list for the drawer table, in the order of the shared specs. */
export function midiLearnParameters() {
  return MIKROVIUS_PARAM_SPECS.map((sp, index) => ({
    index,
    key: sp.key,
    name: sp.label || sp.key,
    group: sp.tab || '',
  }));
}

/** Raw parameter value for a normalized 0..1 controller value. */
export function paramValueFromNorm(spec, norm) {
  if (!spec) return 0;
  const lo = Number(spec.min ?? 0);
  const hi = Number(spec.max ?? 127);
  const step = Number(spec.step) > 0 ? Number(spec.step) : 1;
  const value = lo + Math.min(1, Math.max(0, Number(norm) || 0)) * (hi - lo);
  return Math.round(value / step) * step;
}

/**
 * Gives each synth control a `data-param-index`, because the shared MIDI Learn
 * UI finds targets by index and the UnitKit controls carry the key only.
 */
export function annotateParamIndexes(root) {
  if (!root?.querySelectorAll) return 0;
  let count = 0;
  for (const el of root.querySelectorAll('[data-param-id]')) {
    const index = KEY_TO_INDEX.get(el.getAttribute('data-param-id'));
    if (index === undefined) continue;
    if (el.getAttribute('data-param-index') !== String(index)) {
      el.setAttribute('data-param-index', String(index));
      count += 1;
    }
  }
  return count;
}

/** Lookup de spec por clave, usado por el creador de MIDI Learn. */
export function getParamSpec(key) {
  return KEY_TO_SPEC.get(key);
}

/** Lookup de índice por clave. */
export function getParamIndex(key) {
  return KEY_TO_INDEX.get(key);
}
