#!/usr/bin/env python3
"""Sonda de un preset real de banco .syx con overrides de byte.

  python tools/mv_preset_probe.py --bank <bank.syx> --index 15
  python tools/mv_preset_probe.py --bank <bank.syx> --index 15 --set 42=0 49=0

Renderiza MV/OS/OT y compara RMS del tramo sostenido (0.25-1.45 s) y de la
cola (1.90-2.35 s) con nota 60, velocity 100.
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
REF_DIR = os.environ.get("MV_REF_DIR", r"C:/Program Files/Common Files/VST3")
MV_VST3 = os.environ.get(
    "MV_PLUGIN", os.path.join(REPO, "build_dry", "Release", "ABDMikroVius.vst3"))
PLUGINS = {
    "MV": (MV_VST3, "0.0"),
    "OS": (os.path.join(REF_DIR, "Osirus.vst3"), "3.0"),
    "OT": (os.path.join(REF_DIR, "Ostirus.vst3"), "3.0"),
}
OUT = os.path.join(tempfile.gettempdir(), "mv_preset_probe")
os.makedirs(OUT, exist_ok=True)


def frame(blk, b0, b1):
    body = bytes([0x00, 0x20, 0x33, 0x01, 0x10, 0x10, b0, b1]) + bytes(blk)
    return bytes([0xF0]) + body + bytes([sum(body[1:]) & 0x7F, 0xF7])


def patch_block(bank, index):
    data = open(bank, "rb").read()
    frames = [data[i:i + 267] for i in range(len(data) - 266) if data[i] == 0xF0]
    return bytearray(frames[index][9:265])


def write_syx(blk, tag):
    path = os.path.join(OUT, tag + ".syx")
    with open(path, "wb") as f:
        # Edit Buffer (00 40) y Patch (00 00): el plugin acepta ambas formas.
        f.write(frame(blk, 0x00, 0x40) + frame(blk, 0x00, 0x00))
    return path


def read_wav(path):
    raw = open(path, "rb").read()
    pos, fmt, data = 12, None, None
    while pos + 8 <= len(raw):
        cid, sz = raw[pos:pos + 4], struct.unpack("<I", raw[pos + 4:pos + 8])[0]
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


def render(plugin, syx, tag, dur=2.6, note_off=1.5, note=60):
    path, warm = PLUGINS[plugin]
    wav = os.path.join(OUT, "%s_%s.wav" % (tag, plugin))
    cmd = [CLI, "vst3", "render", "--plugin", path, "--out", wav, "--sr", "48000",
           "--warmup-sec", warm, "--sysex", syx, "--midi-note", str(note),
           "--velocity", "100", "--dur-sec", str(dur), "--note-off-sec", str(note_off)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(wav):
        raise RuntimeError("%s: %s" % (plugin, (r.stdout + r.stderr)[-300:]))
    return wav


def rms_db(a, sr, t0, t1):
    i0, i1 = int(t0 * sr), min(len(a), int(t1 * sr))
    if i1 <= i0:
        return float("nan")
    seg = a[i0:i1]
    return float(20.0 * np.log10(max(np.sqrt(np.mean(seg * seg)), 1e-9)))


def measure(wav):
    a, sr = read_wav(wav)
    return {
        "sus": rms_db(a, sr, 0.25, 1.45),
        "tail": rms_db(a, sr, 1.90, 2.35),
        "peak": float(np.max(np.abs(a))),
        "clip": int(np.sum(np.abs(a) >= 0.999)),
    }


def run(variants, bank, index, note=60):
    base = patch_block(bank, index)
    rows = []
    for tag, edits in variants:
        blk = bytearray(base)
        for k, v in edits.items():
            blk[int(k)] = int(v) & 0x7F
        syx = write_syx(blk, tag)
        row = {"tag": tag, "m": {}}
        for plugin in ("MV", "OS", "OT"):
            row["m"][plugin] = measure(render(plugin, syx, tag, note=note))
        row["dOS"] = row["m"]["MV"]["sus"] - row["m"]["OS"]["sus"]
        row["dOT"] = row["m"]["MV"]["sus"] - row["m"]["OT"]["sus"]
        rows.append(row)
        print("%-24s sus MV/OS/OT %7.2f %7.2f %7.2f  dOS %6.2f dOT %6.2f  pico %.3f/%.3f/%.3f clip %d"
              % (tag, row["m"]["MV"]["sus"], row["m"]["OS"]["sus"], row["m"]["OT"]["sus"],
                 row["dOS"], row["dOT"], row["m"]["MV"]["peak"], row["m"]["OS"]["peak"],
                 row["m"]["OT"]["peak"],
                 row["m"]["MV"]["clip"] + row["m"]["OS"]["clip"] + row["m"]["OT"]["clip"]))
    return rows


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--bank", required=True)
    ap.add_argument("--index", type=int, required=True)
    ap.add_argument("--set", nargs="*", default=[], help="byte=valor o a-b=valor")
    ap.add_argument("--variants", action="store_true", help="probar reseteos de byte")
    ap.add_argument("--note", type=int, default=60)
    args = ap.parse_args(argv)

    edits = {}
    for s in args.set:
        keys, v = s.split("=")
        if "-" in keys:
            a, b = keys.split("-")
            for k in range(int(a), int(b) + 1):
                edits[k] = int(v, 0)
        else:
            edits[int(keys)] = int(v, 0)

    variants = [("base", {}), ("edit", edits)]
    if args.variants:
        for k in sorted(edits):
            variants.append(("reset_%d" % k, {k: 64}))
    run(variants, args.bank, args.index, args.note)
    return 0


if __name__ == "__main__":
    sys.exit(main())
