"""Count false wake-ups on everyday speech that never says "Hey Talby".

python benchmark-false-wake.py MODEL_DIR WORK_DIR [--json OUT]
Windows only: renders everyday sentences with the installed Windows voices (16 kHz mono), including
near-misses such as "Hey Toby" and "Tell Bea", decodes each one the way the wake check does (shipped
model, English, wake capture) and counts how many would wake Talby. Measurement only; synthetic
speech is not a real living room, so the result is reported as "per minute of synthetic speech".
"""
import json
import os
import subprocess
import sys
import time
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "audio"))
from platform_support import prepare_platform  # noqa: E402
prepare_platform()
import numpy as np  # noqa: E402
from faster_whisper import WhisperModel  # noqa: E402
from window import quick_whisper  # noqa: E402
from activation import has_wake_phrase  # noqa: E402
from transcription import recognize_pcm  # noqa: E402

EVERYDAY = [
    "Good morning, did you sleep well last night?", "Can you pass me the salt, please?",
    "I think the meeting starts at ten, but let me check my calendar.", "We should order pizza tonight.",
    "The weather looks nice, let's go for a walk after lunch.", "Did you see the game last night? It was amazing.",
    "I need to finish this report before Friday.", "Turn left at the next street and park near the bakery.",
    "My sister is visiting us next weekend with her kids.", "Could you send me the slides from yesterday?",
    "The kettle is boiling, do you want tea or coffee?", "I'll call the bank tomorrow about the card.",
    "This song always reminds me of summer.", "Remember to water the plants before you leave.",
    "The train was late again this morning.", "Let's book a table for four at seven thirty.",
    "I can't find my keys anywhere.", "The kids have a school trip on Thursday.",
    "We are almost out of milk and eggs.", "That movie was much longer than I expected.",
]
NEAR_MISSES = [
    "Hey, tell me what happened at work today.", "Hi Toby, how was your holiday?", "Hey Shelby, are you coming?",
    "Tell Bea I said hello.", "That's a tall building over there.", "Hey Colby, grab the ball!",
    "Hey Tabby, come here kitty.", "Hey Abby, dinner's ready.", "Hi, I'd like a table for two.",
    "Hey, hold on a second.", "Hey Tom, be careful on the stairs.", "The tall bee flew into the garden.",
    "Hey, Albie, nice to see you.", "Hey Debbie, did you call?", "Hey, Kelly, welcome back.",
]


def render(sentences, work):
    clips = [{"file": str(work / f"s{i:03d}.wav"), "text": t} for i, t in enumerate(sentences)]
    script = ("Add-Type -AssemblyName System.Speech;$list=$env:TALBY_CLIPS|ConvertFrom-Json;"
              "$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;"
              "$voices=@($s.GetInstalledVoices()|Where-Object{$_.Enabled}|ForEach-Object{$_.VoiceInfo.Name});$i=0;"
              "$fmt=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono);"
              "foreach($c in $list){$s.SelectVoice($voices[$i % $voices.Count]);$i++;$s.SetOutputToWaveFile($c.file,$fmt);$s.Speak($c.text);$s.SetOutputToNull()};"
              "[Console]::Out.Write(($voices -join '|'))")
    run = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
                         env={**os.environ, "TALBY_CLIPS": json.dumps(clips)}, capture_output=True, text=True, timeout=600)
    if run.returncode != 0:
        raise SystemExit("Windows speech synthesis failed: " + run.stderr[:300])
    return clips, [v for v in run.stdout.strip().split("|") if v]


def load(path):
    with wave.open(path, "rb") as source:
        return np.frombuffer(source.readframes(source.getnframes()), dtype=np.int16).astype(np.float32) / 32768


def main():
    model_dir, work = Path(sys.argv[1]), Path(sys.argv[2])
    out = Path(sys.argv[sys.argv.index("--json") + 1]) if "--json" in sys.argv else None
    work.mkdir(parents=True, exist_ok=True)
    clips, voices = render(EVERYDAY + NEAR_MISSES, work)
    model = quick_whisper(WhisperModel)(str(model_dir), device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
    seconds, woke, rows, began = 0.0, [], [], time.perf_counter()
    for clip in clips:
        pcm = load(clip["file"])
        seconds += len(pcm) / 16000
        heard = recognize_pcm(model, pcm, language="en", wake_capture=True).text
        hit = has_wake_phrase(heard)
        rows.append({"said": clip["text"], "heard": heard, "woke": hit})
        if hit:
            woke.append(clip["text"])
    minutes = seconds / 60
    summary = {"voices": voices, "sentences": len(clips), "near_misses": len(NEAR_MISSES), "speech_minutes": round(minutes, 2),
               "false_wakes": len(woke), "per_minute": round(len(woke) / minutes, 3) if minutes else None,
               "woke_on": woke, "decode_seconds": round(time.perf_counter() - began, 1)}
    sys.stdout.reconfigure(errors="replace")  # a heard word can hold a character the Windows console cannot show
    print(json.dumps(summary))
    for row in rows:
        print(("WOKE  " if row["woke"] else "ok    ") + row["said"] + "  ->  " + row["heard"])
    if out:
        out.write_text(json.dumps({"summary": summary, "rows": rows}, indent=1), encoding="utf8")


if __name__ == "__main__":
    main()
