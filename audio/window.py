"""Listen only as long as the person spoke.

Whisper pads every recording to 30 seconds, and on a CPU almost all of the decode goes into listening to
that added silence. For a short English request the model now hears the recording plus MARGIN seconds.
Measured on windows-latest (4 vCPU, faster-whisper-small, 48 clips, 22 Dec 2026): median 2.62 s for the
full window, 0.67 s with a 4 s margin, the same word errors and nothing invented on silence.
With small.en and 210 accented requests, 3 s understood as many as 4 s (179) and was a tenth faster (median 0.45 s,
slowest tenth 0.61 s, was 0.50 and 0.71 s); 2 s understood 175 and had to listen again three times as often. Fewer beams
gave no clear gain: 0.53 s with 3, and 0.41 s with 2 but one 4.4 s outlier (run 51116382102, 22 Dec 2026).
A 1 s margin made the model repeat itself, so the margin stays well clear of that, and any result that
looks repeated, uncertain or missing is decoded again with the full window before anyone sees it.

Every spoken request also asks for word times (to tell the speaker from a television). faster-whisper then
goes back to the end of the last word and listens a second time to the bit of silence after it, at the full
price. When only that bit is left, the second listen is skipped.
"""
from collections import Counter
from contextlib import contextmanager
import re

MARGIN = 3.0
SECOND = 15.0  # the second listen; measured to make the same word errors as the full window
FULL = 30.0
FRAMES_PER_SECOND = 100
SAMPLE_RATE = 16000
TOKENS_PER_SECOND = 12  # nobody speaks this fast (a quick speaker needs about 7), so only a looping model gets here
MOST_TOKENS = 200
TAIL = 0.45  # seconds after the last word: 0.25 s of padding from the speech detector, plus alignment slack


class _Heard(Exception):
    """Raised inside a decode when everything that was said has been heard."""


class GaveUp(BaseException):
    """Raised inside a decode whose words nobody needs any more. Like a cancelled task, it is not an error:
    a BaseException, so no "try the other way" handler mistakes it for a broken model."""


@contextmanager
def may_stop(engine, outdated):
    """While this is open, a decode by engine ends early once outdated() is true. Hold the model's lock around it."""
    if outdated is None or not hasattr(engine, "outdated"):
        yield
        return
    engine.outdated = outdated
    try:
        yield
    finally:
        engine.outdated = None


def window_seconds(samples, language):
    """The shorter window for this recording, or None for the full one. Only English was measured."""
    seconds = samples / SAMPLE_RATE + MARGIN
    return seconds if language == "en" and seconds < FULL - 5 else None


def suspicious(segments, speech_seconds):
    """True when a short-window result should not be trusted without a second, full listen."""
    text = " ".join(s.text for s in segments if isinstance(getattr(s, "text", None), str)).strip()
    if not text:
        return speech_seconds > .3
    if any(getattr(s, "avg_logprob", 0) < -.9 or getattr(s, "compression_ratio", 0) > 2.2 for s in segments):
        return True
    words = _words(segments)
    return times_over(words) > 1 or looping(words, speech_seconds)


def _words(segments):
    return re.findall(r"\w+", " ".join(s.text for s in segments).casefold(), re.UNICODE)


def times_over(words):
    """How often one phrase of two words or more makes up everything that was heard: "Speak slower. Speak slower." is 2.
    People do say things twice, so twice only earns a second listen; three times is a stuck model until the full listen agrees."""
    for size in range(2, len(words) // 2 + 1):
        if len(words) % size == 0 and words == words[:size] * (len(words) // size):
            return len(words) // size
    return 1


def looping(words, speech_seconds):
    if times_over(words) >= 3:
        return True
    # The same three words said three times over is the model looping, not a request.
    triples = Counter(zip(words, words[1:], words[2:]))
    return max(triples.values(), default=0) >= 3 or len(words) > 8 + 7 * max(speech_seconds, .5)


def quick_whisper(base):
    """A WhisperModel that uses the short window where it is proven, and the full one everywhere else."""
    class QuickWhisper(base):
        _window = None
        _last_word = None  # end of the last aligned word, in the audio the speech detector kept
        _content = None    # how much audio that is
        outdated = None    # see may_stop
        listens = 0        # how many times the last decode went back to the recording

        def _still_wanted(self):
            if self.outdated is not None and self.outdated():
                raise GaveUp

        def generate_with_fallback(self, *args, **options):
            self._still_wanted()
            return super().generate_with_fallback(*args, **options)

        def encode(self, features):
            self._still_wanted()
            if self._window:
                if self._last_word is not None and self._content is not None and self._content - self._last_word <= TAIL:
                    raise _Heard
                frames = 2 * int(self._window * FRAMES_PER_SECOND / 2)
                if features.shape[-1] > frames:
                    features = features[..., :frames]
            return super().encode(features)

        def add_word_timestamps(self, segments, *args, **options):
            result = super().add_word_timestamps(segments, *args, **options)
            ends = [w["end"] for group in segments for s in group for w in s.get("words") or []]
            self._last_word = max(ends, default=None)
            return result

        def _listen(self, window, audio, options):
            """One decode with this window. Returns (segments, info, seconds of speech)."""
            self._window, self._last_word, self._content = window, None, None
            segments = []
            self.listens += 1
            if window != FULL and not options.get("max_new_tokens"):
                # A model stuck in a loop writes until its limit, which took 8 s. It is stopped once it has written
                # more than anyone could have said, and the recording is heard again.
                options = {**options, "max_new_tokens": min(MOST_TOKENS, 24 + int(TOKENS_PER_SECOND * len(audio) / SAMPLE_RATE))}
            try:
                # Segments are produced lazily, so they are read here, while the window is set.
                found, info = super().transcribe(audio, **options)
                heard = getattr(info, "duration_after_vad", None)
                self._content = heard = heard if heard is not None else len(audio) / SAMPLE_RATE
                for segment in found:
                    segments.append(segment)
            except _Heard:
                pass
            finally:
                self._window = None
            return segments, info, heard

        def transcribe(self, audio, language=None, word_timestamps=False, **options):
            options = {**options, "language": language, "word_timestamps": word_timestamps}
            self.listens = 0
            window = window_seconds(len(audio), language) if hasattr(audio, "__len__") and not isinstance(audio, (str, bytes)) else None
            if not window:
                return super().transcribe(audio, **options)
            segments, info, heard = self._listen(window, audio, options)
            # A live preview is replaced a moment later, so it is never worth a second listen.
            if options.get("beam_size") == 1 or not suspicious(segments, heard):
                return iter(segments), info
            if window < SECOND:
                # Short commands ("Open Notepad.") often look uncertain. A somewhat longer window settles most of them for
                # half the price of the full one; the same words twice are believed, whatever the model's confidence.
                first = _words(segments)
                segments, info, heard = self._listen(SECOND, audio, options)
                if not suspicious(segments, heard) or first and _words(segments) == first and not looping(first, heard):
                    return iter(segments), info
            segments, info, _ = self._listen(FULL, audio, options)
            return iter(segments), info
    return QuickWhisper
