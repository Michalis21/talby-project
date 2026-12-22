"""Live preview: display-only words while speaking. Offline, with a fake engine."""
import threading

import numpy as np
import pytest

from preview import INTERVAL, MIN_AUDIO, LivePreview, clean_preview, mode_enabled, preview_options


class Seg:
    def __init__(self, text):
        self.text = text


class FakeEngine:
    def __init__(self, text="open notepad", fail=False):
        self.text, self.fail, self.calls = text, fail, []

    def transcribe(self, audio, **options):
        self.calls.append((len(audio), options))
        if self.fail:
            raise RuntimeError("decode failed")
        return [Seg(" " + self.text)], None


class Clock:
    def __init__(self):
        self.now = 100.0

    def __call__(self):
        return self.now


def test_auto_mode_runs_where_a_preview_is_cheap():
    assert mode_enabled("auto", "cuda")
    assert not mode_enabled("auto", "cpu")
    assert not mode_enabled("auto", None)
    assert mode_enabled("auto", "cpu", "en", .5)
    assert not mode_enabled("auto", "cpu", "en", 1.4), "a slow PC decides at the end of the sentence"
    assert not mode_enabled("auto", "cpu", "en", None), "nothing is assumed before it is measured"
    assert not mode_enabled("auto", "cpu", "auto", .5), "only English has the short window"
    assert not mode_enabled("off", "cpu", "en", .5)
    assert mode_enabled("on", "cpu")
    assert not mode_enabled("off", "cuda")


def test_preview_is_greedy_and_cheap():
    options = preview_options("auto")
    assert options["beam_size"] == 1 and options["condition_on_previous_text"] is False
    assert "language" not in options
    assert preview_options("el")["language"] == "el"


def test_due_respects_minimum_audio_interval_and_new_generation():
    clock = Clock()
    preview = LivePreview(True, clock)
    assert not preview.due(MIN_AUDIO - .01, 1)
    assert preview.due(MIN_AUDIO, 1)
    preview.last_at = clock.now
    assert not preview.due(2, 1)
    clock.now += INTERVAL
    assert preview.due(2, 1)
    preview.last_at = clock.now
    # A new capture starts fresh immediately.
    assert preview.due(1, 2)
    assert LivePreview(False, clock).due(5, 1) is False


def test_decode_skips_when_the_model_is_busy():
    lock = threading.Lock()
    engine = FakeEngine()
    lock.acquire()
    try:
        assert LivePreview().decode(engine, np.zeros(16000, dtype=np.float32), lock) is None
    finally:
        lock.release()
    assert engine.calls == []


def test_decode_failure_returns_none_and_releases_the_lock():
    lock = threading.Lock()
    assert LivePreview().decode(FakeEngine(fail=True), np.zeros(16000, dtype=np.float32), lock) is None
    assert lock.acquire(blocking=False)
    lock.release()


def test_decode_uses_only_recent_audio():
    engine = FakeEngine()
    LivePreview().decode(engine, np.zeros(16000 * 30, dtype=np.float32), threading.Lock())
    assert engine.calls[0][0] == 16000 * 12


def test_the_cost_is_measured_and_sets_the_pace():
    preview, lock = LivePreview(True, Clock()), threading.Lock()
    preview.measure(FakeEngine(), lock)
    assert preview.cost is not None and preview.cost < .5 and preview.interval() == .5
    assert lock.acquire(blocking=False)
    lock.release()
    preview.cost = .45
    assert preview.interval() == pytest.approx(.675)
    preview.cost = 3
    assert preview.interval() == INTERVAL
    preview.measure(FakeEngine(fail=True), lock)
    assert preview.cost is None


def test_one_slow_moment_does_not_switch_live_words_off_for_good():
    preview = LivePreview(True, Clock())
    preview.cost = 1.5
    for generation in range(3):
        preview.reset(generation)
    assert mode_enabled("auto", "cpu", "en", preview.cost)


def test_a_pause_probe_is_published_when_previews_are_off():
    published = []
    preview = LivePreview(False, Clock())
    preview.reset(1)
    preview.start(lambda: FakeEngine("open youtube"), np.zeros(16000, dtype=np.float32), threading.Lock(), 1,
                  lambda t, g, **k: published.append(t)).join()
    assert published == ["open youtube"]


def test_start_publishes_new_text_once_and_again_when_it_settles():
    published = []
    preview = LivePreview(True, Clock())
    preview.reset(3)
    lock = threading.Lock()
    audio = np.zeros(16000, dtype=np.float32)
    for _ in range(3):
        preview.start(lambda: FakeEngine("set a timer"), audio, lock, 3, lambda t, g, stable_chars: published.append((t, g, stable_chars))).join()
    assert published == [("set a timer", 3, 0), ("set a timer", 3, 11)]
    assert preview.busy is False


def test_start_drops_text_from_an_old_capture():
    published = []
    preview = LivePreview(True, Clock())
    preview.reset(5)
    preview.start(lambda: FakeEngine("old words"), np.zeros(16000, dtype=np.float32), threading.Lock(), 4,
                  lambda t, g, **k: published.append(t)).join()
    assert published == []


def test_no_model_loaded_means_no_preview():
    published = []
    preview = LivePreview(True, Clock())
    preview.reset(1)
    preview.start(lambda: None, np.zeros(16000, dtype=np.float32), threading.Lock(), 1, lambda t, g, **k: published.append(t)).join()
    assert published == [] and preview.busy is False


@pytest.mark.parametrize("raw,wake,expected", [
    ("  open   notepad ", False, "open notepad"),
    ("Hey Talby, open notepad", True, "open notepad"),
    ("Hey Talby, open notepad", False, "Hey Talby, open notepad"),
    ("thank you thank you thank you thank you thank you thank you", False, ""),
    (None, False, ""),
])
def test_clean_preview(raw, wake, expected):
    assert clean_preview(raw, wake) == expected


def test_long_preview_keeps_the_latest_words():
    text = clean_preview(" ".join(f"word{i}" for i in range(200)))
    assert len(text) <= 280 and text.startswith("…") and text.endswith("word199")


def test_the_first_words_are_checked_more_often_than_the_rest():
    preview = LivePreview(True, clock=lambda: 0)
    preview.cost = .1
    assert preview.interval(1.0) == .25 and preview.interval(6.0) == .5
    preview.cost = .4
    assert preview.interval(1.0) == pytest.approx(.46)
    preview.cost = 3.0
    assert preview.interval(1.0) == INTERVAL
    preview.cost = None
    assert preview.interval(1.0) == INTERVAL


def test_words_of_the_final_decode_are_settled_at_once():
    published = []
    preview = LivePreview()
    preview.reset(4)
    publish = lambda text, generation, stable_chars: published.append((text, stable_chars))
    preview.accept("remind me to call the dentist tomorrow at", 4, publish, 2.0)
    preview.accept("Remind me to call the dentist tomorrow at 9.", 4, publish, 3.0, settled=True)
    words = "Remind me to call the dentist tomorrow at 9."
    assert published[-1] == (words, len(words)) and preview.heard == (words, 3.0)
    # They went on after all: the last word is open again until it is heard twice.
    preview.accept("Remind me to call the dentist tomorrow at 9 30", 4, publish, 4.0)
    assert published[-1][0].endswith("30") and published[-1][1] < len(published[-1][0])
