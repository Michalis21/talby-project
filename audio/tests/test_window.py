from types import SimpleNamespace as NS

import numpy as np

from window import GaveUp, MARGIN, may_stop, quick_whisper, suspicious, window_seconds


def seg(text, logprob=-.2, ratio=1.0):
    return NS(text=text, avg_logprob=logprob, compression_ratio=ratio, no_speech_prob=0)


class Fake:
    """Stands in for WhisperModel: records how many frames each listen used."""
    def __init__(self, answers):
        self.answers, self.frames = list(answers), []

    def encode(self, features):
        self.frames.append(features.shape[-1])

    def transcribe(self, audio, language=None, word_timestamps=False, **options):
        def lazily():
            self.encode(np.zeros((80, 3000), np.float32))
            yield from self.answers.pop(0)
        return lazily(), NS(language=language, duration_after_vad=len(audio) / 16000)


SHORT = int((3 + MARGIN) * 100)  # the 3 s recording these tests use, plus the margin


def run(answers, seconds=3, **options):
    model = quick_whisper(Fake)(answers)
    segments, _ = model.transcribe(np.zeros(int(16000 * seconds), np.float32), **options)
    return " ".join(s.text for s in segments), model.frames


def test_a_short_english_request_uses_a_short_window():
    text, frames = run([[seg("Open Notepad.")]], language="en")
    assert text == "Open Notepad." and frames == [int((3 + MARGIN) * 100)]


def test_only_what_was_measured_is_shortened():
    for options in ({"language": "el"}, {"language": None}):
        assert run([[seg("x")]], **options)[1] == [3000]
    assert run([[seg("x")]], seconds=24, language="en")[1] == [3000]
    assert window_seconds(16000 * 60, "en") is None


def test_a_doubtful_short_listen_is_heard_again_in_full():
    looping = "What time is it? What time is it? What time is it?"
    for bad in ([seg(looping)], [seg("Open", logprob=-1.1)], [seg("la", ratio=3)], []):
        text, frames = run([bad, [seg("What time is it?")]], language="en")
        assert text == "What time is it?" and frames == [SHORT, 1500]
        text, frames = run([bad, bad if bad != [] and bad[0].text == looping else [], [seg("What time is it?")]], language="en")
        assert text == "What time is it?" and frames == [SHORT, 1500, 3000]


def test_the_same_unsure_words_twice_are_believed():
    unsure = [seg("Open Notepad", logprob=-1.1)]
    text, frames = run([unsure, [seg("Open Notepad.", logprob=-1.0)]], language="en")
    assert text == "Open Notepad." and frames == [SHORT, 1500]


def test_a_live_preview_never_pays_for_a_second_listen():
    assert run([[seg("Open", logprob=-1.1)]], language="en", beam_size=1) == ("Open", [SHORT])


def test_quiet_rooms_and_real_repeats_do_not_cost_a_second_listen():
    assert not suspicious([], .1)
    assert not suspicious([seg("no no no, stop")], 2)
    assert not suspicious([seg("Set a timer for ten minutes, then set a timer for five minutes.")], 4)


class Timed(Fake):
    """Like faster-whisper with word times: after the first listen it goes back for whatever follows the last word."""
    last_word = 2.6

    def add_word_timestamps(self, segments, *args):
        for segment in segments[0]:
            segment["words"] = [{"end": self.last_word}]

    def transcribe(self, audio, language=None, word_timestamps=False, **options):
        def lazily():
            self.encode(np.zeros((80, 3000), np.float32))
            self.add_word_timestamps([[{}]])
            yield from self.answers.pop(0)
            self.encode(np.zeros((80, 3000), np.float32))
            yield from self.answers.pop(0)
        return lazily(), NS(language=language, duration_after_vad=3)


def timed(last_word):
    model = quick_whisper(type("T", (Timed,), {"last_word": last_word}))([[seg("Open Notepad")], [seg("and Chrome.")]])
    segments, _ = model.transcribe(np.zeros(48000, np.float32), language="en", word_timestamps=True)
    return " ".join(s.text for s in segments), model.frames


def test_the_silence_after_the_last_word_is_not_listened_to_twice():
    assert timed(2.6) == ("Open Notepad", [SHORT])


def test_words_that_may_still_follow_are_always_heard():
    assert timed(2.0) == ("Open Notepad and Chrome.", [SHORT, SHORT])


def test_a_decode_stops_at_its_next_step_once_nobody_needs_it():
    import pytest

    class Steps(Fake):
        wrote = 0

        def generate_with_fallback(self):
            self.wrote += 1

        def transcribe(self, audio, **options):
            def lazily():
                self.encode(np.zeros((80, 3000), np.float32))
                self.generate_with_fallback()
                yield seg("Open Notepad.")
            return lazily(), NS(duration_after_vad=1)
    model, checks = quick_whisper(Steps)([]), []

    def after_listening():
        checks.append(1)
        return len(checks) > 1
    with may_stop(model, after_listening), pytest.raises(GaveUp):
        model.transcribe(np.zeros(16000, np.float32), language="en")
    assert len(model.frames) == 1 and model.wrote == 0, "it listened but did not write"
    # The next decode is not affected.
    segments, _ = model.transcribe(np.zeros(16000, np.float32), language="en")
    assert next(segments).text == "Open Notepad." and model.listens == 1


def test_giving_up_is_not_an_engine_error():
    # Error handlers switch to another engine or language; giving up must pass straight through them.
    assert not issubclass(GaveUp, Exception)
    with may_stop(object(), lambda: True):
        pass  # an engine that cannot stop early simply finishes


def test_a_looping_model_is_stopped_after_more_words_than_anyone_could_say():
    limits = []

    class Watched(Fake):
        def transcribe(self, audio, max_new_tokens=None, **options):
            limits.append(max_new_tokens)
            return super().transcribe(audio, **options)
    for seconds, options in ((3, {}), (20, {}), (3, {"max_new_tokens": 48})):
        model = quick_whisper(Watched)([[seg("Open Notepad.")]])
        list(model.transcribe(np.zeros(16000 * seconds, np.float32), language="en", **options)[0])
    assert limits == [60, 200, 48]
    # The last, full listen has no limit of its own: it is the one that is believed.
    limits.clear()
    model = quick_whisper(Watched)([[seg("x", logprob=-2)], [], [seg("Open Notepad.")]])
    list(model.transcribe(np.zeros(16000 * 3, np.float32), language="en")[0])
    assert limits == [60, 60, None]


def test_a_short_phrase_written_three_times_is_heard_again():
    # The Windows recording: "Speak slower." came back three times. Two words never made a repeated triple.
    three, twice, once = [seg("Speak slower. Speak slower. Speak slower.")], [seg("Next song, next song.")], [seg("Speak slower.")]
    assert run([three, once], language="en") == ("Speak slower.", [SHORT, 1500])
    assert run([three, three, once], language="en") == ("Speak slower.", [SHORT, 1500, 3000])
    # Said twice on purpose: the second listen agrees, and that is enough.
    assert run([twice, twice], language="en") == ("Next song, next song.", [SHORT, 1500])
    assert not suspicious([seg("no no no")], 1)
