/** ABDMikroVius Tier-2 ES delta merged onto @abdsynths/shared/i18n SHARED_ES. */
import { SHARED_ES, deepMergeLocales } from '@abdsynths/shared/i18n';

export const mikroviusEs = {
  navbar: {
    importSyx: 'Importar Banco .syx...',
    tabSynth: 'Síntesis',
    compareAb: 'Comparar A/B',
    midiLearn: 'MIDI Learn...',
    panic: 'Panic (Apagar Notas)',
    togglePolarity: 'Cambiar Claro / Oscuro',
    toggleKeyboard: 'Mostrar / Ocultar Teclado',
    audioMidi: 'Ajustes de Audio y MIDI...',
    aboutTitle: 'ABDMikroVius',
    aboutSubtitle: 'Sintetizador VA y Wavetable Access Virus B/C',
  },
  hud: {
    audioOn: 'Activar Audio',
    wasmTooltip: 'Pulsa para iniciar AudioWorklet WASM',
    polarityLight: 'Claro',
    polarityDark: 'Oscuro',
    midiLabel: 'MIDI',
    vuTitle: 'Nivel Estéreo Master (Clic para medidor de estudio)',
  },
  lcd: {
    bankLabel: 'VIRUS VA',
    prevPreset: 'Preset anterior',
    nextPreset: 'Preset siguiente',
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
    badge: 'DETALLE',
    defaultModule: 'Módulo',
    primary: 'Principales',
    expanded: 'Ajuste fino',
    shared: 'Comunes / Mezcla',
    empty: 'Este módulo no tiene controles.',
  },
  notices: {
    sysexLoaded: 'Archivo SysEx listo para importar',
    sysexError: 'No se pudo leer el archivo SysEx soltado',
  },
};

export const es = deepMergeLocales(SHARED_ES, mikroviusEs);
