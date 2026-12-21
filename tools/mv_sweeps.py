#!/usr/bin/env python3
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mv_calib_battery as B
import numpy as np

def run(tag, edits, note, dur, note_off, kind, meas, plugins=("OS","OT")):
    syx = B.make_syx(edits, tag)
    out = {}
    for p in plugins:
        wav = B.render(p, syx, note, tag, dur, note_off)
        if kind == "rev":
            m = B.measure_rev_tail(wav, 48000, meas["win_lo"], meas["win_hi"], note_off)
        else:
            m = B.measure_phaser_eq(wav, 48000, meas.get("seg_start",0.1), meas.get("seg_dur",2.8))
        out[p]=m
        print(f"{tag:28s} {p} RMS {m['rms']:7.2f} Side {m['side']:7.2f} Corr {m['corr']:+.3f} Clip {m['clip']}", flush=True)
    return out

print("=== REVERB SEND MODE2 (116=64,119=64, win .6-1.5) ===")
for b in (32,64,96,127):
    run(f"SwRevM2_b{b}", {112:2,113:b,116:64,119:64}, 60, 3.0, 0.5, "rev", {"win_lo":0.60,"win_hi":1.50})
print("=== REVERB SEND MODE4 (116=96, win 1.2-3.5) ===")
for b in (32,64,96,127):
    run(f"SwRevM4_b{b}", {112:4,113:b,116:96,117:64,119:64}, 60, 5.0, 1.0, "rev", {"win_lo":1.20,"win_hi":3.50})
print("=== PHASER spread/mix/rate/depth M3 f64 ===")
base={212:3,213:64,214:32,215:64,216:64,217:64,218:64}
for name,ed in [
 ("SwPhM3_sp0",{**base,218:0}),("SwPhM3_sp64",base),("SwPhM3_sp127",{**base,218:127}),
 ("SwPhM3_mix127",{**base,213:127}),("SwPhM3_mix32",{**base,213:32}),
 ("SwPhM3_rate0",{**base,214:0}),("SwPhM3_depth0",{**base,215:0}),("SwPhM3_depth127",{**base,215:127}),
 ("SwPhM3_fb0",{**base,217:0}),("SwPhM3_fb127",{**base,217:127}),
 ("SwPhM3_f32",{**base,216:32}),("SwPhM3_f96",{**base,216:96}),
 ("SwPhM0_sp0",{**base,212:0,218:0}),("SwPhM5_sp0",{**base,212:5,218:0}),
]:
    run(name, ed, 60, 3.0, 0.5, "ph", {"seg_start":0.1,"seg_dur":2.8})
print("=== EQ MID vs OT (220 gain, 221 freq, 222 Q) note60 and note45 ===")
for b220 in (0,32,64,96,127):
    run(f"SwEqMid_g{b220}", {220:b220}, 60, 3.0, 0.5, "ph", {"seg_start":0.1,"seg_dur":2.8})
for b221 in (0,32,64,71,96,127):
    for note in (60,):
        run(f"SwEqMid_f{b221}_n{note}", {220:96,221:b221}, note, 3.0, 0.5, "ph", {"seg_start":0.1,"seg_dur":2.8})
for b222 in (0,32,64,96,127):
    run(f"SwEqMid_q{b222}", {220:96,222:b222}, 60, 3.0, 0.5, "ph", {"seg_start":0.1,"seg_dur":2.8})
# freq sweep at low notes/high notes to locate centre: gain 127
for note in (33,45,57,69,81):
    run(f"SwEqMidF_n{note}", {220:127,221:71,222:51}, note, 3.0, 0.5, "ph", {"seg_start":0.1,"seg_dur":2.8})
    run(f"SwEqMidF64_n{note}", {220:64,221:71,222:51}, note, 3.0, 0.5, "ph", {"seg_start":0.1,"seg_dur":2.8})
print("DONE")
