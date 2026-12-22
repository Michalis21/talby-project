"""How well does Talby hear English spoken with different accents?

python benchmark-accents.py MODEL_DIR VOICES_DIR OUT.json
Speaks everyday requests with voices trained on real speakers (the Piper voices below, inside VOICES_DIR)
and decodes each one twice: with the full 30 s window and as shipped
(audio/window.py). scripts/score-accents.cjs then asks Talby's own request parser whether the heard words lead to
the same action. Measurement only, nothing here ships. A synthetic voice softens an accent, so this can show a
problem but it cannot prove that every real speaker is understood.
"""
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

# Two sets of voices trained on real speakers: CMU ARCTIC (people from several countries) and LibriTTS-R (free to use).
VOICES = {"vits-piper-en_US-arctic-medium": {"Scottish": "awb", "Canadian": "jmk", "Indian 1": "ksp", "Indian 2": "aup", "Indian 3": "axb",
                                             "Indian 4": "gka", "Indian 5": "slp", "American 1": "slt", "American 2": "bdl"},
          "vits-piper-en_US-libritts_r-medium": {"Reader 1": 0, "Reader 2": 100, "Reader 3": 250, "Reader 4": 400, "Reader 5": 600, "Reader 6": 800}}
REQUESTS = ["Search YouTube and open MrBeast's show.", "Open Notepad.", "Mute the sound.", "Pause the music.", "Open Spotify and play Coldplay.",
            "Set a timer for ten minutes.", "Set a timer for ten minutes, no, make it fifteen.", "Turn the volume down to thirty percent.",
            "Remind me to call the dentist tomorrow at nine.", "Search for flights to Rome.", "Close Chrome and open the calculator.",
            "Take a screenshot.", "What time is it?", "Maximize Notepad."]


def resample(pcm, rate, to=16000):
    """Without folding: plain interpolation turned every "s" into noise and blamed the accent for it."""
    count = int(len(pcm) * to / rate)
    spectrum, out = np.fft.rfft(pcm), np.zeros(count // 2 + 1, complex)
    keep = min(len(spectrum), len(out))
    out[:keep] = spectrum[:keep]
    return (np.fft.irfft(out, count) * count / len(pcm)).astype(np.float32)


def speak(voices_dir):
    import sherpa_onnx
    clips = []
    for folder, speakers in VOICES.items():
        voice_dir = Path(voices_dir) / folder
        model = next(voice_dir.glob("*.onnx"))
        ids = json.loads((voice_dir / (model.name + ".json")).read_text(encoding="utf8")).get("speaker_id_map", {})
        tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(
            vits=sherpa_onnx.OfflineTtsVitsModelConfig(model=str(model), tokens=str(voice_dir / "tokens.txt"), data_dir=str(voice_dir / "espeak-ng-data")),
            num_threads=4)))
        for accent, name in speakers.items():
            for text in REQUESTS:
                made = tts.generate(text, sid=ids[name] if isinstance(name, str) else name, speed=1.0)
                pcm = resample(np.asarray(made.samples, dtype=np.float32), made.sample_rate)
                clips.append((accent, text, pcm * (.5 / max(.01, float(np.abs(pcm).max())))))
    return clips


def cut_early(samples, quiet=.2):
    """What Talby really listens to: the recording as it was when the person had been quiet for a moment."""
    size = 320
    loud = [at for at in range(0, len(samples) - size, size) if np.sqrt(np.mean(samples[at:at + size] ** 2)) > .008]
    return samples[:min(len(samples), (loud[-1] + size if loud else len(samples)) + int(quiet * 16000))]


# The whole recording with its silence, and the early cut the app decodes. They understood the same number of requests
# (183 and 183 of 210, then 184 and 185, on 22 Dec 2026), and adding silence back to the cut did not help.
WAYS = {"early": cut_early}
# How much silence is added after the recording, and how many wordings the model keeps in mind (22 Dec 2026).
TRIES = {"margin 4, beam 5": (4.0, 5), "margin 3, beam 5": (3.0, 5), "margin 2, beam 5": (2.0, 5), "margin 4, beam 3": (4.0, 3), "margin 3, beam 2": (3.0, 2)}


def main():
    from faster_whisper import WhisperModel
    from preview import preview_options
    from transcription import recognize_pcm
    from window import quick_whisper
    clips, rng, rows = speak(sys.argv[2]), np.random.default_rng(7), []
    print(f"{len(clips)} clips from {len({c[0] for c in clips})} speakers", flush=True)
    import window as windows
    for name, (margin, beam) in TRIES.items():
        way, windows.MARGIN, again = cut_early, margin, 0
        rng = np.random.default_rng(7)  # the same noise for every try
        model = quick_whisper(WhisperModel)(sys.argv[1], device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
        scores, listen, live = [], model.transcribe, []

        def transcribe(*args, **options):
            segments, info = listen(*args, **{**options, "beam_size": beam})
            segments = list(segments)
            scores.append(min((s.avg_logprob for s in segments), default=0))
            return segments, info
        model.transcribe = transcribe
        for accent, text, pcm in clips:
            samples = np.concatenate([np.zeros(4800, np.float32), pcm, np.zeros(9600, np.float32)])
            samples = way((samples + rng.normal(0, .002, len(samples))).astype(np.float32))
            begun = time.perf_counter()
            result = recognize_pcm(model, samples, language="en", foreground_floor=.0012)
            took = time.perf_counter() - begun
            again += model.listens > 1
            rows.append({"window": name, "accent": accent, "said": text, "heard": result.text, "status": result.status,
                         "seconds": round(took, 3), "logprob": round(scores[-1], 2)})
            if False and len(live) < 30:
                # What one live preview costs halfway through a sentence.
                begun = time.perf_counter()
                list(listen(samples[:len(samples) // 2], **preview_options("en"))[0])
                live.append(time.perf_counter() - begun)
        times = [r["seconds"] for r in rows if r["window"] == name]
        print(json.dumps({"window": name, "median_s": round(statistics.median(times), 2), "p90_s": round(sorted(times)[int(len(times) * .9)], 2), "max_s": round(max(times), 2), "heard_again": again,
                          **({"live_words_median_s": round(statistics.median(live), 2)} if live else {})}), flush=True)
    Path(sys.argv[3]).write_text(json.dumps(rows), encoding="utf8")


if __name__ == "__main__":
    main()
