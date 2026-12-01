import math

import pytest

from activation import has_wake_name, has_wake_phrase, strip_wake_phrase, wake_boundary_complete, wake_word_end
from conftest import Segment, words


@pytest.mark.parametrize("text", [
    "Hey Talby", "hey talby, open chrome", "HI TALBY!", "Hey, Talby.", "hey talbi what time is it",
    "hey talbee", "hey tallby", "hey tall bee", "hey tal bee", "hey tell bee", "hey tolby",
    "so I said hey talby open notepad", "γεια τάλμπι", "Γειά ταλμπι άνοιξε το chrome", "χέι τάλμπυ",
])
def test_wake_phrase_accepts_supported_variants(text):
    assert has_wake_phrase(text)


@pytest.mark.parametrize("text", [
    "", "Talby", "talby open chrome", "hey", "hey there talby", "they talby",
    "hey talbot", "hey talbyx", "heytalby", "hey ta lby", "okay talby",
])
def test_wake_phrase_rejects_lookalikes(text):
    assert not has_wake_phrase(text)


def test_name_alone_is_retry_eligible_but_never_a_wake():
    assert has_wake_name("Talby, open chrome")
    assert not has_wake_phrase("Talby, open chrome")
    assert not has_wake_name("Talbot")


class TestStripWakePhrase:
    def test_strips_leading_activation(self):
        assert strip_wake_phrase("  Hey Talby, open Chrome") == "open Chrome"

    def test_manual_dictation_keeps_text_when_wake_is_not_leading(self):
        text = "please hey talby open chrome"
        assert strip_wake_phrase(text) == text

    def test_wake_capture_trims_preroll_through_first_wake_only(self):
        text = "uh hey talby tell hey talby a joke"
        assert strip_wake_phrase(text, allow_context=True) == "tell hey talby a joke"

    def test_wake_capture_strips_name_only_prefix(self):
        assert strip_wake_phrase("Talby, open Chrome", allow_context=True) == "open Chrome"
        assert strip_wake_phrase("τάλμπι άνοιξε", allow_context=True) == "άνοιξε"

    def test_wake_capture_keeps_unrelated_text(self):
        assert strip_wake_phrase(" open Chrome ", allow_context=True) == "open Chrome"

    def test_name_only_prefix_needs_a_word_boundary(self):
        assert strip_wake_phrase("Talbyland is fun", allow_context=True) == "Talbyland is fun"

    # Regression: the name-only fallback once missed several WAKE_NAME_PATTERN spellings.
    @pytest.mark.parametrize("name", ["Talbee", "Tallby", "Tal bee", "Tolby"])
    def test_wake_capture_strips_every_accepted_name_spelling(self, name):
        assert strip_wake_phrase(f"{name}, open Chrome", allow_context=True) == "open Chrome"


class TestWakeWordEnd:
    def test_returns_end_of_wake_name(self):
        segment = Segment(words=words(("Hey", 0.10, 0.30), ("Talby,", 0.35, 0.80), ("open", 1.20, 1.40), ("Chrome", 1.45, 1.90)))
        assert wake_word_end([segment], duration=2.0) == pytest.approx(0.80)

    def test_two_word_name_ends_on_second_word(self):
        segment = Segment(words=words(("hey", 0.0, 0.2), ("tall", 0.25, 0.45), ("bee", 0.5, 0.7), ("stop", 1.0, 1.2)))
        assert wake_word_end([segment], duration=1.5) == pytest.approx(0.7)

    def test_wake_split_across_segments(self):
        segments = [Segment(words=words(("Hey", 0.0, 0.2))), Segment(words=words(("Talby", 0.3, 0.6), ("go", 0.9, 1.0)))]
        assert wake_word_end(segments, duration=1.2) == pytest.approx(0.6)

    def test_end_slightly_past_buffer_is_clamped(self):
        segment = Segment(words=words(("Hey", 0.0, 0.2), ("Talby", 0.3, 1.05)))
        assert wake_word_end([segment], duration=1.0) == 1.0

    def test_no_wake_phrase_returns_none(self):
        assert wake_word_end([Segment(words=words(("Talby", 0.0, 0.4), ("open", 0.5, 0.7)))], 1.0) is None

    @pytest.mark.parametrize("start,end", [(math.nan, 0.5), (0.2, math.inf), (0.6, 0.5), (-0.1, 0.5), (0.2, 1.2), ("0.2", 0.5)])
    def test_invalid_alignment_never_guesses_a_boundary(self, start, end):
        segment = Segment(words=words(("Hey", 0.0, 0.2), ("Talby", start, end)))
        assert wake_word_end([segment], duration=1.0) is None

    @pytest.mark.parametrize("bad", [dict(avg_logprob=-1.2), dict(no_speech_prob=0.8)])
    def test_low_confidence_segments_are_ignored(self, bad):
        segment = Segment(words=words(("Hey", 0.0, 0.2), ("Talby", 0.3, 0.6)), **bad)
        assert wake_word_end([segment], duration=1.0) is None

    def test_missing_word_list_is_tolerated(self):
        assert wake_word_end([Segment(words=None)], 1.0) is None


@pytest.mark.parametrize("ending,duration,expected", [
    (1.0, 1.16, True), (1.0, 2.0, True), (0.0, 0.16, True),
    (1.0, 1.15, False), (1.0, 1.0, False), (1.2, 1.0, False), (-0.1, 1.0, False),
    (math.nan, 1.0, False), (0.5, math.inf, False), (None, 1.0, False),
])
def test_wake_boundary_needs_two_frames_after_the_name(ending, duration, expected):
    assert wake_boundary_complete(ending, duration) is expected
