import tune


class Clock:
    """Each round takes the next of these times."""
    def __init__(self, rounds):
        self.now, self.rounds, self.begun = 0.0, list(rounds), False

    def __call__(self):
        if self.begun:
            self.now += self.rounds.pop(0)
        self.begun = not self.begun
        return self.now


class Tokens:
    ids = {"<|startoftranscript|>": 1, "<|notimestamps|>": 2, "<|endoftext|>": 3}

    def token_to_id(self, text):
        return self.ids[text]


class Model:
    def __init__(self):
        self.hf_tokenizer, self.model, self.rounds, self.frames = Tokens(), self, [], None

    def feature_extractor(self, sound):
        import numpy as np
        return np.zeros((80, 3000), np.float32)

    def encode(self, features):
        self.frames = features.shape[-1]
        return "heard"

    def generate(self, heard, prompts, **options):
        self.rounds.append((heard, prompts, options))


def test_a_busy_moment_does_not_make_a_setting_look_slow():
    model = Model()
    seconds = tune.measure(lambda threads: model, 6, clock=Clock([.5, .4, 3, .42, .9]))
    assert round(seconds, 3) == .4
    assert len(model.rounds) == tune.ROUNDS + 1  # the first one only warms up


def test_every_round_is_the_same_work():
    model = Model()
    tune.measure(lambda threads: model, 4, clock=Clock([1] * tune.ROUNDS))
    assert model.frames == tune.FRAMES
    assert {str(r) for r in model.rounds} == {str(model.rounds[0])}
    _, prompts, options = model.rounds[0]
    assert prompts == [[1, 2]] and options["max_length"] == 2 + tune.TOKENS and 3 in options["suppress_tokens"]
