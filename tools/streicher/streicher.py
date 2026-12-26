#!/usr/bin/env python3
# Streicher beim Hinausfahren in die große Kaverne: Noten -> fluidsynth (aufgenommene Kammerstreicher) -> Mischung mit Höhlenhall -> src/data/streicher.mp3
# Braucht: apt install fluidsynth musescore-general-soundfont ffmpeg; pip install numpy scipy. Aufruf: python3 tools/streicher/streicher.py [ziel.mp3]
# Aufnahmen: MuseScore_General (MIT, S. Christian Collins; Streicher aus VSCO 2 Community Edition, CC0, Versilian Studios).
import os, struct, warnings, subprocess, sys, tempfile
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt
from concurrent.futures import ThreadPoolExecutor
warnings.filterwarnings('ignore')
SF, SR, BEAT = '/usr/share/sounds/sf3/MuseScore_General.sf3', 48000, 60 / 63
OUT = sys.argv[1] if len(sys.argv) > 1 else 'src/data/streicher.mp3'
rng = np.random.default_rng(7)
N = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
def key(n): return N[n[0]] + (1 if '#' in n else -1 if 'b' in n else 0) + 12 * (int(n[-1]) + 1)
# Takte zu 4 Schlägen: D offen | Dm | Bb (hier geht die Halle auf) | F/A | C | G/H | Bb | C | D offen | verklingen
MEL = [('A4', 2, 2), ('D5', 4, 1.5), ('E5', 5.5, .5), ('F5', 6, 2), ('A5', 8, 3), ('G5', 11, .5), ('F5', 11.5, .5), ('C6', 12, 2), ('A5', 14, 2), ('G5', 16, 3), ('E5', 19, 1), ('D6', 20, 2.5), ('B5', 22.5, 1.5), ('A5', 24, 2), ('F5', 26, 1), ('D5', 27, 1), ('E5', 28, 3), ('G5', 31, 1), ('E5', 32, 1.5), ('D5', 33.5, 5)]
def bars(rows): return [(n, 4 * b, 4 * l) for b, l, ns in rows for n in ns.split()]
# Name: (Bank, Programm, Noten, Lautstärke, Seite, Kurve [(Schlag, 0..1)])
P = {
  'solo': (18, 40, MEL, 0.62, -0.12, [(0, .25), (4, .5), (8, .85), (14, .8), (20, 1), (24, .8), (30, .6), (34, .55), (38, .15)]),
  'violinen': (21, 49, [m for m in MEL if m[1] >= 8], 0.9, -0.45, [(0, .3), (8, .75), (12, .8), (20, 1), (24, .75), (30, .5), (34, .4), (38, .1)]),
  'flirren': (21, 44, bars([(0, 2, 'A5'), (2, 1, 'D6'), (8, 2, 'A5')]), 0.28, -0.3, [(0, .1), (6, .6), (8, .7), (12, .2), (32, .1), (35, .3), (38, .05)]),
  'zweite': (26, 49, bars([(1, 1, 'D4'), (2, 1, 'D4 F4'), (3, 1, 'F4 A4'), (4, 1, 'E4 G4'), (5, 1, 'D4 G4'), (6, 1, 'D4 F4'), (7, 1, 'E4 G4'), (8, 1.6, 'D4 A4')]), 0.6, -0.2, [(0, .2), (4, .3), (8, .8), (20, .95), (28, .55), (34, .4), (38, .1)]),
  'bratschen': (31, 49, bars([(0, 1, 'A3'), (1, 1, 'A3'), (2, 1, 'Bb3'), (3, 1, 'C4'), (4, 1, 'C4'), (5, 1, 'B3'), (6, 1, 'Bb3'), (7, 1, 'C4'), (8, 1.6, 'A3')]), 0.7, 0.25, [(0, .2), (4, .4), (8, .85), (20, .95), (28, .6), (34, .4), (38, .1)]),
  'celli': (41, 49, bars([(0, 2, 'D3')]) + [('F3', 8, 2), ('D3', 10, 2), ('F3', 12, 2), ('C3', 14, 2), ('E3', 16, 2), ('G3', 18, 2), ('G3', 20, 2), ('D3', 22, 2), ('F3', 24, 2), ('D3', 26, 2), ('G3', 28, 3), ('E3', 31, 1), ('D3', 32, 6.4)], 0.85, 0.45, [(0, .15), (4, .45), (8, .9), (20, 1), (28, .65), (34, .5), (38, .1)]),
  'baesse': (51, 49, bars([(0, 2, 'D2'), (2, 1, 'Bb1'), (3, 1, 'A1'), (4, 1, 'C2'), (5, 1, 'B1'), (6, 1, 'Bb1'), (7, 1, 'C2'), (8, 1.6, 'D2')]), 0.8, 0.3, [(0, .15), (4, .4), (8, .95), (20, 1), (28, .7), (34, .5), (38, .1)]),
}
def vlq(n):
    b = [n & 127]
    while n := n >> 7: b.insert(0, n & 127 | 128)
    return bytes(b)
def midi(bank, prog, notes, curve):
    ev = [(0, 0, bytes([0xB0, 0, bank])), (0, 0, bytes([0xB0, 32, 0])), (0, 1, bytes([0xC0, prog]))]
    for i in range(int(40 * 24)): # Bogendruck als stufenlose Kurve (CC2 der "Expr."-Klänge)
        b = i / 24; ev.append((int(b * 480), 2, bytes([0xB0, 2, int(12 + 112 * np.interp(b, *zip(*curve)))])))
    tie = [] # gleicher Ton direkt danach: ein Bogen durch, sonst schneidet das Ende des ersten den zweiten ab
    for n, at, ln in sorted(notes, key=lambda q: q[1]):
        last = next((q for q in tie if q[0] == n and abs(q[1] + q[2] - at) < .01), None)
        if last: last[2] += ln
        else: tie.append([n, at, ln])
    for n, at, ln in tie: # leicht menschlich im Einsatz, Bogenwechsel überlappen ein wenig
        a = max(0, at + rng.normal(0, .02)); k = key(n); ev += [(int(a * 480), 4, bytes([0x90, k, 88])), (int((at + ln + .07) * 480), 3, bytes([0x80, k, 0]))]
    ev.sort(key=lambda e: e[:2]); t, d = 0, b'\0\xff\x51\x03' + int(BEAT * 1e6).to_bytes(3, 'big')
    for at, _, m in ev: d += vlq(at - t) + m; t = at
    d += b'\0\xff\x2f\0'; return b'MThd' + struct.pack('>IHHH', 6, 0, 1, 480) + b'MTrk' + struct.pack('>I', len(d)) + d
def stem(name):
    bank, prog, notes, vol, pan, curve = P[name]; f = f'{tmp}/{name}'; open(f + '.mid', 'wb').write(MID[name])
    subprocess.run(['fluidsynth', '-ni', '-g', '0.6', '-R', '0', '-C', '0', '-r', str(SR), '-O', 'float', '-T', 'wav', '-F', f + '.wav', SF, f + '.mid'], check=True, capture_output=True)
    x = wavfile.read(f + '.wav')[1].astype(np.float64); x = x / (2**15 if abs(x).max() > 4 else 1); x = np.pad(x, ((0, max(0, L - len(x))), (0, 0)))[:L]
    a = (pan + 1) * np.pi / 4; m = x.mean(1); s = (x[:, 0] - x[:, 1]) * .35; m /= np.sqrt((m[np.abs(m) > 1e-4] ** 2).mean()); s /= max(1e-9, np.abs(s).max()) * 4
    print(name, 'Gruppe', [round(float(np.sqrt((m[int(b * BEAT * SR):int((b + 4) * BEAT * SR)] ** 2).mean())), 2) for b in range(0, 40, 4)]); return np.stack([m * np.cos(a) + s, m * np.sin(a) - s], 1) * vol
MID = {k: midi(v[0], v[1] , v[2], v[5]) for k, v in P.items()}
L = int(SR * 45)
with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(4) as ex: mix = sum(ex.map(stem, P))
sos = lambda t, f, n=1: butter(n, f, t, fs=SR, output='sos')
mix = sosfilt(sos('high', 38, 2), mix, axis=0); mix -= .35 * sosfilt(sos('high', 5200), mix, axis=0) # Rosshaar bleibt, Schärfe nicht
# Halle: 28 ms bis zum ersten Rückwurf, tiefe Töne klingen lange nach, hohe kürzer
n = int(SR * 6); t = np.arange(n) / SR; ir = np.zeros((n, 2))
for lo, hi, rt in [(60, 300, 5.2), (300, 1200, 4.4), (1200, 3500, 2.8), (3500, 9000, 1.3)]:
    w = sosfilt(butter(2, [lo, hi], 'band', fs=SR, output='sos'), rng.normal(size=(n, 2)), axis=0); ir += w * np.exp(-6.9 * t / rt)[:, None] * (1 - np.exp(-t / .03))[:, None]
ir /= np.sqrt((ir ** 2).sum(0)); wet = np.stack([fftconvolve(np.pad(mix[:, c], (int(.028 * SR), 0))[:L], ir[:, c])[:L] for c in (0, 1)], 1)
y = mix * .75 + wet * .62; y /= np.abs(y).max(); y = np.tanh(.6 * y) / np.tanh(.6) * .84; end = np.clip((L - np.arange(L)) / (4 * SR), 0, 1) ** 1.5; y *= end[:, None]
os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True); w = OUT + '.wav'; wavfile.write(w, SR, y.astype(np.float32)); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '80k', '-joint_stereo', '1', OUT], check=True); os.remove(w) if len(sys.argv) < 3 else None
print(OUT, os.path.getsize(OUT) // 1024, 'KB')
