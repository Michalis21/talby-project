"""Compare smaller English speech models with the shipped one on the same spoken-request clips.

python benchmark-speech-models.py SHIPPED_MODEL_DIR CLIPS_DIR CACHE_DIR [HF_REPO ...]
Downloads each candidate (CTranslate2 faster-whisper builds) into CACHE_DIR, decodes every
clip the way the app does for English speakers (shipped decode options, English, CPU int8, 4 threads) and prints model
size, load time, median and worst decode seconds and word error rate. Measurement only:
nothing here changes which model Talby ships.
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
from faster_whisper import WhisperModel, download_model  # noqa: E402
from transcription import recognize_pcm, word_error_rate  # noqa: E402

shipped, clips_dir, cache = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
candidates = sys.argv[4:] or ["Systran/faster-whisper-base.en", "Systran/faster-distil-whisper-small.en", "Systran/faster-whisper-small.en"]
clips = json.loads((clips_dir / "clips.json").read_text(encoding="utf8"))
rng = np.random.default_rng(7)


def load(name):
    with wave.open(str(clips_dir / name), "rb") as source:
        pcm = np.frombuffer(source.readframes(source.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    quiet = lambda seconds: rng.integers(-3, 4, int(16000 * seconds)).astype(np.float32) / 32768
    return np.concatenate([quiet(0.3), pcm, quiet(1.4)])


audio = [(load(c["file"]), c["text"]) for c in clips]
size = lambda folder: round(sum(f.stat().st_size for f in Path(folder).rglob("*") if f.is_file()) / 1e6)
rows = []
for name in ["shipped"] + candidates:
    try:
        folder = shipped if name == "shipped" else Path(download_model(name, cache_dir=str(cache)))
        begun = time.perf_counter()
        model = WhisperModel(str(folder), device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
        loaded = time.perf_counter() - begun
        recognize_pcm(model, audio[0][0], language="en")  # warm-up
        times, errors = [], []
        for samples, text in audio:
            begun = time.perf_counter()
            heard = recognize_pcm(model, samples, language="en").text
            times.append(time.perf_counter() - begun)
            errors.append(word_error_rate(text, heard))
        row = {"model": name, "size_mb": size(folder), "load_s": round(loaded, 2), "median_s": round(statistics.median(times), 2), "max_s": round(max(times), 2), "wer": round(statistics.mean(errors), 3)}
    except Exception as error:  # a candidate that fails to download or load is reported, not fatal
        row = {"model": name, "error": f"{type(error).__name__}: {error}"[:200]}
    print(json.dumps(row), flush=True)
    rows.append(row)
print(json.dumps({"models": rows}))
