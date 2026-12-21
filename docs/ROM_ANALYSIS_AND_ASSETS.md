# Análisis de ROM, Activos DSP y Catálogo de Bancos — ABDMikroVius

> **Política de propiedad intelectual y repositorio:** Los volcados binarios originales (`.BIN`), los archivos `.syx` y cualquier recurso propietario de fábrica quedan fuera del repositorio de código fuente y se centralizan en `ABDShared/Assets/banks/mikrovius/` o en la carpeta externa `_RESOURCES/`. Este proyecto es de uso exclusivamente educativo/personal y solo versiona derivaciones DSP limpias y sus contratos.

## 1. Mapa de Memoria Flash (`524.288` bytes — `am29f040b`)

Inspeccionado sobre `Access Virus B (am29f040b_4v9).BIN` y `Access Virus C (am29f040b_6v6).BIN`:

| Rango en Flash | Contenido | Uso en extracción offline |
| :--- | :--- | :--- |
| `0x00000` – `0x17FFF` | Firmware MCU (cadenas UI, menús y nombres de parámetros) | Verificación de nombres de modos (`Off..RateReduc`, `Analog 1P..4P`, `Boost`, `Vocoder`) |
| `0x18000` – `0x3FFFF` | Imagen de arranque del DSP Motorola **DSP56362** (bloques `0x18000`..`0x38000`) | Decodificación de segmentos `X:`, `Y:` y `P:` mediante `extract_virus_rom_assets.py` |
| `0x48000` – `0x4FFFF` | Cabeceras de secuenciador demo / multis | Referencia estructural |
| `0x50000` – `0x7FFFF` | **Bancos ROM de fábrica (`C` en `0x50000` hasta `H` en `0x78000`, `128 × 256 B`)** | Generación de `12` bancos ROM (1.536 presets) vía `extract_virus_rom_banks.py` |

> **Nota sobre los bancos A y B:** En los sintetizadores Access Virus B y C reales, los bancos **A y B son memoria RAM de usuario (reescribible)** y no residen en los bancos ROM del firmware (`C`–`H`). Los bancos RAM/Init A–D se obtienen desde volcados MIDI/SysEx externos (`a-b_init_bank`, `VirusTI_RAM_Patches`, etc.).

## 2. Segmentos DSP56362 decodificados (Virus C `6v6`)

El cargador de arranque del DSP56362 usa palabras big-endian de 24 bits con cabecera `(cmd, addr, count)`:

- **Seg 0 (`Y:0x20000`, `130` palabras / `65` pares) + Seg 1 (`0x20082`, `10.654` palabras):**
  - `21.308` muestras con signo de 12 bits (`2` muestras/palabra), índices `1..64` (onda `1` seno, `2` triángulo, `3..64` wavetables espectrales periódicas).
  - Extraídas por DFT real hasta `min(64, N/2)` armónicos hacia **`ABDShared/Code/SynthCore/VirusSpectralWavetables.{h,cpp}`**.
- **Seg 2 (`X:0x0253C0`, `2.179` palabras):**
  - 4 curvas asimétricas de transferencia de `513` puntos con signo de 24 bits en `X:0x02543B`..`X:0x025A41` exportadas hacia **`ABDShared/Code/DspEffects/DspVirusSaturation.h`**.
- **Seg 13 (`X:0x02C9A0`, `10.184` palabras) -> Tabla `X:0x02EBED`:**
  - `64` patrones de arpegiador codificados en tuplas `(gate_16ths_q16, dur_16ths, vel)` exportados hacia **`ABDShared/Code/SynthCore/VirusArpPatterns.{h,cpp}`**.
- **Seg 3 (`P:0x000000`, `3.869` palabras) y Seg 12 (`P:0x027F80`, `18.641` palabras):**
  - Código ejecutable del DSP56362 (rutinas de reverb/delay originales; pendiente solo si se decidiera clonar la topología exacta de la reverb original tras pruebas A/B).

## 3. Catálogo unificado de bancos SysEx (`ABDShared/Assets/banks/mikrovius/`)

Siguiendo la política **100% DRY**, los bancos no se duplican dentro de `ABDMikroVius`: viven exclusivamente en `ABDShared/Assets/banks/mikrovius/` y se sirven tanto en desarrollo (`start.bat`) como en builds (`vite build`) mediante `ABDShared/Assets/banks/serveSharedBanksPlugin.js` (compartido por `ABDMikroVius` y `ABDMCX0X`).

- **Inventario actual verificado (`index.json`):** **`127` bancos / `11.469` patches** normalizados a SysEx estricto de `267B` con checksum recalculado y deduplicación por SHA-256 del cuerpo de 256B:
  - **`17` bancos RAM / Init / Factory:** `Virus TI RAM Bank A–D` (`128` c/u), `Virus A/B Init Bank A` (`128`), `bcOS4 soundset` (`6` bancos) y `bcsounds` (`6` bancos).
  - **`12` bancos ROM de fábrica:** `Virus B Bank C–H` (OS `4.9`) y `Virus C Bank C–H` (OS `6.6`).
  - **`98` soundsets signature y terceros:** extraídos desde `.syx` y archivos SMF `.mid` compatibles de `D:\desarrollos\ABDSynths\_RESOURCES\access\banks\` (incluyendo archivos `.zip` antiguos con compresión Shrink/Implode y normalización de volcados compatibles Virus TI `523B`/`524B` a `267B`).
- **Validación:** todos los `127` archivos `.syx` cumplen `tamaño == count * 267`, checksum estricto (`computeVirusChecksum`) y parseo exacto con `parseMikroViusSyxBuffer` (`mikroViusSysexCodec.js`).

## 4. Re-ejecución de los extractores offline de ROM

```powershell
# 1. Extraer 12 bancos .syx de fábrica ROM (Virus B 4v9 + Virus C 6v6 -> 1.536 presets)
python d:\desarrollos\ABDSynths\ABDMCX0X\Scripts\extract_virus_rom_banks.py

# 2. Regenerar activos DSP en ABDShared (Wavetables, Patrones Arp, Saturación)
python d:\desarrollos\ABDSynths\ABDMCX0X\Scripts\extract_virus_rom_assets.py
```

## 5. Desensamblado del código DSP56300 (pipeline y hallazgos)

Pipeline montado sobre las ROMs externas de `_RESOURCES/access/`. Sirve para comprobar valores y algoritmos contra la implementación propia (reverb, phaser, distorsión, envolventes).

### Estado del rastro de la reverb (leer antes de reabrir)

La cadena completa, con dirección e instrucción, está en la §5.7. Lo abierto está en «Pendientes de la §5», al final de este apartado. En corto: la llamada al manejador es `jsr (r0)` en `p:0x2C778` con `r0` de la pila (`p:0x2C772`), el índice sale de `Y:$6` sobre la tabla `Y:0x2F0ED`, y ninguna de las dos tablas de esa zona (`Y:0x2F0D1`, `Y:0x2F0ED`) está en el volcado: se crean en RAM al ejecutar. No volver a desensamblar el listado para estas preguntas.

### 5.1 Extracción de la memoria del DSP

```bash
cd D:/desarrollos/tools/romtools/dsp563c-tools/access_virus
python dump_bootstrap.py "<flash.bin>" work/vC          # BootROM + CommandStream
python dump_dsp_memory.py work/vC.command_stream.be.bin work/vC.mem   # P, X, Y
```

Salida para las dos ROMs de 512 KB (`am29f040b`), palabras de 24 bits big-endian:

| ROM | BootROM | CommandStream | P | X | Y | Entrada DSP |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Virus B `4v9` | `0x57` | `0xaf0b` | `733.296 B` | `589.176 B` | `469.818 B` | `p:0x0d7b` |
| Virus C `6v6` | `0x51` | `0xb881` | `731.823 B` | `578.616 B` | `457.530 B` | `p:0x0da6` |

### 5.2 Desensamblador

Ghidra 12.1.4 **no** trae módulo DSP56300 (solo 68000, ARM, x86 y otros). Se compila el de `github.com/dsp56300/dsp56300`, que sí lo soporta:

```bash
cd D:/desarrollos/tools/romtools/dsp56300
git submodule update --init --depth 1        # asmjit, necesario para configurar
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release --target dsp56kDisassemble

build/source/disassemble/Release/dsp56kDisassemble.exe \
    -in work/vC.mem.p.be.bin -out work/vC.p.asm -pc 0
```

Listados actuales: `work/vB.p.asm` (18.542 instrucciones) y `work/vC.p.asm` (20.113).

### 5.3 Hallazgos verificados

- El código del DSP está en palabras de **24 bits big-endian**; `0xFFFFFF` es `nop` (24.528 apariciones en la ROM B), lo que confirma el formato de palabra.
- Lo que hay al principio de la flash **no** es código del DSP: es el cargador del 8051 con el `BootROM` y el flujo de comandos que escribe P, X e Y (cabecera `(cmd, addr, size)`; `cmd` 0 = P, 1 = X, 2/3 = Y).
- Tabla de vectores en `p:0x000000` (`int_reset`, `int_stackerror`, `int_illegal`, ...).
- Las rutinas de `p:0x112`–`p:0x160` mueven `r4`, comparan con `$1000` y suman con extensión (por ejemplo `p:0x000119`: `move #$e4,n4`, `cmp #>$1000,b`).
- El código usa direcciones de X entre `0x02C9A5` y `0x02C9FF` (`p:0x000100: x:>$2c9a9`, `p:0x00010a: x:>$2c9af`, `p:0x00014a: #>$2c9f2`, `p:0x000159: #>$2c9ff`).
- `Access Virus TI.bin` (8.569.757 B) **no** es un volcado de flash directo: es un contenedor IFF (`FORM`/`TABL`) con imágenes dentro (`lcd_backup_000.bin`, ...). Necesita un extractor propio antes de poder cargarlo como P/X/Y.
- **Aviso de mapeo:** los mismos desplazamientos de byte de un `.syx` no significan el mismo parámetro en MikroVius y en Osirus/Ostirus; tienen planillas distintas. Comparar por nombre, no por índice.

### 5.4 Seguimiento de las interrupciones (Virus C `6v6`, intento)

Se siguió el arranque del programa del DSP desde `p:0x0da6`. Se separa lo que dice el listado de lo que solo es interpretación.

#### Hechos verificados en el listado

Cada punto se puede comprobar en `work/vC.p.asm` con la dirección indicada.

- **Etiquetas de interrupción** desde `p:0x0000` hasta `p:0x00FE` (`int_reset`, `int_illegal`, `int_timer1_compare`, `int_ESAI_ReceiveData`, ... `int_0000FE`). Son etiquetas que pone el desensamblador a partir de la tabla de vectores del DSP56300, no símbolos del binario.
- **Escrituras en la tabla de vectores, tres en toda la ROM:**
  - `p:0x000171`–`p:0x000173`: `move p:>$2873c,x0` y `move x0,p:>int_timer1_overflow`.
  - `p:0x00018c`: `move x0,p:>int_timer2_overflow`; `p:0x000190`: `move x0,p:>$5f`.
  - `p:0x02c236`: `move x1,p:>int_ESAI_TransmitData`, con `x1` cargado en `p:0x02c234` desde `p:>$0dc6`.
- **Rutinas de temporizador:** `p:0x000163`, `p:0x000166`, `p:0x00017c` y `p:0x00017f`; cada una toca un bit de `M_PDRD` (`bset`/`bclr`) y termina con `rti`. No escriben en la pila ni llaman a nada.
- **`func_00015d` (`p:0x00015d`):** `move y:>$8ea,r2` y `p:0x000162: jmp (r2)`.
- **Bloque de `p:0x02C6F0`–`p:0x02C705`:**
  ```
  02c6f7: move x:(r0+$8d),r2
  02c6f9: move r2,b
  02c6fa: tst  b
  02c6fb: jeq  func_000128
  02c701: move x:(r2)-,r0
  02c705: jmp  (r0)
  ```
- **Tabla de `p:0x02C707`–`p:0x02C73C`:** once bloques con `n1` de `$0` a `$a`, cada uno con `bra func_02c748`:
  ```
  02c707  y:(r4+$74) n1=0     02c725  y:(r4+$7a) n1=6
  02c70c  y:(r4+$76) n1=1     02c72a  y:(r4+$7b) n1=7
  02c711  y:(r4+$76) n1=2     02c72f  y:(r4+$7c) n1=8
  02c716  y:(r4+$78) n1=3     02c734  y:(r4+$7e) n1=9
  02c71b  y:(r4+$78) n1=4     02c739  y:(r4+$80) n1=$a
  02c720  y:(r4+$78) n1=5
  ```
- **`func_02c748`:** en `p:0x02c750` hace `jsr func_000119`.
- **`func_000119` (`p:0x000119`):** `move #$e4,n4`, `move r1,r4`, `cmp #>$1000,b`, `move (r4)+n4`, `tlt r1,r4` y `rts`. `n4` es un registro de **desplazamiento**, no de módulo.
- **Bloque de direcciones `X:0x02C9F2`–`X:0x02C9FF`:** usado por `p:0x00014a`, `p:0x00014f`, `p:0x000154` y `p:0x000159`, cada una seguida de `jmp func_00012f`.
- **Saltos calculados:** 17 `jmp (rN)` en total. Los de `p:0x000EDC`, `p:0x000F17` y `p:0x02C705` van precedidos de `move x:(r2)-,r0`, es decir, el destino sale de memoria X.

### 5.5 Cadena de interrupciones hasta el "tick" de audio (Virus C `6v6`)

Siguiendo las escrituras de la tabla de vectores (`grep "p:>int_"`) aparecen solo tres instalaciones en toda la ROM:

| Vector | Instalado por | Cuerpo |
| :--- | :--- | :--- |
| `int_timer1_overflow` (`p:0x5a`) | `func_000169` (`p:0x173`) y `p:0x28728` | `p:0x2873c` |
| `int_timer2_overflow` (`p:0x5e`) | `func_000182` (`p:0x18c`) y `p:0x28738` | `p:0x2873c` (misma cola) |
| `int_ESAI_TransmitData` (`p:0x38`) | `func_02c22d` (`p:0x2c236`) | `p:0x0dc6` |

- **Salida de audio (ESAI TX):** el vector apunta a `p:0x0dc6`, que es solo un envoltorio: `jsr func_000dc1`, y ahí se hace `movep y:(r7)+,x:<<M_TX0/M_TX1/M_TX2` y `rti`. Es el volcado de las tres ranuras de salida, no el procesado.
- **Cuerpo instalado por el temporizador 1:** `p:0x2873c`. Empieza rearmando el temporizador (`jsr func_000166`, `jsr func_000169`), toma el puntero de estado con `move y:>$2C9DF,r1`, monta la ventana con `func_000119` y lee parámetros por desplazamiento: `x:(r1-$13)`, `x:(r1+$53)`, `y:(r4+$30)`, `y:(r4+$0E)`, `x:(r1+$30)`. Si la suma da cero, sigue por `p:0x2878E`; si no, procesa y vuelve con `bra func_02872c`.
- **Lecturas de parámetro dentro de `p:0x2873c`:** `y:(r4-$2A)` y `y:(r4-$22)` se prueban contra el bit `0x11` (`brclr #$11,...`) y se comparan con `$295F9`; el valor se escala con `asl a`, se suma a `x:>$2CB36` con paso `$15` y se llama a `func_00012f`. Es decir: hay un índice × 21 sobre una tabla en `X:0x02CB36`.

Desde `p:0x2873C` el control pasa a `func_02871c` y al bucle `p:0x2872C`.


### 5.6 Camino desde el despachador `p:0x2C6F0` hasta las tablas de punteros (Virus C `6v6`)

#### Quién escribe `x:(r0+$8D)`

Toda la ROM escribe ese puntero en dos sitios, y los dos están junto al despachador:

- `p:0x0002C73D`: `move x0,x:(r0+$8d)`.
- `p:0x0002C7B9`: `move r2,x:(r0+$8d)`, con `r2` leído en `p:0x0002C786` de la tabla de `Y:0x2F0ED`.

Lectores: `p:0x000F0C`, `p:0x0002C6F7`, `p:0x0002C758`, `p:0x0002C799` y `p:0x0002C7A6` (los dos últimos dentro de bucles que recorren las ranuras).

#### Llamada al manejador: `p:0x0002C772`

```
02c772: move x:(r2)-,r0     ; saca el destino de la pila
02c773: move x:$5,r1
02c774: move y:$5,r4
02c775: jsr func_02c584     ; preparacion comun
02c777: tfr y0,a
02c778: jsr (r0)            ; llamada al manejador de la ranura
```

El mismo patrón se repite en `p:0x0002C7CE`–`p:0x0002C7D5`, que es el otro camino que hace `jsr (r0)`.

#### Quién escribe `y:(r4+$74..$80)`

- **Inicializador `func_02c7df` (`p:0x0002C7DF`, llamado desde `p:0x00028966` y `p:0x000289AD`):**
  ```
  02c7df: clr a   #>$2f0c6,r0
  02c7e1: rep #<$b
  02c7e2: move a,x:(r0)+     ; borra 11 palabras desde X:0x2F0C6
  02c7e3: jsr func_000119
  02c7e7..02c7f1: 3 vueltas escribiendo x:(r1+$74) e y:(r4+$74)
  02c7f3..02c7f6: 2 vueltas con y:(r4+$74)
  02c7f9..02c802: 3 vueltas
  02c805..02c80b: 11 vueltas; y:(r4+$74) = b, con b = 0, 2, 4, ...
  02c80c: move #>$2f061,x0
  02c80e: move #>$1,x1
  02c812..02c81d: 11 vueltas; x:(r1+$74) = 0x2F061, y:(r4+$74) = 1
  ```
  Al arrancar, cada ranura recibe el puntero `X:0x2F061` y el valor `1`.
- **Escritor posterior:** `p:0x0002C5BD` (`move y0,y:(r4+$74)`).

#### Tablas de datos leídas de la imagen de memoria

- `X:0x2F061`, seis pares (dirección de programa, 0): `0x2C7DA`, `0x2C81F`, `0x2C822`, `0x2C825`, `0x2C828`, `0x2C82B`.
- `X:0x2F0C6`, once punteros: `0x2F069`, `0x2EA43`, `0x2EA41`, `0x2EA47`, `0x2EA49`, `0x2EA4B`, `0x2EA4D`, `0x2EA51`, `0x2EA55`, `0x2EA57`, `0x2EA5B`; el valor siguiente es `0x2F060`.
- La imagen de X mide `0x2F168` palabras y la de Y `0x253BE`.
- **`Y:0x2F0ED` no está en la imagen**, y ningún sitio de la ROM escribe esa dirección literal; solo aparece en `p:0x0002C77A` y su tope en `p:0x0002C77D`.

#### Cómo se elige el destino: `p:0x0002C779`

```
02c779: move y:$6,y0
02c77a: move #>$2f0ed,a
02c77c: mac y0,#$10,a       ; indice = 0x2F0ED + 16*y0
02c77d: move #>$2f167,x0
02c77f: cmp x0,a
02c780: tgt x0,a            ; recorta al tope
02c782: move a,r2
02c786: move y:(r2),r2      ; puntero de la tabla
02c78a: move x:(r2)+,y0      ; primer valor del bloque
02c78b: move y0,y:>$943
02c793: jsr func_000119
02c797: do #<$b,>$2c7a2     ; 11 ranuras
02c799: move x:(r0+$8d),a
02c79b: cmp x0,a
02c79d: enddo
02c7b5: move a,x:(r0+$8e)
02c7b7: move b,y:(r4+$82)
02c7b9: move r2,x:(r0+$8d)
```

El índice sale de `y:$6`, se multiplica por 16 y se recorta contra `0x2F167`. Del bloque apuntado se toma la primera palabra (a `y:>$943`) y un bucle de 11 vueltas busca una ranura libre y guarda el puntero en `x:(r0+$8d)`.

Las seis entradas de `X:0x2F061` no son algoritmos: son captadores de `Y:$8`..`Y:$C` que acaban en `func_000e90` (`p:0x0E90`), y `Y:$6` es el índice del despachador.

### 5.7 Cadena verificada del modo de reverb (Virus C `6v6`)

#### Cadena verificada, con direcciones

```
bloque del patch  p:0x2C38C-0x2C39C   escribe a en Y:$8, $9, $a, $b, $c
                  p:0x0E47-0x0E4F     escribe x0 en Y:$8..$c

captador por modo p:0x2C81F  lee Y:$8      p:0x2C822  lee Y:$9
                  p:0x2C825  lee Y:$a      p:0x2C828  lee Y:$b
                  p:0x2C82B  lee Y:$c
                  los cinco siguen con jmp func_000e90 (p:0x0E90)

func_000e90       y0 -> Y:$6 (indice), borra X:0x2F0C6, jmp (r5)

despachador       p:0x2C779  indice = 0x2F0ED + 16 * Y:$6, recorte a 0x2F167
                  p:0x2C786  move y:(r2),r2      puntero de la tabla
                  p:0x2C778  jsr (r0)            llamada al manejador
```

Quien escribe las ranuras:

- `x:(r0+$8D)`: `p:0x2C73D` y `p:0x2C7B9`.
- `y:(r4+$74..$80)`: `func_02c7df` (`p:0x2C7DF`, once ranuras al arrancar) y `p:0x2C5BD`.

Los cinco bytes de efecto se leen del bloque del patch en `p:0x2C385`–`p:0x2C39C` (`move #$7,n0`, `move x:$3,r0`, `move (r0)+n0`) con cinco llamadas (`func_0001c8`, `func_0001c3`, `func_000281`, `func_000288`, `func_00028f`) que dejan el valor en `Y:$8`–`Y:$C`. El `jsr (r0)` de `p:0x2C778` no toma el destino de `X:0x2F061`: el destino viene de la pila (`p:0x2C772`, apilado en `p:0x2C746`) y `X:0x2F061` solo se escribe en la ranura (`p:0x2C80C`).

### 5.8 Bloque de parámetros en `X:0x2CB36` (Virus C `6v6`)

#### Cómo se comprobó

`p:0x00028765` y `p:0x00028779` hacen `move #>$2cb36,a` y `mac y0,#$15,a`: toman un índice, lo multiplican por `$15` (21) y usan el resultado como dirección base. Es decir, hay una tabla de descriptores de 21 palabras por parámetro que empieza en `X:0x2CB36`.

#### Las 21 palabras de `X:0x2CB36`–`X:0x2CB4A`

```
X:0x2CB36 080000 100000 200000 400000 7FFFFF
X:0x2CB41 028753 02878E 028740 028796 0287A0
X:0x2CB46 0287AA 0287B4 0287BC 028816 028EF7
X:0x2CB4B (siguiente descriptor)
```

Cinco valores numéricos y once direcciones de `p:`, diez de ellas dentro de la rutina del temporizador (`p:0x2xxxxx`).

#### Pares de la misma zona

El descriptor de `X:0x2CB4B` tiene `100000` y apunta a `X:0x2CB52`, `X:0x2CB63` y `X:0x2CB97`. Dentro de esa zona hay pares (código, puntero):

```
X:0x2CB55  7E0000 -> 0x02CB97
X:0x2CB57  560000 -> 0x02ED2F
X:0x2CB59  700000 -> 0x02CB6D
X:0x2CB5B  710000 -> 0x02CB6D
X:0x2CB5D  720000 -> 0x02CB6D
X:0x2CB5F  750000 -> 0x02CB71
X:0x2CB76  100000 -> 0x02CB84
X:0x2CB78  110000 -> 0x02CB87
X:0x2CB7A  200000 -> 0x02CB96
X:0x2CB7C  210000 -> 0x02CB8A
X:0x2CB7E  220000 -> 0x02CB8D
X:0x2CB80  230000 -> 0x02CB90
X:0x2CB82  240000 -> 0x02CB93
```

En la misma zona, `X:0x2CB51` vale `0x02CB52` y `X:0x2CB54` vale `0x02CB63`.

#### Tablas numéricas de la misma zona

- `X:0x2CBA1`–`X:0x2CC20`, 128 valores en rampa lineal: empieza en `0x08CEDC` y acaba en `0x1A905D`, con diferencias consecutivas de `9162` y `9163`.
- `X:0x2CC32`: `0000C0 000180 000300 000600 000C00`, una serie que se duplica.
- `X:0x2CC1D`: `000003 000006 00000C 000018 000030 000060 000009 000012 000024 000048 000008 000010 000020 000040 000080 000090`.
- `X:0x2CC47`: `1A0000 100000 7FFFFF 600000 400000 200000`, seis valores en bajada.
- `X:0x2CC9B`–`X:0x2CCAA`, 14 valores: `400, 5A0, 800, B50, 1000, 16A0, 2000, 2D41, 4000, 5A82, 8000, B5B4, 10000, 16A09`. Cada uno por `1.414` da el siguiente (razón √2). **No es la misma serie que `X:0x2CB36`**: aquella empieza en `080000` y acaba en `7FFFFF` con direcciones de `p:` detrás.
- `X:0x2CE54`–`X:0x2CE68`: rampa descendente `7208F8` … `400000`.

**Nombres en claro:** una búsqueda de `REVERB`, `DECAY`, `DELAY`, `SIZE` o `MODE` en las imágenes de X e Y no devuelve nada. Los nombres no están en la memoria del DSP.

### 5.9 Virus B (`4v9`) contra Virus C (`6v6`): el despachador de ranuras

El mismo despachador existe en las dos ROMs, con otro juego de direcciones. La estructura es la misma; la C tiene tres ranuras más.

| | Virus B (`4v9`) | Virus C (`6v6`) |
| :--- | :--- | :--- |
| Lee el puntero | `p:0x0002CE2F`: `move x:(r0+$88),r2` | `p:0x0002C6F7`: `move x:(r0+$8D),r2` |
| Prueba el puntero | `p:0x0002CE32`–`p:0x0002CE33` (`tst b`, `jeq`) | `p:0x0002C6FA`–`p:0x0002C6FB` |
| Salto indirecto | `p:0x0002CE39`: `move x:(r2)-,r0`; `p:0x0002CE3D`: `jmp (r0)` | `p:0x0002C701` y `p:0x0002C705` |
| Tabla de ranuras | `p:0x0002CE3F`–`p:0x0002CE65` | `p:0x0002C707`–`p:0x0002C73B` |
| Número de ranuras | 8 (`n1` de `0` a `7`) | 11 (`n1` de `0` a `$a`) |
| Manejador | `func_02ce72` (`p:0x0002CE72`) | `func_02c748` (`p:0x0002C748`) |
| Inicializador de ranuras | `func_02ce67` (`p:0x0002CE67`) | `func_02c73d` (`p:0x0002C73D`) |
| Estado del canal | `x:(r0+$88)`, `x:(r0+$89)`, `y:(r5+$88)`, `y:(r5+$89)` | `x:(r0+$8D)`, `x:(r0+$8E)`, `y:(r5+$8D)`, `y:(r5+$8E)` |
| Base de descriptores de parámetro | `X:0x2D997` (`p:0x00029741`) | `X:0x2CB36` (`p:0x00028765`) |
| Bloque de código reubicado | `0x69` palabras de `p:0x2CB9E` a `p:0x100` (`p:0x0002CB96`–`p:0x0002CB9D`) | `0x69` palabras de `p:0x2C409` a `p:0x100` (`p:0x0002C3FF`–`p:0x0002C408`) |
| Tamaño de la imagen | X `0x2FFA8`, Y `0x263BE` | X `0x2F168`, Y `0x253BE` |

#### Las ranuras, una al lado de la otra

| `n1` | Virus B | Virus C |
| :--- | :--- | :--- |
| 0 | `p:0x2CE3F` `y:(r4+$6F)` | `p:0x2C707` `y:(r4+$74)` |
| 1 | `p:0x2CE44` `y:(r4+$71)` | `p:0x2C70C` `y:(r4+$76)` |
| 2 | `p:0x2CE49` `y:(r4+$71)` | `p:0x2C711` `y:(r4+$76)` |
| 3 | `p:0x2CE4E` `y:(r4+$73)` | `p:0x2C716` `y:(r4+$78)` |
| 4 | `p:0x2CE53` `y:(r4+$73)` | `p:0x2C71B` `y:(r4+$78)` |
| 5 | `p:0x2CE58` `y:(r4+$73)` | `p:0x2C720` `y:(r4+$78)` |
| 6 | `p:0x2CE5D` `y:(r4+$75)` | `p:0x2C725` `y:(r4+$7A)` |
| 7 | `p:0x2CE62` `y:(r4+$76)` | `p:0x2C72A` `y:(r4+$7B)` |
| 8 | — | `p:0x2C72F` `y:(r4+$7C)` |
| 9 | — | `p:0x2C734` `y:(r4+$7E)` |
| 10 | — | `p:0x2C739` `y:(r4+$80)` |

#### Diferencias verificadas

1. **Desplazamiento constante de 5 palabras en los índices.** Todos los `y:(r4+…)` y `x:(r0+…)` de la C valen 5 más que en la B: `$6F→$74`, `$71→$76`, `$73→$78`, `$75→$7A`, `$76→$7B`, `$88→$8D`, `$89→$8E`. Eso indica que la estructura de estado creció 5 palabras entre las dos versiones.
2. **Tres ranuras nuevas en la C**, con `n1` 8, 9 y 10 (`$7C`, `$7E`, `$80`). Las ocho primeras conservan el mismo patrón de índices: dos ranuras comparten `$76` y tres comparten `$78`, igual que en la B con `$71` y `$73`.
3. **El código se movió de sitio.** El bloque de la B está en `p:0x2CE2F`–`p:0x2CE66`; el de la C en `p:0x2C6F7`–`p:0x2C73C`.
4. **La tabla de descriptores de parámetro cambió de dirección:** `X:0x2D997` en la B, `X:0x2CB36` en la C. Las dos usan paso `$15` (`p:0x29743` y `p:0x28767`).
5. **Las dos ROMs copian un bloque de código** de `0x69` palabras a `p:0x100` con el mismo bucle (`do #<$69`, `move p:(r1)+,x0`, `move x0,p:(r0)+`).
6. **La B usa `n0` para el desplazamiento de la ranura** (`p:0x2CE7B`: `move y:(r4+$7D),n0`); en la C el papel lo hace `x:(r1+$82)` (`p:0x2C766`).

### 5.10 Cómo se carga una ranura de efecto: `func_02c64c` (Virus C `6v6`)

La rutina que enlaza el valor de `y:(r4+$74..$80)` con un manejador es `func_02c64c` (`p:0x0002C64C`, llamada desde `p:0x2C630`, `0x2C635`, `0x2C63A`, `0x2C63F`, `0x2C644` y `0x2C649`):

```
02c64c: move #>$2f0d1,a
02c64e: mac  y0,#$10,a      ; direccion = 0x2F0D1 + 16 * indice
02c64f: move #>$2f0ec,x0
02c651: cmp  x0,a
02c652: tgt  x0,a           ; recorte al tope de la tabla
02c654: move a,r2
02c658: move y:(r2),r2      ; puntero del bloque de la ranura
02c659: move r1,x:$5
02c65a: move r4,y:$5
02c65b: move (r1)+n1        ; avanza a la ranura n1
02c65c: move (r2)+
02c65e: move x:(r2),r0      ; r0 = direccion del manejador
02c660: move r2,x:(r1+$74)  ; guarda el puntero en la ranura
02c662: move a,x:(r1+$75)
02c664: move p:(r0),b       ; lee la primera instruccion del manejador
02c665: cmp  #>$208400,b    ; es `move x0,x0`?
02c667: bne  func_02c66c
02c668: move a,x:(r1+$74)   ; si es un testigo, la ranura queda a 0
02c66a: move r0,x:(r1+$75)  ; y se guarda la direccion del testigo
```

Esto cierra el enlace que faltaba: **`y:(r4+$74..$80)` elige una entrada de la tabla de `Y:0x2F0D1`, de ahí sale un puntero a un bloque de X, la primera palabra de ese bloque es la direccion del manejador en `p:`**, y la ranura guarda ese puntero y esa direccion. La comparacion con `$208400` (`move x0,x0`) detecta los testigos como `p:0x2C81F`.

#### Las tres tablas de la zona

| Tabla | Entradas | Paso | Que guarda |
| :--- | :--- | :--- | :--- |
| `X:0x2F061` | 6 | 2 | pares (direccion de `p:`, 0) |
| `X:0x2F0C6` | 11 | 1 | direccion del manejador de cada ranura (`p:0x2C67D` y siguientes la rellenan con `move r0,x:>$2f0c6` … `$2f0d0`) |
| `Y:0x2F0D1` | 11 | 16 | puntero al bloque de la ranura (tope en `0x2F0EC`) |
| `Y:0x2F0ED` | 8 | 16 | puntero usado por el despachador `p:0x2C779` (tope en `0x2F167`) |

La lista de `X:0x2F0C6` la borra `func_000e90` (`p:0x0E90`) y `func_02c7df` (`p:0x2C7DF`) con `rep #<$b`.

### Pendientes de la §5

Todo lo abierto del rastro, en un solo sitio:

1. **Contenido de las tablas de RAM.** `Y:0x2F0D1` y `Y:0x2F0ED` no están en el volcado (Y acaba en `0x253BE`; X en `0x2F168`) y ninguna instrucción las escribe con dirección literal: solo salen sus bases (`p:0x2C64C`, `p:0x2C77A`) y sus topes (`p:0x2C64F`, `p:0x2C77D`). Falta leerlas en ejecución.
2. **Manipulador de cada modo de reverb.** Depende del punto 1: el puntero del modo sale de `Y:0x2F0ED + 16·Y:$6` (`p:0x2C77A`–`p:0x2C786`).
3. **Valores de Decay y de tamaño.** Las series que sí se leen (`X:0x2CBA1`, `X:0x2CC32`, `X:0x2CC47`, `X:0x2CC9B`, `X:0x2CE54`, ver §5.8) no se pueden asignar a T60 ni a longitud de línea sin el código que las indexa.
4. **Byte de modo entre los cinco de efecto.** Los cinco accesores (`p:0x1C8`, `p:0x1C3`, `p:0x281`, `p:0x288`, `p:0x28F`) dejan el valor en `Y:$8`–`Y:$C` (`p:0x2C385`–`p:0x2C39C`); falta ver qué desplazamiento del bloque del patch usa cada uno.
5. **Significado de las tres ranuras nuevas** (n1 8, 9 y 10, §7). Falta ver qué llamada del host escribe `Y:$6` antes de `func_02c604`, `func_02c612` y `func_02c620`.
6. **Registros de `X:0x2EA41`–`X:0x2EA5B`** (tres palabras cada uno, por ejemplo `00C216 020000 540000`): falta su consumidor.

**Camino para 1, 2 y 3:** ejecutar la ROM en el emulador con un patch cargado, lectura o escritura vigilada en `Y:0x2F0D1`–`Y:0x2F167`, y desde el puntero desensamblar el manejador y sus índices a `X:0x2CB36` (paso 21). El núcleo `dsp56300` que hay en `tools/romtools` no sirve solo: le falta la capa del Virus (flash, HDI08, patch), que está en Osirus y no hay copia local.

## 6. Nota de medida: el T60 de la red no es el de la ley

`MikroViusTuningTest` mide 1.975 s a Decay 64, mientras la ley da 2.505 s. No es un fallo ni de la medida ni de la ley: es el mezclado de la matriz.

- La red tiene ocho líneas: cuatro rápidas y cuatro lentas.
- En cada muestra la matriz Householder reparte la energía de las ocho entre todas. La red **no** decae al ritmo de una línea, sino al ritmo medio.
- A Decay 64, con la ley en 2.505 s: rápido `t60·kFastT60` = `2.505·0.7056` = 1.768 s (33.9 dB/s por línea), lento `t60·kSlowT60` = `2.505·1.47` = 3.682 s (16.3 dB/s por línea). La media simple de las ocho daría 25.1 dB/s, o sea 2.39 s.
- Lo medido son 30.4 dB/s (1.975 s), entre los dos grupos y más cerca del rápido porque las rápidas entran con más energía (`kFastInj = 3.2` contra `kSlowInj = 0.55`).
- Al medir más abajo, entre −25 y −45 dB, sale casi lo mismo: la red ya está mezclada y **no aparece un tramo con el T60 del grupo lento**. Por eso buscar el T60 de la ley o el del grupo lento en la cola no funciona.
- Con `kSlowT60 = 1.47` el grupo lento dura 1.47 veces la ley (3.68 s) y el rápido 0.7056 veces (1.77 s, un 48 % del lento). La red no tiene un segundo tramo que buscar: la única diferencia entre ambos grupos es el rápido, a menos de la mitad.

Las medidas de esta sección se repiten con un comando: `python tools/mv_bench.py` (por ejemplo `--decay 96 104 112 120 --damp 64`, o `--decay 96 --damp 0 32 64 96 127` para el barrido del damping). El banco usa el mismo método que las tablas: modo 4, nota 60, note-off a 1.5 s, bloques de 50 ms y ajuste entre −5 y −25 dB.

**Cada cifra medida de esta sección lleva al lado el byte 119 con el que se midió**, o dice «ley» si sale de la fórmula. Sin eso no se pueden comparar dos medidas: en la ley anterior, el mismo Decay 96 dio 4.11 s con 119 = 64 y 3.73 s con 119 = 127.

**Decisión:** la banda de la prueba fija el **valor medido de la red** (1.72–2.11 s a Decay 64 y 1.20–1.47 s a Decay 40), no la ley. La prueba no pasa por el mando: fija el damping en 0.2 directamente en la red. La ley queda fijada por los `static_assert` de `MikroViusTuning.h` (`kDecayBaseSec`, `kDecayGain`, `kDecayExp`, `kFastT60`, `kSlowT60`), que son los que no pueden moverse en silencio. Poner 2.51 s en la banda sería fijar un número que no se oye.

### Decay 127: sin T60 finito en las referencias

**En 127 no hay T60, ni en Osirus ni en Ostirus.** No es que falte medirlo: la medida existe y dice que no lo hay.

- **Renders de 45 s:** la cola termina a unos **−32 dB**. No ha caído 60 dB, así que el ajuste de la pendiente devuelve un **suelo**, no un tiempo.
- **Renders de 120 s:** la cola se queda plana entre **−27 y −35 dB** y oscila; Ostirus sube **+7 dB** en una ventana. Con 120 s tampoco se llega a −60 dB, y la pendiente cambia de signo entre ventanas. Eso es lo que demuestra que no hay T60 finito: alargar el render no acerca la medida a un número estable.
- **MikroVius:** con el tercer tramo del Decay (`kDecayTop2KneeByte = 120`, `kDecayTop2Gain = 150`, `kDecayTop2Rate = 0.5`) el motor sí tiene un T60 interno finito en 127: la ley da 4872 s. Medido con byte 115 = 0, sala 3 y envío 127 da 2003 s, entre las dos referencias (Osirus 15674 s / Ostirus 1809 s). Con el lazo activo (115 = 127, 119 = 64) da 2398 s en modo 3 y 2403 s en modo 4. Sigue siendo una cola acotada, no un T60 de referencia.
- **El modo 4 depende de este valor.** Su cola es la más larga (wet 0.61, `kMode4Wet`) y su duración sale de un byte que no tiene T60 de referencia.

**Decisión:** en las referencias, el 127 se documenta como **el máximo del mando**, no como un número de segundos. MikroVius necesita un valor finito para el motor y lo pone el tercer tramo desde el byte 120; ese tramo no toca el 112 ni el 120.

### Modo 4 con los tramos del T60

El segundo tramo es **exponencial y arranca en el byte 80**: `kDecayKneeByte = 80`, `kDecayTopGain = 0.054`, `kDecayTopRate = 0.145`. La rodilla en el 80 deja los bytes 16 a 80 intactos, porque en la rodilla el tramo vale cero. Un tramo de potencia desde el 64 no puede seguir la subida de las referencias (×1.6 del 104 al 112 y ×2.25 del 112 al 120); la exponencial sí. El tercer tramo arranca en el byte 120 (`kDecayTop2KneeByte = 120`, `kDecayTop2Gain = 150`, `kDecayTop2Rate = 0.5`) y no toca el 112 ni el 120. El tramo alto lleva además la corrección en dB del propio T60 (`kDecayTrimPeakDb = −0.44` en el 80, `kDecayTrimEndDb = +0.82` en el 96 y 0 en el 64 y el 127). Ajustes: byte 112 = 4, send 113 = 127, tamaño 117 = 64, nota 60, note-off a 1.5 s y renders de 30 s. La pendiente sale de tramos de 50 ms entre −5 y −25 dB tras el note-off.

La ley del código es `t60 = (0.010 + 6.02·d^1.285 + 0.054·(e^(0.145·(byte − 80)) − 1) + 150·(e^(0.5·(byte − 120)) − 1)) · 10^(trimDb/20)`, con `d = byte/127`; el segundo tramo vale 0 hasta el 80, el tercero hasta el 120 y `trimDb = decayT60TrimDb(byte)`. La columna «Ley» sale de ahí y la medida es con el damping de fábrica (119 = 64), que ya es el de menos amortiguado.

| Decay | 119 | Ley | Medido | Ostirus (119 = 64) | Cociente medido/ley |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 96 | 64 | 5.17 s | 5.46 s | 4.09 s | 1.06 |
| 104 | 64 | 6.83 s | 7.19 s | 5.63 s | 1.05 |
| 112 | 64 | 11.17 s | 11.60 s | 8.95 s | 1.04 |
| 120 | 64 | 23.9 s | 24.52 s | 20.39 s | 1.03 |
| 127 | 64 | 4872 s | 2003 s (115 = 0) | sin T60 | — |

Las medidas de las filas 96–120 son de `python tools/mv_bench.py --plugins MV --decay 96 104 112 120 --damp 64` (modo 4, 30 s, byte 115 del preset base). La del 127 es con byte 115 = 0, sala 3 y envío 127.

Lectura:

- **Los cuatro bytes medidos quedan entre +0.29 y +0.63 s de la ley**: 96 a +0.29, 104 a +0.36, 112 a +0.43 y 120 a +0.63, todos con 119 = 64.
- **El cociente medido/ley se queda en 1.03–1.06** con 119 = 64: el 64 no amortigua y la merma es del mando, no de la ley.
- **En el 127 la ley pide 4872 s** por el tercer tramo. Medido con 115 = 0, sala 3 y envío 127 da 2003 s, entre las dos referencias (Osirus 15674 s / Ostirus 1809 s). En Osirus y Ostirus el 127 no tiene T60 finito, así que no hay un T60 de referencia contra el que comparar.
- **Las medidas de la ley anterior no se mezclan con estas**: 4.11 s a Decay 96 salió con la ley de rodilla en 64, el damping 0.171 y 119 = 64; los 3.51 s a Decay 96 son de Ostirus con 119 = 127. Cada cifra lleva su 119 al lado.

**Ley del byte 119 (damping): depende del Decay y del lazo** (`kDampingPeakByte = 64`), no es una forma fija.

El byte 119 da una forma (norma) con el mínimo en el 64; el peso lo aplica `kDampMixTop = 0.68` en el bucle, con el filtro de dos poleas `kDampLp = 0.70`. Dos valores quedan fijos: el **64 vale 0** (no amortigua) y el **39 vale 0.8621** (`kDampingMid39`, para no mover las tablas de wet ni la calibración de la sala 2).

Variables:

- `b` = byte 119 (damping); `D` = byte 116 (Decay); `Fb` = byte 115 (lazo).
- `p = clamp((D - 96) / 31, 0, 1)` (`dampingProgress96`).
- `L = clamp((Fb - 96) / 31, 0, 1)` (`dampingLoopWeight`): 0 en `Fb <= 96` y 1 en `Fb = 127`.
- `w_low = sqrt(p)` y `w_high = p^0.29` (`dampingDecayWeightLow` y `dampingDecayWeightHigh`).

Lado bajo (`b < 64`):

- Extremo `zero = 0.1 + L·(1.47·(1 - w_low) - 0.1)` (`kDampingZeroOpen = 0.1`, `kDampingZeroAt96 = 1.47`).
- Para `b <= 39`: `norma = zero + (0.8621 - zero)·smoothstep(b / 39)`.
- Para `39 < b < 64`: `norma = 1 - (b / 64)^4`.

Lado alto (`b >= 64`): `u = (b - 64) / 63`; `top = 1 - L·w_high·(1 - 0.05)` (`kDampingHighAt127 = 0.05`); `norma = u³·top`.

Pérdida extra (`dampingExtraT60Sec`), solo con el lazo activo y `fade = (1 - w)·L > 0`. Se expresa como tasa de pérdida (`1 / T60_extra`), no como T60:

- Lado bajo (`b <= 39`): `tasa = fade_low · (1 - (b / 39)^4)^5 / 6.75` (`kDampingExtraT60ZeroAt96 = 6.75 s`); `T60_extra = 1 / tasa`, y 0 en el 39 (la tasa tiende a 0 y no hay pérdida extra).
- Lado alto (`b > 64`): `T60_extra = fade_high / rate(b)`, con `rate(b)` interpolada en recta en `kDampingExtraTopBytes = { 64, 96, 112, 127 }` y `kDampingExtraTopRates = { 0, 1/436.9, 1/118.6, 1/146.1 }` s⁻¹. En el 64 la tasa es 0 (sin pérdida) y en el 127 el T60 extra es 146,1 s: con la base de 85,70 s da 54,01 s, la medida a 180 s.
- Con `fade = 0` no se aplica. En la sala 2 se combina por suma de tasas con su pérdida plana (`room2DampingExtraT60Sec`: 720 s en el 64 y 416,5 s en el 127).
- Las tasas salen de la forma base sin pérdida extra, medida a Decay 96, byte 115 = 127, sala 3, modo 3, 240 s: 80,78 / 87,55 / 88,81 / 94,75 / 133,24 / 106,81 s en los bytes 16 / 32 / 39 / 48 / 96 / 112 (en el 64 162,92 y en el 127 85,70 s). Con las referencias medias se pide T60 7,2 / 54,6 / 89,3 / 102,1 / 56,2 s en 16 / 32 / 39 / 96 / 112; de ahí salen las tasas. En el 127 la tasa sale de la base 85,70 s y de la medida a 180 s (54,01 s): T60 extra 146,1 s. La ley anterior (`6.75·(1-b/39)²` y `163·((b-64)/63)³`) daba 0,22 s en el 32 y 21,3 s en el 96 y se hundía en esas zonas.

**Forma base con el lazo apagado (`Fb <= 96`, `L = 0`).** `top = 1`, `zero = 0.1` y no hay pérdida extra, así que la forma no depende del Decay: `norma = 0.1 + 0.7621·smoothstep(b / 39)` para `b <= 39`, `1 - (b / 64)^4` para `39 < b < 64` y `((b - 64) / 63)³` para `b >= 64`. Medido en Decay 96, byte 115 = 0, sala 3, modo 3, envío 127, nota 60, note-off 1,5 s: MV da **5,18 / 5,46 / 5,07 s** para 119 = 0 / 64 / 127. El acortamiento fuerte del 0 solo aparece al activar el lazo.

Medido con el lazo activo (byte 115 = 127), sala 3, envío 127, nota 60, note-off 1,5 s (Decay 96 con 120 s; Decay 127 con 1300 s), byte 119 = 0 / 64 / 127:

| Decay | Modo | Referencias (Osirus / Ostirus) | MV |
| :--- | :--- | :--- | :--- |
| 96 | 3 | 7,37/5,08 · 129,11/138,76 · 45,20/72,91 s | 6,20 · 219,50 · 59,65 s |
| 96 | 4 | 7,00/5,45 · 128,90/139,00 · 45,79/75,12 s | 6,20 · 219,49 · 59,65 s |
| 127 | 3 | 0 el más largo; 127 el más corto (sin −25 dB en 480 s: caídas −3,9/−13,7/−17,3 dB; Ostirus ~1570/~1598 s) | 2398,20 · 2398,20 · 1195,85 s |
| 127 | 4 | 0 el más largo; 127 el más corto (caídas −6,2/−9,2/−16,6 dB; Ostirus ~1615/1069 s) | 2403,44 · 2403,44 · 1196,85 s |

A Decay 96 el 0 acorta la cola a ~6 s y el 127 a ~60 s (59,65 s con render de 120 s; con 180 s da 54,01 s). A Decay 127 el 0 empata con el 64 como el más largo y el 127 queda en ~1196 s, en el borde bajo de las referencias.

**Barrido intermedio del byte 119 (16, 32, 39, 48, 96 y 112).** Medido en sala 3, modo 3, envío 127, nota 60, note-off 1,5 s. Decay 96 con renders de 180 s y byte 115 = 127:

| 119 | Osirus | Ostirus | MV (ley nueva) |
| ---: | --- | --- | ---: |
| 16 | 7,77 s | 6,69 s | 6,99 s |
| 32 | 55,27 s | 53,92 s | 51,75 s |
| 39 | 84,81 s | 93,84 s | 88,81 s |
| 48 | 115,66 s | 111,61 s | 94,75 s |
| 96 | 109,08 s | 95,16 s | 101,11 s |
| 112 | 51,44 s | 60,88 s | 55,11 s |

Con el lazo activo, MV sigue la curva de las referencias salvo el 48, que queda 17 % bajo (la forma base no se tocó ahí). El 16, el 32, el 96 y el 112 quedan dentro del rango de las dos referencias. Con el lazo apagado (byte 115 = 0) a Decay 96, MV da 5,05–5,16 s en los seis bytes (Osirus 4,05–6,44 s y Ostirus 3,94–4,19 s), sin saltos.

**Decay 127, lazo activo (byte 115 = 127).** Renders de 720 s; MV llega a −25 dB con holgura (caídas de 27,8 a 59,8 dB). Las referencias no llegan a −25 dB en 720 s (caída de 5,9 a 14,2 dB en Osirus y de 15,6 a 26,2 dB en Ostirus), así que sus T60 son extrapolaciones inestables (Osirus salta a 211963 s en el 39) y solo sirven para ver la tendencia decreciente:

| 119 | Osirus | Ostirus | MV (ley nueva) |
| ---: | --- | --- | ---: |
| 16 | 40528 s* | 5232 s* | 540,35 s |
| 32 | 23032 s* | 4778 s* | 346,89 s |
| 39 | 211963 s* | 4751 s* | 332,01 s |
| 48 | 7843 s* | 4376 s* | 370,80 s |
| 96 | 8289 s* | 3656 s* | 1585,68 s |
| 112 | 7813 s* | 1425 s* | 1374,54 s |

(*) Extrapolado: la cola no baja 25 dB en el render. MV baja de 16 a 39 (540→332 s), sube un poco en el 48 y salta en el 96/112 hasta la zona del 127 (~1196 s); la misma forma tiene con el lazo apagado (byte 115 = 0, renders de 360 s): 474,65 / 328,82 / 318,64 / 356,62 / 740,55 / 443,52 s, sin saltos. Las referencias con el lazo apagado (60 s) dan caídas de solo 4,6–5,8 dB (Osirus 10199/3417/2908/2507/2339/1983 s y Ostirus 3151/1953/1766/1723/1347/1019 s, todos extrapolados); no se toca la ley aquí.

**Decay 112 con byte 115 = 120.** La interpolación lineal entre Decay 96 y 127 se iba de las referencias: el lazo multiplicaba la cola base y daba 36,39 s en el 64, 2,33 s en el 0 y 19,89 s en el 127. Se corrigió antes de cerrar la ley:

- El exceso del lazo se suma sobre la base de Decay 96 (`kReverbLoopExcessRefT60Sec = 5.17 s`) y se apaga de Decay 96 a 127 (`reverbLoopDecayFade`).
- El peso de Decay del damping va por curvas distintas en cada lado: `w_low = sqrt(c)` en el lado bajo y `w_high = c^0.29` en el alto, con `c = (Decay - 96) / 31` limitado a [0, 1]. La pérdida extra del lado bajo usa tasa = `(1 - w_low)·L·(1 - (b/39)^4)^5 / 6.75` y la del alto `T60_extra = (1 - w_high)·L / rate(b)`. Los extremos de Decay 96 y 127 quedan iguales (pesos 0 y 1).

Medido en sala 3, byte 115 = 120, Decay 112, envío 127, nota 60, note-off 1,5 s (modos 3 y 4 iguales en MV):

| 119 | Osirus modo 3/4 | Ostirus modo 3/4 | MV modo 3/4 |
| ---: | --- | --- | ---: |
| 0 | 15,03 / 13,15 s | 8,87 / 8,03 s | 10,08 s |
| 64 | 16,85 / 17,20 s | 17,31 / 16,72 s | 17,22 s |
| 127 | 8,94 / 8,97 s | 9,79 / 9,98 s | 8,88 s |

Comprobado que Decay 96, byte 115 = 127 en sala 3 (modo 3) sigue igual: 6,2 / 219,5 / 59,65 s para 0 / 64 / 127.

### Tablas de recorte del wet del lazo (byte 115 alto)

Método: wet aislado restando el mismo parche en modo 0, nota 3 s, release 0, ventana 0,30–0,55 s tras el note-off, Decay 96, sala 3, envío 127 y amortiguado 39. Antes de actualizar, MV quedaba 0,17 dB alto en el 96 y 0,6–0,9 dB bajo en 104–127 en el modo 3, y 1,2–2,1 dB bajo en el modo 4. Las tablas nuevas se midieron contra Osirus; en el 104–127 MV queda a ±0,06 dB de Osirus y +0,15 dB en el 96 del modo 3.

| byte 115 | 96 | 104 | 112 | 120 | 127 |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `kReverbLoopWetDbs` (modo 3) | 0,0 | −0,6 | −2,6 | −6,8 | −10,6 dB |
| `kReverbLoopWetMode4Dbs` (modo 4) | +3,3 | +3,2 | +1,6 | −2,0 | −5,0 dB |

Wet aislado medido en dB, nodos 96/104/112/120/127:

| Modo | Referencia | 96 | 104 | 112 | 120 | 127 |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| 3 | Osirus | −27,58 | −27,56 | −27,50 | −27,33 | −26,32 |
| 3 | Ostirus | −21,85 | −20,71 | −19,42 | −17,34 | −13,74 |
| 4 | Osirus | −30,41 | −30,05 | −29,58 | −28,84 | −26,96 |
| 4 | Ostirus | −23,34 | −21,71 | −19,90 | −17,33 | −13,39 |

### Calibración de la sala 2 tras el paso alto de 5 Hz

Medido en el byte 115 = 127, Decay 96, sala 2, envío 127 y amortiguado 39 (nota 60, note-off 1,5 s): las referencias dan 218,8 s (Osirus) y 244,0 s (Ostirus). Con la pérdida anterior y `kReverbLoopCeilRoomScale[2] = 8.0` MV daba 555,8 s. El techo de la sala 2 se ajustó midiendo:

| Escala del techo | T60 de MV |
| ---: | ---: |
| 8,0 | 555,8 s |
| 1,38 | 281,6 s |
| 1,14 | 249,0 s |
| 1,01 | 231,6 s |

La escala 1,01 dejó el amortiguado 39 en 231,6 s, pero con byte 119 = 64 daba 197,9 s, por debajo de las referencias 64 (Osirus 305,5 s / Ostirus 290,2 s). Con la ley nueva del byte 119 se subió el techo a **1,75** con una pérdida plana solo para la sala 2 (`room2DampingExtraT60Sec`, sin tocar el timbre), y después se bajó a **1,4**: `kReverbLoopCeilRoomScale[4] = { 2.92, 1.4, 1.4, 0.72 }`.

Las escalas de las salas 0, 1 y 3 se midieron con amortiguado 39, Decay 96, byte 115 = 127, envío 127, modo 3 (nota 60, note-off 1,5 s):

| Sala | Referencias (Osirus / Ostirus) | Escala anterior | T60 anterior | Escala actual | T60 actual |
| ---: | --- | ---: | ---: | ---: | ---: |
| 0 | 228,1 / 205,1 s | 4,12 | 238,2 s | **2,92** | **216,9 s** |
| 1 | 260,4 / 219,5 s | 1,4 | 234,4 s | **1,4** | **234,4 s** |
| 3 | 84,8 / 93,8 s | 1,0 | 107,3 s | **0,72** | **88,9 s** |

La sala 1 ya caía dentro de las referencias con 1,4 y no se movió; con la escala 4,6 anterior daba 376,96 s. El byte 115 = 120 no cambia con el techo: sala 0 32,98 s y sala 3 14,68 s. El techo de la sala 2 no se tocó.

Medido en sala 2, byte 115 = 127, Decay 96, envío 127 (modos 3 y 4 iguales):

| 119 | MV con 1,75 | MV con 1,4 | Referencias |
| ---: | ---: | ---: | --- |
| 64 | 296,2 s | 253,0 s | 305,5 / 290,2 s |
| 127 | 98,0 s | 94,1 s | 71,6 / 116,5 s |

Con el techo en 1,4 el byte 115 = 120 no cambia por el techo. El nivel del wet aislado (nota 3 s, release 0, ventana 0,30–0,55 s tras el note-off) cambia poco: −0,05 dB en modo 3 y −0,06 dB en modo 4 con 119 = 64, y −0,01 / −0,02 dB con 119 = 127. El techo de la sala 2 no se tocó.

### Escala de lazo de la sala 2 en el byte 115 = 120

Medido en sala 2, byte 115 = 120, Decay 96, envío 127, modo 3, amortiguado 39 (nota 60, note-off 1,5 s): las referencias dan **37,1 s** (Osirus) y **38,2 s** (Ostirus). La escala de lazo `kReverbLoopRoomScale[2]` daba 91,89 s con 7,0. Se ajustó midiendo:

| Escala de lazo | T60 de MV |
| ---: | ---: |
| 7,0 | 91,89 s |
| 2,6 | 44,28 s |
| 2,0 | 34,64 s |
| **2,18** | **38,02 s** |

`kReverbLoopRoomScale[4] = { 2.95, 2.55, 2.18, 1.0 }`. Las salas 0 y 1 se recalibraron en el byte 115 = 120 con el mismo ajuste (Decay 96, modo 3, amortiguado 39): con 3,7 y 2,9 daban 39,27 s y 42,21 s; con 2,95 y 2,55 dan **32,98 s** y **37,79 s** frente a **34,12/32,32 s** y **42,32/37,17 s** de Osirus/Ostirus. La sala 2 no cambia: **38,02 s**. El byte 115 = 127 no cambia: en sala 2 la rampa ya llega al techo y sigue en **213,61 s** con amortiguado 39 (253,0 s con 64 y 94,1 s con 127), modos 3 y 4. En el 127 las salas 0 y 1 siguen en **216,92 s** y **234,40 s**; la sala 3 sigue en 14,68 s en el byte 120 y 88,81 s en el 127.

### Revisión de las salas 0, 1, 2 y 3 en los bytes 115 intermedios

Medido en Decay 96, modo 3, envío 127 y amortiguado 39 (nota 60, note-off 1,5 s). En las cuatro salas el techo no entra en el 104, el 112 ni el 120: el T60 interno que pide el lazo queda por debajo de `238 · kReverbLoopCeilRoomScale`. En el 127 el techo no se movió: salas 0/1 **216,92 / 234,40 s**, sala 2 **213,61 s** y sala 3 **88,81 s**.

| Sala | byte 115 | Referencias (Osirus / Ostirus) | MV |
| ---: | ---: | --- | ---: |
| 0 | 104 | 11,16 / 10,40 s | **10,68 s** |
| 0 | 112 | 17,15 / 15,83 s | **16,82 s** |
| 0 | 120 | 34,12 / 32,32 s | **32,98 s** |
| 1 | 104 | 13,54 / 12,01 s | **13,16 s** |
| 1 | 112 | 20,60 / 18,45 s | **19,37 s** |
| 1 | 120 | 42,32 / 37,17 s | **37,79 s** |
| 2 | 104 | 12,50 / 11,94 s | **11,98 s** |
| 2 | 112 | 18,28 / 18,29 s | **18,25 s** |
| 2 | 120 | 37,08 / 38,16 s | **38,02 s** |
| 3 | 104 | 5,69 / 4,91 s | 5,36 s |
| 3 | 112 | 7,32 / 7,46 s | 7,11 s |
| 3 | 120 | 14,03 / 15,14 s | 14,68 s |
| 3 | 127 | 84,8 / 93,8 s | 88,81 s |

La revisión detectó el mismo desvío en las salas 0, 1 y 2: con la escala única se quedaban cortas en el 104 y el 112. La sala 0 daba 6,55 y 11,60 s (referencias 11,16/10,40 y 17,15/15,83) y la sala 1 daba 7,01 y 13,26 s (referencias 13,54/12,01 y 20,60/18,45). La sala 3 ya estaba dentro del rango de referencias en los tres nodos y no se tocó. Las salas 0, 1 y 2 pasaron a usar su propia tabla de ratios efectivos: `kReverbLoopRoom0RatioVals = { 1.00, 2.13, 3.44, 7.490 }`, `kReverbLoopRoom1RatioVals = { 1.00, 2.13, 3.31, 6.610 }` y `kReverbLoopRoom2RatioVals = { 1.00, 2.14, 3.00, 5.796 }`. Los nodos 104 y 112 se ajustaron contra las referencias y el nodo 120 conserva el ratio de la escala general (`1 + (3.20 - 1) · escala`), así que el 120 y el 127 no cambian. Con las tablas nuevas la sala 0 da **10,68 s** en el 104, **16,82 s** en el 112 y **32,98 s** en el 120; la sala 1 da **13,16 s**, **19,37 s** y **37,79 s**; la sala 2 sigue en **11,98 / 18,25 / 38,02 s** y la sala 3 en **5,36 / 7,11 / 14,68 s**.

La cola de las referencias crece ×1.38 de 96 a 104, ×1.59 de 104 a 112 y ×2.28 de 112 a 120 (Ostirus). Un tramo `(d − rodilla)^3` da ×1.73 del 104 al 112 y ×1.59 del 112 al 120: sigue el primer salto pero se queda muy corto en el último (1.59 contra 2.28), y por eso el tramo es exponencial.

### Por qué la rodilla está en el 80 y no en el 64

La rodilla está en el byte **80** (`kDecayKneeByte = 80`): en la rodilla el tramo suma cero, así que los bytes 16 a 80 quedan exactamente como estaban.

- **Con la rodilla en el 64 los bytes 65 a 80 se mueven.** La exponencial que llega a 20.39 s en el 120 ya suma 0.50 s en el 80 (0.054·(e^(0.145·16) − 1)), y ahí las referencias pasan por la ley base sola. Por eso la rodilla va en el 80.
- **Con la rodilla en el 96 el 96 se queda corto**: se queda con la ley base sola y medía 2.97 s (119 = 64, con el damping de entonces), 1.12 s por debajo de Ostirus.
- **La rodilla en el 80 deja los cuatro bytes medidos entre +0.29 y +0.63 s de la ley.** En el ajuste anterior (sin `decayT60TrimDb` y con el amortiguado que actuaba en el 64), con la rodilla en el 84 los mismos cuatro daban 3.98, 5.50, 9.44 y 20.61 (error máximo 0.49 s).

**Ajuste del 112 (histórico: ley de potencia, ya no está en el código).** Con el tramo anterior (ganancia 119, exponente 3) el 112 se quedaba en 8.25 s frente a 9.09 s de referencia: 0.84 s corto. Subir solo la ganancia movía también el 96, así que se subió el exponente a 3.415 y la ganancia a 210.8. El 96 suma lo mismo (1.90 s), el 112 pasa de 11.56 a 12.74 s de ley y en la medida sube de 10.00 a 11.00 s. El 80 pierde 0.06 s de ley (3.57 → 3.51). Los bytes 16 a 64 no se mueven. Todas las medidas de este párrafo son con 119 = 64 y la escala de damping de entonces (0.171 en el byte 64); con la escala de ahora no se pueden comparar directamente.

## 7. Las tres ranuras nuevas de la C (n1 = 8, 9 y 10)

Las tres entradas no tienen cuerpo propio: leen su palabra y saltan al mismo manejador que las otras ocho.

```
p:0x2C72F  y:(r4+$7C)  n1=8   bra func_02c748
p:0x2C734  y:(r4+$7E)  n1=9   bra func_02c748
p:0x2C739  y:(r4+$80)  n1=a   bra func_02c748
```

Quien escribe esas tres palabras y las ata a la ranura son tres fijadores:

| Ranura | Palabra | Fijador | Direcciones |
| :--- | :--- | :--- | :--- |
| 8 | `y:(r4+$7C)` | `func_02c604` | `p:0x2C604`–`p:0x2C611` |
| 9 | `y:(r4+$7E)` | `func_02c612` | `p:0x2C612`–`p:0x2C61F` |
| 10 | `y:(r4+$80)` | `func_02c620` | `p:0x2C620`–`p:0x2C62D` |

Las tres tienen la misma forma, con la ranura 7 (`func_02c5f8`, palabra `$7B`) como hermana:
```
02c604: move y:(r4+$7c),x0    ; valor anterior
02c606: move x0,x:>$943
02c608: move y:$6,y0          ; valor nuevo
02c609: move y0,y:(r4+$7c)   ; se guarda
02c60b: move #$8,n1           ; ranura
02c60c: jsr  func_000ef2      ; configuracion de la ranura
02c60d: move x:$5,r1
02c60e: move y:$5,r4
02c60f: move y:>$943,a        ; devuelve el valor anterior
02c611: rts
```

Es decir: **cada ranura nueva guarda un parámetro de la parte, lo marca con su índice y llama a `func_000ef2`; el manejador común `func_02c748` lo suaviza y lo aplica.** Hacen lo mismo que las ocho anteriores, con tres palabras de estado que la B no tenía.

## 8. `func_02ce72` (Virus B) contra `func_02c748` (Virus C)

Los dos cuerpos tienen las mismas 23 instrucciones, en el mismo orden y con los mismos codigos de operacion. **El manejador de ranura hace lo mismo en las dos ROMs.** Diferencias:

| Que | Virus B (`4v9`) | Virus C (`6v6`) |
| :--- | :--- | :--- |
| Inicio | `p:0x2CE72` | `p:0x2C748` |
| Celda del valor | `X:0x679` | `X:0x943` |
| Celda del puntero r1 | `Y:0x67A` | `Y:0x944` |
| Montaje de AGU | `jsr func_000231` (`p:0x231`) | `jsr func_000119` (`p:0x119`) |
| Rutina previa a la llamada | `jsr func_02cd0c` (`p:0x2CD0C`) | `jsr func_02c584` (`p:0x2C584`) |
| Paso de ranura | `y:(r4+$7D)` (`p:0x2CE7B`) | `y:(r4+$82)` (`p:0x2C751`) |
| Puntero actual | `x:(r0+$88)` (`p:0x2CE82`) | `x:(r0+$8D)` (`p:0x2C758`) |
| Contador | `y:(r5+$89)` (`p:0x2CE87`) | `y:(r5+$8E)` (`p:0x2C75D`) |
| Valor suavizado | `x:(r0+$89)` (`p:0x2CE8E`) | `x:(r0+$8E)` (`p:0x2C764`) |
| Coeficiente | `x:(r1+$7D)` (`p:0x2CE90`) | `x:(r1+$82)` (`p:0x2C766`) |
| Sin puntero | `beq func_02cea3` (`p:0x2CE86`) | `beq func_02c779` (`p:0x2C75C`) |
| Contador a cero | `ble func_02ce67` (`p:0x2CE8D`) | `ble func_02c73d` (`p:0x2C763`) |

Las cinco referencias a la estructura de estado valen 5 mas en la C (`$7D→$82`, `$88→$8D`, `$89→$8E`), igual que en §5.9. Las opcodes son identicas: `4e0600` (`move y0,y:$6`), `610500`, `223000`, `229500`, `204900`, `0d...`, `0b...`, `05...`. No he comparado los cuerpos de `func_000231` contra `func_000119` ni los de `func_02cd0c` contra `func_02c584`.

## 9. Notas de afinado del phaser (para no repetir experimentos)

Se miden los seis modos de phaser a Freq 64 y 127 contra la media de Osirus y Ostirus. Dos intentos ya descartados:

### Desfase de LFO dependiente de Freq y de Spread — descartado

Ley probada: `0.18 · 2^(-(Freq−64)/97.8) · (1 + 0.5 · Spread/127)`. Con Spread 0 da 0.18 en Freq 64 y 0.115 en Freq 127.

| | Constante 0.18 | Ley |
| :--- | :--- | :--- |
| Residuo medio de envolvente | **4.87 dB** | 4.65 dB |
| Ancho medio (MV − referencia) | **+1.60 dB** | +1.61 dB |

Por modo a Freq 127, el ancho apenas se movió: modo 1 de +3.78 a +3.66 dB, modo 2 de +4.22 a +4.11, modo 5 de +3.85 a +3.73. El residuo bajó entre 0.1 y 0.4 dB por modo.

**Por qué se descartó:** a Freq 64 la ley vale exactamente 0.18 y aun así los números se movieron hasta 0.5 dB entre las dos compilaciones. El efecto está por debajo de la repetibilidad de la medida. Además, Spread ya mueve el ancho por la Q de las etapas: con Spread 64 y Freq 127 el lado/centro cae a −32 dB. Se quedó el 0.18 constante.

### Recorte de wet según Freq — descartado

Recorte de 9.3 dB en Freq 127 (0 en Freq 64), porque el wet medio sobraba unos 8-9 dB.

| | Sin recorte | Con recorte |
| :--- | :--- | :--- |
| Residuo medio | **4.87 dB** | 6.45 dB |
| Ancho medio | +1.60 dB | +1.60 dB |
| Wet medio a 127 (MV − referencia) | +8.2 dB | −1.1 dB |

**Por qué se descartó:** el nivel medio pasa a cuadrar, pero el residuo de envolvente empeora. El exceso no era un desplazamiento plano: es diferencia de forma. Un recorte constante no la corrige. El ancho no se mueve porque a Mix 127 el recorte escala seco y lado por igual.

**Lo que queda pendiente:** comparar las envolventes por bandas a Freq 127 para ver en qué zona sobra y en cuál falta energía. Eso sí puede bajar de 4.87 dB.

## 10. Keyfollow del LFO: bytes verificados por medida

Método: mismo patch y mismo rate en todos los casos, cambiando **un solo byte**; se compara la forma de onda del render muestra a muestra. La cifra en dB es la diferencia RMS contra el nivel de la señal. Cero exacto significa que los dos renders son idénticos byte a byte.

### Byte 72 del patch = keyfollow del LFO 1, con referencia en la nota 60

Diferencia entre el byte 72 en 0 y en 127, a tres notas, con el mismo rate:

| Nota | Osirus | Ostirus |
| :--- | :--- | :--- |
| 36 | −0.7 dB | −1.7 dB |
| **60** | −24.3 dB | **cero exacto** |
| 84 | −0.3 dB | +0.1 dB |

Las tres notas se midieron con el byte de profundidad de amplitud del LFO 1 al máximo (byte 78 en 127), porque con la profundidad neutra el efecto no llega a la señal.

**Qué queda verificado:** en la nota 60 ese byte no cambia el render, y una octava arriba o abajo sí lo cambia casi por completo. Ese patrón solo lo produce un multiplicador de velocidad que vale 1 en la nota 60 y distinto de 1 al alejarse de ella. La nota 60 es la referencia del keyfollow.

### Byte 84 del patch: inerte en las dos referencias

Diferencia entre el byte 84 en 0 y en 127, a las mismas tres notas (36, 60 y 84), en Osirus y en Ostirus: **cero exacto en los seis casos**. No es que el efecto sea pequeño: los renders son idénticos byte a byte.

### Pendientes de la §10

1. **Multiplicador por octava del byte 72.** Falta el cociente de velocidad entre la nota 48 y la 72 con el byte en 127. La primera prueba por bandas laterales no sirvió: el byte de profundidad de tono no está identificado y las laterales medidas no dependían ni de la nota ni del keyfollow.
2. **Qué aplica el byte 72 en 64.** Sin medir. Las dos referencias coinciden en que en la nota 60 no hace nada, pero no hay dato de si el 64 es neutro o aplica media escala.
3. **Byte de keyfollow del LFO 2.** El 84 es inerte; si existe, está en otro byte. Falta el mismo barrido de un byte cada vez, a nota 84.
4. **Ruta para medir la velocidad.** El byte 90 del patch mueve el panorama (razón lado/centro con desviación 0.627 en Osirus y 0.626 en Ostirus) sin tocar amplitud ni tono.

## 11. EQ: la página B empieza en el byte 128 y el byte de graves es el 223

El patch tiene **dos páginas**. La página A empieza en el byte 0; la página B, en el **byte 128** (`kPageB = 128`). Cada mando de la página B se declara como desplazamiento dentro de su página, y el byte que viaja en el SysEx es `128 + desplazamiento`.

### Tabla de la página B

Regla: `byte crudo = 128 + desplazamiento`. En la columna «Desplazamiento» va el número que se suma a `kPageB` en `MikroViusPatch.h`; en «Byte crudo», el que viaja en el SysEx.

«Estado» dice si hay una medida en este documento. «—» es solo mapeado: el byte sale de la suma, pero no tiene barrido hecho.

| Bloque | Mando | Desplazamiento | Byte crudo | Estado |
| :--- | :--- | :--- | :--- | :--- |
| EQ | Ganancia de graves | 95 | **223** | Medido (§11) |
| EQ | Frecuencia de graves | 45 | **173** | — |
| EQ | Ganancia de medios | 92 | **220** | — |
| EQ | Frecuencia de medios | 93 | **221** | — |
| EQ | Q de medios | 94 | **222** | — |
| EQ | Ganancia de agudos | 96 | **224** | — |
| EQ | Frecuencia de agudos | 46 | **174** | — |
| Phaser | Modo | 84 | **212** | Medido (§9) |
| Phaser | Mix | 85 | **213** | Medido (§9) |
| Phaser | Rate | 86 | **214** | — |
| Phaser | Depth | 87 | **215** | — |
| Phaser | Freq | 88 | **216** | Medido (§9) |
| Phaser | Feedback | 89 | **217** | — |
| Phaser | Spread | 90 | **218** | Medido (§9) |
| Osc 3 | Modo | 41 | 169 | — |
| Osc 3 | Volumen | 42 | 170 | — |
| Osc 3 | Semitonos | 43 | 171 | — |
| Osc 3 | Detune | 44 | 172 | — |
| Arpegio | Modo | 1 | 129 | — |
| Arpegio | Patrón | 2 | 130 | — |
| Arpegio | Octavas | 3 | 131 | — |
| Arpegio | Hold | 4 | 132 | — |
| Arpegio | Duración de nota | 5 | 133 | — |
| Arpegio | Swing | 6 | 134 | — |
| Arpegio | Reloj | 17 | 145 | — |
| LFO 3 | Rate | 7 | 135 | — |
| LFO 3 | Forma | 8 | 136 | — |
| LFO 3 | Modo | 9 | 137 | — |
| LFO 3 | Keyfollow | 10 | 138 | — |
| LFO 3 | Destino | 11 | 139 | — |
| LFO 3 | Cantidad | 12 | 140 | — |
| LFO 3 | Fade | 13 | 141 | — |
| Tempo | Tempo | 16 | 144 | — |
| Delay | Reloj del delay | 20 | 148 | — |
| Voz | Smooth | 25 | 153 | — |
| Bend | Rango arriba | 26 | 154 | — |
| Bend | Rango abajo | 27 | 155 | — |
| Envolventes | Polaridad Fenv 1 | 30 | 158 | — |
| Envolventes | Polaridad Fenv 2 | 31 | 159 | — |
| Filtro | Enlace de cortes | 32 | 160 | — |
| Filtro | Nota base del keyfollow | 33 | 161 | — |
| Osciladores | Modo FM | 34 | 162 | — |
| Osciladores | Fase inicial | 35 | 163 | — |
| Envolventes | Punch | 36 | 164 | — |
| Entrada | Modo del seguidor | 38 | 166 | — |
| Entrada | Modo del vocoder | 39 | 167 | — |
| Velocidad | Forma Osc 1 / Osc 2 | 47 / 48 | 175 / 176 | — |
| Velocidad | PW / FM | 49 / 50 | 177 / 178 | — |
| Velocidad | Fenv 1 / Fenv 2 | 54 / 55 | 182 / 183 | — |
| Velocidad | Reso 1 / Reso 2 | 56 / 57 | 184 / 185 | — |
| Velocidad | Amplitud / Panorama | 60 / 61 | 188 / 189 | — |
| Matriz 1 | Fuente / destino / cantidad | 64 / 65 / 66 | 192 / 193 / 194 | — |
| Matriz 2 | Fuente / destino 1 / cantidad 1 / destino 2 / cantidad 2 | 67–71 | 195–199 | — |
| Matriz 3 | Fuente / destino 1 / cantidad 1 / destino 2 / cantidad 2 / destino 3 / cantidad 3 | 72–78 | 200–206 | — |
| LFO 1 y 2 | Destino / cantidad de LFO 1, luego LFO 2 | 79–82 | 207–210 | — |
| Matriz 4 | Fuente / destino / cantidad | 103–105 | 231–233 | — |
| Matriz 5 | Fuente / destino / cantidad | 106–108 | 234–236 | — |
| Matriz 6 | Fuente / destino / cantidad | 109–111 | 237–239 | — |
| Analog boost | Intensidad | 97 | **225** | — |
| Analog boost | Tune | 98 | **226** | — |
| Distorsión | Tipo | 100 | **228** | — |
| Distorsión | Cantidad | 101 | **229** | — |
| Nombre | Nombre del patch | 112 | **240–249** | Usado por cada `.syx` |

Las constantes de esta tabla están en `MikroViusPatch.h` y los `static_assert` de los bytes del EQ, al lado de ellas.

### Decay de la reverb: el 127 es el máximo, no un T60

El mando de Decay es el byte **116** de la página A (`kDelayRateOrDecay`), no un byte de la página B. En Osirus y Ostirus su valor 127 **no tiene T60 finito**: con renders de 120 s la cola se queda entre −27 y −35 dB y oscila (Ostirus sube +7 dB en una ventana), sin llegar a −60 dB. Por eso el 127 se escribe como **máximo del mando** y no como un número de segundos. MikroVius usa un T60 interno de 4872 s en el 127 (tercer tramo, `kDecayTop2Gain`), medido en 2003 s con el lazo abierto. La medida completa está en la §6.

**El byte 95 no es la ganancia de graves.** Está en la página A y el motor no lo lee; en el mapa del patch no hay ninguna constante con ese valor. Para el EQ de graves hay que escribir **223** (95 + 128).

### Medida de graves con el byte 223

Método: ruido del oscilador al máximo (byte 37 en 127), filtro abierto (byte 40 en 127), resonancia y enrutado en 0, frecuencia del estante en 64. Banda 60-300 Hz, cociente contra el byte 223 en 64.

| Byte 223 | MikroVius |
| :--- | :--- |
| 0 | **−6.47 dB** |
| 127 | **+6.38 dB** |

Simetría: 0.09 dB de diferencia entre corte y refuerzo.

Banda 40-160 Hz, contra el neutro:

| Byte | MikroVius | Ostirus | Osirus |
| :--- | :--- | :--- | :--- |
| **95** en 0 y en 127 | +0.00 dB | +0.00 dB | +0.00 dB |
| **223** en 0 | −10.36 dB | −10.80 dB | +0.00 dB |
| **223** en 127 | +10.49 dB | +11.61 dB | +0.00 dB |

**Qué queda verificado:** Ostirus tampoco responde al byte 95, así que el cero no es un fallo de MikroVius. Osirus ignora los bytes del EQ.

### Pendientes de la §11

1. **Nombres de los mandos en la lista del plugin.** `vst3 inspect` devuelve 2167 parámetros y 71 tienen título con el byte crudo como id: los índices 0 a 36, la página B con clave en el motor (Osc 3, arpegio, LFO 3, phaser, distorsión, analog boost, vocoder, punch, delay clock) y los seis del EQ. Los otros 2096 se llaman `MIDI/controller` y no se pueden identificar por nombre, y por eso el desplazamiento se confunde con el byte.
2. **Frecuencia del estante en las referencias.** El byte 173 mueve la esquina en MikroVius (de −2.15 a −6.83 dB en 150-300 Hz entre 43 y 127), pero no se midió el mismo barrido en Ostirus.
3. **Rango de 12 dB en el pico del estante.** La ley compartida da −12 dB en el byte 0; la medida en 3-10 Hz da −11.84 dB. Falta la medida directa en las referencias.
