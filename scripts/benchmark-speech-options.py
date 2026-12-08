"""Time the on-device speech decode on this PC for spoken-request clips.

python benchmark-speech-options.py MODEL_DIR CLIPS_DIR
CLIPS_DIR holds 16 kHz mono WAV files and clips.json ([{"file", "text"}]). Each clip is padded
like a real capture (0.3 s before, the 1.4 s end-of-speech pause after) and decoded with the
shipped options and with faster alternatives. Prints median seconds and word error rate.
"""
import json
import statistics
import sys
import time
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "audio"))
from platform_support import prepare_platform  # noqa: E402
prepare_platform()
import numpy as np  # noqa: E402
from faster_whisper import WhisperModel  # noqa: E402
from transcription import decode_options, finalize_transcript, recognize_pcm, word_error_rate  # noqa: E402

model_dir, clips_dir = Path(sys.argv[1]), Path(sys.argv[2])
clips = json.loads((clips_dir / "clips.json").read_text(encoding="utf8"))
rng = np.random.default_rng(7)


def load(name):
    with wave.open(str(clips_dir / name), "rb") as source:
        pcm = np.frombuffer(source.readframes(source.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    quiet = lambda seconds: rng.integers(-3, 4, int(16000 * seconds)).astype(np.float32) / 32768
    return np.concatenate([quiet(0.3), pcm, quiet(1.4)])


audio = [(load(c["file"]), c["text"]) for c in clips]
started = time.perf_counter()
model = WhisperModel(str(model_dir), device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
print(f"model load {time.perf_counter() - started:.2f} s")


def plain(overrides):
    def run(samples):
        options = {**decode_options(), **overrides}
        segments, info = model.transcribe(samples, **options)
        return finalize_transcript(list(segments), getattr(info, "language", None)).text
    return run


variants = {
    "shipped (recognize_pcm, beam 5, auto language)": lambda s: recognize_pcm(model, s).text,
    "shipped, English only (no language detection)": lambda s: recognize_pcm(model, s, language="en").text,
    "shipped as the app runs it (language detected first)": lambda s: recognize_pcm(model, s, language_audio=s).text,
    "English, beam 1": plain({"beam_size": 1, "language": "en"}),
    "English, beam 1, without timestamps": plain({"beam_size": 1, "language": "en", "without_timestamps": True}),
    "English, beam 3": plain({"beam_size": 3, "language": "en"}),
    "beam 1": plain({"beam_size": 1}),
    "beam 5, without timestamps": plain({"without_timestamps": True}),
    "beam 1, without timestamps": plain({"beam_size": 1, "without_timestamps": True}),
    "beam 1, without timestamps, no VAD": plain({"beam_size": 1, "without_timestamps": True, "vad_filter": False}),
}
plain({})(audio[0][0])  # warm-up
rows = []
for name, decode in variants.items():
    times, errors = [], []
    for samples, text in audio:
        begun = time.perf_counter()
        heard = decode(samples)
        times.append(time.perf_counter() - begun)
        errors.append(word_error_rate(text, heard))
    rows.append({"variant": name, "median_s": round(statistics.median(times), 2), "max_s": round(max(times), 2), "wer": round(statistics.mean(errors), 3)})
    print(json.dumps(rows[-1]))
print(json.dumps({"benchmark": rows}))
