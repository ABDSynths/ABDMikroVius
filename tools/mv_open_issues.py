#!/usr/bin/env python3
"""Sondas de los tres puntos abiertos de calibracion de ABDMikroVius.

  python tools/mv_open_issues.py unison
  python tools/mv_open_issues.py fenv
  python tools/mv_open_issues.py reso

Renderiza el mismo patch en MV, Osirus y Ostirus y compara el RMS del tramo
sostenido (0.25-1.65 s) con nota 60. No toca fuentes: solo lee el preset base
y escribe .syx y .wav temporales en %TEMP%.
"""
import argparse
import json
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
OUT = os.path.join(tempfile.gettempdir(), "mv_open_issues")
os.makedirs(OUT, exist_ok=True)

# Ventana de medida y duracion del render (se pueden cambiar con flags).
WIN = {"t0": 0.25, "t1": 1.45, "dur": 2.2, "note_off": 1.5}

# Bytes del patch (Virus C).
P_CUT1, P_CUT2, P_RES1, P_RES2 = 40, 41, 42, 43
P_FENV1, P_FENV2 = 44, 45
P_FBAL, P_SAT = 48, 49
P_F1MODE, P_F2MODE, P_ROUTE = 51, 52, 53
P_FATK, P_FDEC, P_FSUS, P_FSLP, P_FREL = 54, 55, 56, 57, 58
P_AATK, P_ADEC, P_ASUS, P_ASLP, P_AREL = 59, 60, 61, 62, 63
P_PATCHVOL = 91
P_UNISON, P_UDET, P_USPR = 97, 98, 99
P_DRMODE = 112
P_FENV1POL, P_FENV2POL = 158, 159
P_CUTLINK = 160

# Patch de partida limpio: filtro abierto, sin FX, sustain lleno.
CLEAN = {
    P_CUT1: 127, P_CUT2: 127, P_RES1: 0, P_RES2: 0,
    P_FENV1: 0, P_FENV2: 0, P_FBAL: 0, P_SAT: 0,
    P_F1MODE: 0, P_F2MODE: 0, P_ROUTE: 0,
    P_FATK: 0, P_FDEC: 0, P_FSUS: 127, P_FSLP: 64, P_FREL: 0,
    P_AATK: 0, P_ADEC: 0, P_ASUS: 127, P_ASLP: 64, P_AREL: 60,
    P_PATCHVOL: 110, P_UNISON: 0, P_UDET: 64, P_USPR: 64,
    P_DRMODE: 0,
}


def frame(blk):
    body = bytes([0x00, 0x20, 0x33, 0x01, 0x10, 0x10, 0x00, 0x40]) + bytes(blk)
    return bytes([0xF0]) + body + bytes([sum(body[1:]) & 0x7F, 0xF7])


def make_syx(edits, tag):
    with open(BASE_SYX, "rb") as f:
        base = f.read()
    blk = bytearray(base[9:265])
    for k, v in CLEAN.items():
        blk[int(k)] = int(v) & 0x7F
    for k, v in edits.items():
        blk[int(k)] = int(v) & 0x7F
    path = os.path.join(OUT, tag + ".syx")
    with open(path, "wb") as f:
        f.write(frame(blk) + frame(blk))
    return path


def read_wav(path):
    with open(path, "rb") as f:
        raw = f.read()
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


def render(plugin, syx, tag, note=60, dur=None, note_off=None):
    dur = WIN["dur"] if dur is None else dur
    note_off = WIN["note_off"] if note_off is None else note_off
    path, warm = PLUGINS[plugin]
    wav = os.path.join(OUT, "%s_%s.wav" % (tag, plugin))
    cmd = [CLI, "vst3", "render", "--plugin", path, "--out", wav, "--sr", "48000",
           "--warmup-sec", warm, "--sysex", syx, "--midi-note", str(note),
           "--velocity", "100", "--dur-sec", str(dur), "--note-off-sec", str(note_off)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(wav):
        raise RuntimeError("%s: %s" % (plugin, (r.stdout + r.stderr)[-300:]))
    return wav


def measure(wav, t0=None, t1=None):
    t0 = WIN["t0"] if t0 is None else t0
    t1 = WIN["t1"] if t1 is None else t1
    a, sr = read_wav(wav)
    L, R = a[:, 0], a[:, 1]
    i0, i1 = int(t0 * sr), min(len(a), int(t1 * sr))
    segL, segR = L[i0:i1], R[i0:i1]
    rms = np.sqrt(np.mean(segL * segL + segR * segR))
    # pico espectral del tramo: frecuencia y nivel relativo al RMS
    n = 1 << 16
    w = np.hanning(n)
    seg = 0.5 * (segL + segR)
    seg = seg[:len(seg) - len(seg) % n] if len(seg) >= n else seg
    peakDb, peakHz = float("nan"), float("nan")
    if len(seg) >= n:
        spec = np.abs(np.fft.rfft(seg[:n] * w))
        f = np.fft.rfftfreq(n, 1.0 / sr)
        idx = int(np.argmax(spec))
        peakDb = 20.0 * np.log10(max(spec[idx], 1e-12))
        peakHz = float(f[idx])
    return {
        "rms": float(20.0 * np.log10(max(rms, 1e-9))),
        "peak": float(np.max(np.abs(a[i0:i1]))),
        "clip": int(np.sum(np.abs(segL) >= 0.999)) + int(np.sum(np.abs(segR) >= 0.999)),
        "peakHz": peakHz,
        "peakDb": peakDb,
    }


def run_case(tag, edits):
    syx = make_syx(edits, tag)
    row = {"tag": tag, "edits": {str(k): v for k, v in edits.items()}, "m": {}}
    for plugin in ("MV", "OS", "OT"):
        wav = render(plugin, syx, tag)
        row["m"][plugin] = measure(wav)
    row["dOS"] = row["m"]["MV"]["rms"] - row["m"]["OS"]["rms"]
    row["dOT"] = row["m"]["MV"]["rms"] - row["m"]["OT"]["rms"]
    return row


def print_rows(rows, cols):
    print("%-28s %8s %8s %8s %8s %8s %6s" % ("caso", "MV", "OS", "OT", "MV-OS", "MV-OT", "clip"))
    for r in rows:
        print("%-28s %8.2f %8.2f %8.2f %8.2f %8.2f %6d" % (
            r["tag"], r["m"]["MV"]["rms"], r["m"]["OS"]["rms"], r["m"]["OT"]["rms"],
            r["dOS"], r["dOT"],
            r["m"]["MV"]["clip"] + r["m"]["OS"]["clip"] + r["m"]["OT"]["clip"]))
        if cols:
            print("    %-24s peakHz MV/OS/OT: %8.1f %8.1f %8.1f  peak MV/OS/OT: %.3f %.3f %.3f" % (
                "", r["m"]["MV"]["peakHz"], r["m"]["OS"]["peakHz"], r["m"]["OT"]["peakHz"],
                r["m"]["MV"]["peak"], r["m"]["OS"]["peak"], r["m"]["OT"]["peak"]))


def sweep_unison():
    rows = []
    for uni in (0, 2, 4, 6, 8):
        for det, spr in ((0, 0), (64, 110)):
            tag = "uni%d_d%d_s%d" % (uni, det, spr)
            rows.append(run_case(tag, {P_UNISON: uni, P_UDET: det, P_USPR: spr}))
    return rows


def sweep_fenv():
    rows = []
    for mode, name in ((0, "lp"), (1, "hp")):
        for link in (0, 1):
            for amt in (0, 64, 102):
                for pol in (0, 1):
                    tag = "fenv_%s_l%d_a%d_p%d" % (name, link, amt, pol)
                    rows.append(run_case(tag, {
                        P_F1MODE: mode, P_CUTLINK: link, P_FENV1: amt,
                        P_FENV1POL: pol, P_FATK: 0, P_FDEC: 70, P_FSUS: 0,
                        P_CUT1: 40, P_CUT2: 64, P_RES1: 0,
                    }))
    return rows


def sweep_reso():
    rows = []
    for res in (0, 32, 71, 100):
        for sat in (0, 3):
            tag = "reso%d_sat%d" % (res, sat)
            rows.append(run_case(tag, {
                P_RES1: res, P_SAT: sat, P_CUT1: 64, P_F1MODE: 0,
                P_FBAL: 0, P_ROUTE: 0,
            }))
    return rows


def sweep_udet():
    """Unison x detune con spread 127, para ver la ley de nivel completa."""
    rows = []
    for uni in (2, 4, 8):
        for det in (0, 32, 64, 96, 127):
            tag = "u%d_d%d" % (uni, det)
            rows.append(run_case(tag, {P_UNISON: uni, P_UDET: det, P_USPR: 127}))
    return rows


def sweep_reverb():
    """Nivel wet de reverb (modo 2) contra el byte de decay, medido como
    potencia total menos potencia seca (fxMode 0)."""
    rows = []
    dry = {}
    for plugin in ("MV", "OS", "OT"):
        syx = make_syx({P_DRMODE: 0}, "rev_dry")
        dry[plugin] = measure(render(plugin, syx, "rev_dry"))["rms"]
    for dec in (16, 48, 64, 96, 112):
        tag = "rev_d%d" % dec
        syx = make_syx({P_DRMODE: 2, 113: 127, 116: dec, 117: 64, 119: 64},
                       tag)
        row = {"tag": tag, "edits": {}, "m": {}, "dry": dry}
        for plugin in ("MV", "OS", "OT"):
            row["m"][plugin] = measure(render(plugin, syx, tag))
        for plugin in ("MV", "OS", "OT"):
            tot = 10.0 ** (row["m"][plugin]["rms"] / 10.0)
            d = 10.0 ** (dry[plugin] / 10.0)
            row["m"][plugin]["wet"] = float(10.0 * np.log10(max(tot - d, 1e-18)))
        row["dOS"] = row["m"]["MV"]["wet"] - row["m"]["OS"]["wet"]
        row["dOT"] = row["m"]["MV"]["wet"] - row["m"]["OT"]["wet"]
        rows.append(row)
        print("%-22s wet MV/OS/OT %7.2f %7.2f %7.2f  dOS %6.2f dOT %6.2f" % (
            tag, row["m"]["MV"]["wet"], row["m"]["OS"]["wet"], row["m"]["OT"]["wet"],
            row["dOS"], row["dOT"]))
    return rows


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["unison", "udet", "fenv", "reso", "reverb"])
    ap.add_argument("--json", default=os.path.join(OUT, "report.json"))
    ap.add_argument("--t0", type=float, default=WIN["t0"], help="inicio de la ventana RMS (s)")
    ap.add_argument("--t1", type=float, default=WIN["t1"], help="fin de la ventana RMS (s)")
    ap.add_argument("--dur", type=float, default=WIN["dur"], help="duracion total del render (s)")
    ap.add_argument("--note-off", type=float, default=WIN["note_off"],
                    help="instante del note-off (s)")
    args = ap.parse_args(argv)
    WIN.update(t0=args.t0, t1=args.t1, dur=args.dur, note_off=args.note_off)

    rows = {"unison": sweep_unison, "udet": sweep_udet, "fenv": sweep_fenv,
            "reso": sweep_reso, "reverb": sweep_reverb}[args.what]()
    if args.what != "reverb":
        print_rows(rows, cols=(args.what != "unison"))
    with open(args.json, "w") as f:
        json.dump(rows, f, indent=1)
    print("JSON: " + args.json)
    return 0


if __name__ == "__main__":
    sys.exit(main())
