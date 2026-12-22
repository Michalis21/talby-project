import pytest

from conftest import Segment
from transcription import finalize_transcript, word_error_rate


def test_clean_command_is_ready_and_wake_is_stripped():
    result = finalize_transcript([Segment("Hey Talby,"), Segment(" open Chrome. ")], language="en", wake_capture=True)
    assert (result.status, result.text, result.language) == ("ready", "open Chrome.", "en")
    assert result.original_text == "Hey Talby, open Chrome."
    assert result.segment_count == 2 and result.uncertain_segments == 0 and result.review_reason is None


def test_greek_command_is_ready():
    result = finalize_transcript([Segment("Γεια τάλμπι, άνοιξε το Spotify")], language="el", wake_capture=True)
    assert result.status == "ready" and result.text == "άνοιξε το Spotify"


def test_manual_dictation_keeps_preroll_that_mentions_the_name():
    result = finalize_transcript([Segment("I told hey talby to wait")], wake_capture=False)
    assert result.text == "I told hey talby to wait"


def test_wake_only_utterance_is_empty():
    assert finalize_transcript([Segment("Hey Talby.")], wake_capture=True).status == "empty"
    assert finalize_transcript([]).status == "empty"


def test_non_text_segments_are_ignored():
    result = finalize_transcript([Segment(None), Segment("open notepad")])
    assert result.text == "open notepad" and result.segment_count == 2


@pytest.mark.parametrize("quality", [
    dict(avg_logprob=-1.21),
    dict(no_speech_prob=0.81, avg_logprob=-0.6),
    dict(compression_ratio=2.81),
])
def test_low_quality_segment_marks_unclear_without_removing_text(quality):
    result = finalize_transcript([Segment("open"), Segment("calculator", **quality)])
    assert result.status == "unclear" and result.uncertain_segments == 1
    assert result.text == "open calculator"


def test_confident_speech_with_high_no_speech_prob_is_still_ready():
    assert finalize_transcript([Segment("open excel", no_speech_prob=0.9, avg_logprob=-0.4)]).status == "ready"


def test_repetition_is_flagged():
    result = finalize_transcript([Segment("okay " * 8)])
    assert result.status == "unclear" and result.review_reason == "repetition"


def test_short_repetition_is_not_flagged():
    assert finalize_transcript([Segment("no no no no")]).status == "ready"


def test_long_transcript_is_capped_and_unclear():
    result = finalize_transcript([Segment("word" + "a" * 8100)])
    assert result.status == "unclear" and len(result.text) == 8000 and len(result.original_text) == 8000


def test_packet_has_stable_keys():
    packet = finalize_transcript([Segment("open chrome")], language="en").packet()
    assert set(packet) == {"status", "text", "language", "segment_count", "uncertain_segments", "original_text",
                           "review_reason", "alternative", "language_source", "audio_region"}


@pytest.mark.parametrize("reference,hypothesis,expected", [
    ("open chrome", "open chrome", 0.0), ("open chrome", "Open, Chrome!", 0.0),
    ("open chrome", "open", 0.5), ("open chrome", "close chrome now", 1.0), ("", "", 0.0), ("", "x", None),
])
def test_word_error_rate(reference, hypothesis, expected):
    assert word_error_rate(reference, hypothesis) == expected


def test_repetition_needs_sixty_percent_of_tokens():
    assert finalize_transcript([Segment("thank you " * 5)]).status == "ready"   # 50% each


@pytest.mark.parametrize("text", ["Thanks for watching!", "Thank you for watching.", "Please subscribe",
                                  "Subtitles by the Amara.org community", "Ευχαριστώ που παρακολουθήσατε."])
def test_known_whisper_credits_are_treated_as_silence(text):
    result = finalize_transcript([Segment(text)], language="en")
    assert (result.status, result.text, result.review_reason) == ("empty", "", "hallucination")
    assert result.original_text == text


def test_weak_closing_is_silence_only_when_decoder_doubted_it():
    doubted = finalize_transcript([Segment("Thank you.", avg_logprob=-0.9)], language="en")
    assert (doubted.status, doubted.review_reason) == ("empty", "hallucination")
    noisy = finalize_transcript([Segment("you", no_speech_prob=0.7)], language="en")
    assert noisy.status == "empty"
    confident = finalize_transcript([Segment("Thank you.")], language="en")
    assert (confident.status, confident.text) == ("ready", "Thank you.")


def test_real_sentences_that_mention_watching_are_kept():
    result = finalize_transcript([Segment("Thanks for watching the kids last night, I owe you one")], language="en")
    assert result.status == "ready" and result.review_reason is None


@pytest.mark.parametrize("text", ["[Music]", "(upbeat music)", "[BLANK_AUDIO]", "♪ ♪", "...", "*sigh*"])
def test_sound_tags_and_symbols_alone_are_silence(text):
    result = finalize_transcript([Segment(text)], language="en")
    assert (result.status, result.text, result.review_reason) == ("empty", "", "hallucination")


def test_bracketed_words_inside_a_real_command_are_kept():
    result = finalize_transcript([Segment("open (the) notes app")], language="en")
    assert result.status == "ready" and result.text == "open (the) notes app"


def test_capitals_only_is_not_shouting():
    assert finalize_transcript([Segment("SPEAK FASTER")]).text == "Speak faster"
    for kept in ("Open YouTube", "NASA", "UN HQ"):
        assert finalize_transcript([Segment(kept)]).text == kept
