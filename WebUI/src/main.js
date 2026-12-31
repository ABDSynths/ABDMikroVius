// ABDMikroVius -- main.js (Dual-host shell, ThemeManager, NoticeService, GlobalSettingsModal)

import '@abdsynths/midi-keyb/keyboard.css';
import '@abdsynths/shared/styles';
import './styles/mikrovius-standalone.css';

import { createNoticeService } from '@abdsynths/shared/components/NoticeService/index.js';
import { createStandaloneSynthShell } from '@abdsynths/shared/components/UnitKit/unitStandaloneShell.js';
import { createThemeManager } from '@abdsynths/shared/components/Theme/ThemeManager.js';
import { getThemeFamily } from '@abdsynths/shared/components/Theme/themeCatalog.js';
import { createMikroViusEnginePanel } from '@abdsynths/shared/components/SynthEngines/MikroVius/MikroViusEnginePanel.js';
import { createMikroViusBridge } from './bridge/MikroViusWasmBridge.js';
import { getLocale, initI18n, t } from './i18n/index.js';
import { buildMikroViusNavMenus, createNavRightHud } from './ui/navBarConfig.js';
import { mountTopLcdBar } from './ui/topLcdBar.js';
import { mountStandaloneKeyboard } from './ui/keyboardMount.js';
import { MIKROVIUS_STANDALONE_UNIT_ID, createMikroViusBlockDrawer } from './ui/blockDrawer.js';
import { createMikroViusArpModal } from './ui/arpModal.js';
import { createMikroViusPatchHistory } from './ui/patchHistory.js';
import { createMikroViusMidiLearn } from './ui/midiLearn.js';
import { attachSyxDropRouter, createMikroViusSettingsController } from './ui/settingsWiring.js';
import { ensureWorkspaceGate } from '@abdsynths/shared/components/BankManager/index.js';
import { openMikroViusDiagnosticProbe } from './ui/diagnosticProbeMount.js';
import { createMikroViusSysexInspector } from './ui/sysexInspectorMount.js';

export function mountStandaloneMikroVius(rootEl, options = {}) {
  const bridge = options.bridge || createMikroViusBridge();
  let locale = initI18n(options.locale || getLocale());
  const themeMgr = createThemeManager({
    defaultFamily: options.themeFamily || 'virus-snow',
    familyStorageKey: 'abdmikrovius.themeFamily',
    schemeStorageKey: 'abdmikrovius.polarity',
  });
  let polarity = options.initialPolarity || 'dark';
  if (typeof localStorage !== 'undefined' && !localStorage.getItem('abdmikrovius.polarity')) themeMgr.setScheme(polarity);
  else polarity = themeMgr.getRenderedScheme();
  let activeFamily = themeMgr.getFamily();

  let panel = null; let shell = null; let kbd = null; let topLcd = null; let patchHistory = null;
  let rafId = 0; let pendingPeaks = null;
  const blockDrawer = createMikroViusBlockDrawer(bridge, () => locale, () => panel?.syncFromBridge());
  const arpModal = createMikroViusArpModal(bridge, { getLocale: () => locale, onSync: () => panel?.syncFromBridge() });
  const sysexInspector = createMikroViusSysexInspector(bridge, { getLocale: () => locale });
  const midiLearn = createMikroViusMidiLearn(bridge, { getLocale: () => locale }); midiLearn.start();
  const settings = createMikroViusSettingsController(bridge, {
    getLocale: () => locale, getPolarity: () => polarity, getFamily: () => activeFamily, onLocaleChange: setLocaleAll,
    onSchemeChange: (sch) => applyThemeFamilyAndPolarity(activeFamily, sch), onThemeFamilyChange: (fam) => applyThemeFamilyAndPolarity(fam, polarity),
  });
  const hud = createNavRightHud(polarity, locale, {
    onUndo: () => patchHistory?.undo(), onRedo: () => patchHistory?.redo(), onInitAudio: () => { void bridge.initAudio(); },
    onOpenAudioMidi: () => { void settings.open(); }, onToggleTheme: () => applyThemeFamilyAndPolarity(activeFamily, polarity === 'dark' ? 'light' : 'dark'),
    onToggleLocale: () => setLocaleAll(locale === 'es' ? 'en' : 'es'),
  });
  patchHistory = createMikroViusPatchHistory(bridge, {
    onRestored: () => { panel?.syncFromBridge(); topLcd?.sync(); blockDrawer.sync(); arpModal.sync(); }, onStatus: (st) => hud.setHistoryStatus(st),
  });

  function applyThemeFamilyAndPolarity(nextFam, nextPol) {
    if (nextFam) themeMgr.setFamily(nextFam);
    if (nextPol === 'light' || nextPol === 'dark') themeMgr.setScheme(nextPol);
    activeFamily = themeMgr.getFamily(); polarity = themeMgr.getRenderedScheme();
    const id = themeMgr.apply(polarity);
    if (shell) { shell.themeFamily = activeFamily; shell.applyTheme(id); }
    hud.setPolarity(polarity);
    shell?.navBar?.setActiveValues?.({ ...(shell.navBar.options.activeValues || {}), setThemeFamily: activeFamily, switchLocale: locale });
  }

  const mountTopTelemetry = () => topLcd?.mountTelemetry?.({ gateEl: panel?.gatePill?.el, rndBtn: panel?.rndBtn, compareBtn: panel?.compareBtn, voiceLedsEl: panel?.voiceLedsApi?.el });

  function setLocaleAll(nextLoc) {
    locale = initI18n(nextLoc);
    hud.setLocale(locale); panel?.setLocale(locale); mountTopTelemetry(); topLcd?.setLocale(locale);
    blockDrawer.setLocale(locale); arpModal.setLocale(locale);
    if (shell?.navBar) {
      shell.navBar.setLocale(locale); shell.navBar.setMenus(buildMikroViusNavMenus());
      shell.navBar.setActiveValues({ ...(shell.navBar.options.activeValues || {}), setThemeFamily: activeFamily, switchLocale: locale });
    }
  }

  function handleMenuAction(action, value) {
    const tabMap = { openBrowse: 'presets', tabSynth: 'synth', tabModMatrix: 'modmatrix', tabFx: 'fx' };
    if (action === 'undo') patchHistory?.undo(); else if (action === 'redo') patchHistory?.redo();
    else if (action === 'initPatch' || action === 'factoryReset') bridge.loadFactoryPreset(0);
    else if (action === 'panic') bridge.allNotesOff(); else if (action === 'audioMidiSettings') void settings.open();
    else if (tabMap[action]) panel?.shell?.selectTab?.(tabMap[action], false);
    else if (action === 'importSyx') { panel?.shell?.selectTab?.('presets', false); panel?.el?.querySelector('[data-el="file-input"]')?.click(); }
    else if (action === 'randomize') (panel?.rndBtn || panel?.el?.querySelector('[data-el="rnd-patch-btn"]'))?.click();
    else if (action === 'compare') (panel?.compareBtn || panel?.el?.querySelector('[data-el="compare-btn"]'))?.click();
    else if (action === 'arp') arpModal.toggle();
    else if (action === 'midiLearn') midiLearn.toggleDrawer();
    else if (action === 'togglePolarity') applyThemeFamilyAndPolarity(activeFamily, polarity === 'dark' ? 'light' : 'dark');
    else if (action === 'setThemeFamily' && value) applyThemeFamilyAndPolarity(value, polarity);
    else if (action === 'switchLocale' && value) setLocaleAll(value);
    else if (action === 'toggleKeyboard') {
      const next = !kbd?.isCollapsed?.();
      if (typeof kbd?.setCollapsed === 'function') kbd.setCollapsed(next);
      else document.getElementById('synth-keyboard-footer')?.classList.toggle('collapsed');
    }
    else if (action === 'openUnifiedBankManager') { void import('./bank/mikroViusUnifiedBankModal.js').then((m) => m.openMikroViusUnifiedBankModal({ modelId: 'abd-mikrovius', wasmBridge: bridge, locale })); } else if (action === 'diagnosticProbe') { openMikroViusDiagnosticProbe({ locale }); } else if (action === 'sysexInspector') { sysexInspector.toggle(); }
  }

  const BRAND = { title: 'ABDMikroVius', subtitle: 'ACCESS VIRUS B/C VA' };
  const initFm = getThemeFamily(activeFamily) || getThemeFamily('virus-snow');
  shell = createStandaloneSynthShell(rootEl, {
    unitId: MIKROVIUS_STANDALONE_UNIT_ID, themeFamily: activeFamily,
    initialTheme: polarity === 'light' ? initFm.lightId : initFm.darkId, initialPolarity: polarity, viewMode: 'unified',
    navBar: {
      brand: BRAND, brandPosition: 'tabs', locale, menus: buildMikroViusNavMenus(),
      rightSlot: hud.el, enableGlobalShortcuts: true, activeValues: { setThemeFamily: activeFamily, switchLocale: locale },
      aboutDialog: { appName: t('navbar.aboutTitle'), subtitle: t('navbar.aboutSubtitle'), version: '0.2.0', repo: 'ABDSynths/ABDMikroVius' },
      onAction: handleMenuAction,
    },
    onThemeChange: (id, pol) => { document.body?.setAttribute('data-theme', id); hud.setPolarity(pol); },
  });
  applyThemeFamilyAndPolarity(activeFamily, polarity);
  shell.bodyEl.classList.add('mviu-body');
  topLcd = mountTopLcdBar(shell.topStripEl, bridge, {
    onAction: handleMenuAction, onParamChanged: () => panel?.syncFromBridge(), getBrowser: () => panel?.shell?.browserView,
  });
  const notices = createNoticeService({ host: shell.topStripEl, t });
  const dropRouter = attachSyxDropRouter(shell.bodyEl, { notices, panel: () => panel, t });
  const unsubs = [
    bridge.onStateChange?.(() => { topLcd?.sync(); blockDrawer.sync(); arpModal.sync(); sysexInspector.sync(); }),
    bridge.onAudioStatus?.((st, detail) => hud.setAudioStatus(st, detail)),
    bridge.onMidiActivity?.((m) => hud.midiLed?.pulse(m)),
    bridge.onTelemetry?.((tel) => {
      const active = tel.activeVoices ?? 0;
      hud.voicesPill.setValue(`${active}/16`);
      panel?.voiceLedsApi?.setStates?.(Array.from({ length: 16 }, (_, i) => i < active));
      pendingPeaks = [tel.peakL ?? 0, tel.peakR ?? 0];
      if (!rafId && typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(() => { rafId = 0; if (pendingPeaks) hud.vuMeter.setLevels(pendingPeaks[0], pendingPeaks[1]); });
      }
    }),
  ];
  panel = createMikroViusEnginePanel(shell.bodyEl, bridge, {
    unitId: MIKROVIUS_STANDALONE_UNIT_ID, locale, showHeaderBar: false, showMasterBlock: true, externalTelemetry: true, brand: BRAND,
    onOpenDrawer: (spec, api, inst) => blockDrawer.openBlock(spec, api, inst), onBrowserChange: () => topLcd?.sync(),
  });
  mountTopTelemetry();
  kbd = mountStandaloneKeyboard(shell.keyboardEl, bridge);
  shell.registerCleanup(() => { if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId); unsubs.forEach((u) => u?.()); topLcd?.destroy?.(); dropRouter.destroy(); notices.destroy(); blockDrawer.destroy(); arpModal.destroy(); sysexInspector.destroy(); midiLearn.destroy(); patchHistory?.destroy(); settings.destroy(); panel?.destroy?.(); kbd?.destroy?.(); hud.destroy(); themeMgr.destroy(); if (!options.bridge) bridge.destroy?.(); });
  document.body?.classList.add('is-ready');
  return { shell, panel, bridge, kbd, topLcd, blockDrawer, settings, notices, dropRouter, destroy: () => shell.destroy() };
}
if (typeof document !== 'undefined' && document.getElementById('app')) { const el = document.getElementById('app'); if (typeof window !== 'undefined' && window.__ABD_BRIDGE__) void ensureWorkspaceGate({ locale: getLocale() }).then(() => mountStandaloneMikroVius(el)); else mountStandaloneMikroVius(el); }
