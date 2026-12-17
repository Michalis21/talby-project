import json
import struct
import threading
import time
import wave

from virtual_mic import VirtualSoundDevice, from_environment


def write_wav(path, samples, rate=16000, channels=1):
    with wave.open(str(path), "wb") as out:
        out.setnchannels(channels)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes(struct.pack("<%dh" % len(samples), *samples))


def test_off_unless_the_variable_names_a_folder(monkeypatch):
    monkeypatch.delenv("TALBY_VIRTUAL_MIC", raising=False)
    assert from_environment() is None


def test_worker_opens_reads_and_closes_a_virtual_microphone(tmp_path):
    from worker import speech_stream

    with speech_stream(VirtualSoundDevice(tmp_path), "") as (stream, rate, _):
        pcm, overflow = stream.read(rate // 5)
        assert len(pcm) == 2 * (rate // 5)
        assert not overflow
    assert stream._stop.is_set()


def test_plays_queued_speech_in_real_time_then_quiet_room(tmp_path):
    sd = VirtualSoundDevice(tmp_path)
    assert sd.query_devices()[0]["max_input_channels"] == 1
    assert sd.query_devices(None, "input")["default_samplerate"] == 16000
    sd.check_input_settings(device=None, channels=1, dtype="int16", samplerate=16000)
    speech = [1000] * 3200  # 200 ms
    write_wav(tmp_path / "001.wav", speech)
    blocks, done = [], threading.Event()

    def callback(data, frames, timing, status):
        blocks.append(data)
        if len(blocks) >= 6:
            done.set()

    started = time.monotonic()
    with sd.RawInputStream(device=None, samplerate=16000, blocksize=1280, dtype="int16", channels=1, callback=callback):
        assert done.wait(3)
    elapsed = time.monotonic() - started
    assert elapsed >= 0.4  # real time: six 80 ms blocks
    pcm = b"".join(blocks)
    values = struct.unpack("<%dh" % (len(pcm) // 2), pcm)
    assert values[:3200] == tuple(speech)
    assert all(abs(v) <= 3 for v in values[3200:])
    assert not (tmp_path / "001.wav").exists()
    played = json.loads((tmp_path / "001.played").read_text())
    assert played["endedAt"] >= played["startedAt"]


def test_rejects_a_wrong_format_without_playing_it(tmp_path):
    write_wav(tmp_path / "001.wav", [500] * 1600, rate=44100)
    sd = VirtualSoundDevice(tmp_path)
    stream = sd.RawInputStream(samplerate=16000, blocksize=1280, dtype="int16", channels=1, callback=lambda *a: None)
    block = stream._block()
    assert len(block) == 2560 and max(abs(v) for v in struct.unpack("<1280h", block)) <= 3
    assert (tmp_path / "001.rejected").exists() and not (tmp_path / "001.wav").exists()
