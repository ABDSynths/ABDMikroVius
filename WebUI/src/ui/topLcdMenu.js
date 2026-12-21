/**
 * ABDMikroVius -- ui/topLcdMenu.js
 * Construcción del menú del Top LCD Bar (presets, grupos de parámetros y pánico).
 */
export function buildLcdMenu(bridge) {
  const presets = bridge?.listFactoryPresets?.() || [];
  return [
    {
      label: 'PRESETS',
      sub: presets.map((name, idx) => ({ label: name.slice(0, 16), type: 'action', paramId: `PRESET:${idx}` })),
    },
    {
      label: 'OSC 1 / 2',
      sub: [
        { label: 'OSC1 SHAPE', paramId: 'osc1_shape' },
        { label: 'OSC1 WAVE', paramId: 'osc1_wave' },
        { label: 'OSC2 SHAPE', paramId: 'osc2_shape' },
        { label: 'OSC2 DETUNE', paramId: 'osc2_detune' },
        { label: 'OSC2 FM', paramId: 'osc2_fm' },
        { label: 'OSC BAL', paramId: 'osc_balance' },
      ],
    },
    {
      label: 'FILTER 1 / 2',
      sub: [
        { label: 'CUTOFF 1', paramId: 'cutoff1' },
        { label: 'RESO 1', paramId: 'reso1' },
        { label: 'CUTOFF 2', paramId: 'cutoff2' },
        { label: 'RESO 2', paramId: 'reso2' },
        { label: 'FLT BAL', paramId: 'filter_balance' },
      ],
    },
    {
      label: 'ENVELOPES',
      sub: [
        { label: 'AMP ATK', paramId: 'amp_attack' },
        { label: 'AMP DEC', paramId: 'amp_decay' },
        { label: 'AMP SUS', paramId: 'amp_sustain' },
        { label: 'AMP REL', paramId: 'amp_release' },
        { label: 'FLT ATK', paramId: 'fenv_attack' },
        { label: 'FLT DEC', paramId: 'fenv_decay' },
      ],
    },
    {
      label: 'LFO 1 / 2 / 3',
      sub: [
        { label: 'LFO1 RATE', paramId: 'lfo1_rate' },
        { label: 'LFO2 RATE', paramId: 'lfo2_rate' },
        { label: 'LFO3 RATE', paramId: 'lfo3_rate' },
      ],
    },
    {
      label: 'FX & SHIMMER',
      sub: [
        { label: 'CHORUS MIX', paramId: 'chorus_mix' },
        { label: 'FX SEND', paramId: 'fx_send' },
        { label: 'SHIMMER', paramId: 'shimmer_amount' },
        { label: 'VOLUME', paramId: 'patch_volume' },
      ],
    },
    { label: 'PANIC (ALL OFF)', type: 'action', paramId: 'PANIC' },
  ];
}
