import math

import pytest

from activation import CommandEndpoint, WakeProbe
from conftest import FakeGate


def endpoint(results=(), **options):
    return CommandEndpoint(confirmed_at=0.0, gate=FakeGate(results), **options)


class TestCommandEndpoint:
    @pytest.mark.parametrize("value", [1599, 8001, 1600.0, "1600", None])
    def test_rejects_invalid_speech_minimum(self, value):
        with pytest.raises(ValueError):
            endpoint(minimum_voiced=value)

    def test_gate_is_asked_in_capturing_mode(self):
        item = endpoint([(320, 0.1)])
        item.feed(b"\0" * 640, 0.1)
        assert item.gate.calls == [True]

    def test_ends_after_quiet_interval_following_speech(self):
        item = endpoint([(1600, 0.1)])
        item.feed(b"", 0.5)
        assert item.has_speech
        assert not item.finished(1.9)        # 1.4 s quiet exactly: not yet
        assert item.finished(1.91)

    def test_continued_speech_extends_the_endpoint(self):
        item = endpoint([(1600, 0.1), (0, 0.0), (320, 0.1)])
        item.feed(b"", 0.5)
        item.feed(b"", 1.0)
        item.feed(b"", 1.8)
        assert not item.finished(3.0)
        assert item.finished(3.3)

    def test_silence_waits_full_window_then_ends(self):
        item = endpoint()
        assert not item.finished(10.0)
        assert item.finished(10.01)

    def test_short_noise_burst_near_deadline_gets_quiet_interval(self):
        item = endpoint([(320, 0.2)])
        item.feed(b"", 9.5)
        assert not item.has_speech
        assert not item.finished(10.5)
        assert item.finished(10.95)

    def test_speech_beginning_at_deadline_is_not_cut(self):
        item = endpoint([(1000, 0.2), (1000, 0.2)])
        item.feed(b"", 9.9)
        item.feed(b"", 10.2)
        assert item.has_speech
        assert not item.finished(11.0)

    def test_custom_endpoint_and_minimum(self):
        item = endpoint([(4000, 0.1), (4000, 0.1)], endpoint_seconds=0.5, minimum_voiced=8000)
        item.feed(b"", 0.1)
        assert not item.has_speech
        item.feed(b"", 0.2)
        assert item.has_speech and item.finished(0.71)


class TestWakeProbe:
    def test_needs_half_a_second_of_voice(self):
        assert not WakeProbe().due(1.0, 7999, 0.5, 1)

    def test_settled_speech_is_checked_once(self):
        probe = WakeProbe()
        assert probe.due(1.3, 8000, 1.0, 10)
        assert not probe.due(2.0, 8000, 1.0, 10)

    def test_new_speech_after_settled_check_waits_point_six_seconds(self):
        probe = WakeProbe()
        assert probe.due(1.3, 8000, 1.0, 10)
        assert not probe.due(1.8, 9000, 1.5, 11)
        assert probe.due(1.95, 9000, 1.5, 11)

    def test_ongoing_speech_uses_periodic_interval(self):
        probe = WakeProbe(interval=3)
        assert probe.due(1.0, 8000, 0.9, 1)
        assert not probe.due(2.0, 9000, 1.9, 2)
        assert probe.due(4.0, 9000, 3.9, 3)

    @pytest.mark.parametrize("now,voice_at", [(5.0, 1.0), (1.0, 2.0)])
    def test_stale_or_future_voice_is_ignored(self, now, voice_at):
        assert not WakeProbe().due(now, 8000, voice_at, 1)

    def test_clock_going_backwards_is_ignored(self):
        probe = WakeProbe()
        probe.mark(10.0, 0)
        assert not probe.due(5.0, 8000, 4.7, 1)

    def test_retry_context_is_bounded_to_two(self):
        probe = WakeProbe()
        assert probe.due(1.3, 8000, 1.0, 10)
        assert probe.retry_context()
        assert probe.due(2.0, 8000, 1.0, 10)   # same audio may be re-checked
        assert probe.retry_context()
        assert not probe.retry_context()
        probe.clear_foreground()
        assert probe.retry_context()

    def test_foreground_tail_is_not_postponed_by_background_speech(self):
        probe = WakeProbe()
        for step in range(25):  # 25 x 320 = 8000 foreground samples
            probe.observe_foreground(1.0 + step * 0.02, 320, 0.1, 0.05, step)
        # Ordinary VAD still reports a TV as "voice now", which alone would wait.
        assert probe.due(1.78, 20000, 1.78, 100)

    def test_quiet_blocks_do_not_count_as_foreground(self):
        probe = WakeProbe()
        probe.observe_foreground(1.0, 8000, 0.01, 0.05, 1)
        assert probe.foreground_samples == 0

    def test_foreground_resets_after_three_seconds(self):
        probe = WakeProbe()
        probe.observe_foreground(1.0, 6000, 0.1, 0.05, 1)
        probe.observe_foreground(4.5, 2000, 0.1, 0.05, 2)
        assert probe.foreground_samples == 2000

    @pytest.mark.parametrize("args", [(math.nan, 320, 0.1, 0.05, 2), (2.0, 320, math.inf, 0.05, 2), (0.5, 320, 0.1, 0.05, 2)])
    def test_invalid_or_backwards_observation_clears_foreground(self, args):
        probe = WakeProbe()
        probe.observe_foreground(1.0, 8000, 0.1, 0.05, 1)
        probe.observe_foreground(*args)
        assert probe.foreground_samples == 0 and probe.foreground_position == -1


def test_open_number_and_correction_markers_keep_listening():
    # "set a timer for twenty..." and "open Spotify, no..." are mid-thought: wait the longer pause (CAT-A318).
    import endpointing as e
    for text in ("set a timer for twenty", "set a timer for twenty actually", "open spotify no", "remind me in 5", "όχι"):
        assert e.classify(text) == "continues", text
    for text in ("set volume to 50", "set a timer for 5 minutes", "open spotify"):
        assert e.classify(text) != "continues", text
