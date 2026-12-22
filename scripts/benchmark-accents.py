"""How well does Talby hear English spoken with different accents?

python benchmark-accents.py MODEL_DIR VOICE_DIR OUT.json
Speaks everyday requests with voices trained on real speakers from ten regions (the VCTK recordings, CC BY 4.0,
through the Piper voice in VOICE_DIR) and decodes each one twice: with the full 30 s window and as shipped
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

SPEAKERS = {"Indian (p248)": "p248", "Indian (p376)": "p376", "Scottish (p234)": "p234", "Irish (p245)": "p245",
            "Northern Irish (p292)": "p292", "Welsh (p253)": "p253", "English (p226)": "p226", "Australian (p326)": "p326",
            "New Zealand (p335)": "p335", "South African (p314)": "p314", "American (p294)": "p294", "Canadian (p302)": "p302"}
REQUESTS = ["Search YouTube and open MrBeast's show.", "Open Notepad.", "Mute the sound.", "Pause the music.", "Open Spotify and play Coldplay.",
            "Set a timer for ten minutes.", "Set a timer for ten minutes, no, make it fifteen.", "Turn the volume down to thirty percent.",
            "Remind me to call the dentist tomorrow at nine.", "Search for flights to Rome.", "Close Chrome and open the calculator.",
            "Take a screenshot.", "What time is it?", "Maximize Notepad."]


def speak(voice_dir):
    import sherpa_onnx
    voice_dir = Path(voice_dir)
    model = next(voice_dir.glob("*.onnx"))
    ids = json.loads((voice_dir / (model.name + ".json")).read_text(encoding="utf8"))["speaker_id_map"]
    tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(
        vits=sherpa_onnx.OfflineTtsVitsModelConfig(model=str(model), tokens=str(voice_dir / "tokens.txt"), data_dir=str(voice_dir / "espeak-ng-data")),
        num_threads=4)))
    clips = []
    for accent, name in SPEAKERS.items():
        for text in REQUESTS:
            made = tts.generate(text, sid=ids[name], speed=1.0)
            pcm = np.asarray(made.samples, dtype=np.float32)
            at = np.arange(0, len(pcm), made.sample_rate / 16000)
            pcm = np.interp(at, np.arange(len(pcm)), pcm).astype(np.float32)
            clips.append((accent, text, pcm * (.5 / max(.01, float(np.abs(pcm).max())))))
    return clips


def main():
    from faster_whisper import WhisperModel
    from preview import preview_options
    from transcription import recognize_pcm
    from window import quick_whisper
    clips, rng, rows = speak(sys.argv[2]), np.random.default_rng(7), []
    print(f"{len(clips)} clips from {len(SPEAKERS)} speakers", flush=True)
    for name, kind in (("full", WhisperModel), ("shipped", quick_whisper(WhisperModel))):
        model = kind(sys.argv[1], device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
        scores, listen, live = [], model.transcribe, []

        def transcribe(*args, **options):
            segments, info = listen(*args, **options)
            segments = list(segments)
            scores.append(min((s.avg_logprob for s in segments), default=0))
            return segments, info
        model.transcribe = transcribe
        # The full window is slow and was compared before, so a third of the requests is enough for it.
        for accent, text, pcm in clips if name == "shipped" else [c for c in clips if c[1] in REQUESTS[:5]]:
            samples = np.concatenate([np.zeros(4800, np.float32), pcm, np.zeros(9600, np.float32)])
            samples = (samples + rng.normal(0, .002, len(samples))).astype(np.float32)
            begun = time.perf_counter()
            result = recognize_pcm(model, samples, language="en", foreground_floor=.0012)
            took = time.perf_counter() - begun
            rows.append({"window": name, "accent": accent, "said": text, "heard": result.text, "status": result.status,
                         "seconds": round(took, 3), "logprob": round(scores[-1], 2)})
            if name == "shipped" and len(live) < 30:
                # What one live preview costs halfway through a sentence.
                begun = time.perf_counter()
                list(listen(samples[:len(samples) // 2], **preview_options("en"))[0])
                live.append(time.perf_counter() - begun)
        times = [r["seconds"] for r in rows if r["window"] == name]
        print(json.dumps({"window": name, "median_s": round(statistics.median(times), 2), "max_s": round(max(times), 2),
                          **({"live_words_median_s": round(statistics.median(live), 2)} if live else {})}), flush=True)
    Path(sys.argv[3]).write_text(json.dumps(rows), encoding="utf8")


if __name__ == "__main__":
    main()
