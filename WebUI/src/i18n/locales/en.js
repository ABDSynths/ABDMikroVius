/** ABDMikroVius Tier-2 EN delta merged onto @abdsynths/shared/i18n SHARED_EN. */
import { SHARED_EN, deepMergeLocales } from '@abdsynths/shared/i18n';

export const mikroviusEn = {
  navbar: {
    importSyx: 'Import .syx Bank...',
    tabSynth: 'Synthesis',
    compareAb: 'Compare A/B',
    midiLearn: 'MIDI Learn...',
    panic: 'Panic (All Notes Off)',
    togglePolarity: 'Toggle Light / Dark',
    toggleKeyboard: 'Show / Hide Keyboard',
    audioMidi: 'Audio & MIDI Settings...',
    aboutTitle: 'ABDMikroVius',
    aboutSubtitle: 'Access Virus B/C VA & Wavetable Synthesizer',
  },
  hud: {
    audioOn: 'Audio ON',
    wasmTooltip: 'Click to initialize AudioWorklet WASM',
    polarityLight: 'Light',
    polarityDark: 'Dark',
    midiLabel: 'MIDI',
    vuTitle: 'Master Stereo Level (Click to open studio meter)',
  },
  lcd: {
    bankLabel: 'VIRUS VA',
    prevPreset: 'Previous Preset',
    nextPreset: 'Next Preset',
    init: 'INIT',
    rnd: 'RND',
    compare: 'CMP',
    arp: 'ARP',
    mod: 'MOD',
    fx: 'FX',
    sysex: 'SYSEX',
    panic: 'PANIC',
  },
  drawer: {
    badge: 'DETAIL',
    defaultModule: 'Module',
    primary: 'Primary',
    expanded: 'Detail',
    shared: 'Shared / Mix',
    empty: 'No controls in this module.',
  },
  notices: {
    sysexLoaded: 'SysEx bank file ready for import',
    sysexError: 'Could not read dropped SysEx file',
  },
};

export const en = deepMergeLocales(SHARED_EN, mikroviusEn);
