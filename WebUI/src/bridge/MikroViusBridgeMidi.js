/**
 * ABDMikroVius -- bridge/MikroViusBridgeMidi.js
 * Notas, pedales, afinación y modulación enviadas al host nativo o al puente WASM.
 */
export function noteOn(bridge, note, vel = 0.85)
{
  if (!bridge.isNative) void bridge.initAudio();
  bridge.state.gate = 1;
  bridge._emitMidiActivity({ kind: 'note' });
  if (bridge.win?.__ABD_BRIDGE__?.pianoNoteOn) void bridge.win.__ABD_BRIDGE__.pianoNoteOn(note, vel);
  else bridge._postWasm({ type: 'NOTE_ON', note, velocity: vel });
  bridge._emitState();
}

export function noteOff(bridge, note)
{
  bridge.state.gate = 0;
  if (bridge.win?.__ABD_BRIDGE__?.pianoNoteOff) void bridge.win.__ABD_BRIDGE__.pianoNoteOff(note);
  else bridge._postWasm({ type: 'NOTE_OFF', note });
  bridge._emitState();
}

export function allNotesOff(bridge)
{
  bridge.state.gate = 0;
  if (bridge.nativeClient) void bridge.nativeClient.call('allNotesOff', {});
  else bridge._postWasm({ type: 'ALL_NOTES_OFF' });
  bridge._emitState();
}

export function auditionNote(bridge, note = 60, vel = 0.85, ms = 360)
{
  noteOn(bridge, note, vel);
  setTimeout(() => noteOff(bridge, note), ms);
}

export function setPitchBend(bridge, value)
{
  if (bridge.nativeClient) void bridge.nativeClient.call('setPitchBend', { value });
  else bridge._postWasm({ type: 'PITCH_BEND', value });
}

export function setModWheel(bridge, value)
{
  if (bridge.nativeClient) void bridge.nativeClient.call('setModWheel', { value });
  else bridge._postWasm({ type: 'MOD_WHEEL', value });
}

export function setSustainPedal(bridge, down)
{
  if (bridge.nativeClient) void bridge.nativeClient.call('setSustainPedal', { down });
  else bridge._postWasm({ type: 'SUSTAIN', down });
}

export function setTempo(bridge, bpm)
{
  if (bridge.nativeClient) void bridge.nativeClient.call('setTempoBPM', { bpm });
  else bridge._postWasm({ type: 'SET_TEMPO', bpm });
}
