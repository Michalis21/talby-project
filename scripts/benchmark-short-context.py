"""Does the speech model need to listen to 30 seconds for a 3 second request?

python benchmark-short-context.py MODEL_DIR WORK_DIR
Whisper pads every recording to 30 s, and on a CPU nearly all the decode time goes into listening to that
silence. This times the shipped decode against shorter windows on the same clips (Windows voices, clean
and with room noise) and counts word errors and words invented on silence. Measurement only.
"""
import importlib.util
import json
import statistics
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "audio"))
from platform_support import prepare_platform  # noqa: E402
prepare_platform()
import numpy as np  # noqa: E402
from faster_whisper import WhisperModel  # noqa: E402
from transcription import recognize_pcm, word_error_rate  # noqa: E402

spec = importlib.util.spec_from_file_location("false_wake", HERE / "benchmark-false-wake.py")
false_wake = importlib.util.module_from_spec(spec)
spec.loader.exec_module(false_wake)

REQUESTS = [
    "Open Notepad.", "Mute.", "What time is it?", "Pause the music.", "Take a screenshot.",
    "Set a timer for ten minutes, no, make it fifteen.", "Turn the volume down to thirty percent.",
    "Remind me to call the dentist tomorrow at nine.", "What is eighteen percent of two hundred and forty?",
    "Search for flights to Rome and open the first result.", "Close Chrome and open the calculator.",
    "Remind me on Thursday at half past four to send Maria the slides from yesterday's meeting, and add milk and eggs to my shopping list.",
]


class Windowed(WhisperModel):
    """The shipped model, listening to `seconds` (or the clip plus `margin`) instead of 30."""
    seconds = None
    margin = None
    content = 0

    def transcribe(self, audio, **options):
        self.content = len(audio) / 16000
        return super().transcribe(audio, **options)

    def encode(self, features):
        seconds = self.content + self.margin if self.margin is not None else self.seconds
        if seconds and self.content + .5 < seconds < 30:
            features = features[..., :2 * int(seconds * 50)]
        return super().encode(features)


def main():
    model_dir, work = Path(sys.argv[1]), Path(sys.argv[2])
    work.mkdir(parents=True, exist_ok=True)
    clips, voices = false_wake.render([t for t in REQUESTS for _ in range(2)], work)
    rng = np.random.default_rng(7)

    def heard_as(pcm, noise):
        padded = np.concatenate([np.zeros(4800, np.float32), pcm, np.zeros(9600, np.float32)])
        return (padded + rng.normal(0, noise, len(padded))).astype(np.float32)
    audio = [(heard_as(false_wake.load(c["file"]), noise), c["text"]) for c in clips for noise in (.0001, .012)]
    quiet = [heard_as(np.zeros(16000 * n, np.float32), noise) for n in (1, 2, 4) for noise in (.0001, .012, .03)]
    model = Windowed(str(model_dir), device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
    recognize_pcm(model, audio[0][0], language="en")  # warm-up
    for name, seconds, margin in [("shipped, 30 s", None, None), ("15 s", 15, None), ("10 s", 10, None),
                                  ("clip + 4 s", None, 4), ("clip + 2 s", None, 2), ("clip + 1 s", None, 1)]:
        model.seconds, model.margin = seconds, margin
        times, errors, wrong = [], [], []
        for samples, text in audio:
            begun = time.perf_counter()
            result = recognize_pcm(model, samples, language="en")
            times.append(time.perf_counter() - begun)
            errors.append(word_error_rate(text, result.text))
            if errors[-1] or result.status != "ready":
                wrong.append([text[:40], result.text[:60], result.status])
        invented = [r.text for r in (recognize_pcm(model, q, language="en") for q in quiet) if r.text]
        print(json.dumps({"window": name, "median_s": round(statistics.median(times), 2), "max_s": round(max(times), 2),
                          "wer": round(statistics.mean(errors), 4), "invented_on_silence": invented, "misses": wrong}), flush=True)
    print(json.dumps({"voices": voices, "clips": len(audio)}))


if __name__ == "__main__":
    main()
