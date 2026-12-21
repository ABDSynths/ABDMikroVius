/**
 * @file sysexInspectorMount.js
 * @brief Integración de LiveSysExInspector (Ctrl+I) para ABDMikroVius (< 65 lines).
 */

import { LiveSysExInspector } from '@abdsynths/shared/components';
import { encodeMikroViusSingleSyx } from '@abdsynths/shared/components/synth-engines';

const VIRUS_HEADER_LEN = 9;
const VIRUS_PATCH_BYTES = 256;

export function createMikroViusSysexInspector(bridge, { getLocale } = {}) {
  let inspector = null;
  let visible = false;

  const buildBuffer = () => {
    const name = bridge?.getPresetName?.() || 'Init Saw';
    const state = bridge?.getState?.() || {};
    return encodeMikroViusSingleSyx(name, state);
  };

  const ensureInspector = () => {
    if (inspector) return inspector;
    inspector = new LiveSysExInspector({
      title: getLocale?.() === 'es' ? 'ABDMikroVius — Inspector SysEx' : 'ABDMikroVius — Live SysEx Inspector',
      subtitle: 'Access Virus B/C 267B',
      floating: true,
      initialBuffer: buildBuffer(),
      onByteEdited: (offset, value) => {
        if (offset >= VIRUS_HEADER_LEN && offset < VIRUS_HEADER_LEN + VIRUS_PATCH_BYTES) {
          bridge?.setParam?.(`byte_${offset - VIRUS_HEADER_LEN}`, value);
        }
      },
    });
    return inspector;
  };

  const sync = () => {
    if (!inspector || !visible) return;
    inspector.update(buildBuffer());
  };

  const toggle = () => {
    const inst = ensureInspector();
    if (visible) {
      inst.hide?.();
      visible = false;
    } else {
      inst.update?.(buildBuffer());
      inst.show?.();
      visible = true;
    }
  };

  const destroy = () => {
    visible = false;
    inspector?.destroy?.();
    inspector = null;
  };

  return { toggle, sync, destroy };
}
