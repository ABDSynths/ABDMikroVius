/**
 * ABDMikroVius -- ui/topLcdBar.js
 * Persistent operational Top LCD Bar below SynthNavBar powered by @abdsynths/shared createLcdPanel (< 135 lines).
 * El menú del LCD vive en ui/topLcdMenu.js.
 */

import { createLcdPanel } from '@abdsynths/shared/components';
import { MIKROVIUS_PARAM_SPECS } from '@abdsynths/shared/components/synth-engines';
import { safeSetBridgeParam } from '@abdsynths/shared/components/unit-kit';
import { t } from '../i18n/index.js';
import { buildLcdMenu } from './topLcdMenu.js';

const SPEC_BY_KEY = new Map(MIKROVIUS_PARAM_SPECS.map((s) => [s.key, s]));

export function mountTopLcdBar(hostEl, bridge, callbacks = {}) {
  const presets = bridge?.listFactoryPresets?.() || [];
  const bar = document.createElement('div');
  bar.className = 'mviu-top-lcd-bar';

  const leftSlot = document.createElement('div');
  leftSlot.className = 'mviu-lcd-left';

  const lcdHost = document.createElement('div');
  lcdHost.className = 'mviu-lcd-console';
  lcdHost.setAttribute('aria-live', 'polite');

  const actionsStack = document.createElement('div');
  actionsStack.className = 'mviu-lcd-actions-stack';

  const voicesSlot = document.createElement('div');
  voicesSlot.className = 'mviu-lcd-voices';

  const centerGroup = document.createElement('div');
  centerGroup.className = 'mviu-lcd-center';
  centerGroup.append(lcdHost, actionsStack, voicesSlot);

  const navGroup = document.createElement('div');
  navGroup.className = 'mviu-lcd-ops';
  bar.append(leftSlot, centerGroup, navGroup);
  hostEl.appendChild(bar);

  const getBrowserItems = () => {
    const b = callbacks.getBrowser?.();
    const list = b?.filteredItems?.length ? b.filteredItems : (b?.rawItems || []);
    return { browser: b, list };
  };

  const menu = buildLcdMenu(bridge);
  const refreshPresetSubmenu = () => {
    const { list } = getBrowserItems();
    const entries = list.length
      ? list.map((it, idx) => ({ label: String(it?.name || `Preset ${idx + 1}`).slice(0, 16), type: 'action', paramId: `BROWSER:${idx}` }))
      : presets.map((name, idx) => ({ label: name.slice(0, 16), type: 'action', paramId: `PRESET:${idx}` }));
    menu[0].sub.splice(0, menu[0].sub.length, ...entries);
  };
  refreshPresetSubmenu();

  let presetIdx = 0;

  const lcd = createLcdPanel(lcdHost, {
    menu,
    lines: 2,
    widthChars: 20,
    idle: () => {
      const { browser, list } = getBrowserItems();
      const activeId = browser?.state?.activeItemId;
      const foundIdx = activeId ? list.findIndex((it) => it.id === activeId) : -1;
      const curIdx = foundIdx >= 0 ? foundIdx : presetIdx;
      const total = list.length || Math.max(1, presets.length);
      return [
        `${t('lcd.bankLabel')}  P${String(curIdx + 1).padStart(2, '0')}/${String(total).padStart(2, '0')}`,
        (bridge?.getPresetName?.() || 'Init Saw').slice(0, 20),
      ];
    },
    editValue: (item) => {
      const sp = SPEC_BY_KEY.get(item?.paramId);
      const val = Math.round(bridge?.getParam?.(item?.paramId) ?? sp?.defaultValue ?? 0);
      return sp?.choices ? (sp.choices[val] || String(val)) : String(val);
    },
    hooks: {
      onEdit: (paramId, dir) => {
        const sp = SPEC_BY_KEY.get(paramId);
        if (!sp) return;
        const cur = bridge?.getParam?.(paramId) ?? sp.defaultValue ?? 0;
        const next = Math.max(sp.min ?? 0, Math.min(sp.max ?? 127, cur + dir * (sp.step ?? 1)));
        safeSetBridgeParam(bridge, paramId, next);
        callbacks.onParamChanged?.(paramId, next);
      },
      onAction: (item) => {
        if (item?.paramId === 'PANIC') { bridge?.allNotesOff?.(); return; }
        const pid = String(item?.paramId || '');
        if (pid.startsWith('BROWSER:')) {
          const idx = Number(pid.split(':')[1]) || 0;
          const { browser, list } = getBrowserItems();
          if (browser && list[idx]) {
            presetIdx = idx;
            void browser.selectItem(list[idx], false);
          }
          return;
        }
        if (pid.startsWith('PRESET:')) {
          presetIdx = Number(pid.split(':')[1]) || 0;
          bridge?.loadFactoryPreset?.(presetIdx);
        }
      },
    },
  });

  const stepPreset = (delta) => {
    const { browser, list } = getBrowserItems();
    if (browser && list.length) {
      void browser.stepPreset(delta).then(() => lcd.repaint());
      return;
    }
    if (!presets.length) return;
    presetIdx = (presetIdx + delta + presets.length) % presets.length;
    bridge?.loadFactoryPreset?.(presetIdx);
    lcd.repaint();
  };

  const makeBtn = (dataEl, labelKey, textFallback, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'abd-engine-btn'; b.dataset.el = dataEl;
    b.textContent = textFallback || t(labelKey);
    b.addEventListener('click', onClick);
    navGroup.appendChild(b);
    return b;
  };

  const prevBtn = makeBtn('lcd-prev', 'lcd.prevPreset', '<', () => stepPreset(-1));
  const nextBtn = makeBtn('lcd-next', 'lcd.nextPreset', '>', () => stepPreset(1));
  const initBtn = makeBtn('lcd-init', 'lcd.init', '', () => { presetIdx = 0; bridge?.loadFactoryPreset?.(0); lcd.repaint(); });
  const arpBtn = makeBtn('lcd-arp', 'lcd.arp', '', () => callbacks.onAction?.('arp'));
  const modBtn = makeBtn('lcd-mod', 'lcd.mod', '', () => callbacks.onAction?.('tabModMatrix'));
  const fxBtn = makeBtn('lcd-fx', 'lcd.fx', '', () => callbacks.onAction?.('tabFx'));
  const syxBtn = makeBtn('lcd-syx', 'lcd.sysex', '', () => callbacks.onAction?.('openBrowse'));
  const panicBtn = makeBtn('lcd-panic', 'lcd.panic', '', () => bridge?.allNotesOff?.());

  const refreshTexts = () => {
    prevBtn.title = t('lcd.prevPreset');
    prevBtn.setAttribute('aria-label', t('lcd.prevPreset'));
    nextBtn.title = t('lcd.nextPreset');
    nextBtn.setAttribute('aria-label', t('lcd.nextPreset'));
    initBtn.textContent = t('lcd.init');
    arpBtn.textContent = t('lcd.arp');
    modBtn.textContent = t('lcd.mod');
    fxBtn.textContent = t('lcd.fx');
    syxBtn.textContent = t('lcd.sysex');
    panicBtn.textContent = t('lcd.panic');
    lcd.repaint();
  };
  refreshTexts();

  return {
    el: bar,
    lcd,
    mountTelemetry: ({ gateEl, rndBtn, compareBtn, voiceLedsEl } = {}) => {
      if (gateEl) leftSlot.appendChild(gateEl);
      if (rndBtn || compareBtn) {
        actionsStack.replaceChildren(...[rndBtn, compareBtn].filter(Boolean));
      }
      if (voiceLedsEl) voicesSlot.appendChild(voiceLedsEl);
    },
    sync: () => { refreshPresetSubmenu(); lcd.repaint(); },
    setLocale: () => refreshTexts(),
    destroy: () => { lcd.destroy(); bar.remove(); },
  };
}
