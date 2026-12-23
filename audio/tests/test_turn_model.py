"""The end-of-turn model: when its answer counts, and that listening survives without it."""
import threading

import numpy as np

from endpointing import FAST, PATIENT, pause_for
from turn_model import MODEL, MODEL_SHA256, TurnModel, TurnWatch


class Session:
    def __init__(self, value=0.9, fail=False):
        self.value, self.fail, self.shapes = value, fail, []

    def get_inputs(self):
        return [type("Input", (), {"name": "input_features"})()]

    def run(self, _outputs, feed):
        if self.fail:
            raise RuntimeError("broken")
        self.shapes.append(feed["input_features"].shape)
        return [np.array([[self.value]], dtype=np.float32)]


def speech(seconds):
    return (np.random.default_rng(1).integers(-2000, 2000, int(seconds * 16000), dtype=np.int16)).tobytes()


def test_the_model_gets_the_last_eight_seconds_as_the_picture_it_expects():
    session = Session(0.75)
    model = TurnModel(session=session)
    assert abs(model.finished(speech(0.5)) - 0.75) < 1e-6
    assert abs(model.finished(speech(20)) - 0.75) < 1e-6
    assert session.shapes == [(1, 80, 800), (1, 80, 800)]


def test_too_little_sound_and_failures_say_nothing():
    assert TurnModel(session=Session()).finished(b"\0" * 100) is None
    model = TurnModel(session=Session(fail=True))
    assert model.finished(speech(1)) is None and model.broken


def test_a_missing_or_changed_file_turns_it_off(tmp_path):
    assert not TurnModel(path=str(tmp_path / "none.onnx")).load()
    wrong = tmp_path / "wrong.onnx"
    wrong.write_bytes(b"not the model")
    model = TurnModel(path=str(wrong))
    assert not model.load() and model.broken
    assert model.finished(speech(1)) is None


def test_the_shipped_file_is_the_pinned_one_and_runs():
    model = TurnModel(MODEL)
    assert model.load(), "the model in audio/turn matches MODEL_SHA256 and opens"
    assert len(MODEL_SHA256) == 64
    assert 0.0 <= model.finished(speech(2)) <= 1.0


def test_one_question_per_quiet_moment_and_the_answer_belongs_to_it():
    session = Session(0.95)
    watch = TurnWatch(TurnModel(session=session))
    chunks = [speech(0.08) for _ in range(10)]
    watch.ask((1, 100), chunks)
    watch.busy.join(5)
    watch.ask((1, 100), chunks)
    assert len(session.shapes) == 1
    assert abs(watch.heard((1, 100)) - 0.95) < 1e-6
    assert watch.heard((1, 200)) is None, "more was said since"
    assert watch.heard((2, 100)) is None, "another request"


def test_a_slow_answer_never_blocks_the_audio_loop():
    hold = threading.Event()

    class Slow(Session):
        def run(self, outputs, feed):
            hold.wait(5)
            return super().run(outputs, feed)

    watch = TurnWatch(TurnModel(session=Slow()))
    watch.ask((1, 1), [speech(1)])
    watch.ask((1, 2), [speech(1)])
    assert watch.asked == (1, 1) and watch.heard((1, 1)) is None
    hold.set()
    watch.busy.join(5)


def test_trailing_off_waits_longer_but_not_over_a_complete_command():
    assert pause_for(1.4, "and then maybe", 2.0, 2.0, done=0.02) >= PATIENT
    assert pause_for(1.4, "", None, 2.0, done=0.02) == PATIENT
    assert pause_for(1.4, "open spotify", 2.0, 2.0, done=0.02) == FAST


def test_sounding_finished_shortens_only_with_fresh_words():
    assert pause_for(1.4, "tell me about the roman empire", 2.0, 2.0, done=0.97) == FAST
    assert pause_for(1.4, "tell me about the roman empire", 1.0, 2.0, done=0.97) == 1.4
    assert pause_for(1.4, "", 2.0, 2.0, done=0.97) == 1.4
    assert pause_for(1.4, "set a timer for", 2.0, 2.0, done=0.99) > 1.4
    assert pause_for(2.5, "tell me a story", 2.0, 2.0, adaptive=False, done=0.99) == 2.5


def test_words_the_app_understood_as_whole_are_not_held_back():
    words = "search youtube and open the news"
    assert pause_for(1.4, words, 2.0, 2.0, enough=0.9, done=0.01) == 0.9
    assert pause_for(1.4, words, 2.0, 2.0, done=0.1) == 1.4, "only a very clear answer slows it"
