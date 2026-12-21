/**
 * ABDMikroVius -- navBarConfig.js
 * Bilingual SynthNavBar menus + HUD (WASM, Voices, Stereo VU, MIDI LED, Undo/Redo, Settings, Theme, Lang).
 */

import {
  CompactStereoVu,
  NAV_REDO_SVG,
  NAV_UNDO_SVG,
  buildStandardHelpMenu,
  buildStandardViewMenu,
  createKitStatusPill,
  createMidiActivityLed,
} from '@abdsynths/shared/components';
import { t } from '../i18n/index.js';

export function buildMikroViusNavMenus() {
  return [
    {
      name: t('navbar.menuFile'),
      nameEs: t('navbar.menuFile'),
      items: [
        { label: t('navbar.initPreset'), labelEs: t('navbar.initPreset'), action: 'initPatch', shortcut: 'Ctrl+N' },
        { label: t('navbar.bankBrowser'), labelEs: t('navbar.bankBrowser'), action: 'openBrowse', shortcut: 'Ctrl+B' },
        { label: 'Unified Bank Manager...', labelEs: 'Gestor de Bancos (Workspace)...', action: 'openUnifiedBankManager' },
        { label: t('navbar.importSyx'), labelEs: t('navbar.importSyx'), action: 'importSyx', shortcut: 'Ctrl+O' },
        { separator: true },
        { label: t('navbar.initBank'), labelEs: t('navbar.initBank'), action: 'factoryReset' },
      ],
    },
    {
      name: t('navbar.menuEdit'),
      nameEs: t('navbar.menuEdit'),
      items: [
        { label: t('navbar.undo'), labelEs: t('navbar.undo'), action: 'undo', shortcut: 'Ctrl+Z' },
        { label: t('navbar.redo'), labelEs: t('navbar.redo'), action: 'redo', shortcut: 'Ctrl+Y' },
        { separator: true },
        { label: t('navbar.tabSynth'), labelEs: t('navbar.tabSynth'), action: 'tabSynth', shortcut: 'Ctrl+1' },
        { label: t('navbar.matrixMod'), labelEs: t('navbar.matrixMod'), action: 'tabModMatrix', shortcut: 'Ctrl+2' },
        { label: t('navbar.effectsRack'), labelEs: t('navbar.effectsRack'), action: 'tabFx', shortcut: 'Ctrl+3' },
        { separator: true },
        { label: t('navbar.randomize'), labelEs: t('navbar.randomize'), action: 'randomize', shortcut: 'Ctrl+Shift+R' },
        { label: t('navbar.compareAb'), labelEs: t('navbar.compareAb'), action: 'compare', shortcut: 'Ctrl+Shift+B' },
        { label: t('navbar.midiLearn'), labelEs: t('navbar.midiLearn'), action: 'midiLearn', shortcut: 'Ctrl+M' },
        { label: 'Live SysEx Inspector', labelEs: 'Inspector SysEx en Vivo', action: 'sysexInspector', shortcut: 'Ctrl+I' },
        { label: 'Diagnostic Probe', labelEs: 'Sonda de Diagnóstico', action: 'diagnosticProbe' },
        { separator: true },
        { label: t('navbar.audioMidi'), labelEs: t('navbar.audioMidi'), action: 'audioMidiSettings', shortcut: 'Ctrl+,' },
        { label: t('navbar.panic'), labelEs: t('navbar.panic'), action: 'panic', shortcut: 'Ctrl+Q' },
      ],
    },
    buildStandardViewMenu({ toggleKeyboard: true }),
    buildStandardHelpMenu({ aboutLabel: 'About ABDMikroVius...', aboutLabelEs: 'Acerca de ABDMikroVius...' }),
  ];
}

export function createNavRightHud(initialPolarity, initialLocale, callbacks = {}) {
  const el = document.createElement('div');
  el.className = 'mviu-nav-hud';

  const audioPill = createKitStatusPill(el, { label: 'WASM', value: t('hud.audioOn'), hasLed: true, lit: false });
  audioPill.pillEl.classList.add('mviu-audio-pill', 'mviu-clickable-pill');
  audioPill.pillEl.setAttribute('role', 'button');
  audioPill.pillEl.setAttribute('tabindex', '0');
  audioPill.pillEl.dataset.el = 'audio-enable';
  const bootAudio = () => callbacks.onInitAudio?.();
  audioPill.pillEl.addEventListener('click', bootAudio);
  audioPill.pillEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bootAudio(); } });

  const voicesPill = createKitStatusPill(el, { label: t('navbar.voicesLabel').replace(/:$/, ''), value: '0/16', hasLed: false, lit: true });
  voicesPill.pillEl.dataset.navPriority = '1';
  const voicesLabelEl = voicesPill.pillEl.firstElementChild;

  const vuHost = document.createElement('div');
  vuHost.className = 'mviu-hud-vu';
  vuHost.dataset.navPriority = '4';
  el.appendChild(vuHost);
  const vuMeter = new CompactStereoVu(vuHost, { showModal: true, title: t('hud.vuTitle') });

  const midiLed = createMidiActivityLed(el, { label: t('hud.midiLabel'), holdMs: 90, ariaLabel: t('hud.midiLabel') });
  midiLed.element.dataset.navPriority = '4';

  const makeBtn = (dataEl, priority, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'abd-engine-btn'; b.dataset.el = dataEl;
    b.dataset.navPriority = priority;
    b.addEventListener('click', onClick);
    return b;
  };

  const undoBtn = makeBtn('undo-btn', '4', () => callbacks.onUndo?.());
  undoBtn.disabled = true; undoBtn.innerHTML = NAV_UNDO_SVG;
  const redoBtn = makeBtn('redo-btn', '3', () => callbacks.onRedo?.());
  redoBtn.disabled = true; redoBtn.innerHTML = NAV_REDO_SVG;
  const midiBtn = makeBtn('audio-midi-btn', '5', () => callbacks.onOpenAudioMidi?.());
  const themeBtn = makeBtn('theme-toggle', '3', () => callbacks.onToggleTheme?.());
  const langBtn = makeBtn('locale-toggle', '2', () => callbacks.onToggleLocale?.());
  audioPill.pillEl.dataset.navPriority = '6';

  let curPol = initialPolarity;
  let audioIdle = true;
  const syncTexts = () => {
    undoBtn.title = `${t('navbar.undo')} (Ctrl+Z)`; undoBtn.setAttribute('aria-label', t('navbar.undo'));
    redoBtn.title = `${t('navbar.redo')} (Ctrl+Y)`; redoBtn.setAttribute('aria-label', t('navbar.redo'));
    themeBtn.textContent = curPol === 'dark' ? t('hud.polarityLight') : t('hud.polarityDark');
    themeBtn.title = t('navbar.btnThemeTitle');
    langBtn.title = t('navbar.btnLangTitle');
    midiBtn.textContent = t('navbar.midi');
    midiBtn.title = t('navbar.btnSettingsTitle');
    audioPill.pillEl.title = t('hud.wasmTooltip');
    if (audioIdle) audioPill.setValue(t('hud.audioOn'));
    if (voicesLabelEl) voicesLabelEl.textContent = t('navbar.voicesLabel').replace(/:$/, '');
    const vuBtn = vuHost.querySelector('.abd-compact-vu');
    if (vuBtn) vuBtn.title = t('hud.vuTitle');
  };

  syncTexts();
  langBtn.textContent = String(initialLocale || 'es').toUpperCase();
  el.append(undoBtn, redoBtn, midiBtn, themeBtn, langBtn);

  return {
    el, audioPill, voicesPill, vuMeter, midiLed, undoBtn, redoBtn, midiBtn, themeBtn, langBtn,
    setAudioStatus: (st, detail) => {
      audioIdle = st === 'idle';
      audioPill.pillEl.dataset.status = st;
      audioPill.setLit(st === 'ready');
      audioPill.setValue(audioIdle ? t('hud.audioOn') : (detail || st.toUpperCase()));
    },
    setHistoryStatus: (st) => { undoBtn.disabled = !st?.canUndo; redoBtn.disabled = !st?.canRedo; },
    setPolarity: (p) => { curPol = p; syncTexts(); },
    setLocale: (l) => { langBtn.textContent = String(l || 'es').toUpperCase(); syncTexts(); },
    destroy: () => { vuMeter.destroy?.(); midiLed.destroy?.(); el.remove(); },
  };
}
