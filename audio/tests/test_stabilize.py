import json
from pathlib import Path

from stabilize import Stabilizer, rewrites
import benchmark_partials


def test_words_become_stable_only_after_two_decodes_agree():
    s = Stabilizer()
    assert s.update("Open") == ("", "Open")
    assert s.update("Open Spotify") == ("Open", "Spotify")
    assert s.update("Open Spotify and") == ("Open Spotify", "and")


def test_stable_words_are_never_taken_back():
    s = Stabilizer()
    s.update("Email Nikos about")
    s.update("Email Nikos about the")
    stable, _ = s.update("Email Nico about the budget")  # a worse decode of the same start
    assert stable.startswith("Email Nikos about")


def test_last_stable_word_takes_newer_punctuation():
    s = Stabilizer()
    s.update("Open Spotify.")
    s.update("Open Spotify.")
    stable, tentative = s.update("Open Spotify and play")
    assert (stable, tentative) == ("Open Spotify", "and play")


def test_windowed_decode_aligns_to_the_stable_tail():
    s = Stabilizer()
    for text in ("we agreed to move the launch", "we agreed to move the launch to Friday"):
        s.update(text)
    stable, tentative = s.update("move the launch to Friday and review", windowed=True)
    assert stable == "we agreed to move the launch to Friday"
    assert tentative == "and review"


def test_reset_starts_a_new_capture_clean():
    s = Stabilizer()
    s.update("set a timer")
    s.update("set a timer")
    s.reset()
    assert s.update("cancel") == ("", "cancel")


def test_rewrites_counts_only_replaced_characters():
    assert rewrites("Open Spot", "Open Spotify") == 0
    assert rewrites("Open Spotify", "Open Spotty") == 3


def test_benchmark_fixture_never_rewrites_stable_words_and_cuts_flicker():
    path = Path(__file__).parent / "fixtures" / "partial-hypotheses.json"
    rows, totals = benchmark_partials.run(path)
    assert totals["solid"] == 0
    assert totals["final_match"] == totals["scenarios"]
    assert totals["stabilised"] < totals["raw"]
