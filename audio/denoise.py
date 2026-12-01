"""Streaming noise suppression for the wake and speech-gate analysis path.

Only the copy that feeds the "Hey Talby" keyword detector and the VAD gate is
cleaned. The original PCM still goes to the ring buffer, the capture and the
speech recognizer unchanged, so a suppression artifact can never alter the words
Talby transcribes or executes.

The method is a short-time spectral gain (Wiener-style, decision-directed) with
a speech-aware noise estimate. It reduces steady noise such as fans, hum,
air conditioning and road noise. It does not separate one voice from another,
so a television or a second speaker is still handled by the existing gate and
the exact-phrase verification.
"""
import math

import numpy as np

FRAME = 512          # 32 ms at 16 kHz
HOP = FRAME // 2     # 50% overlap, periodic Hann sums to one
GAIN_FLOOR = 0.12    # about -18 dB: keep some residual so speech never vanishes
SMOOTH = 0.98        # decision-directed a priori SNR smoothing
NOISE_RISE = 1.0025  # slow upward drift in speech-like bins (~+0.7 dB/s)
NOISE_TRACK = 0.95   # noise-like bins follow the room within about half a second
SPEECH_RATIO = 3.0   # a bin this far above the noise estimate is treated as speech
SMOOTH_POWER = 0.7   # periodogram smoothing before the speech/noise decision
WARMUP_FRAMES = 15   # ~0.25 s of frames before full suppression


class NoiseSuppressor:
    def __init__(self, enabled=True):
        self.enabled = bool(enabled)
        self.window = np.hanning(FRAME + 1)[:-1].astype(np.float32)
        self.input = np.zeros(FRAME, dtype=np.float32)
        self.output = np.zeros(FRAME, dtype=np.float32)
        self.pending = np.zeros(0, dtype=np.float32)
        self.ready = np.zeros(0, dtype=np.float32)
        self.noise = None
        self.previous_gain = None
        self.previous_power = None
        self.smoothed = None
        self.frames = 0
        # The first HOP output samples are silence: a fixed 16 ms latency.
        self.ready = np.zeros(HOP, dtype=np.float32)

    def reset_noise(self):
        self.noise = None
        self.previous_gain = None
        self.previous_power = None
        self.frames = 0

    def _frame(self, hop_samples):
        self.input = np.concatenate((self.input[HOP:], hop_samples))
        spectrum = np.fft.rfft(self.input * self.window)
        power = (spectrum.real ** 2 + spectrum.imag ** 2).astype(np.float64)
        if self.noise is None:
            self.smoothed = power
            self.noise = power + 1e-10
            self.previous_gain = np.ones_like(power)
            self.previous_power = power
        else:
            self.smoothed = SMOOTH_POWER * self.smoothed + (1 - SMOOTH_POWER) * power
            if self.frames < WARMUP_FRAMES:
                # Learn the room from the first quarter second (running mean).
                self.noise = self.noise + (power - self.noise) / (self.frames + 1)
            else:
                # Follow bins that look like noise; let bins that look like
                # speech drift up only slowly so speech never becomes "noise".
                noisy = self.smoothed < SPEECH_RATIO * self.noise
                self.noise = np.where(noisy, NOISE_TRACK * self.noise + (1 - NOISE_TRACK) * self.smoothed, self.noise * NOISE_RISE)
            self.noise = np.maximum(self.noise, 1e-10)
        self.frames += 1
        posterior = power / self.noise
        prior = SMOOTH * (self.previous_gain ** 2) * self.previous_power / self.noise + (1 - SMOOTH) * np.maximum(posterior - 1, 0)
        gain = prior / (1 + prior)
        floor = GAIN_FLOOR if self.frames >= WARMUP_FRAMES else 1 - (1 - GAIN_FLOOR) * self.frames / WARMUP_FRAMES
        gain = np.maximum(gain, floor)
        self.previous_gain = gain
        self.previous_power = power
        cleaned = np.fft.irfft(spectrum * gain, FRAME).astype(np.float32)
        self.output = self.output + cleaned
        done = self.output[:HOP].copy()
        self.output = np.concatenate((self.output[HOP:], np.zeros(HOP, dtype=np.float32)))
        return done

    def process(self, block):
        """Return cleaned PCM16 bytes, the same length as ``block``."""
        if not self.enabled or not block:
            return block
        samples = np.frombuffer(block, dtype=np.int16).astype(np.float32) / 32768
        self.pending = np.concatenate((self.pending, samples))
        produced = [self.ready]
        while self.pending.size >= HOP:
            hop, self.pending = self.pending[:HOP], self.pending[HOP:]
            produced.append(self._frame(hop))
        available = np.concatenate(produced)
        count = samples.size
        out, self.ready = available[:count], available[count:]
        if out.size < count:
            # Never shorten the stream: pad the tail of the very first block.
            out = np.concatenate((np.zeros(count - out.size, dtype=np.float32), out))
        if not np.all(np.isfinite(out)):
            self.reset_noise()
            return block
        return (np.clip(out, -1, 1) * 32767).astype(np.int16).tobytes()


def suppression_enabled(value):
    if isinstance(value, bool):
        return value
    return str(value).strip().lower() not in ("0", "off", "false", "no")


def snr_db(clean, noisy):
    """Utility for tests: SNR of ``noisy`` against reference ``clean`` (float arrays)."""
    error = noisy - clean
    signal = float(np.mean(clean ** 2))
    noise = float(np.mean(error ** 2))
    if noise <= 0:
        return math.inf
    return 10 * math.log10(max(signal, 1e-20) / noise)
