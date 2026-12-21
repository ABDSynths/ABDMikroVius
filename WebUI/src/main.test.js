import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { THEME_FAMILIES } from '@abdsynths/shared/components';
import { collectLocaleKeys } from '@abdsynths/shared/i18n';
import { mountStandaloneMikroVius } from './main.js';
import { createMikroViusBridge } from './bridge/MikroViusWasmBridge.js';
import { createMikroViusMidiRouter } from './bridge/MikroViusMidiContractRouter.js';
import { en } from './i18n/locales/en.js';
import { es } from './i18n/locales/es.js';

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));

function createFakeBridge() {
  const state = { cutoff1: 96, reso1: 24, osc1_shape: 64 };
  let presetName = 'Init Saw';
  const listeners = new Set();
  const midiListeners = new Set();
  const telemetryListeners = new Set();
  return {
    isNative: false,
    getDescriptor: () => ({ typeId: 'mikrovius_synth', displayName: 'ABDMikroVius VA', libraryMode: 'sysex', supportsBankArchives: true }),
    getParam: (k) => state[k] ?? 0,
    setParam: (k, v) => { state[k] = v; },
    getState: () => ({ ...state }),
    onStateChange: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    onAudioStatus: (cb) => { cb('ready', '48000 Hz'); return () => {}; },
    onTelemetry: (cb) => { telemetryListeners.add(cb); return () => telemetryListeners.delete(cb); },
    onMidiActivity: (cb) => { midiListeners.add(cb); return () => midiListeners.delete(cb); },
    getPresetName: () => presetName,
    setPresetName: (n) => { presetName = n; },
    listFactoryPresets: () => ['Init Saw', 'HyperSaw Lead', 'Trance Pluck'],
    loadFactoryPreset: (idx) => { presetName = ['Init Saw', 'HyperSaw Lead', 'Trance Pluck'][idx] || 'Init Saw'; return true; },
    getAudioMidiDevices: async () => ({
      isStandalone: true,
      audioDevices: [{ index: 0, name: 'Web AudioWorklet', isDefault: true }],
      currentAudioDevice: 0,
      sampleRates: [44100, 48000],
      currentSampleRate: 48000,
      bufferSizes: [128],
      currentBufferSize: 128,
      midiInputPorts: [{ index: 0, name: 'Virus TI Keyboard' }],
      enabledMidiInputs: ['Virus TI Keyboard'],
    }),
    setAudioMidiSettings: async () => true,
    noteOn: () => { midiListeners.forEach((cb) => cb({ kind: 'note' })); },
    noteOff: () => {},
    allNotesOff: () => {},
    setSustainPedal: () => {},
    initAudio: async () => true,
    emitTelemetry: (t) => telemetryListeners.forEach((cb) => cb(t)),
  };
}

describe('ABDMikroVius Standalone & Dual-Host', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '<div id="app"></div>';
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('lang');
    document.body.removeAttribute('data-theme');
  });

  it('mounts i18n, ThemeManager, Top LCD Bar (a11y), GlobalSettingsModal, VU/MIDI HUD and keyboard', async () => {
    const fakeBridge = createFakeBridge();
    const app = mountStandaloneMikroVius(document.getElementById('app'), { bridge: fakeBridge });
    expect(document.documentElement.getAttribute('data-theme')).toBe('virus-snow-dark');
    expect(document.body.getAttribute('data-theme')).toBe('virus-snow-dark');
    expect(document.documentElement.lang).toBe('es');

    const topLcdText = document.querySelector('.mviu-top-lcd-bar')?.textContent || '';
    expect(document.querySelector('.mviu-top-lcd-bar .abd-lcd-panel__screen')).toBeTruthy();
    expect(document.querySelector('.mviu-lcd-console')?.getAttribute('aria-live')).toBe('polite');
    expect(document.querySelector('[data-el="lcd-prev"]')?.getAttribute('aria-label')).toBeTruthy();
    expect(document.querySelector('[data-el="lcd-next"]')?.getAttribute('aria-label')).toBeTruthy();
    expect(topLcdText).toContain('VIRUS VA');
    expect(topLcdText).toContain('INIT');
    expect(document.querySelector('.abd-compact-vu')).toBeTruthy();
    expect(document.querySelector('.abd-midi-activity-led')).toBeTruthy();
    expect(document.querySelectorAll('#piano-keyboard .kbd-white-key').length).toBeGreaterThan(20);
    expect(document.getElementById('pitch-wheel-container')?.children.length).toBeGreaterThan(0);

    // Telemetry updates voice pill & VU levels via rAF, MIDI updates LED
    fakeBridge.noteOn(60, 0.9);
    expect(document.querySelector('.abd-midi-activity-led')?.getAttribute('data-active')).toBe('true');

    // Theme switching + polarity toggle via ThemeManager
    const viewMenu = app.shell.navBar.options.menus.find((m) => m.items?.some((i) => i.submenu?.some((s) => s.action === 'setThemeFamily')));
    const themeSub = viewMenu.items.find((i) => i.submenu?.some((s) => s.action === 'setThemeFamily')).submenu;
    expect(themeSub.filter((s) => s.action === 'setThemeFamily').length).toBe(THEME_FAMILIES.length);

    app.shell.navBar.triggerAction('setThemeFamily', 'ms2000');
    expect(document.documentElement.getAttribute('data-theme')).toBe('ms2000-dark');
    document.querySelector('[data-el="theme-toggle"]')?.click();
    expect(document.documentElement.getAttribute('data-theme')).toBe('ms2000-light');

    // Locale switch synchronizes html[lang]
    document.querySelector('[data-el="locale-toggle"]')?.click();
    expect(document.documentElement.lang).toBe('en');
    expect(document.querySelector('.nav-menu-trigger')?.textContent?.trim()).toBe('File');

    // Right drawer renders both primary & expanded sections
    document.querySelector('[data-block-expand="lfo"]')?.click();
    const drawerEl = document.getElementById('mviu-block-drawer');
    expect(drawerEl?.classList.contains('drawer--open')).toBe(true);
    expect(drawerEl?.querySelector('[data-drawer-section="primary"]')?.textContent).toContain('Rate');
    expect(drawerEl?.querySelector('[data-drawer-section="expanded"]')?.textContent).toContain('Osc1');

    // Contract MIDI router
    const router = createMikroViusMidiRouter(fakeBridge);
    expect(router.ccCount).toBeGreaterThan(20);
    expect(router.handleMidiBytes(new Uint8Array([0xb0, 40, 88]))).toBe(true);
    expect(fakeBridge.getParam('cutoff1')).toBe(88);

    // GlobalSettingsModal over WebFrame v2
    document.querySelector('[data-el="audio-midi-btn"]')?.click();
    await new Promise((r) => setTimeout(r, 10));
    expect(document.getElementById('abd-global-settings-dialog')?.textContent).toContain('Virus TI Keyboard');

    // SysEx drop triggers NoticeService
    await app.dropRouter.routeFiles([{ name: 'virus_c.syx', size: 128 }]);
    expect(app.notices.getLog().length).toBeGreaterThanOrEqual(1);

    app.destroy();
    expect(document.getElementById('app').innerHTML).toBe('');
  });

  it('enforces dual-host CHOC routing, i18n key parity, line limit on main.js and CSS token hygiene', () => {
    expect(Array.from(collectLocaleKeys(en)).sort()).toEqual(Array.from(collectLocaleKeys(es)).sort());

    const calls = [];
    const fakeWin = { __ABD_BRIDGE__: {
      isNative: true,
      setParameter: (k, v) => calls.push(['set', k, v]),
      beginGesture: (k) => calls.push(['begin', k]),
      endGesture: (k) => calls.push(['end', k]),
      pianoNoteOn: (n, v) => calls.push(['noteOn', n, v]),
      pianoNoteOff: (n) => calls.push(['noteOff', n]),
      on: () => () => {},
      call: async (m, a) => { calls.push(['call', m, a]); return null; },
    } };
    const nativeBridge = createMikroViusBridge({ win: fakeWin });
    expect(nativeBridge.isNative).toBe(true);
    nativeBridge.beginGesture('cutoff1');
    nativeBridge.setParam('cutoff1', 100);
    nativeBridge.setParam('cutoff1', Number.NaN);
    nativeBridge.endGesture('cutoff1');
    nativeBridge.noteOn(60, 0.8);
    nativeBridge.noteOff(60);
    nativeBridge.destroy();
    expect(calls).toEqual([
      ['call', 'getStateJson', {}], // the bridge asks the host for the patch on start
      ['begin', 'cutoff1'],
      ['set', 'cutoff1', 100],
      ['end', 'cutoff1'],
      ['noteOn', 60, 0.8],
      ['noteOff', 60],
    ]);

    const mainLines = fs.readFileSync(path.join(SRC_DIR, 'main.js'), 'utf8').split(/\r?\n/).length;
    expect(mainLines).toBeLessThan(150);

    const css = fs.readFileSync(path.join(SRC_DIR, 'styles', 'mikrovius-standalone.css'), 'utf8');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\s*\(/i);
    expect(css).toContain(':focus-visible');
    expect(css).toContain('prefers-reduced-motion');
    expect(css).toContain('content-visibility: auto');
  });

  it('hardens mikroViusSysexBankStore with schemaVersion 2 migration, 2MB limit and control-char sanitization', async () => {
    localStorage.setItem('abd.mikrovius.sysexBanks.v1', JSON.stringify([
      { id: 'legacy_v1', label: 'Legacy\x01Bank', patches: [{ name: 'Old\x07Lead', params: { cutoff1: 80 } }] },
    ]));
    vi.resetModules();
    const {
      encodeMikroViusSingleSyx, listImportedMikroViusBanks, registerImportedMikroViusBank, clearImportedMikroViusBanks,
    } = await import('@abdsynths/shared/components/synth-engines');

    const migrated = listImportedMikroViusBanks();
    expect(migrated).toHaveLength(1);
    expect(migrated[0].label).toBe('LegacyBank');
    expect(migrated[0].patches[0].name).toBe('OldLead');

    expect(registerImportedMikroViusBank('oversized.syx', new Uint8Array(2 * 1024 * 1024 + 1), null)).toBeNull();

    const syx = encodeMikroViusSingleSyx('Safe\x08Lead', { cutoff1: 90 });
    const added = registerImportedMikroViusBank('safe\x02bank.syx', syx, null);
    expect(added).toBeTruthy();
    expect(added.label).toBe('safebank');
    const saved = JSON.parse(localStorage.getItem('abd.mikrovius.sysexBanks.v1') || '{}');
    expect(saved.schemaVersion).toBe(2);
    expect(Array.isArray(saved.banks)).toBe(true);
    clearImportedMikroViusBanks();
  });
});
