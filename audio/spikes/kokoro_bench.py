"""Kokoro ONNX spike: first-audio latency, real-time factor, peak memory.

Measurement only. Nothing here ships or is imported by the app. The model files
come from the upstream project's release page and are hash-printed so a later
install step can pin them. Synthetic English sentences only.
"""
import hashlib, json, os, sys, time, urllib.request

BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
FILES = ["kokoro-v1.0.int8.onnx", "voices-v1.0.bin"]
VOICES = ["af_heart", "af_bella", "am_michael", "am_adam"]
SENTENCES = [
    "Done. Your timer is set for ten minutes.",
    "I found three windows open. The first is your browser, the second is your notes, and the third is the calendar.",
]
LONG = " ".join(["This is a longer paragraph to check that speech stays steady and clear."] * 12)


def fetch(dest):
    os.makedirs(dest, exist_ok=True)
    out = {}
    for name in FILES:
        path = os.path.join(dest, name)
        if not os.path.exists(path):
            urllib.request.urlretrieve(BASE + name, path)
        h = hashlib.sha256(open(path, "rb").read()).hexdigest()
        out[name] = {"bytes": os.path.getsize(path), "sha256": h}
    return out


def rss_mb():
    try:
        import psutil
        return psutil.Process().memory_info().rss / 1e6
    except Exception:
        return None


def main():
    dest = sys.argv[1] if len(sys.argv) > 1 else "kokoro-models"
    report = {"files": fetch(dest)}
    from kokoro_onnx import Kokoro
    t = time.perf_counter()
    k = Kokoro(os.path.join(dest, FILES[0]), os.path.join(dest, FILES[1]))
    report["load_s"] = round(time.perf_counter() - t, 2)
    report["rss_after_load_mb"] = rss_mb()
    # What a real worker would do: first clause alone, then short pieces, before any long text.
    clauses = ["Done.", "Your timer is set.", "I found three windows open."]
    pieces = []
    for text in clauses * 3 + [LONG[:71]] * 12:
        t = time.perf_counter()
        samples, rate = k.create(text, voice=VOICES[0], speed=1.0, lang="en-us")
        pieces.append({"chars": len(text), "wall_s": round(time.perf_counter() - t, 3), "audio_s": round(len(samples) / rate, 2)})
    report["pieces"] = pieces
    report["rss_after_pieces_mb"] = rss_mb()
    runs = []
    for voice in VOICES:
        for text in SENTENCES + [LONG]:
            t = time.perf_counter()
            samples, rate = k.create(text, voice=voice, speed=1.0, lang="en-us")
            dt = time.perf_counter() - t
            audio_s = len(samples) / rate
            runs.append({"voice": voice, "chars": len(text), "wall_s": round(dt, 3),
                         "audio_s": round(audio_s, 2), "rtf": round(dt / audio_s, 3)})
    report["runs"] = runs
    report["rss_peak_mb"] = rss_mb()
    short = sorted(r["wall_s"] for r in runs if r["chars"] < 60)
    report["short_sentence_wall_s_p50"] = short[len(short) // 2]
    report["worst_rtf"] = max(r["rtf"] for r in runs)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
