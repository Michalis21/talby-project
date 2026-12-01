"""Wake-path noise suppression: offline, synthetic signals only."""
import numpy as np
import pytest

from denoise import HOP, NoiseSuppressor, suppression_enabled

RATE = 16000


def pcm(samples):
    return (np.clip(samples, -1, 1) * 32767).astype(np.int16).tobytes()


def floats(data):
    return np.frombuffer(data, dtype=np.int16).astype(np.float32) / 32768


def run(cleaner, signal, block=1280):
    data = pcm(signal)
    return b"".join(cleaner.process(data[i:i + block * 2]) for i in range(0, len(data), block * 2))


def tone_burst(seconds, start, length, freq=440, level=0.3):
    out = np.zeros(int(seconds * RATE), dtype=np.float32)
    t = np.arange(int(length * RATE)) / RATE
    # A few harmonics with a slow envelope: a crude voiced sound.
    burst = sum(np.sin(2 * np.pi * freq * k * t) / k for k in range(1, 5)) * np.hanning(t.size)
    begin = int(start * RATE)
    out[begin:begin + t.size] = level * burst / np.max(np.abs(burst))
    return out


def rms(x):
    return float(np.sqrt(np.mean(x * x)))


def test_output_has_same_length_for_any_block_size():
    rng = np.random.default_rng(0)
    signal = 0.05 * rng.standard_normal(RATE)
    for block in (1, 77, 256, 320, 1280, 4000):
        cleaner = NoiseSuppressor()
        assert len(run(cleaner, signal, block)) == len(pcm(signal))


def test_off_is_an_exact_passthrough():
    rng = np.random.default_rng(1)
    data = pcm(0.1 * rng.standard_normal(RATE))
    cleaner = NoiseSuppressor(enabled=False)
    assert cleaner.process(data) is data
    assert cleaner.process(b"") == b""


def test_steady_noise_is_reduced_and_a_voiced_burst_survives():
    rng = np.random.default_rng(2)
    seconds = 4
    speech = tone_burst(seconds, 2.5, 0.8)
    noise = 0.03 * rng.standard_normal(seconds * RATE).astype(np.float32)
    out = floats(run(NoiseSuppressor(), speech + noise))
    out = np.roll(out, -HOP)  # fixed 16 ms latency
    quiet = slice(int(1.5 * RATE), int(2.4 * RATE))
    voiced = slice(int(2.7 * RATE), int(3.1 * RATE))
    # Noise-only region: at least 10 dB quieter after suppression.
    assert rms(out[quiet]) < rms(noise[quiet]) / 3.1
    # The voiced region keeps most of its energy (within 3 dB of the clean burst).
    assert rms(out[voiced]) > rms(speech[voiced]) / 1.42


def test_hum_is_reduced():
    seconds = 3
    t = np.arange(seconds * RATE) / RATE
    hum = 0.05 * sum(np.sin(2 * np.pi * 50 * k * t) / k for k in range(1, 8)).astype(np.float32)
    out = np.roll(floats(run(NoiseSuppressor(), hum)), -HOP)
    tail = slice(int(1.5 * RATE), None)
    assert rms(out[tail]) < rms(hum[tail]) / 3.1


def test_silence_stays_silent_and_finite():
    out = floats(run(NoiseSuppressor(), np.zeros(RATE, dtype=np.float32)))
    assert np.all(np.isfinite(out)) and np.max(np.abs(out)) == 0


@pytest.mark.parametrize("value,expected", [
    ("on", True), ("off", False), ("0", False), ("false", False), ("no", False), (True, True), (False, False), ("1", True),
])
def test_setting_values(value, expected):
    assert suppression_enabled(value) is expected
