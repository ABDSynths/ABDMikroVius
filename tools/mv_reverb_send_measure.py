#!/usr/bin/env python3
"""Mide la ley de send de reverb en Modo 2 y Modo 4."""
import subprocess
import pathlib
import numpy as np
import tempfile

CLI = r"D:\desarrollos\ABDSynths\ABDAudioLab\build-dry\Release\ABDAudioLab_Cli.exe"
BASE = pathlib.Path(r"D:\desarrollos\ABDSynths\ABDAudioLab\presets\virus_bc_init_saw.syx")
PLUGINS = {
    "OS": r"C:\Program Files\Common Files\VST3\Osirus.vst3",
    "OT": r"C:\Program Files\Common Files\VST3\Ostirus.vst3",
    "MV": r"D:\desarrollos\ABDSynths\ABDMikroVius\build_dry\Release\ABDMikroVius.vst3",
}
WARMUP = {"OS": 3.0, "OT": 3.0, "MV": 0.0}
TMP = pathlib.Path(tempfile.gettempdir()) / "abds_rev_send2"
if TMP.exists():
    shutil.rmtree(TMP)
TMP.mkdir()

def make_syx(patch_bytes, path):
    base = bytearray(BASE.read_bytes())
    # Bloque 256 B en [9:265]
    for idx, val in patch_bytes.items():
        base[9 + idx] = val
    path.write_bytes(bytes(base))
    return path

def render(plugin_key, syx, out, sr=48000, warmup=None, dur=4.0, note_off=1.0, note=60):
    if warmup is None:
        warmup = WARMUP[plugin_key]
    cmd = [
        CLI, "vst3", "render",
        "--plugin", PLUGINS[plugin_key],
        "--out", str(out),
        "--sr", str(sr),
        "--warmup-sec", str(warmup),
        "--sysex", str(syx),
        "--midi-note", str(note),
        "--dur-sec", str(dur),
        "--note-off-sec", str(note_off),
    ]
    # MV necesita swapch? No, probado antes funciona sin.
    subprocess.run(cmd, capture_output=True)
    # Leer wav manualmente: header RIFF + fmt + data
    raw = out.read_bytes()
    # Buscar fmt chunk
    import struct
    # wFormatTag offset 20, nChannels offset 22, sampleRate offset 24, byteRate offset 28, blockAlign offset 32, bitsPerSample offset 34
    fmt_offset = raw.find(b'fmt ') 
    if fmt_offset < 0:
        raise RuntimeError("No fmt chunk")
    # wFormatTag en offset 18 desde inicio del chunk
    wFormatTag = struct.unpack_from("<H", raw, fmt_offset + 18)[0]
    nChannels = struct.unpack_from("<H", raw, fmt_offset + 22)[0]
    sampleRate = struct.unpack_from("<I", raw, fmt_offset + 24)[0]
    # data chunk
    data_offset = raw.find(b'data')
    if data_offset < 0:
        raise RuntimeError("No data chunk")
    data_size = struct.unpack_from("<I", raw, data_offset + 4)[0]
    data = raw[data_offset + 8: data_offset + 8 + data_size]
    # 32-bit float siempre
    arr = np.frombuffer(data, dtype=np.float32).astype(np.float64)
    if nChannels == 2:
        arr = arr.reshape(-1, 2)
    else:
        arr = arr[:, None]
    return arr, sampleRate

import shutil

def rms_db(x, sr, t0, t1):
    i0 = int(t0 * sr); i1 = int(t1 * sr)
    seg = x[i0:i1]
    if len(seg) == 0:
        return -999
    rms = np.sqrt(np.mean(seg**2))
    return 20*np.log10(rms + 1e-12)

def corr(x, sr, t0, t1):
    i0 = int(t0 * sr); i1 = int(t1 * sr)
    seg = x[i0:i1]
    if seg.shape[1] < 2:
        return 0
    L = seg[:,0] - np.mean(seg[:,0])
    R = seg[:,1] - np.mean(seg[:,1])
    d = np.sqrt(np.sum(L*L)*np.sum(R*R))
    return float(np.sum(L*R)/d) if d>0 else 0

def main():
    print("=== Medida ley send reverb ===")
    for mode in [2,4]:
        for b113 in [32,64,96,127]:
            for pk in ["OS","OT","MV"]:
                patch = {112: mode, 113: b113, 116: 64, 117: 64, 119: 64}
                if mode==4:
                    patch[116]=96
                syx = TMP / f"r_m{mode}_b{b113}_{pk}.syx"
                wav = TMP / f"r_m{mode}_b{b113}_{pk}.wav"
                make_syx(patch, syx)
                if mode==2:
                    dur, noff, w = 2.5, 0.5, (0.60,1.50)
                else:
                    dur, noff, w = 4.0, 1.0, (1.20,3.50)
                arr, sr = render(pk, syx, wav, dur=dur, note_off=noff)
                r = rms_db(arr, sr, w[0], w[1])
                c = corr(arr, sr, w[0], w[1])
                print(f"Mode{mode} b113={b113:3d} {pk}: RMS {r:6.2f} dB  Corr {c:+.3f}")
    print("Done")

if __name__ == "__main__":
    main()
