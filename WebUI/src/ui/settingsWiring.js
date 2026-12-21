/**
 * @file settingsWiring.js
 * @brief Adaptador de GlobalSettingsModal (WebFrame v2) y FileDropRouter para ABDMikroVius (< 115 lines).
 */

import { createGlobalSettingsModal } from '@abdsynths/shared/components';
import { createFileDropRouter } from '@abdsynths/shared/utils';

export function createMikroViusSettingsController(bridge, hooks = {}) {
  let cachedMidi = { isStandalone: true, inputs: [], outputs: [] };
  let cachedAudio = {
    isStandalone: true,
    audioDevices: [],
    currentAudioDevice: 0,
    sampleRates: [44100, 48000],
    currentSampleRate: 48000,
    bufferSizes: [128, 256, 512],
    currentBufferSize: 128,
  };
  let enabledNames = new Set();

  const applyAudioConfig = async (cfg = {}) => {
    if (cfg.audioDevice !== undefined) cachedAudio.currentAudioDevice = cfg.audioDevice;
    if (Number.isFinite(cfg.sampleRate)) cachedAudio.currentSampleRate = cfg.sampleRate;
    if (Number.isFinite(cfg.bufferSize)) cachedAudio.currentBufferSize = cfg.bufferSize;
    await bridge.setAudioMidiSettings?.({
      audioDeviceIndex: Number(cachedAudio.currentAudioDevice) || 0,
      audioDevice: cachedAudio.currentAudioDevice,
      sampleRate: cachedAudio.currentSampleRate,
      bufferSize: cachedAudio.currentBufferSize,
      enabledMidiInputs: Array.from(enabledNames),
    });
    modal.render();
  };

  const modal = createGlobalSettingsModal({
    id: 'abd-global-settings-dialog',
    initialState: {
      locale: hooks.getLocale?.() || 'es',
      colorScheme: hooks.getPolarity?.() || 'dark',
      themeFamily: hooks.getFamily?.() || 'virus-snow',
    },
    isNative: () => Boolean(bridge.isNative),
    getSampleRate: () => cachedAudio.currentSampleRate,
    getAudioConfig: () => ({ ...cachedAudio }),
    getMidiDevices: () => cachedMidi,
    onLocaleChange: (loc) => hooks.onLocaleChange?.(loc),
    onSchemeChange: (scheme) => hooks.onSchemeChange?.(scheme),
    onThemeFamilyChange: (fam) => hooks.onThemeFamilyChange?.(fam),
    onAudioConfigChange: (cfg) => { void applyAudioConfig(cfg); },
    onSelectMidiInput: (portId) => {
      const target = cachedMidi.inputs.find((p) => p.id === portId || p.name === portId);
      if (target) {
        if (enabledNames.has(target.name)) enabledNames.delete(target.name);
        else enabledNames.add(target.name);
      } else if (portId) {
        enabledNames.add(portId);
      }
      cachedMidi.inputs = cachedMidi.inputs.map((p) => ({ ...p, enabled: enabledNames.has(p.name) }));
      void applyAudioConfig({});
    },
    onRefreshMidi: () => { void refreshDevices().then(() => modal.render()); },
  });

  async function refreshDevices() {
    const dev = await bridge.getAudioMidiDevices?.().catch(() => null);
    if (!dev) return;
    cachedAudio = {
      isStandalone: dev.isStandalone !== false,
      audioDevices: Array.isArray(dev.audioDevices) ? dev.audioDevices : [],
      currentAudioDevice: dev.currentAudioDevice ?? 0,
      sampleRates: Array.isArray(dev.sampleRates) && dev.sampleRates.length ? dev.sampleRates : [44100, 48000],
      currentSampleRate: Number.isFinite(dev.currentSampleRate) ? dev.currentSampleRate : cachedAudio.currentSampleRate,
      bufferSizes: Array.isArray(dev.bufferSizes) && dev.bufferSizes.length ? dev.bufferSizes : [128, 256, 512],
      currentBufferSize: Number.isFinite(dev.currentBufferSize) ? dev.currentBufferSize : cachedAudio.currentBufferSize,
    };
    const ports = Array.isArray(dev.midiInputPorts) ? dev.midiInputPorts : [];
    const activeList = Array.isArray(dev.enabledMidiInputs)
      ? dev.enabledMidiInputs
      : ports.map((p) => p.name);
    enabledNames = new Set(activeList);
    cachedMidi = {
      isStandalone: dev.isStandalone !== false,
      inputs: ports.map((p) => ({
        id: String(p.name || p.index),
        name: String(p.name || `MIDI In ${p.index}`),
        enabled: enabledNames.has(String(p.name || '')),
      })),
      outputs: [],
    };
  }

  const prevOpenNativeSettings = (typeof window !== 'undefined' && window.__ABD_BRIDGE__)
    ? window.__ABD_BRIDGE__.openAudioMidiSettings
    : undefined;
  if (typeof window !== 'undefined' && window.__ABD_BRIDGE__) {
    window.__ABD_BRIDGE__.openAudioMidiSettings = () => { void open(); };
  }
  if (typeof document !== 'undefined') {
    document.getElementById('abd-standalone-am-btn')?.remove();
  }

  async function open() {
    await refreshDevices();
    modal.syncFromHost({
      locale: hooks.getLocale?.() || 'es',
      colorScheme: hooks.getPolarity?.() || 'dark',
      themeFamily: hooks.getFamily?.() || 'virus-snow',
    });
    modal.open();
  }

  return {
    open,
    sync: (partial) => modal.syncFromHost(partial),
    destroy: () => {
      if (typeof window !== 'undefined' && window.__ABD_BRIDGE__) {
        if (prevOpenNativeSettings !== undefined) window.__ABD_BRIDGE__.openAudioMidiSettings = prevOpenNativeSettings;
        else delete window.__ABD_BRIDGE__.openAudioMidiSettings;
      }
      modal.destroy();
    },
  };
}

export function attachSyxDropRouter(targetEl, { notices, panel, t }) {
  return createFileDropRouter(targetEl, {
    onDropError: () => notices.push({ severity: 'error', message: t('notices.sysexError') }),
    routes: [{
      id: 'syx',
      extensions: ['.syx'],
      handle: async (file) => {
        const p = panel?.();
        const buf = await file?.arrayBuffer?.().catch(() => null);
        const imported = (buf && p?.bridge?.importBankFile) ? await p.bridge.importBankFile(file.name, buf) : null;
        if (!imported) {
          notices.push({ severity: 'error', message: t('notices.sysexError') });
          return;
        }
        p?.shell?.selectTab?.('presets', false);
        p?.refreshBrowser?.();
        notices.push({ severity: 'info', message: t('notices.sysexLoaded') });
      },
    }],
  });
}
