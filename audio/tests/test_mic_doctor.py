import numpy as np
import mic_doctor


def speech(level, noise, rate=16000, seconds=4, seed=1):
    rng = np.random.default_rng(seed)
    t = np.arange(rate * seconds) / rate
    voice = np.where((t > 1) & (t < 3), level * np.sin(2 * np.pi * 220 * t), 0.0)
    return (voice + noise * rng.standard_normal(t.size)).astype(np.float32)


def test_headset_beats_laptop_mic_in_the_same_room():
    headset = mic_doctor.clarity(speech(0.3, 0.003), 16000)
    laptop = mic_doctor.clarity(speech(0.05, 0.01), 16000)
    assert headset["snr_db"] > laptop["snr_db"] + 10
    assert not headset["clipped"]


def test_silence_has_no_clarity():
    quiet = mic_doctor.clarity(np.zeros(64000, dtype=np.float32) + 1e-4, 16000)
    assert quiet["snr_db"] < 3


def test_clipping_is_reported():
    loud = mic_doctor.clarity(np.clip(speech(2.0, 0.003), -1, 1), 16000)
    assert loud["clipped"]


def test_too_short_is_none():
    assert mic_doctor.clarity(np.zeros(100, dtype=np.float32), 16000) is None


def test_candidates_skip_loopback_and_other_audio_systems():
    devices = [
        {"name": "Microphone (Realtek)", "hostapi": 0, "max_input_channels": 2},
        {"name": "Stereo Mix (Realtek)", "hostapi": 0, "max_input_channels": 2},
        {"name": "Headset Microphone (Jabra)", "hostapi": 0, "max_input_channels": 1},
        {"name": "Speakers", "hostapi": 0, "max_input_channels": 0},
        {"name": "Microphone (Realtek)", "hostapi": 2, "max_input_channels": 2},
    ]
    assert mic_doctor.candidates(devices, [], 0) == [0, 2]
