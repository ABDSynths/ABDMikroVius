# Especificación SysEx, Contratos MIDI, Parámetros y Serialización — ABDMikroVius

## 1. Formato SysEx Single Patch (`267` bytes) y Normalización Virus TI

Compatible con tramas estándar Access Virus A / B / C (`MikroViusSysEx.h` y `mikroViusSysexCodec.js`):

```text
F0 00 20 33 01 <devId> 10 <bank> <program> <256 bytes data (0..127)> <checksum> F7
```

- **Cabecera (`9` bytes):**
  - `0..3`: `F0 00 20 33` (Access Music Manufacturer ID)
  - `4`: `01` (Virus Product ID)
  - `5`: `<devId>` (`0x00..0x1F`, por defecto `0x10`)
  - `6`: `0x10` (Dump Single)
  - `7`: `<bank>` (`0x00..0x07` -> Bancos A..H)
  - `8`: `<program>` (`0x00..0x7F` -> Presets `0..127`)
- **Cuerpo (`256` bytes):** Page A (`0..127`) + Page B (`128..255`), enmascarados a 7 bits (`& 0x7F`). Nombre ASCII de 10 caracteres en bytes `240..249` (`kNameStart = kPageB + 112`).
- **Checksum:** suma aritmética de los bytes `[5..264]` módulo `128` (`sum & 0x7F`). `parseSysExSingle(..., verifyChecksum=true)` y `parseSysExBank(..., true)` validan estrictamente esta suma.
- **Normalización desde Virus TI (`523B/524B`) y SMF (`.mid`):** los volcados single dump de Virus TI comparten exactamente las páginas compatibles A y B en los bytes `[9..264]`; el catálogo compartido normaliza tanto dumps `.mid` como `.syx` (`267B` o `523B/524B`) a tramas estrictas de `267` bytes con checksum recalculado.
- **Formato InfeKt-FM1 (`265` bytes):** soportado vía `loadPanelForm()` (`256` bytes de patch + `8` bytes Shimmer + `1` byte `w_glide`).

## 2. Contrato Hardware MIDI (Capa de Abstracción)

Los mapeos hardware no están hardcodeados dentro de la UI ni dispersos en el DSP; se declaran en `ABDShared/Contracts/`:
- `access_virus_bc.json` y `access_virus_bc_parameter_spec.json`: especifican por parámetro su identificador de dominio, número CC (Page A), par NRPN MSB/LSB (Page B), rango wire `0..127` y curvas de conversión.
- **Runtime JS (`MikroViusMidiContractRouter.js`):** procesa mediante `MidiTranslationEngine.ts`:
  - Notas (`0x90`/`0x80`), Pitch Bend (`0xE0`), Mod Wheel (`CC1`), Sustain (`CC64`), All Notes Off (`CC123`).
  - Selección NRPN (`CC99` MSB / `CC98` LSB) + Data Entry (`CC6`).
  - Mensajes CC directos del contrato y volcados SysEx (`0xF0 ... 0xF7`).
- **Runtime C++ (`MikroViusPluginAdapter.cpp`):** traduce `handleRawMidi()` vía `ccToParamKey()` + ingesta directa `engine_.loadSysExPatch()` para los 146 parámetros automatizables y mensajería estándar DAW.

## 3. Mapa principal de parámetros (Page A + Page B + Shimmer)

| Grupo | Claves WebUI / `setParamByKey` | Índices en `patch.bytes` / `shim` |
| :--- | :--- | :--- |
| **OSC 1** | `osc1_shape`, `osc1_pw`, `osc1_wave`, `osc1_semi`, `osc1_keyfollow` | `17..21` |
| **OSC 2** | `osc2_shape`, `osc2_pw`, `osc2_wave`, `osc2_semi`, `osc2_detune`, `osc2_fm`, `osc2_sync`, `osc2_keyfollow` | `22..28`, `31` |
| **Mix & Voz** | `osc_balance`, `sub_vol`, `sub_shape`, `osc_vol`, `noise_vol`, `ring_vol`, `noise_color`, `portamento`, `part_volume`, `pan`, `patch_volume`, `transpose`, `key_mode`, `unison`, `unison_detune`, `unison_spread`, `punch` | `33..39`, `5`, `7`, `10`, `91`, `93`, `94` (`key_mode` = `0..4`), `97..99`, `164` |
| **Filtros y Sat.** | `cutoff1`, `cutoff2`, `reso1`, `reso2`, `fenv1_amt`, `fenv2_amt`, `filter_kf1`, `filter_kf2`, `filter_balance`, `sat_type`, `filter1_mode`, `filter2_mode`, `filter_routing` | `40..49`, `51..53` (`filter1_mode` = `0..7`, `filter2_mode` = `0..3`, `sat_type` = `0..14`) |
| **Envolventes** | `fenv_attack/decay/sustain/slope/release`, `amp_attack/decay/sustain/slope/release` | `54..58`, `59..63` |
| **LFO 1 / 2 / 3** | `lfo1_*`, `lfo2_*`, `lfo3_*` | `67..77`, `79..80`, `88..90`, `135..140` |
| **Arpegiador** | `arp_mode`, `arp_pattern`, `arp_octaves`, `arp_hold`, `arp_length`, `arp_swing`, `arp_clock` | `129..134`, `145` |
| **OSC 3** | `osc3_mode`, `osc3_vol`, `osc3_semi`, `osc3_detune` | `169..172` |
| **FX & Vocoder** | `chorus_*`, `fx_mode`, `fx_send`, `delay_time/feedback/depth/color/clock`, `reverb_decay/damping`, `phaser_*`, `analog_boost`, `analog_boost_tune`, `dist_type`, `dist_intensity`, `vocoder_mode` | `105..109`, `112..119`, `148`, `213..217`, `225..230`, `219` |
| **EQ de Salida** | `eq_low_gain`, `eq_low_freq`, `eq_mid_gain`, `eq_mid_freq`, `eq_mid_q`, `eq_high_gain`, `eq_high_freq` | `223`, `173`, `220`, `221`, `222`, `224`, `174` |
| **Extensión** | `max_voices` (`1..32`), `shimmer_amount`, `shimmer_layers`, `shimmer_grain`, `shimmer_tone`, `shimmer_mod`, `shimmer_width`, `shimmer_tail`, `shimmer_swell` | Core + `shim[0..7]` |

### 3.1 Rangos de los controles discretos

- **`sat_type` (byte 49), 12 valores en la UI (`0..9`, `11`, `13`):** `0..9` son las curvas (`Off`, `Light`, `Soft`, `Mid`, `Hard`, `Digi`, `Shpr`, `Rect`, `Bit`, `Rate`), `11` es paso bajo (`LP`) y `13` paso alto (`HP`). El DSP repite `Rate` en `10`, paso bajo en `12` y paso alto en `14`; el select muestra esos bytes como su gemelo y los deja intactos en el patch. El DSP recorta con `<= 14`.
- **`key_mode` (byte 94), 5 valores `0..4`, sin alias (referencia de Schwung):** `Poly` y `Mono 1..4`. El DSP trata `1..4` como mono y `2`/`4` como legato. Cada byte tiene su entrada en el select, así que `3` se muestra como `Mono 3` y devuelve `3`. El rango del parámetro es `0..4`.
- **`filter1_mode` (byte 51), `0..7`:** `LP`, `HP`, `BP`, `BS`, `A1P`..`A4P`. **`filter2_mode` (byte 52), `0..3`:** solo `LP`, `HP`, `BP`, `BS` (el DSP lo enmascara con `& 3`). **`filter_routing` (byte 53), `0..3`:** `SER4`, `SER6`, `PAR`, `SPLT` (también con `& 3`).
- **`fx_mode` (byte 112), `0..7`:** `OFF`, `DLY`, `REV2`, `REV3`, `REV4` y los tres delays por patrón `PAT 1..3` (`5..7`). El DSP saca de la paridad el modo del delay (ping-pong o cross) y de `(modo - 5) % 3` el par de factores izquierda/derecha.
- **`dist_type` (byte 228), `0..14`:** `Off` y `Dist 1..14`; desde `12` usa `DspOversamplingDistortion`.
- **`osc3_mode` (byte 169), `0..3`:** `Off`, `Osc 1`, `Shape 64`, `Shape 127`.
- **`phaser_mode` (byte 212), `0..5`:** de 1 a 6 etapas (`kPhaserMaxModeIndex = 5`). El byte `6` (Init Saw) suena igual que el `5` porque el DSP lo recorta, así que es un alias: el select muestra `6 St`, no ofrece una séptima opción y no reescribe el byte.
- **`delay_clock` (byte 148), `0..19`:** las divisiones que acepta el mapper (`clockByte <= 19`).
- **`fm_mode` (byte 162), `0..3`** y **`lfo3_dest` (byte 139), `0..2`:** los valores que compara el DSP.
- **`reverb_damping` (byte 118):** el nombre es heredado; el byte es el modo del delay (`Stereo`, `Cross`, `Ping-Pong`, `Mono`). Se mantiene la clave para no romper volcados SysEx antiguos.

### 3.2 Claves retiradas

Estas claves ya no existen en `kParamMap` y `setParamByKey` las rechaza:

| Clave retirada | Sustituto |
| :--- | :--- |
| `cutoff` | `cutoff1` (filtro 1) o `cutoff2` |
| `resonance` | `reso1` o `reso2` |
| `volume` | `patch_volume` |
| `attack`, `decay`, `sustain`, `release` | `amp_attack`, `amp_decay`, `amp_sustain`, `amp_release` (los alias apuntaban a la envolvente de amplitud) |
| `lfo1_mode`, `lfo2_mode` | no hay control: los bytes `70` y `82` no los lee el DSP. El valor se guarda en el byte crudo (`byte_70`, `byte_82`) y sigue en el patch. `lfo1_env_mode` (`69`) y `lfo2_env_mode` (`81`) son otro parámetro |

Un volcado SysEx antiguo no pierde datos: los bytes siguen en el patch, solo cambia el nombre con el que se escriben. Un preset guardado como JSON con estas claves sí las perdería, así que al cargarlo `migrateMikroViusParams` (en `mikroViusSysexCodec.js`) mueve el valor a su clave nueva antes de escribir. `MIKROVIUS_RETIRED_KEYS` es la tabla de migración: `Tests/mikroViusRetiredKeys.test.js` la recorre y comprueba que cada valor llega a un control vivo o a un byte crudo libre, y que el patch guardado conserva los bytes `70` y `82`.

### 3.3 Esquema de ids del plugin (`kSpecs`)

`Source/Plugin/MikroViusParamSpecs.h` declara `146` entradas con ids de `0` a `302`, todos distintos. Hay tres tramos:

| Ids | Qué es el id | Entradas |
| :--- | :--- | :--- |
| `0..36` | Id secuencial de automatización. **No** es un byte del patch: `osc1_shape` es `0` y su byte es `17` | `37` |
| `116..229` | El id **es** el byte del patch (`page B = 128 + offset`), el mismo número que la clave en `kParamMap` | `36` |
| `230..302` | Id nuevo para el resto del mapa de la UI. No es un byte del patch | `73` |

- El host guarda el **índice de automatización**, o sea la posición de la entrada en `kSpecs` (`0..145`), no el id. Añadir una entrada al final no mueve los índices ya guardados en las sesiones; insertar una en medio sí.
- Los `37` primeros ids se solapan con bytes reales del patch (`7` es `part_volume` y también un byte), así que las entradas que no caben en `0..36` usan el byte como id, y el resto se añadió al final con ids `230..302`.
- Tres entradas no tienen byte de patch: `max_voices` (`251`) es la polifonía de la instancia; `shimmer_mod` (`299`) y `shimmer_layers` (`300`) son los bytes `shim[4]` y `shim[1]` del bloque Shimmer.
- `Tests/mikroViusPluginRanges.test.js` falla si dos entradas repiten id o nombre, si un nombre esconde a otro o si un rango se separa de la UI. `pluginval` con strictness 10 y `ABDAudioLab_Cli vst3 inspect` ven las `146` entradas con nombre (`Osc 1 Shape`..`Pan`), aparte de los `2096` `MIDI/controller` del envoltorio.

## 4. Serialización de proyecto / DAW (`JSON`)

`serializeStateJson()` emite un JSON compacto interoperable entre C++ (`MikroViusPatch.cpp`), `ABDMikroViusPluginEngine` (`MikroViusPluginAdapter.cpp`), `McxBankManagerBridge`, `MikroViusWasmBridge` y JavaScript (`flattenRomplerStateJson`):
- `virusSyxHex`: cadena hexadecimal de los `256` bytes del patch (`512` caracteres).
- `shimmerHex` / campos `shimmer_*`: los `8` bytes extendidos de Shimmer Reverb.
- `maxVoices`: polifonía configurada para la instancia.
- `deserializeStateJson()` acepta tanto `virusSyxHex` como ediciones por clave nominal.
