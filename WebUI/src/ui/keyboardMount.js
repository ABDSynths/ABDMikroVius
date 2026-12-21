/**
 * ABDMikroVius -- ui/keyboardMount.js
 * Mounts the shared @abdsynths/midi-keyb footer with pitch/mod wheels and octave controls (< 35 lines).
 */

import { createKeyboard } from '@abdsynths/midi-keyb';

export function mountStandaloneKeyboard(keyboardEl, bridge) {
  if (!keyboardEl) return null;
  keyboardEl.innerHTML = `
    <footer class="keyboard-container mviu-keyboard-footer" id="synth-keyboard-footer">
      <div class="keyboard-lower-section">
        <div class="wheels-block"><div id="pitch-wheel-container"></div><div id="mod-wheel-container"></div></div>
        <div class="kbd-octave-controls">
          <button id="oct-up" class="kbd-octave-btn" type="button"><span>OCT +</span><div class="kbd-octave-led" id="led-up"></div></button>
          <button id="oct-down" class="kbd-octave-btn" type="button"><span>OCT -</span><div class="kbd-octave-led" id="led-down"></div></button>
        </div>
        <div id="piano-keyboard"></div>
        <div class="kbd-panic-zone" id="kbd-panic-zone"></div>
      </div>
    </footer>`;
  return createKeyboard({
    containerId: 'piano-keyboard', wheelPitchId: 'pitch-wheel-container', wheelModId: 'mod-wheel-container',
    octUpId: 'oct-up', octDownId: 'oct-down', ledUpId: 'led-up', ledDownId: 'led-down',
    onNoteOn: (n, v) => bridge.noteOn(n, v), onNoteOff: (n) => bridge.noteOff(n),
    onPitchBend: (v) => bridge.setPitchBend?.(v), onModWheel: (v) => bridge.setModWheel?.(v),
    onSustainChange: (d) => bridge.setSustainPedal(d), onPanic: () => bridge.allNotesOff(),
    onCollapseChange: (c) => document.getElementById('synth-keyboard-footer')?.classList.toggle('collapsed', c),
    config: { numOctaves: 4, startNote: 36, maxOctaveShift: 3, velocitySource: 'yPosition', velocityCurve: 'normal', enableCollapse: true, enableIvoryTexture: true, enableQwerty: true, showQwertyLabels: true, enableHold: true, enableRetrig: true, enableTouch: true },
  });
}
