"""Mic doctor: which connected microphone hears the person most clearly over the room?

Every input is opened at the same time while the person says one sentence, so each one
hears the same voice and the same room. Clarity is the speech-to-noise ratio: the loud
frames (the voice) against the quiet frames (the room), the measure speech engineers use
for microphone placement. Samples stay in memory for the 4 seconds and are discarded;
only the numbers leave this module.
"""
import math
import re

import numpy as np

FRAME_SECONDS = 0.02
# Inputs that carry the computer's own sound, not a microphone.
NOT_A_MIC = re.compile(r"stereo mix|what u hear|loopback|wave ?out|cable output|voicemeeter|virtual|sound mapper|primary sound capture", re.I)


def is_microphone(name):
    return bool(name) and not NOT_A_MIC.search(name)


def clarity(samples, rate):
    """Speech level, room level and their ratio in dB for float samples in [-1, 1]."""
    samples = np.asarray(samples, dtype=np.float32).reshape(-1)
    size = max(1, int(rate * FRAME_SECONDS))
    count = samples.size // size
    if count < 10:
        return None
    frames = samples[: count * size].reshape(count, size)
    rms = np.sqrt(np.mean(frames * frames, axis=1))
    room = float(np.percentile(rms, 20))
    voice = float(np.percentile(rms, 95))
    clipped = float(np.mean(np.abs(samples) >= 0.98))
    snr = 20 * math.log10(max(voice, 1e-6) / max(room, 1e-5))
    return {"voice": round(voice, 6), "room": round(room, 6), "snr_db": round(snr, 1), "clipped": clipped > 0.001}


def candidates(devices, hostapis, default_index):
    """One entry per physical microphone: inputs of the default input's audio system only
    (Windows lists every mic again under MME, DirectSound and WASAPI), at most four."""
    api = None
    if isinstance(default_index, int) and 0 <= default_index < len(devices):
        api = devices[default_index].get("hostapi")
    chosen = []
    for index, device in enumerate(devices):
        if device.get("max_input_channels", 0) < 1 or not is_microphone(device.get("name", "")):
            continue
        if api is not None and device.get("hostapi") != api:
            continue
        chosen.append(index)
    return chosen[:4]
