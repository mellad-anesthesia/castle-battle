#!/usr/bin/env python3
"""
make-sfx.py — يولّد مؤثرات صوتية قصيرة للعبة (CC0، من صنع هذا المشروع).

المخرجات في مجلد sfx/: gift, clash, hit, win, join  (wav ثم mp3 عبر ffmpeg)

كل الأصوات مُصنَّعة رقمياً هنا، لذلك لا حقوق لأي طرف ثالث عليها.
لو أردت أصواتاً حقيقية لاحقاً: استبدل الملفات في sfx/ بنفس الأسماء
(ogg أو mp3) وحدّث CREDITS.md.
"""
import os
import wave
import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'sfx')
os.makedirs(OUT, exist_ok=True)


def t_axis(dur):
    return np.arange(int(SR * dur)) / SR


def env_exp(t, tau):
    return np.exp(-t / tau)


def fade(x, ms=6):
    n = int(SR * ms / 1000)
    if len(x) > 2 * n:
        x[:n] *= np.linspace(0, 1, n)
        x[-n:] *= np.linspace(1, 0, n)
    return x


def norm(x, peak=0.7):
    m = np.max(np.abs(x)) or 1.0
    return x / m * peak


def save(name, x):
    x = fade(norm(x))
    p = os.path.join(OUT, name + '.wav')
    with wave.open(p, 'w') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype('<i2').tobytes())
    print('wrote', p, round(len(x) / SR, 2), 's')


def sweep(f0, f1, dur, tau):
    t = t_axis(dur)
    f = f0 + (f1 - f0) * (t / dur)
    phase = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(phase) * env_exp(t, tau)


def noise(dur, tau, seed=0):
    rng = np.random.default_rng(seed)
    t = t_axis(dur)
    return rng.standard_normal(len(t)) * env_exp(t, tau)


def lowpass(x, k=0.05):
    y = np.zeros_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc += k * (v - acc)
        y[i] = acc
    return y


def highpass(x, k=0.25):
    return x - lowpass(x, k)


# ---------------------------------------------------------------- gift: جرس
def gift():
    dur = 0.55
    t = t_axis(dur)
    out = np.zeros_like(t)
    for f, a, tau in ((1318.5, 1.0, 0.22), (1975.5, 0.5, 0.16), (2637.0, 0.28, 0.11)):
        out += a * np.sin(2 * np.pi * f * t) * env_exp(t, tau)
    # دفعة صغيرة في البداية
    out += 0.35 * highpass(noise(dur, 0.02, 3), 0.5)
    return out


# --------------------------------------------------------------- clash: معدن
def clash():
    dur = 0.30
    t = t_axis(dur)
    out = np.zeros_like(t)
    for f, a, tau in ((317, 0.9, 0.10), (512, 0.7, 0.075), (793, 0.5, 0.055), (1204, 0.35, 0.04)):
        out += a * np.sin(2 * np.pi * f * t + np.sin(2 * np.pi * 7 * t) * 0.4) * env_exp(t, tau)
    out += 0.8 * highpass(noise(dur, 0.045, 7), 0.35)
    return out


# ----------------------------------------------------------- hit: ضربة قلعة
def hit():
    dur = 0.75
    t = t_axis(dur)
    out = sweep(150, 42, dur, 0.24) * 1.0
    out += 0.55 * lowpass(noise(dur, 0.12, 11), 0.02)
    out += 0.25 * np.sin(2 * np.pi * 62 * t) * env_exp(t, 0.35)
    out += 0.2 * highpass(noise(dur, 0.012, 13), 0.5)
    return out


# --------------------------------------------------------------- win: فوز
def brass(f, dur, amp=1.0, vibrato=5.0):
    t = t_axis(dur)
    vib = 1 + 0.004 * np.sin(2 * np.pi * vibrato * t)
    phase = 2 * np.pi * f * np.cumsum(vib) / SR
    sig = np.zeros_like(t)
    for n in range(1, 7):
        sig += (1.0 / n) * np.sin(n * phase)
    a = np.minimum(1, t / 0.012) * env_exp(t, dur * 0.55)
    return amp * sig * a


def win():
    notes = [523.25, 659.25, 783.99, 1046.5]
    seq = np.concatenate([brass(f, 0.16, 0.8) for f in notes])
    tail_dur = 0.85
    t = t_axis(tail_dur)
    tail = np.zeros_like(t)
    for f, a in ((523.25, 0.6), (659.25, 0.5), (783.99, 0.45), (1046.5, 0.6)):
        tail += brass(f, tail_dur, a)[:len(t)]
    tail *= np.minimum(1, t / 0.02) * env_exp(t, 0.55)
    return np.concatenate([seq, tail])


# -------------------------------------------------------------- join: تنبيه
def join():
    a = sweep(700, 700, 0.07, 0.05)
    b = sweep(1050, 1050, 0.10, 0.06)
    return np.concatenate([a, b]) * 0.7


# ------------------------------------------------------- boom: انفجار كبير
def boom():
    dur = 1.30
    t = t_axis(dur)
    out = sweep(95, 26, dur, 0.34) * 1.0
    out += 0.85 * lowpass(noise(dur, 0.22, 21), 0.012)
    out += 0.35 * lowpass(noise(dur, 0.5, 23), 0.004)
    out += 0.25 * highpass(noise(dur, 0.02, 25), 0.5)
    # هبّة هواء بعد الانفجار
    air = lowpass(noise(dur, 0.6, 27), 0.006)
    out += 0.3 * air * np.minimum(1, t / 0.08)
    return out


# --------------------------------------------------------- jet: مرور طائرة
def jet():
    dur = 1.10
    t = t_axis(dur)
    # ضجيج نفاث يتغيّر لونه مع الزمن + انحراف ترددي
    n = noise(dur, 3.0, 31)
    body = lowpass(n, 0.10) * 0.9 + lowpass(n, 0.03) * 0.7
    whine = np.sin(2 * np.pi * np.cumsum(1800 - 1100 * (t / dur)) / SR) * 0.12
    shape = np.exp(-((t - dur * 0.45) ** 2) / (2 * (dur * 0.22) ** 2))
    return (body * 1.6 + whine) * shape


# ------------------------------------------------------- rocket: رشقة صاروخ
def rocket():
    dur = 0.75
    t = t_axis(dur)
    out = sweep(900, 260, dur, 0.28) * 0.9
    out += 0.5 * highpass(noise(dur, 0.09, 41), 0.35)
    out += 0.45 * lowpass(noise(dur, 0.3, 43), 0.02)
    return out


if __name__ == '__main__':
    save('gift', gift())
    save('clash', clash())
    save('hit', hit())
    save('win', win())
    save('join', join())
    save('boom', boom())
    save('jet', jet())
    save('rocket', rocket())
