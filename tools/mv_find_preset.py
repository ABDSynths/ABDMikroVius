#!/usr/bin/env python3
"""Busca presets por nombre en los bancos .syx de MikroVius."""
import glob
import os
import sys

BANKS = r"D:/desarrollos/ABDSynths/ABDShared/Assets/banks/mikrovius"


def frames(data):
    out = []
    i = 0
    while i + 267 <= len(data):
        if data[i] == 0xF0:
            out.append(data[i:i + 267])
            i += 267
        else:
            i += 1
    return out


def name_of(fr):
    raw = fr[9 + 240:9 + 250]
    return "".join(chr(c) if 32 <= c < 127 else " " for c in raw).strip()


def main(patterns):
    for path in sorted(glob.glob(os.path.join(BANKS, "*.syx"))):
        data = open(path, "rb").read()
        for idx, fr in enumerate(frames(data)):
            nm = name_of(fr)
            if any(p.lower() in nm.lower() for p in patterns):
                print("%-46s [%3d] %-12s bytes40..53=%s uni=%d/%d/%d fx=%d tail40=%d sat=%d rt=%d fbal=%d"
                      % (os.path.basename(path), idx, nm,
                         ",".join("%d" % b for b in fr[9 + 40:9 + 54]),
                         fr[9 + 97], fr[9 + 98], fr[9 + 99],
                         fr[9 + 112], fr[9 + 40], fr[9 + 49], fr[9 + 53], fr[9 + 48]))


if __name__ == "__main__":
    main(sys.argv[1:] or ["Creamery", "Da Funk", "Blkvelvt", "Devlish", "Five in1"])
