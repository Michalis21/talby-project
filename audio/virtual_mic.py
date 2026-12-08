"""A stand-in microphone for automated checks of the real voice pipeline.

Used only when TALBY_VIRTUAL_MIC names a folder. It mimics the small part of the
sounddevice API that worker.py uses, so the real worker runs unchanged: speech gate,
endpointing, wake detection, Whisper transcription and the app protocol. Instead of a
sound card it delivers 16 kHz mono PCM16 in real time, 80 ms per block:

* faint dither (like a quiet room) while nothing is queued;
* the next ``*.wav`` file in the folder (16 kHz, mono, 16-bit), in name order, as if
  someone spoke it into the microphone. The file is deleted once read, and a
  ``<name>.played`` file records when it started and finished playing (epoch ms),
  so a check can measure the time from the end of speech to the result.

Nothing is recorded and nothing leaves the PC; a normal start (no variable) never
imports this module.
"""
import json
import os
from pathlib import Path
import random
import struct
import threading
import time
import wave

RATE = 16000
BLOCK = 1280  # 80 ms, the worker's own block size at 16 kHz


class PortAudioError(Exception):
    pass


def _dither(samples, rng):
    # About -80 dBFS: below the speech gate, but not digital silence.
    return struct.pack("<%dh" % samples, *(rng.randint(-3, 3) for _ in range(samples)))


class _Status:
    input_overflow = False


class VirtualInputStream:
    def __init__(self, folder, device=None, samplerate=RATE, blocksize=BLOCK, dtype="int16", channels=1, callback=None, **_):
        if int(samplerate) != RATE or channels != 1 or dtype != "int16":
            raise PortAudioError("The virtual microphone supplies 16 kHz mono PCM16 only.")
        self.folder = Path(folder)
        self.device = 0
        self.samplerate = RATE
        self.blocksize = int(blocksize or BLOCK)
        self.callback = callback
        self._stop = threading.Event()
        self._thread = None
        self._clip = b""
        self._clip_name = None
        self._clip_started = 0
        self._rng = random.Random(7)

    # sounddevice streams are context managers that start on enter.
    def __enter__(self):
        self.start()
        return self

    def __exit__(self, *_):
        self.close()

    def start(self):
        if self.callback is not None and self._thread is None:
            self._thread = threading.Thread(target=self._run, daemon=True)
            self._thread.start()

    def close(self):
        self._stop.set()
        if self._thread is not None and self._thread is not threading.current_thread():
            self._thread.join(timeout=1)
        self._thread = None

    stop = close

    def _next_clip(self):
        try:
            names = sorted(p for p in self.folder.glob("*.wav") if p.is_file())
        except OSError:
            return
        for path in names:
            try:
                with wave.open(str(path), "rb") as source:
                    if source.getframerate() != RATE or source.getnchannels() != 1 or source.getsampwidth() != 2:
                        raise ValueError("format")
                    data = source.readframes(source.getnframes())
            except (OSError, EOFError, ValueError, wave.Error) as error:
                self._mark(path, {"error": "Use 16 kHz mono 16-bit WAV." if str(error) == "format" else "Unreadable WAV."}, ".rejected")
                continue
            self._clip, self._clip_name, self._clip_started = data, path, time.time()
            try:
                path.unlink()
            except OSError:
                pass
            return

    def _mark(self, path, values, suffix):
        try:
            if suffix == ".rejected":
                path.unlink()
        except OSError:
            pass
        try:
            path.with_name(path.stem + suffix).write_text(json.dumps(values), encoding="utf8")
        except OSError:
            pass

    def _block(self):
        need = self.blocksize * 2
        if not self._clip:
            self._next_clip()
        if not self._clip:
            return _dither(self.blocksize, self._rng)
        chunk, self._clip = self._clip[:need], self._clip[need:]
        if not self._clip:
            self._mark(self._clip_name, {"startedAt": round(self._clip_started * 1000), "endedAt": round(time.time() * 1000)}, ".played")
            self._clip_name = None
        if len(chunk) < need:
            chunk += _dither((need - len(chunk)) // 2, self._rng)
        return chunk

    def _run(self):
        period = self.blocksize / RATE
        due = time.monotonic()
        while not self._stop.is_set():
            due += period
            delay = due - time.monotonic()
            if delay > 0:
                self._stop.wait(delay)
            elif delay < -1:
                due = time.monotonic()  # the process was paused; never burst-deliver
            if self._stop.is_set():
                break
            self.callback(self._block(), self.blocksize, None, _Status())

    def read(self, frames):
        # Blocking reads (microphone test and input check) get quiet-room dither.
        time.sleep(frames / RATE)
        return _dither(int(frames), self._rng), False


class VirtualSoundDevice:
    """The sounddevice functions worker.py calls, backed by a folder of WAV files."""
    PortAudioError = PortAudioError
    NAME = "Talby virtual microphone (automated check)"

    def __init__(self, folder):
        self.folder = Path(folder)
        self.folder.mkdir(parents=True, exist_ok=True)

    def _info(self):
        return {"index": 0, "name": self.NAME, "hostapi": 0, "max_input_channels": 1, "default_samplerate": float(RATE)}

    def query_devices(self, device=None, kind=None):
        if device is None and kind is None:
            return [self._info()]
        if device not in (None, 0, "0", self.NAME):
            raise PortAudioError("No such virtual input.")
        return self._info()

    def query_hostapis(self):
        return [{"name": "Talby virtual", "default_input_device": 0}]

    def check_input_settings(self, device=None, channels=1, dtype="int16", samplerate=RATE, extra_settings=None):
        if int(samplerate) != RATE or channels != 1 or dtype != "int16":
            raise PortAudioError("Unsupported virtual input format.")

    def RawInputStream(self, **kwargs):
        return VirtualInputStream(self.folder, **kwargs)

    def _terminate(self):
        pass

    def _initialize(self):
        pass


def from_environment():
    folder = os.environ.get("TALBY_VIRTUAL_MIC", "").strip()
    return VirtualSoundDevice(folder) if folder else None
