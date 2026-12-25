#!/usr/bin/env python3
"""Pure-stdlib Ellis-2007 DP beat tracker (librosa-equivalent) for Waiting Harbor Trailer v2.
Computes multi-band spectral/energy-flux onset envelope, estimates exact tempo,
and finds the optimal dynamic-programming sequence of actual beat timestamps that
lock tightly onto every percussive hit even across natural micro-timing variations.
"""
import array
import json
import math
import subprocess
import sys
from pathlib import Path


def decode_mono_pcm(audio_path: Path, sr: int = 22050) -> list[float]:
    cmd = [
        "ffmpeg", "-v", "error", "-i", str(audio_path),
        "-ac", "1", "-ar", str(sr), "-f", "s16le", "-"
    ]
    raw = subprocess.check_output(cmd)
    arr = array.array("h")
    arr.frombytes(raw)
    inv = 1.0 / 32768.0
    return [x * inv for x in arr]


def compute_onset_envelope(samples: list[float], sr: int = 22050, hop: int = 220):
    a_low = 1.0 - math.exp(-2.0 * math.pi * 180.0 / sr)
    a_mid = 1.0 - math.exp(-2.0 * math.pi * 2200.0 / sr)
    n_frames = len(samples) // hop
    e_lo = [0.0] * n_frames
    e_mi = [0.0] * n_frames
    e_hi = [0.0] * n_frames
    rms = [0.0] * n_frames

    lp1 = 0.0
    lp2 = 0.0
    idx = 0
    inv_h = 1.0 / hop
    for f in range(n_frames):
        s_lo = s_mi = s_hi = s_tot = 0.0
        end = idx + hop
        for i in range(idx, end):
            x = samples[i]
            lp1 += a_low * (x - lp1)
            lp2 += a_mid * (x - lp2)
            lo = lp1
            mi = lp2 - lp1
            hi = x - lp2
            s_lo += lo * lo
            s_mi += mi * mi
            s_hi += hi * hi
            s_tot += x * x
        idx = end
        e_lo[f] = math.log1p(50.0 * math.sqrt(s_lo * inv_h))
        e_mi[f] = math.log1p(50.0 * math.sqrt(s_mi * inv_h))
        e_hi[f] = math.log1p(50.0 * math.sqrt(s_hi * inv_h))
        rms[f] = math.sqrt(s_tot * inv_h)

    flux = [0.0] * n_frames
    for f in range(1, n_frames):
        flux[f] = (
            1.7 * max(0.0, e_lo[f] - e_lo[f - 1])
            + 1.3 * max(0.0, e_mi[f] - e_mi[f - 1])
            + 0.4 * max(0.0, e_hi[f] - e_hi[f - 1])
        )

    # Local adaptive mean subtraction + normalization
    win = 15
    prefix = [0.0] * (n_frames + 1)
    for i in range(n_frames):
        prefix[i + 1] = prefix[i] + flux[i]
    odf = [0.0] * n_frames
    for i in range(n_frames):
        a = max(0, i - win)
        b = min(n_frames, i + win + 1)
        odf[i] = max(0.0, flux[i] - (prefix[b] - prefix[a]) / (b - a))
    mx = max(odf) or 1.0
    odf = [v / mx for v in odf]
    return odf, rms, hop / sr


def dp_beat_track(odf: list[float], frame_dt: float, active_end_sec: float):
    n = min(len(odf), int(round(active_end_sec / frame_dt)))
    fps = 1.0 / frame_dt

    # Autocorrelation tempo estimate in [105, 135] BPM
    min_lag = int(round(fps * 60.0 / 135.0))
    max_lag = int(round(fps * 60.0 / 105.0))
    scores = {}
    for lag in range(min_lag, max_lag + 1):
        s1 = sum(odf[i] * odf[i + lag] for i in range(n - lag)) / max(1, n - lag)
        s2 = sum(odf[i] * odf[i + 2 * lag] for i in range(n - 2 * lag)) / max(1, n - 2 * lag)
        s4 = sum(odf[i] * odf[i + 4 * lag] for i in range(n - 4 * lag)) / max(1, n - 4 * lag)
        scores[lag] = s1 + 0.7 * s2 + 0.4 * s4
    best_lag = max(scores, key=scores.get)
    lag_ref = float(best_lag)
    if (best_lag - 1) in scores and (best_lag + 1) in scores:
        y0, y1, y2 = scores[best_lag - 1], scores[best_lag], scores[best_lag + 1]
        denom = y0 - 2 * y1 + y2
        if abs(denom) > 1e-12:
            d = 0.5 * (y0 - y2) / denom
            if abs(d) < 1.0:
                lag_ref = best_lag + d

    period_frames = lag_ref
    bpm = 60.0 / (period_frames * frame_dt)

    # Smooth odf slightly with tiny 3-frame triangle kernel for robust DP peak locking
    local_score = [0.0] * n
    for i in range(n):
        v = odf[i]
        if i > 0:
            v += 0.45 * odf[i - 1]
        if i + 1 < n:
            v += 0.45 * odf[i + 1]
        local_score[i] = v

    # Ellis (2007) dynamic programming beat tracker with tight tempo consistency (tightness=140)
    tightness = 140.0
    cum = [0.0] * n
    backlink = [-1] * n
    w_min = max(1, int(round(period_frames * 0.78)))
    w_max = int(round(period_frames * 1.22))

    # Precompute log-Gaussian transition penalty
    penalties = {}
    for step in range(w_min, w_max + 1):
        ratio = math.log(step / period_frames)
        penalties[step] = -tightness * (ratio * ratio)

    for i in range(n):
        best_prev = -1
        best_val = 0.0
        for step in range(w_min, w_max + 1):
            p = i - step
            if p < 0:
                break
            val = cum[p] + penalties[step]
            if best_prev == -1 or val > best_val:
                best_val = val
                best_prev = p
        if best_prev >= 0 and best_val > 0.0:
            cum[i] = local_score[i] + best_val
            backlink[i] = best_prev
        else:
            cum[i] = local_score[i]
            backlink[i] = -1

    # Backtrack from strongest beat within last 1.5 periods of active music
    tail_start = max(0, n - int(round(period_frames * 1.5)))
    end_idx = max(range(tail_start, n), key=lambda i: cum[i])
    idxs = []
    cur = end_idx
    while cur >= 0:
        idxs.append(cur)
        cur = backlink[cur]
    idxs.reverse()

    beats = [round(i * frame_dt, 4) for i in idxs]
    # Also compute actual mean BPM from tracked beats
    if len(beats) > 4:
        avg_period = (beats[-1] - beats[0]) / (len(beats) - 1)
        bpm_tracked = 60.0 / avg_period
    else:
        avg_period = period_frames * frame_dt
        bpm_tracked = bpm

    return bpm_tracked, avg_period, beats, [round(odf[i], 3) for i in idxs]


def main():
    if len(sys.argv) < 3:
        print("Usage: detect-beats.py <input.wav> <output.json>", file=sys.stderr)
        sys.exit(2)
    in_path = Path(sys.argv[1]).resolve()
    out_path = Path(sys.argv[2]).resolve()

    sr = 22050
    samples = decode_mono_pcm(in_path, sr)
    duration = len(samples) / sr
    odf, rms, frame_dt = compute_onset_envelope(samples, sr, hop=220)

    # Find last active musical energy (> -30 dB) so DP stays inside the music
    active_end = duration
    for i in range(len(rms) - 1, -1, -1):
        if rms[i] > 0.032:
            active_end = min(duration, (i + 5) * frame_dt)
            break

    bpm, period, beats, strengths = dp_beat_track(odf, frame_dt, active_end)

    # Measure bar downbeat phase
    bar_sum = [0.0, 0.0, 0.0, 0.0]
    for i, st in enumerate(strengths):
        bar_sum[i % 4] += st
    downbeat_mod = max(range(4), key=lambda m: bar_sum[m])

    result = {
        "source": str(in_path),
        "duration": round(duration, 4),
        "active_end_sec": round(active_end, 3),
        "bpm": round(bpm, 3),
        "beat_period": round(period, 5),
        "downbeat_mod": downbeat_mod,
        "beat_count": len(beats),
        "beats": beats,
        "beat_strengths": strengths,
    }
    out_path.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(f"Duration: {duration:.2f}s | Active end: {active_end:.2f}s | Tracked BPM: {bpm:.2f} | Period: {period:.4f}s | Beats: {len(beats)}")
    for i, (b, st) in enumerate(zip(beats, strengths)):
        mark = " <BAR>" if i % 4 == downbeat_mod else ""
        if i % 2 == 0 or i >= len(beats) - 8:
            print(f"  B{i:02d}: {b:7.3f}s (str={st:.2f}){mark}")


if __name__ == "__main__":
    main()
