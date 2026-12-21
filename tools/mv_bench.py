#!/usr/bin/env python3
"""Banco de medidas de la reverb de MikroVius: renderiza y mide T60.

Uso (desde la raiz del repo):

    python tools/mv_bench.py                          # 96/104/112/120, 119 = 64
    python tools/mv_bench.py --decay 96 --damp 0 32 64 96 127
    python tools/mv_bench.py --decay 112 --plugins MV OT --block 50
    python tools/mv_bench.py --decay 96 --ref OS

Cada fila es un render de 30 s en modo 4 (byte 112 = 4, send 127, tamano 64,
nota 60, note-off a 1.5 s). El T60 sale de ajustar la pendiente en dB/s entre
-5 y -25 dB bajo el pico, en bloques de 50 ms: es el mismo metodo que las
tablas de docs/ROM_ANALYSIS_AND_ASSETS.md seccion 6.

Rutas: se pueden cambiar con MV_PLUGIN, MV_CLI, MV_BASE_SYX y MV_REF_DIR. Por
defecto el CLI y el preset base son los de ABDAudioLab y los plugins de
referencia estan en la carpeta VST3 de Windows.
"""
import argparse
import os
import struct
import subprocess
import sys
import tempfile

import numpy as np

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLI = os.environ.get(
    "MV_CLI", r"D:/desarrollos/ABDSynths/ABDAudioLab/build-dry/Release/ABDAudioLab_Cli.exe")
BASE_SYX = os.environ.get(
    "MV_BASE_SYX", r"D:/desarrollos/ABDSynths/ABDAudioLab/presets/virus_bc_init_saw.syx")
REF_DIR = os.environ.get("MV_REF_DIR", r"C:/Program Files/Common Files/VST3")
MV_VST3 = os.environ.get(
    "MV_PLUGIN", os.path.join(REPO, "build_dry", "Release", "ABDMikroVius.vst3"))

PLUGINS = {
    "MV": (MV_VST3, "0.0"),
    "OS": (os.path.join(REF_DIR, "Osirus.vst3"), "3.0"),
    "OT": (os.path.join(REF_DIR, "Ostirus.vst3"), "3.0"),
}
OUT = os.path.join(tempfile.gettempdir(), "mv_bench")
os.makedirs(OUT, exist_ok=True)

# Bytes del patch de modo 4 (pagina A). El 119 es el damping y el 116 el Decay.
MODE4 = {112: 4, 113: 127, 117: 64, 105: 0, 43: 0, 42: 0, 51: 0}


def frame(blk):
    body = bytes([0x00, 0x20, 0x33, 0x01, 0x10, 0x10, 0x00, 0x40]) + bytes(blk)
    return bytes([0xF0]) + body + bytes([sum(body[1:]) & 0x7F, 0xF7])


def make_syx(edits, tag):
    with open(BASE_SYX, "rb") as f:
        base = f.read()
    blk = bytearray(base[9:265])
    for k, v in edits.items():
        blk[int(k)] = int(v) & 0x7F
    path = os.path.join(OUT, tag + ".syx")
    with open(path, "wb") as f:
        f.write(frame(blk) + frame(blk))
    return path


def read_wav(path):
    with open(path, "rb") as f:
        raw = f.read()
    if raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        raise RuntimeError("no es un WAV: " + path)
    pos, fmt, data = 12, None, None
    while pos + 8 <= len(raw):
        cid = raw[pos:pos + 4]
        sz = struct.unpack("<I", raw[pos + 4:pos + 8])[0]
        if cid == b"fmt ":
            fmt = raw[pos + 8:pos + 8 + sz]
        elif cid == b"data":
            data = raw[pos + 8:pos + 8 + sz]
        pos += 8 + sz + (sz & 1)
    tag, ch, sr, _, _, bits = struct.unpack("<HHIIHH", fmt[:16])
    if tag == 3 or bits == 32:
        a = np.frombuffer(data[:len(data) // 4 * 4], dtype="<f4").astype(np.float64)
    else:
        a = np.frombuffer(data[:len(data) // 2 * 2], dtype="<i2").astype(np.float64) / 32768.0
    return a.reshape(-1, ch), sr


def render(plugin, syx, note, tag, dur=30.0, note_off=1.5):
    path, warm = PLUGINS[plugin]
    wav = os.path.join(OUT, "%s_%s.wav" % (tag, plugin))
    cmd = [CLI, "vst3", "render", "--plugin", path, "--out", wav, "--sr", "48000",
           "--warmup-sec", warm, "--sysex", syx, "--midi-note", str(note),
           "--dur-sec", str(dur), "--note-off-sec", str(note_off)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(wav):
        raise RuntimeError("%s: %s" % (plugin, (r.stdout + r.stderr)[-300:]))
    return wav


def t60(wav, note_off=1.5, block_ms=50, lo=-25.0, hi=-5.0):
    a, sr = read_wav(wav)
    mono = 0.5 * (a[:, 0] + a[:, 1])
    blk = int(block_ms * 1e-3 * sr)
    n = len(mono) // blk
    env = np.sqrt(np.mean(mono[:n * blk].reshape(n, blk) ** 2, axis=1))
    db = 20.0 * np.log10(np.maximum(env, 1e-9))
    t = np.arange(n) * blk / sr
    tail = t > note_off + 0.05
    if not tail.any():
        return float("nan")
    peak = db[tail].max()
    sel = tail & (db <= peak + hi) & (db >= peak + lo)
    if sel.sum() < 6:
        return float("nan")
    slope = np.polyfit(t[sel], db[sel], 1)[0]
    return 60.0 / -slope if slope < 0 else float("nan")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Render y T60 de la reverb (modo 4).")
    ap.add_argument("--decay", type=int, nargs="+", default=[96, 104, 112, 120])
    ap.add_argument("--damp", type=int, nargs="+", default=[64],
                    help="bytes 119; 64 es el de fabrica (sin amortiguar)")
    ap.add_argument("--plugins", nargs="+", default=["MV", "OS", "OT"])
    ap.add_argument("--ref", default="OT", help="plugin contra el que se da el error")
    ap.add_argument("--note", type=int, default=60)
    ap.add_argument("--dur", type=float, default=30.0)
    ap.add_argument("--note-off", type=float, default=1.5)
    ap.add_argument("--block", type=int, default=50, help="bloque de la medida, en ms")
    args = ap.parse_args(argv)

    for p in args.plugins:
        if p not in PLUGINS:
            ap.error("plugin desconocido: %s (usa %s)" % (p, ", ".join(PLUGINS)))
        if not os.path.exists(PLUGINS[p][0]):
            ap.error("no encuentro el plugin %s en %s" % (p, PLUGINS[p][0]))
    if not os.path.exists(BASE_SYX):
        ap.error("no encuentro el preset base en %s (MV_BASE_SYX)" % BASE_SYX)

    print("plugin  decay  119     T60      error vs %s" % args.ref)
    for decay in args.decay:
        for damp in args.damp:
            vals = {}
            edits = dict(MODE4)
            edits[116] = decay
            edits[119] = damp
            syx = make_syx(edits, "d%d_%d" % (decay, damp))
            for plug in args.plugins:
                wav = render(plug, syx, args.note, os.path.basename(syx)[:-4], args.dur, args.note_off)
                vals[plug] = t60(wav, args.note_off, args.block)
            for plug in args.plugins:
                err = ""
                if plug != args.ref and args.ref in vals and np.isfinite(vals[plug]) and np.isfinite(vals[args.ref]):
                    err = "%+6.2f" % (vals[plug] - vals[args.ref])
                print("%-6s  %5d  %3d  %6.2f s  %s" % (plug, decay, damp, vals[plug], err))
    return 0


if __name__ == "__main__":
    sys.exit(main())
