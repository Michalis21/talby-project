"""Intent-aware endpointing: complete commands end after a short pause, unfinished ones wait longer."""
import threading

import pytest

from endpointing import FAST, QUICK, SLOW, classify, pause_for
from preview import LivePreview


@pytest.mark.parametrize("text", [
    "Open Spotify.", "Hey Talby, open Discord", "open github.com", "Set a timer for 5 minutes.", "set a timer for half an hour",
    "a 10 minute timer", "Volume up", "set volume to 40%", "next song", "pause the music", "take a screenshot", "lock my computer",
    "What's the weather today?", "what time is it", "cancel the timer", "minimize chrome", "Άνοιξε το Spotify", "βάλε χρονόμετρο 5 λεπτά",
    "επόμενο τραγούδι", "remind me in 10 minutes to call Anna",
])
def test_complete_commands(text):
    assert classify(text) == "complete"


@pytest.mark.parametrize("text", [
    "open Spotify and", "set a timer for", "Open the", "remind me to call my", "um", "play something by,", "Άνοιξε το Spotify και",
    "send an email to", "so", "I think…", "open", "remind me", "create a folder called", "email Nikos about", "open the file named",
])
def test_unfinished_words_wait_longer(text):
    assert classify(text) == "continues"


@pytest.mark.parametrize("text", [
    "", "Write an email to Anna about tomorrow's meeting", "open the door said the man who was standing there by the window",
    "what do you think about the new design", "set a timer",
])
def test_everything_else_keeps_the_normal_pause(text):
    assert classify(text) == "open"


def test_a_complete_command_shortens_the_pause_only_when_the_words_are_fresh():
    assert pause_for(1.4, "open spotify", covered_until=2.0, voice_until=2.1) == FAST
    # The words stop well before the last voiced audio: the speaker may have said more.
    assert pause_for(1.4, "open spotify", covered_until=1.0, voice_until=2.1) == 1.4
    assert pause_for(1.4, "open spotify", covered_until=None, voice_until=2.1) == 1.4


def test_unfinished_words_lengthen_the_pause_even_when_stale():
    assert pause_for(1.4, "open spotify and", covered_until=0.5, voice_until=2.0) == SLOW


def test_explicit_pauses_such_as_dictation_are_never_changed():
    assert pause_for(2.5, "open spotify", 2.0, 2.0, adaptive=False) == 2.5
    assert pause_for(2.5, "open spotify and", 2.0, 2.0, adaptive=False) == 2.5


def test_fast_never_lengthens_a_shorter_configured_pause():
    assert pause_for(0.5, "open spotify", 2.0, 2.0) == 0.5


class FakeEngine:
    def __init__(self, text):
        self.text = text

    def transcribe(self, audio, **options):
        class Segment:
            text = self.text
        return [Segment()], None


def run(preview, text, published, covered, generation=1):
    preview.start(lambda: FakeEngine(text), [0.0] * 16000, threading.Lock(), generation,
                  lambda t, g, **k: published.append(t), covered=covered).join()


def test_pause_probe_runs_only_at_a_pause_in_a_short_command_and_is_published():
    preview = LivePreview(False, clock=lambda: 0.0)
    assert not preview.due(2.0, 1)                                 # previews off: no regular decode
    assert not preview.due(2.0, 1, force=True)                     # a pause alone is not enough
    assert preview.due(2.0, 1, force=True, probe=True)             # a pause probe is allowed
    assert not preview.due(7.0, 1, force=True, probe=True)         # but not for long speech
    published = []
    run(preview, "open spotify", published, covered=2.0)
    assert preview.heard == ("open spotify", 2.0) and published == ["open spotify"]


def test_same_words_over_more_audio_update_coverage_and_are_published_once_more_as_settled():
    preview = LivePreview(True, clock=lambda: 0.0)
    preview.reset(1)
    published = []
    run(preview, "open spotify", published, covered=1.5)
    run(preview, "open spotify", published, covered=2.2)
    run(preview, "open spotify", published, covered=2.4)
    assert published == ["open spotify", "open spotify"] and preview.heard == ("open spotify", 2.4)
    preview.reset(2)
    assert preview.heard == ("", None)


def test_endpoint_benchmark_has_no_cutoffs_and_ends_most_finished_commands_fast():
    import benchmark_endpointing
    from pathlib import Path
    result = benchmark_endpointing.run(Path(__file__).parent / "fixtures" / "endpoint-phrases.json")
    assert result["cutoffs"] == []
    assert result["fast"] >= result["done"] - 2


def test_the_app_can_end_the_wait_only_for_fresh_words_that_promise_nothing_more():
    assert pause_for(1.4, "search youtube and open the news", 2.0, 2.0, enough=.9) == .9
    assert pause_for(1.4, "search youtube and open the news", 1.0, 2.0, enough=.9) == 1.4, "more was said since"
    assert pause_for(1.4, "search youtube and", 2.0, 2.0, enough=.9) > 1.4
    assert pause_for(1.4, "do the thing", 2.0, 2.0, enough=.1) == QUICK
    # What the app understood counts for more than the short list here.
    assert pause_for(1.4, "mute the sound", 2.0, 2.0, enough=QUICK) == QUICK and pause_for(1.4, "mute the sound", 2.0, 2.0) == FAST
    assert pause_for(3, "do the thing", 2.0, 2.0, adaptive=False, enough=.6) == 3


def test_finished_commands_ending_on_a_small_word_do_not_wait_for_more():
    from endpointing import classify
    for said in ("Turn the Wi-Fi on.", "Turn Bluetooth on", "Turn on dark mode", "Zoom in", "Undo that", "Scroll down", "Go back", "Close this tab"):
        assert classify(said) == "complete", said
    for said in ("turn the wifi", "turn on", "turn on the", "zoom in on", "scroll down and", "undo that and", "scroll down,", "go back to", "is the wifi"):
        assert classify(said) != "complete", said
