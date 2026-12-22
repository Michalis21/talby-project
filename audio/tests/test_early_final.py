"""The final decode starts at the pause and is used only when nothing at all was said after it."""
import threading
from types import SimpleNamespace as NS

import numpy as np

from early_final import EarlyFinal, has_speech

QUIET = np.zeros(16000, np.float32)


def early(text="open notepad", speech=lambda rest: False, wait=None):
    calls = []

    def recognize(audio, *rest, outdated=None):
        if wait:
            wait.wait(5)
        calls.append(len(audio))
        if text is None:
            raise RuntimeError("decode failed")
        return NS(text=text, status="ready")
    return EarlyFinal(recognize, speech), calls


def test_the_result_is_ready_when_the_pause_ends():
    final, calls = early()
    told = []
    final.start(1, QUIET, then=told.append).join()
    longer = np.concatenate([QUIET, QUIET])
    assert final.take(1, longer).text == "open notepad" and calls == [16000] and told[0].text == "open notepad"
    assert final.take(1, longer) is None, "one result is used once"


def test_anything_said_afterwards_means_hearing_everything_again():
    final, _ = early(speech=lambda rest: len(rest) > 0)
    final.start(1, QUIET).join()
    assert final.take(1, np.concatenate([QUIET, QUIET])) is None


def test_other_captures_failures_and_empty_results_are_not_reused():
    final, _ = early()
    final.start(1, QUIET).join()
    assert final.take(2, QUIET) is None and final.take(1, QUIET[:100]) is None
    for text in (None, ""):
        final, _ = early(text)
        told = []
        final.start(1, QUIET, then=told.append).join()
        assert final.take(1, QUIET) is None and len(told) == 1


def test_a_decode_still_running_is_waited_for_and_a_newer_one_replaces_it():
    gate = threading.Event()
    final, calls = early(wait=gate)
    first = final.start(1, QUIET)
    second = final.start(1, np.concatenate([QUIET, QUIET]))
    threading.Timer(.05, gate.set).start()
    assert final.take(1, np.concatenate([QUIET, QUIET])).text == "open notepad"
    first.join()
    second.join()
    assert sorted(calls) == [16000, 32000]


def test_a_decode_nobody_needs_is_told_to_stop():
    asked = []

    def recognize(audio, *rest, outdated=None):
        asked.append(outdated)
        return NS(text="open notepad", status="ready")
    final = EarlyFinal(recognize, lambda rest: len(rest) > 0)
    final.start(1, QUIET).join()
    assert not asked[0]()
    final.start(1, QUIET).join()
    assert asked[0]() and not asked[1](), "a newer decode replaces the older one"
    assert final.take(1, np.concatenate([QUIET, QUIET])) is None and asked[1](), "more was said, so it is out of date"
    final.start(1, QUIET).join()
    final.cancel()
    assert asked[2]()


def test_a_decode_that_gave_up_leaves_no_words():
    from window import GaveUp

    def recognize(*_, **__):
        raise GaveUp
    final, told = EarlyFinal(recognize, lambda rest: False), []
    final.start(1, QUIET, then=told.append).join()
    assert told == [None] and final.take(1, QUIET) is None


def test_quiet_rooms_are_quiet_and_a_soft_word_is_not():
    rng = np.random.default_rng(3)
    assert not has_speech(np.zeros(0, np.float32)) and not has_speech(rng.normal(0, .0001, 16000).astype(np.float32))
    t = np.arange(6400) / 16000
    # A soft voiced sound: harmonics of 140 Hz at about -45 dB, far below normal speech.
    voice = sum(np.sin(2 * np.pi * 140 * k * t) / k for k in range(1, 12)).astype(np.float32)
    assert has_speech(voice / np.abs(voice).max() * .015)
