from types import SimpleNamespace

import numpy as np

from conftest import Segment
from transcription import hint_text, echoes_hints, recognize_pcm, MAX_HINT_CHARS


class Engine:
    def __init__(self, text):
        self.text, self.calls = text, []

    def detect_language(self, audio, **options):
        return "en", 0.99, [("en", 0.99)]

    def transcribe(self, audio, **options):
        self.calls.append(options)
        return [Segment(text=self.text)], SimpleNamespace(language="en", all_language_probs=[("en", 0.99)])


AUDIO = np.zeros(16000, dtype=np.float32)


def test_hint_text_keeps_the_persons_spellings_bounded_and_clean():
    assert hint_text(["Talby", " Kostas  Papadopoulos ", "Acme, Inc", "<b>", "", None, 5, "Talby"]) == "Talby, Kostas Papadopoulos, Acme Inc"
    assert hint_text([]) is None and hint_text(None) is None
    assert hint_text(["x" * 61]) is None
    long = hint_text(["word%03d" % n for n in range(200)])
    assert len(long) <= MAX_HINT_CHARS and long.startswith("word000, word001")


def test_hints_reach_the_primary_decode_only_when_the_person_has_words():
    plain = Engine("Call Kostas.")
    recognize_pcm(plain, AUDIO, language="en")
    assert "hotwords" not in plain.calls[0]
    hinted = Engine("Call Kostas.")
    result = recognize_pcm(hinted, AUDIO, language="en", hotwords="Kostas, Acme")
    assert hinted.calls[0]["hotwords"] == "Kostas, Acme"
    assert result.text == "Call Kostas." and result.status == "ready"


def test_a_transcript_that_only_repeats_the_hint_list_goes_to_review():
    echo = recognize_pcm(Engine("Kostas, Acme."), AUDIO, language="en", hotwords="Kostas, Acme")
    assert echo.status == "unclear" and echo.review_reason == "repetition"
    assert echoes_hints("kostas acme", "Kostas, Acme")
    # One hint word in real speech is the point of hints, not an echo.
    assert not echoes_hints("Kostas", "Kostas")
    assert not echoes_hints("Send it to Kostas today", "Kostas, Acme")
