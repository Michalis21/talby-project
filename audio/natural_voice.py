"""Talby's natural voice: Supertonic 3 (int8) on this PC, with the ONNX Runtime the speech worker already ships.

One short piece of text goes in, 44.1 kHz 16-bit sound comes out. Nothing is sent anywhere.
The model is an optional download (voice-natural-manifest.json); the voices installed in Windows
stay the default until it is there, and take over again whenever this fails.

As a program it reads one JSON request per line and answers with one JSON packet per piece:
  {"id":1,"text":"Timer set. It ends at ten.","voice":"Mara","rate":1}
  {"id":1,"index":0,"rate":44100,"text":"Timer set.","pcm":"<base64>"} ... {"id":1,"done":true}
  {"cancel":1} drops that request between two pieces.
"""
from platform_support import prepare_platform
prepare_platform()
import argparse
import base64
import json
import os
import queue
import re
import sys
import threading
import time
from pathlib import Path
from unicodedata import normalize

import numpy as np

from spoken_numbers import in_words

FILES = ("duration_predictor.int8.onnx", "text_encoder.int8.onnx", "vector_estimator.int8.onnx", "vocoder.int8.onnx",
         "tts.json", "unicode_indexer.bin", "voice.bin")
STEPS = 5          # Fewer is faster but audibly rougher: a public listening model rates 5 steps 4.3 of 5 and 2 steps 1.5.
SPEED = 1.05       # The model's own natural pace at Talby's "normal" speed.
FIRST_PIECE = 60   # Characters the first piece may have, so speech starts at once.
PIECE = 180        # Later pieces: long enough to sound connected, short enough to keep memory flat.
SEEDS = (7, 1, 3)  # The model starts from noise. A one-word reply now and then comes out silent; other noise fixes it.
# The clearest take of the words Talby says most, where the first one was not understood every time. Chosen by letting a
# speech model listen to ten of each, clean and with hiss (scripts/benchmark-natural-voice.py --clarity). One word alone is the hardest thing for this model to say.
TAKES = {
    2: {"okay, fine.": 1, "stopped.": 1, "undone.": 1, "opened chrome.": 1},
    3: {"cancelled.": 1, "undone.": 1},
    8: {"hi.": 3},
}
GAP = {".": .22, "!": .22, "?": .24, ":": .16, ";": .16, ",": .06}

SWAPS = str.maketrans({"\u2013": "-", "\u2011": "-", "\u2014": "-", "_": " ", "\u201c": '"', "\u201d": '"', "\u2018": "'",
                       "\u2019": "'", "\u00b4": "'", "`": "'", "[": " ", "]": " ", "|": " ", "/": " ", "#": " ",
                       "\u2192": " ", "\u2190": " ", "\\": " ", "\u2026": "..."})


def clean(text):
    """The text as the model was trained to read it. Characters it never saw are left out, not guessed."""
    text = normalize("NFKD", in_words(str(text)).translate(SWAPS)).replace("@", " at ")
    text = re.sub(r"\s+([,.!?;:])", r"\1", text)
    text = in_words(re.sub(r"\s+", " ", text).strip())  # Again: what NFKD just turned into a digit.
    if text and text[-1] not in ".!?;:,'\")":
        text += "."
    return text


def pieces(text, first=FIRST_PIECE, size=PIECE):
    """Whole sentences where they fit, clauses where they don't, and a short first piece. No word is lost or cut."""
    out = []
    for sentence in re.findall(r"\S.*?(?:[.!?]+[\"')]*(?=\s|$)|\n|$)", str(text).strip(), re.S):
        sentence = re.sub(r"\s+", " ", sentence).strip()
        while sentence:
            limit = size if out else first
            if len(sentence) <= limit:
                out.append(sentence)
                break
            head = sentence[:limit + 1]
            cuts = [m.end() for m in re.finditer(r"[,;:]\s", head) if m.end() >= 12]
            cut = cuts[-1] if cuts else 0
            if not cut:
                # No comma close by: a first piece may run to the end of a normal sentence rather than break mid-thought.
                if not out and len(sentence) <= size:
                    out.append(sentence)
                    break
                cut = sentence.rfind(" ", 0, limit + 1) + 1 or limit
            out.append(sentence[:cut].strip())
            sentence = sentence[cut:].strip()
    # A very short sentence reads better with the next one ("Yes." "It is."), except first: that is what starts at once.
    joined = []
    for piece in out:
        if len(joined) > 1 and len(joined[-1]) < 25 and len(joined[-1]) + len(piece) < size:
            joined[-1] += " " + piece
        else:
            joined.append(piece)
    return joined


def gap_after(piece):
    return GAP.get(piece.rstrip("\"')")[-1:], .04)


def threads_for(cores):
    """Half the logical processors, 2 to 4: the voice must never slow down listening or the app in front."""
    return max(2, min(4, (cores or 4) // 2)) if (cores or 4) > 4 else max(1, min(4, cores or 4))


class NaturalVoice:
    def __init__(self, folder, threads=None):
        import onnxruntime as ort
        folder = Path(folder)
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads or threads_for(os.cpu_count())
        options.inter_op_num_threads = 1
        # Idle threads sleep instead of spinning, so a silent voice costs no processor time.
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        options.log_severity_level = 3
        load = lambda name: ort.InferenceSession(str(folder / name), options, providers=["CPUExecutionProvider"])
        self.duration, self.encoder, self.vocoder = load(FILES[0]), load(FILES[1]), load(FILES[3])
        # The part that runs once per step unpacks its compressed weights once, not on every step: a third faster on a
        # short reply for about 150 MB more memory, which is given back when the voice rests.
        options.add_session_config_entry("session.disable_quant_qdq", "1")
        self.estimator = load(FILES[2])
        config = json.loads((folder / "tts.json").read_text("utf-8"))
        self.rate = int(config["ae"]["sample_rate"])
        self.factor = int(config["ttl"]["chunk_compress_factor"])
        self.chunk = int(config["ae"]["base_chunk_size"]) * self.factor
        self.channels = int(config["ttl"]["latent_dim"]) * self.factor
        self.letters = np.fromfile(folder / "unicode_indexer.bin", dtype="<i4")
        raw = (folder / "voice.bin").read_bytes()
        shape = [int(n) for n in np.frombuffer(raw, "<i8", 6)]
        style = np.frombuffer(raw, "<f4", offset=48)
        split = shape[0] * shape[1] * shape[2]
        if style.size != split + shape[3] * shape[4] * shape[5]:
            raise ValueError("The voice file is damaged.")
        self.manner, self.timing = style[:split].reshape(shape[:3]), style[split:].reshape(shape[3:])

    @property
    def voices(self):
        return len(self.manner)

    def say(self, text, voice=0, speed=1.0, steps=STEPS, seed=SEEDS[0], unwanted=lambda: False):
        """One piece as mono float32. The same words in the same voice always sound the same.

        `unwanted` is asked between steps, so sound nobody needs any more never holds up the reply that is needed now."""
        text = clean(text)
        ids = [int(self.letters[ord(c)]) for c in text if ord(c) < len(self.letters)]
        ids = [i for i in ids if i >= 0]
        if not re.search(r"\w", text) or not ids:
            return np.zeros(0, np.float32)
        mark = lambda tag: [int(self.letters[ord(c)]) for c in tag]
        ids = np.array([mark("<en>") + ids + mark("</en>")], np.int64)
        mask = np.ones((1, 1, ids.shape[1]), np.float32)
        manner, timing = self.manner[voice:voice + 1], self.timing[voice:voice + 1]
        seconds = float(self.duration.run(None, {"text_ids": ids, "style_dp": timing, "text_mask": mask})[0][0]) / (SPEED * speed)
        meaning = self.encoder.run(None, {"text_ids": ids, "style_ttl": manner, "text_mask": mask})[0]
        samples = int(seconds * self.rate)
        length = max(1, (samples + self.chunk - 1) // self.chunk)
        sound = np.random.default_rng(seed).standard_normal((1, self.channels, length), np.float32)
        whole, total = np.ones((1, 1, length), np.float32), np.array([steps], np.float32)
        for step in range(steps):
            if unwanted():
                return np.zeros(0, np.float32)
            sound = self.estimator.run(None, {"noisy_latent": sound, "text_emb": meaning, "style_ttl": manner, "latent_mask": whole,
                                              "text_mask": mask, "current_step": np.array([step], np.float32), "total_step": total})[0]
        return self.vocoder.run(None, {"latent": sound})[0].reshape(-1)[:samples]


def trim(sound, rate, floor=.004, lead=.012, tail=.06):
    """Cuts the silence the model leaves around a piece, so the first word is heard at once. Never touches the speech."""
    loud = np.flatnonzero(np.abs(sound) > floor)
    if not loud.size:
        return sound[:0]
    sound = sound[max(0, loud[0] - int(lead * rate)):loud[-1] + 1 + int(tail * rate)].copy()
    fade = min(len(sound) // 2, int(.005 * rate))
    if fade:
        ramp = np.linspace(0, 1, fade, dtype=np.float32)
        sound[:fade] *= ramp
        sound[-fade:] *= ramp[::-1]
    return sound


def spoken(voice, text, who, speed, unwanted=lambda: False):
    """One piece, trimmed and level. A silent or clipped-off result is made again, never played as if it were fine."""
    letters = len(re.findall(r"\w", text))
    chosen = TAKES.get(who, {}).get(clean(text).lower())
    for seed in SEEDS if chosen is None else (chosen, *SEEDS):
        sound = trim(voice.say(text, who, speed, seed=seed, unwanted=unwanted), voice.rate)
        if unwanted():
            return sound[:0]
        if not letters or (sound.size >= voice.rate * min(.25, .06 * letters) / speed and np.abs(sound).max() > .04):
            return level(sound)
    raise ValueError("The voice made no sound.")  # Windows says this one.


def pcm(sound):
    return (np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes()


LEVEL, CEILING = .1, .89   # Even loudness for every voice and piece, without ever clipping.


def level(sound):
    if not sound.size:
        return sound
    speaking = sound[np.abs(sound) > .01]
    loudness = float(np.sqrt(np.mean(speaking ** 2))) if speaking.size else 0
    peak = float(np.abs(sound).max())
    return sound * min(4.0, LEVEL / loudness, CEILING / peak) if loudness and peak else sound


class Speaker:
    """Answers requests one piece at a time, newest first: a new reply replaces the one before it."""

    def __init__(self, voice, send, clock=time.perf_counter):
        self.voice, self.send, self.clock = voice, send, clock
        self.cancelled, self.lock = set(), threading.Lock()

    def cancel(self, request):
        with self.lock:
            self.cancelled.add(request)

    def dropped(self, request):
        with self.lock:
            return request in self.cancelled

    def answer(self, packet):
        request = packet["id"]
        parts = pieces(packet["text"])[:200]
        speed = min(2.0, max(.5, float(packet.get("rate") or 1)))
        who = int(packet.get("voice") or 0)
        if not 0 <= who < self.voice.voices:
            raise ValueError("There is no such voice.")
        for index, part in enumerate(parts):
            if self.dropped(request):
                break
            started = self.clock()
            sound = spoken(self.voice, part, who, speed, lambda: self.dropped(request))
            if self.dropped(request):
                break
            if not sound.size:
                continue
            self.send({"id": request, "index": index, "rate": self.voice.rate, "text": part, "gap": round(gap_after(part) / speed, 3),
                       "ms": round((self.clock() - started) * 1000), "pcm": base64.b64encode(pcm(sound)).decode("ascii")})
        with self.lock:
            dropped = request in self.cancelled
            self.cancelled.discard(request)
        self.send({"id": request, "done": True, "cancelled": dropped})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    args = parser.parse_args()
    out = threading.Lock()

    def send(packet):
        with out:
            sys.stdout.write(json.dumps(packet) + "\n")
            sys.stdout.flush()

    try:
        started = time.perf_counter()
        voice = NaturalVoice(args.model)
        voice.say("Ready.")  # The first run of a model is its slowest: spend it before anyone waits for it.
        speaker = Speaker(voice, send)
    except Exception:
        send({"event": "failed", "code": "load"})
        raise SystemExit(1)
    send({"event": "ready", "voices": voice.voices, "ms": round((time.perf_counter() - started) * 1000)})
    waiting = queue.Queue()

    def listen():
        for line in sys.stdin:
            try:
                packet = json.loads(line)
                if "cancel" in packet:
                    speaker.cancel(int(packet["cancel"]))
                elif isinstance(packet.get("text"), str) and isinstance(packet.get("id"), int):
                    waiting.put(packet)
            except (ValueError, TypeError, AttributeError):
                continue
        waiting.put(None)  # Talby closed: leave with it.

    threading.Thread(target=listen, daemon=True).start()
    while (packet := waiting.get()) is not None:
        try:
            speaker.answer(packet)
        except Exception:
            send({"id": packet["id"], "failed": True})


if __name__ == "__main__":
    main()
