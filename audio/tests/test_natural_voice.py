import base64
import hashlib
import io
import json
import tarfile
from pathlib import Path

import numpy as np
import pytest

import install_voice
import natural_voice as nv


@pytest.mark.parametrize("text", [
    "Timer set. It ends at ten.", "Done.", "Yes. It is. I checked twice, and the file is where you left it.",
    "The meeting with the design team moved to Thursday at three in the afternoon because of the holiday, so I also moved your reminder and told nobody else about it yet, as you asked.",
    "word " * 200, "Version 2.5 costs 3.99 today.\nNew line here", "x" * 500])
def test_no_word_is_lost_and_the_first_piece_is_short(text):
    parts = nv.pieces(text)
    assert "".join("".join(parts).split()) == "".join(text.split())
    assert all(len(p) <= nv.PIECE + 1 for p in parts)


def test_sentences_stay_whole_and_decimals_are_not_sentence_ends():
    assert nv.pieces("Timer set. It ends at ten.")[0] == "Timer set."
    assert nv.pieces("Version 2.5 is out.") == ["Version 2.5 is out."]
    assert nv.pieces("I opened your notes from yesterday afternoon, the ones about the garden, and the calendar.")[0].endswith(",")
    assert nv.pieces("   ") == []


def test_text_is_cleaned_like_the_model_expects():
    assert nv.clean("“Hi” — it’s me") == '"Hi" - it\'s me.'
    assert nv.clean("a@b") == "a at b."


def test_silence_before_the_first_word_is_removed_and_speech_is_not():
    rate = 1000
    sound = np.concatenate([np.zeros(460), np.full(300, .3), np.zeros(400)]).astype(np.float32)
    cut = nv.trim(sound, rate)
    assert 300 <= len(cut) <= 300 + 12 + 61 and cut.max() == pytest.approx(.3)
    assert nv.trim(np.zeros(50, np.float32), rate).size == 0


def test_loudness_is_even_and_never_clips():
    quiet = np.sin(np.arange(4000) / 9).astype(np.float32) * .05
    assert np.sqrt(np.mean(nv.level(quiet) ** 2)) == pytest.approx(nv.LEVEL, rel=.15)
    spike = quiet.copy()
    spike[100] = .8
    assert np.abs(nv.level(spike)).max() <= nv.CEILING + 1e-6


class Stub:
    rate, voices = 1000, 10

    def __init__(self, silent=()):
        self.said, self.silent = [], silent

    def say(self, text, voice, speed, seed, unwanted=None):
        self.said.append(text)
        return np.full(300, .2 if seed not in self.silent else 0, np.float32)


def test_a_cancelled_reply_stops_between_pieces():
    sent, voice = [], Stub()
    speaker = nv.Speaker(voice, lambda p: (sent.append(p), speaker.cancel(5) if p.get("index") == 0 else None))
    speaker.answer({"id": 5, "text": "One is here. Two is over there by the door. Three is gone for good now."})
    assert len(voice.said) == 1 and sent[-1] == {"id": 5, "done": True, "cancelled": True}
    assert np.frombuffer(base64.b64decode(sent[0]["pcm"]), "<i2").size == 300
    with pytest.raises(ValueError):
        speaker.answer({"id": 6, "text": "Hi.", "voice": 10})


def test_a_silent_word_is_made_again_and_never_played():
    voice = Stub(silent=nv.SEEDS[:1])
    assert nv.spoken(voice, "Done.", 1, 1).size and len(voice.said) == 2
    with pytest.raises(ValueError):
        nv.spoken(Stub(silent=nv.SEEDS), "Done.", 1, 1)
    assert nv.spoken(Stub(silent=nv.SEEDS), "...", 1, 1).size == 0


def package(tmp_path, blobs, extra=None, url="https://github.com/x/releases/download/v/r1.tar.bz2"):
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w:bz2") as tar:
        for name, data in {**(extra or {}), **{f"pack/{n}": b for n, b in blobs.items()}}.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    data = raw.getvalue()
    identity = lambda b: {"bytes": len(b), "sha256": hashlib.sha256(b).hexdigest()}
    manifest = tmp_path / "m.json"
    manifest.write_text(json.dumps({"schema": 1, "model": "t", "revision": "r1", "archive": {"url": url, "folder": "pack", **identity(data)},
                                    "files": [{"file": n, **identity(b)} for n, b in blobs.items()]}))
    return data, manifest, hashlib.sha256(manifest.read_bytes()).hexdigest()


def test_only_listed_files_are_unpacked_and_the_archive_is_removed(tmp_path):
    data, manifest, pin = package(tmp_path, {"a.bin": b"a" * 5000}, {"../evil.txt": b"no", "pack/other.md": b"no"})
    calls = []
    opener = lambda request: calls.append(1) or io.BytesIO(data)
    out = tmp_path / "voice"
    assert install_voice.install(out, manifest, pin, opener)["downloaded"] == ["a.bin"]
    assert [p.name for p in out.iterdir()] == ["a.bin"] and not (tmp_path / "evil.txt").exists()
    assert install_voice.install(out, manifest, pin, opener)["downloaded"] == [] and len(calls) == 1
    (out / "a.bin").write_bytes(b"b" * 5000)
    assert install_voice.install(out, manifest, pin, opener)["downloaded"] == ["a.bin"]


def test_a_tampered_or_foreign_download_is_refused(tmp_path):
    data, manifest, pin = package(tmp_path, {"a.bin": b"a" * 5000})
    with pytest.raises(ValueError):
        install_voice.install(tmp_path / "v", manifest, pin, lambda r: io.BytesIO(b"z" * len(data)))
    with pytest.raises(ValueError):
        install_voice.install(tmp_path / "v", manifest, "0" * 64, lambda r: io.BytesIO(data))
    data, manifest, pin = package(tmp_path, {"a.bin": b"a"}, url="https://evil.example/r1.tar.bz2")
    with pytest.raises(ValueError):
        install_voice.install(tmp_path / "v", manifest, pin, lambda r: io.BytesIO(data))


def test_the_shipped_manifest_is_the_pinned_one():
    archive, files = install_voice.checked(install_voice.trusted_manifest(install_voice.MANIFEST, install_voice.MANIFEST_SHA256))
    assert {f["file"] for f in files} == set(nv.FILES) and archive["bytes"] == 128774318


def test_sound_nobody_needs_any_more_stops_in_the_middle_of_a_piece():
    sent, steps = [], []

    class Slow(Stub):
        def say(self, text, voice, speed, seed, unwanted=None):
            for step in range(5):
                if unwanted():
                    return np.zeros(0, np.float32)
                steps.append(step)
                if step == 1:
                    speaker.cancel(7)
            return np.full(300, .2, np.float32)

    speaker = nv.Speaker(Slow(), sent.append)
    speaker.answer({"id": 7, "text": "It's 30."})
    assert steps == [0, 1], "it neither finishes the word nor tries another take"
    assert sent == [{"id": 7, "done": True, "cancelled": True}]


def test_the_chosen_take_of_a_common_word_is_tried_first(monkeypatch):
    class Fake:
        rate = 1000
        seeds = []

        def say(self, text, who, speed, seed, unwanted=None):
            self.seeds.append(seed)
            return np.zeros(900, np.float32) if seed == 9 else np.full(900, .3, np.float32)

    monkeypatch.setattr(nv, "TAKES", {2: {"that's done.": 5, "okay.": 9}})
    voice = Fake()
    nv.spoken(voice, "That\u2019s done.", 2, 1.0)
    nv.spoken(voice, "That's done.", 3, 1.0)   # Another voice has its own takes.
    nv.spoken(voice, "Okay.", 2, 1.0)          # A chosen take that fails is still made again.
    assert voice.seeds == [5, nv.SEEDS[0], 9, nv.SEEDS[0]]


def test_every_chosen_take_belongs_to_a_voice_and_is_written_as_the_model_reads_it():
    for who, takes in nv.TAKES.items():
        assert 0 <= who < 10
        for text, seed in takes.items():
            assert text == nv.clean(text).lower() and isinstance(seed, int)
