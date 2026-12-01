"""Offline tests for the audio engine: no microphone, VAD, speech models or network.

Run from the audio folder:  python -m pip install -r tests/requirements-test.txt
                            python -m pytest tests
Sample recordings are synthesized WAV/PCM tones written to pytest's tmp_path.
"""
from dataclasses import dataclass, field
from pathlib import Path
import sys
import wave

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@dataclass
class Word:
    word: str
    start: float
    end: float


@dataclass
class Segment:
    text: str = ""
    avg_logprob: float = -0.2
    no_speech_prob: float = 0.01
    compression_ratio: float = 1.2
    words: list = field(default_factory=list)


def words(*items):
    """words(("Hey", 0.0, 0.3), ("Talby,", 0.35, 0.8), ...) -> [Word, ...]"""
    return [Word(text, start, end) for text, start, end in items]


class FakeGate:
    """Stands in for SpeechGate: returns scripted (spoken_samples, rms) per block."""
    def __init__(self, results=()):
        self.results = list(results)
        self.calls = []

    def classify(self, block, capturing=False):
        self.calls.append(capturing)
        return self.results.pop(0) if self.results else (0, 0.0)


def tone(frequency, seconds, rate, amplitude=0.5, channels=1):
    t = np.arange(int(seconds * rate)) / rate
    signal = amplitude * np.sin(2 * np.pi * frequency * t)
    return np.repeat(signal[:, None], channels, axis=1)


def write_wav(path, samples, rate, width=2):
    """Write float samples in [-1, 1], shape (frames, channels), as PCM WAV."""
    samples = np.atleast_2d(np.asarray(samples, dtype=np.float64).T).T
    if width == 1:
        data = np.rint(samples * 127 + 128).clip(0, 255).astype(np.uint8)
    elif width == 2:
        data = np.rint(samples * 32767).clip(-32768, 32767).astype("<i2")
    elif width == 4:
        data = np.rint(samples * 2147483647).clip(-2147483648, 2147483647).astype("<i4")
    else:
        data = np.zeros((samples.shape[0], samples.shape[1] * width), dtype=np.uint8)
    with wave.open(str(path), "wb") as out:
        out.setnchannels(samples.shape[1])
        out.setsampwidth(width)
        out.setframerate(rate)
        out.writeframes(data.tobytes())
    return path


def pcm16(samples):
    return np.rint(np.asarray(samples).ravel() * 32767).clip(-32768, 32767).astype("<i2").tobytes()


def dominant_frequency(samples, rate):
    spectrum = np.abs(np.fft.rfft(samples * np.hanning(len(samples))))
    return np.fft.rfftfreq(len(samples), 1 / rate)[int(np.argmax(spectrum))]


@pytest.fixture
def gate():
    return FakeGate()
