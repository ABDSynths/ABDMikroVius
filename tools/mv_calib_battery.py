#!/usr/bin/env python3
"""Banco de medida de la batería de calibración de ABDMikroVius.

Genera los .syx de cada caso, renderiza con MV/OS/OT y mide:
- phaser/eq/dist/chorus: RMS total, Side RMS, correlación L/R, clips
- reverb: RMS de cola en la ventana indicada, Side RMS, correlación, clips

Solo genera los renders que faltan; reutiliza los que ya existen en OUT_DIR.
"""
import argparse
import os
import struct
import subprocess
import sys
import numpy as np
import tempfile

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLI = os.environ.get(
    "MV_CLI", r"D:/desarrollos/ABDSynths/ABDAudioLab/build-dry/Release/ABDAudioLab_Cli.exe"
)
BASE_SYX = os.environ.get(
    "MV_BASE_SYX", r"D:/desarrollos/ABDSynths/ABDAudioLab/presets/virus_bc_init_saw.syx"
)
REF_DIR = os.environ.get("MV_REF_DIR", r"C:/Program Files/Common Files/VST3")
MV_VST3 = os.environ.get(
    "MV_PLUGIN", os.path.join(REPO, "build_dry", "Release", "ABDMikroVius.vst3")
)

PLUGINS = {
    "MV": (MV_VST3, "0.0"),
    "OS": (os.path.join(REF_DIR, "Osirus.vst3"), "3.0"),
    "OT": (os.path.join(REF_DIR, "Ostirus.vst3"), "3.0"),
}
OUT = os.path.join(tempfile.gettempdir(), "abds_mv_calib")
os.makedirs(OUT, exist_ok=True)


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


def render(plugin, syx, note, tag, dur=3.0, note_off=0.5, sr=48000):
    path, warm = PLUGINS[plugin]
    wav = os.path.join(OUT, "%s_%s.wav" % (tag, plugin))
    cmd = [
        CLI, "vst3", "render", "--plugin", path, "--out", wav, "--sr", str(sr),
        "--warmup-sec", warm, "--sysex", syx, "--midi-note", str(note),
        "--dur-sec", str(dur), "--note-off-sec", str(note_off),
    ]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(wav):
        raise RuntimeError("%s: %s" % (plugin, (r.stdout + r.stderr)[-300:]))
    return wav


def measure_phaser_eq(wav, sr, seg_start=0.1, seg_dur=None):
    """RMS total, Side RMS, correlación, y clips en un segmento."""
    a, _ = read_wav(wav)
    mono = 0.5 * (a[:, 0] + a[:, 1])
    L = a[:, 0]
    R = a[:, 1]
    n = len(a)
    if seg_dur is None:
        seg_dur = n / sr - seg_start
    i0 = int(seg_start * sr)
    i1 = min(n, i0 + int(seg_dur * sr))
    segL = L[i0:i1]
    segR = R[i0:i1]
    if len(segL) < 256:
        return {"rms": float("nan"), "side": float("nan"),
                "corr": float("nan"), "clip": int(np.sum(np.abs(segL) >= 0.999)) +
                int(np.sum(np.abs(segR) >= 0.999))}
    rms = np.sqrt(np.mean(segL * segL + segR * segR))
    side = np.sqrt(np.mean((segL - segR) ** 2))
    # correlación de Pearson sobre el segmento
    c = np.corrcoef(segL, segR)[0, 1]
    corr = float(c) if np.isfinite(c) else float("nan")
    clip = int(np.sum(np.abs(segL) >= 0.999)) + int(np.sum(np.abs(segR) >= 0.999))
    return {"rms": 20.0 * np.log10(max(rms, 1e-9)), "side": 20.0 * np.log10(max(side, 1e-9)),
            "corr": corr, "clip": clip}


def measure_rev_tail(wav, sr, win_lo, win_hi, note_off):
    """RMS de cola en [win_lo, win_hi] s, Side, correlación, clips."""
    a, _ = read_wav(wav)
    L = a[:, 0]
    R = a[:, 1]
    n = len(a)
    t = np.arange(n) / sr
    mask = (t >= win_lo) & (t <= win_hi)
    segL = L[mask]
    segR = R[mask]
    if len(segL) < 256:
        return {"rms": float("nan"), "side": float("nan"),
                "corr": float("nan"),
                "clip": int(np.sum(np.abs(segL) >= 0.999)) +
                int(np.sum(np.abs(segR) >= 0.999))}
    rms = np.sqrt(np.mean(segL * segL + segR * segR))
    side = np.sqrt(np.mean((segL - segR) ** 2))
    c = np.corrcoef(segL, segR)[0, 1]
    corr = float(c) if np.isfinite(c) else float("nan")
    clip = int(np.sum(np.abs(segL) >= 0.999)) + int(np.sum(np.abs(segR) >= 0.999))
    return {"rms": 20.0 * np.log10(max(rms, 1e-9)), "side": 20.0 * np.log10(max(side, 1e-9)),
            "corr": corr, "clip": clip}


def db(*a):
    return "  ".join(a)


CASES = [
    # phaser
    {"name": "PhaserM0_f64", "kind": "phaser", "edits": {
        212: 0, 213: 64, 214: 32, 215: 64, 216: 64, 217: 64, 218: 64,
    }, "note": 60, "dur": 3.0, "note_off": 0.5, "meas": {"seg_start": 0.1, "seg_dur": 2.8}},
    {"name": "PhaserM3_f64", "kind": "phaser", "edits": {
        212: 3, 213: 64, 214: 32, 215: 64, 216: 64, 217: 64, 218: 64,
    }, "note": 60, "dur": 3.0, "note_off": 0.5, "meas": {"seg_start": 0.1, "seg_dur": 2.8}},
    {"name": "PhaserM5_f64", "kind": "phaser", "edits": {
        212: 5, 213: 64, 214: 32, 215: 64, 216: 64, 217: 64, 218: 64,
    }, "note": 60, "dur": 3.0, "note_off": 0.5, "meas": {"seg_start": 0.1, "seg_dur": 2.8}},
    {"name": "PhaserM3_f127", "kind": "phaser", "edits": {
        212: 3, 213: 64, 214: 32, 215: 64, 216: 127, 217: 64, 218: 64,
    }, "note": 60, "dur": 3.0, "note_off": 0.5, "meas": {"seg_start": 0.1, "seg_dur": 2.8}},
    # reverb
    {"name": "RevM2_tail", "kind": "rev", "edits": {
        112: 2, 113: 64, 116: 64, 119: 64,
    }, "note": 60, "dur": 3.0, "note_off": 0.5,
    "meas": {"win_lo": 0.60, "win_hi": 1.50}},
    {"name": "RevM4_tail", "kind": "rev", "edits": {
        112: 4, 113: 127, 116: 96, 117: 64, 119: 64,
    }, "note": 60, "dur": 5.0, "note_off": 1.0,
    "meas": {"win_lo": 1.20, "win_hi": 3.50}},
    # distortion
    {"name": "Dist1_i64", "kind": "eq_phaser", "edits": {
        228: 1, 229: 64,
    }, "note": 60, "dur": 3.0, "note_off": 0.5, "meas": {"seg_start": 0.1, "seg_dur": 2.8}},
    {"name": "Dist2_i64", "kind": "eq_phaser", "edits": {
        228: 2, 229: 64,
    }, "note": 60, "dur": 3.0, "note_off": 0.5, "meas": {"seg_start": 0.1, "seg_dur": 2.8}},
    {"name": "Dist5_i64", "kind": "eq_phaser", "edits": {
        228: 5, 229: 64,
    }, "note": 60, "dur": 3.0, "note_off": 0.5, "meas": {"seg_start": 0.1, "seg_dur": 2.8}},
    # eq
    {"name": "EqLow_b223_96", "kind": "eq_phaser", "edits": {
        223: 96,
    }, "note": 60, "dur": 3.0, "note_off": 0.5, "meas": {"seg_start": 0.1, "seg_dur": 2.8}},
    {"name": "EqMid_b220_96", "kind": "eq_phaser", "edits": {
        220: 96,
    }, "note": 60, "dur": 3.0, "note_off": 0.5, "meas": {"seg_start": 0.1, "seg_dur": 2.8}},
    # chorus
    {"name": "Chorus_m64", "kind": "eq_phaser", "edits": {
        105: 64,
    }, "note": 60, "dur": 3.0, "note_off": 0.5, "meas": {"seg_start": 0.1, "seg_dur": 2.8}},
]


def main(argv=None):
    ap = argparse.ArgumentParser(description="Batería de medida de calibración.")
    ap.add_argument("--plugins", nargs="+", default=["MV", "OS", "OT"])
    ap.add_argument("--ref", default="OT")
    args = ap.parse_args(argv)
    for p in args.plugins:
        if p not in PLUGINS:
            ap.error("plugin desconocido: %s" % p)
        if not os.path.exists(PLUGINS[p][0]):
            ap.error("no encuentro el plugin %s en %s" % (p, PLUGINS[p][0]))
    if not os.path.exists(BASE_SYX):
        ap.error("no encuentro el preset base en %s" % BASE_SYX)

    print("# Batería de calibración ABDMikroVius — medida actual")
    print("# caso  plugin  RMS      Side     Corr     Clip  (medido contra ref=%s)" % args.ref)
    results = {}
    for case in CASES:
        tag = case["name"]
        syx = make_syx(case["edits"], tag)
        vals = {}
        for p in args.plugins:
            wav = render(p, syx, case["note"], tag, case["dur"], case["note_off"])
            if case["kind"] == "rev":
                m = measure_rev_tail(wav, 48000, case["meas"]["win_lo"],
                                     case["meas"]["win_hi"], case["note_off"])
            else:
                m = measure_phaser_eq(wav, 48000, case["meas"]["seg_start"],
                                      case["meas"]["seg_dur"])
            vals[p] = m
        results[tag] = vals
        for p in args.plugins:
            v = vals[p]
            ref = vals.get(args.ref)
            cmp = ""
            if ref and p != args.ref and np.isfinite(v["rms"]) and np.isfinite(ref["rms"]):
                cmp = "  Δ%.2f" % (v["rms"] - ref["rms"])
            print("%-14s %-4s  %6.2f  %6.2f  %6.3f  %4d%s" % (
                tag, p, v["rms"], v["side"], v["corr"], v["clip"], cmp))
    print("# Fin.")
    return 0


if __name__ == "__main__":
    sys.exit(main())