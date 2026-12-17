"""Live words while the person is still speaking. Display only.

A preview is a quick, low-effort decode of the audio captured so far. It is
emitted as a "partial" event that the pill may show. It never reaches command
parsing or execution: only the final transcript of the complete capture does.

A preview never waits for the speech model. If the final decode or a wake check
holds the model, the preview is skipped, so it cannot delay a result.
"""
import re
import threading
import time

from activation import strip_wake_phrase
from stabilize import Stabilizer

INTERVAL = 0.9        # seconds between previews
MIN_AUDIO = 0.8       # do not decode less than this much captured audio
MAX_AUDIO = 12.0      # only the most recent seconds are decoded
MAX_CHARS = 280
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


def mode_enabled(setting, device):
    """auto: only where previews are cheap (GPU speech). on/off force it."""
    if setting == "on":
        return True
    if setting == "off":
        return False
    return device == "cuda"


class LivePreview:
    def __init__(self, enabled=True, clock=time.monotonic):
        self.enabled = bool(enabled)
        self.clock = clock
        self.busy = False
        self.last_at = float("-inf")
        self.last_text = ""
        self.generation = None
        # (text, audio seconds the decode covered) of the newest preview, for endpointing.
        self.heard = ("", None)
        self.stabilizer = Stabilizer()

    def reset(self, generation=None):
        self.last_at = float("-inf")
        self.last_text = ""
        self.generation = generation
        self.heard = ("", None)
        self.stabilizer.reset()

    def due(self, audio_seconds, generation, force=False, probe=False):
        """force: the speaker just paused, so decode now instead of waiting for the interval.
        probe: previews are off (CPU speech), but one decode at a pause in a short command is
        still worth it, because it can end the capture up to a second sooner. Not shown."""
        allowed = self.enabled or (probe and force and audio_seconds <= PROBE_MAX_AUDIO)
        if not allowed or self.busy or audio_seconds < MIN_AUDIO:
            return False
        if generation != self.generation:
            self.reset(generation)
        return force or self.clock() - self.last_at >= INTERVAL

    def decode(self, engine, audio, lock, language="auto", wake_capture=False):
        """Return preview text, or None when the model is busy or the decode fails."""
        if not lock.acquire(blocking=False):
            return None
        try:
            segments, _ = engine.transcribe(audio[-int(MAX_AUDIO * 16000):], **preview_options(language))
            text = " ".join(getattr(segment, "text", "") for segment in segments)
        except Exception:
            return None
        finally:
            lock.release()
        return clean_preview(text, wake_capture)

    def start(self, engine_getter, audio, lock, generation, publish, language="auto", wake_capture=False, covered=None):
        """Decode on a background thread; publish(text, generation) only for new, non-empty text."""
        self.busy = True
        self.last_at = self.clock()

        def work():
            try:
                engine = engine_getter()
                if engine is None:
                    return
                text = self.decode(engine, audio, lock, language, wake_capture)
                if text and generation == self.generation:
                    # Same words over more audio still tell endpointing the speaker said nothing new.
                    self.heard = (text, covered)
                    # Words two decodes agree on stay put; only the tail may still change.
                    stable, tentative = self.stabilizer.update(text, windowed=len(audio) > MAX_AUDIO * 16000)
                    shown = clean_preview(" ".join(part for part in (stable, tentative) if part))
                    if shown and shown != self.last_text and self.enabled:
                        self.last_text = shown
                        publish(shown, generation, stable_chars=_stable_chars(shown, stable))
            finally:
                self.busy = False

        thread = threading.Thread(target=work, daemon=True)
        thread.start()
        return thread
