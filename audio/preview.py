"""Live words while the person is still speaking.

A preview is a quick, low-effort decode of the audio captured so far, emitted as a
"partial" event. The pill shows it, and the app may use the words two decodes agreed on
(stable_chars) to open something harmless early. Every other request waits for the final
transcript of the complete capture.

On a processor the previews run only while they are cheap: the cost of the last one is
measured, and a PC that falls behind goes back to deciding at the end of the sentence.

A preview never waits for the speech model. If the final decode or a wake check
holds the model, the preview is skipped, so it cannot delay a result. One that is
already running gives up as soon as the person stops talking.
"""
import re
import threading
import time

import numpy as np

from activation import strip_wake_phrase
from stabilize import Stabilizer
from window import GaveUp, may_stop

INTERVAL = 0.9        # seconds between previews
MIN_AUDIO = 0.6       # do not decode less than this much captured audio
MAX_AUDIO = 12.0      # only the most recent seconds are decoded
MAX_CHARS = 280
MIN_INTERVAL = 0.5     # the shortest gap between previews, on a PC where one costs almost nothing
EAGER_SECONDS = 5.0    # the first words decide what Talby can already start, so they are checked more often
EAGER_INTERVAL = 0.25
CPU_COST = 1.0         # seconds; previews on the processor stop when one takes longer
PROBE_MAX_AUDIO = 6.0  # pause probes only for short commands, where a decode is cheap


def preview_options(language):
    # Greedy, no previous-text conditioning, VAD on: fast and stable.
    options = {"beam_size": 1, "temperature": 0, "vad_filter": True, "condition_on_previous_text": False,
               "without_timestamps": True, "vad_parameters": {"min_silence_duration_ms": 300, "speech_pad_ms": 200}}
    if language in ("el", "en"):
        options["language"] = language
    return options


def clean_preview(text, wake_capture=False):
    if not isinstance(text, str):
        return ""
    text = re.sub(r"\s+", " ", text).strip()
    if wake_capture:
        text = strip_wake_phrase(text, allow_context=True)
    words = text.split()
    # Whisper can loop on noise. A preview that repeats one short phrase is
    # shown as nothing rather than as nonsense.
    if len(words) >= 6 and len(set(w.lower() for w in words)) <= max(2, len(words) // 4):
        return ""
    if len(text) > MAX_CHARS:
        text = "…" + text[-(MAX_CHARS - 1):].lstrip()
    return text


def _stable_chars(shown, stable):
    """How many leading characters of the shown text are stable (0 if a cut hid them)."""
    if not stable:
        return 0
    if shown.startswith(stable):
        return len(stable)
    if shown.startswith("…"):
        # The front was trimmed for length; the stable part is whatever survives of it.
        body = shown[1:]
        for cut in range(len(stable)):
            if body.startswith(stable[cut:]):
                return 1 + len(stable) - cut
    return 0


def mode_enabled(setting, device, language=None, cost=None):
    """auto: GPU speech, and English on a processor where a preview was measured to be quick
    (only English gets the short window, see window.py). on/off force it."""
    if setting == "on":
        return True
    if setting == "off":
        return False
    return device == "cuda" or language == "en" and cost is not None and cost <= CPU_COST


class LivePreview:
    def __init__(self, enabled=True, clock=time.monotonic):
        self.enabled = bool(enabled)
        self.clock = clock
        self.busy = False
        self.run = None    # the decode in progress; only that one may say it is finished
        self.cost = None  # seconds one preview takes on this PC
        self.last_at = float("-inf")
        self.last_text = ("", 0)
        self.generation = None
        # (text, audio seconds the decode covered) of the newest preview, for endpointing.
        self.heard = ("", None)
        self.stabilizer = Stabilizer()

    def reset(self, generation=None):
        self.last_at = float("-inf")
        self.last_text = ("", 0)
        self.generation = generation
        if self.cost is not None and self.cost > CPU_COST:
            # One slow moment (another app was busy) must not switch live words off for good.
            self.cost *= .8
        self.heard = ("", None)
        self.stabilizer.reset()

    def measure(self, engine, lock):
        """Time one decode right after the model loads, so the first request already has live words."""
        noise = np.random.default_rng(1).normal(0, .002, 2 * 16000).astype(np.float32)
        try:
            with lock:
                begun = time.perf_counter()
                segments, _ = engine.transcribe(noise, **{**preview_options("en"), "vad_filter": False, "max_new_tokens": 8})
                list(segments)
                self.cost = time.perf_counter() - begun
        except Exception:
            self.cost = None

    def interval(self, audio_seconds=None):
        if self.cost is None:
            return INTERVAL
        if audio_seconds is not None and audio_seconds <= EAGER_SECONDS:
            # Nearly back to back, with a breath between two decodes so the rest of the PC stays smooth.
            return min(INTERVAL, max(EAGER_INTERVAL, 1.15 * self.cost))
        return min(INTERVAL, max(MIN_INTERVAL, 1.5 * self.cost))

    def due(self, audio_seconds, generation, force=False, probe=False):
        """force: the speaker just paused, so decode now instead of waiting for the interval.
        probe: previews are off (CPU speech), but one decode at a pause in a short command is
        still worth it, because it can end the capture up to a second sooner."""
        allowed = self.enabled or (probe and force and audio_seconds <= PROBE_MAX_AUDIO)
        if not allowed or self.busy or audio_seconds < MIN_AUDIO:
            return False
        if generation != self.generation:
            self.reset(generation)
        return force or self.clock() - self.last_at >= self.interval(audio_seconds)

    def take_over(self):
        """Something more important needs the model: the running preview gives up. Returns a token for finish()."""
        self.busy, self.run, self.last_at = True, object(), self.clock()
        return self.run

    def give_up(self):
        self.finish(self.run)

    def finish(self, run):
        if run is self.run:
            self.busy, self.run = False, None

    def decode(self, engine, audio, lock, language="auto", wake_capture=False, outdated=None):
        """Return preview text, or None when the model is busy or the decode fails."""
        if not lock.acquire(blocking=False):
            return None
        begun = time.perf_counter()
        try:
            with may_stop(engine, outdated):
                segments, _ = engine.transcribe(audio[-int(MAX_AUDIO * 16000):], **preview_options(language))
                text = " ".join(getattr(segment, "text", "") for segment in segments)
            self.cost = time.perf_counter() - begun
        except (Exception, GaveUp):
            return None
        finally:
            lock.release()
        return clean_preview(text, wake_capture)

    def start(self, engine_getter, audio, lock, generation, publish, language="auto", wake_capture=False, covered=None):
        """Decode on a background thread; publish(text, generation) only for new, non-empty text."""
        run = self.take_over()

        def work():
            try:
                engine = engine_getter()
                if engine is None:
                    return
                text = self.decode(engine, audio, lock, language, wake_capture, outdated=lambda: self.run is not run)
                self.accept(text, generation, publish, covered, windowed=len(audio) > MAX_AUDIO * 16000)
            finally:
                self.finish(run)

        thread = threading.Thread(target=work, daemon=True)
        thread.start()
        return thread

    def accept(self, text, generation, publish, covered=None, windowed=False, settled=False):
        """New words, from a preview or from the early final decode at a pause.
        settled: these come from the final decode itself, so nothing is left to confirm about them."""
        if text and generation == self.generation:
            # Same words over more audio still tell endpointing the speaker said nothing new.
            self.heard = (text, covered)
            # Words two decodes agree on stay put; only the tail may still change.
            stable, tentative = self.stabilizer.update(text, windowed=windowed)
            shown = clean_preview(" ".join(part for part in (stable, tentative) if part))
            if settled:
                # What the final transcript will say if the person is done, word for word.
                shown = clean_preview(text)
            # The same words heard twice are news too: they are now settled.
            news = (shown, len(shown) if settled else _stable_chars(shown, stable))
            if shown and news != self.last_text:
                self.last_text = news
                publish(shown, generation, stable_chars=news[1])
