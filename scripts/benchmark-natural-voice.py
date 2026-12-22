"""How soon Talby's natural voice is heard, and whether it says the right words, on this machine.

  python scripts/benchmark-natural-voice.py VOICE_MODEL [SPEECH_MODEL] [--json FILE]

It runs audio/natural_voice.py exactly as the app does and times each reply from the request to the first piece of
sound. With a speech model, Talby then listens to its own voice: the share of words it gets back is a fair,
repeatable check that the voice is clear, though it can't judge how pleasant it sounds.
"""
import argparse
import base64
import json
import re
import statistics
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VOICES = {"Coral": 2, "Marina": 3, "Finn": 7, "Reef": 8}
REPLIES = ["Done.", "Timer set for ten minutes.", "18 percent of 240 is 43.2.", "I opened YouTube and searched for MrBeast.",
           "I found three windows open. The first is your browser, the second is your notes, and the third is the calendar.",
           "The meeting moved to Thursday at three in the afternoon because of the holiday, so I also moved your reminder."]
# What Talby says most often: every word of src/core/spoken-ack.cjs and the shortest answers.
SHORT = ["Done.", "Okay.", "Okay, fine.", "Okay, done.", "All set.", "All done.", "Finished.", "That's done.", "Alright.", "Sure.", "Got it.", "Stopped.",
         "Cancelled.", "Undone.", "Paused.", "Muted.", "Yes.", "No.", "Hi.", "Timer set.", "Opened Chrome."]
# Two spellings of the same words are not a mistake of the voice.
NUMBERS = {"ten": "10", "three": "3", "nine": "9", "five": "5", "forty": "40", "eighty": "80", "first": "1st", "second": "2nd", "third": "3rd",
           "canceled": "cancelled", "ok": "okay"}


def words(text):
    text = re.sub(r"(\d)\s*%", r"\1 percent", text.lower()).replace("one hundred", "100").replace("all right", "alright")
    return [NUMBERS.get(w, w) for w in re.findall(r"[a-z0-9.']*[a-z0-9]", text)]


def missed(wanted, heard):
    """Word errors: the fewest changes that turn what was heard into what was said."""
    row = list(range(len(heard) + 1))
    for i, w in enumerate(wanted, 1):
        last, row[0] = row[0], i
        for j, h in enumerate(heard, 1):
            last, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, last + (w != h))
    return row[-1]


def transcriber(path):
    import numpy as np
    from faster_whisper import WhisperModel
    model = WhisperModel(path, device="cpu", compute_type="int8")

    def heard(audio, rate, hiss=0):
        smooth = np.convolve(audio, np.ones(3, np.float32) / 3, "same")
        quiet = np.zeros(8000, np.float32)
        at16 = np.interp(np.arange(0, len(audio) - 1, rate / 16000), np.arange(len(audio)), smooth).astype(np.float32)
        sound = np.concatenate([quiet, at16, quiet])
        if hiss:
            sound = sound + np.random.default_rng(hiss).normal(0, .006, len(sound)).astype(np.float32)
        segments, _ = model.transcribe(sound, language="en", beam_size=5)
        return " ".join(s.text.strip() for s in segments)
    return heard


TALK = ["I moved the meeting to Thursday.", "Your reminder is set for nine tomorrow morning.", "Notepad is open.", "The volume is at forty percent.",
        "I could not find that file on your desktop.", "It is raining in Athens, so take an umbrella.", "Your battery is at eighty percent.", "I closed all three windows.",
        "The timer ends in five minutes.", "I saved your note.", "There is nothing on your calendar today.", "Chrome is already open.",
        "I sent nothing, because you said stop.", "Water boils at one hundred degrees.", "Paris is the capital of France."]


def sweep(speak, name, heard, takes):
    """How clearly one voice says single words and ordinary sentences. speak(text, take) returns (sound, rate).

    A single word is listened to three times: clean, and in two quiet rooms' worth of hiss. The take that is understood
    most often is the one to ship (TAKES in audio/natural_voice.py); the shorter list number wins a tie.
    """
    first = best = sentences = 0
    chosen = {}
    for text in SHORT + TALK:
        rows = []
        for take in takes if text in SHORT else takes[:1]:
            sound, rate = speak(text, take)
            listens = [heard(sound, rate, hiss) if len(sound) else "" for hiss in ((0, 1, 2) if text in SHORT else (0,))]
            rows.append((sum(not missed(words(text), words(got)) for got in listens), take, listens))
        top = max(rows, key=lambda r: r[0])
        if text in TALK:
            sentences += top[0]
        else:
            first += rows[0][0] == 3
            best += top[0] == 3
            chosen[text] = [top[1], top[0]]
        print(f"{name} | {text} | " + ", ".join(f"{take}: {n}" + ("" if n == len(got) else f" {got}") for n, take, got in rows), flush=True)
    print(f"{name} SUMMARY: sentences {sentences} of {len(TALK)}; single words {first} of {len(SHORT)} at first, {best} of {len(SHORT)} with the best take", flush=True)
    print(f"{name} TAKES " + json.dumps(chosen), flush=True)
    return chosen


def speaker(which, folder):
    """One voice to listen to: a number is a place in Talby's model, "windows" the built-in voice, "kokoro" the slower candidate."""
    import numpy as np
    sys.path.insert(0, str(ROOT / "audio"))
    import natural_voice as nv
    if which == "windows":
        import tempfile
        import wave

        def windows(text, take):
            file = Path(tempfile.gettempdir()) / "windows-voice.wav"
            subprocess.run(["powershell", "-NoProfile", "-Command", "Add-Type -AssemblyName System.Speech;$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;"
                            f"$s.SetOutputToWaveFile('{file}');$s.Speak('{text.replace(chr(39), chr(39) * 2)}');$s.Dispose()"], check=True)
            with wave.open(str(file)) as w:
                return np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32) / 32768, w.getframerate()
        return windows, [0]
    if which == "kokoro":
        import sherpa_onnx as so
        d = Path(folder)
        tts = so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(num_threads=4, kokoro=so.OfflineTtsKokoroModelConfig(
            model=str(d / "model.int8.onnx"), voices=str(d / "voices.bin"), tokens=str(d / "tokens.txt"), data_dir=str(d / "espeak-ng-data")))))

        def kokoro(text, take):
            made = tts.generate(text, sid=2, speed=1.0)
            return nv.level(nv.trim(np.array(made.samples, np.float32), made.sample_rate)), made.sample_rate
        return kokoro, [0]
    voice = nv.NaturalVoice(folder)
    takes = [7, 1, 3, 2, 4, 5, 6, 8, 9, 10]

    def natural(text, take):
        return nv.level(nv.trim(voice.say(text, int(which), seed=take), voice.rate)), voice.rate
    return natural, takes


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("voice")
    parser.add_argument("speech", nargs="?")
    parser.add_argument("--json")
    parser.add_argument("--clarity", help="Only listen to this voice: a number, windows or kokoro")
    args = parser.parse_args()
    if args.clarity:
        speak, takes = speaker(args.clarity, args.voice)
        table = sweep(speak, args.clarity, transcriber(args.speech), takes)
        if args.json:
            Path(args.json).write_text(json.dumps(table, indent=1), "utf-8")
        return
    began = time.perf_counter()
    worker = subprocess.Popen([sys.executable, "-u", str(ROOT / "audio" / "natural_voice.py"), "--model", args.voice],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    read = lambda: json.loads(worker.stdout.readline())
    assert read()["event"] == "ready"
    report = {"loadMs": round((time.perf_counter() - began) * 1000), "replies": [], "voices": {}}
    recordings, serial = [], 0
    for name, voice in VOICES.items():
        for text in REPLIES:
            waits, serial = [], serial
            for _ in range(3):
                serial += 1
                at, first, sound, rate = time.perf_counter(), None, b"", 0
                worker.stdin.write(json.dumps({"id": serial, "text": text, "voice": voice}) + "\n")
                worker.stdin.flush()
                while not (packet := read()).get("done"):
                    first = first or time.perf_counter() - at
                    rate = packet["rate"]
                    sound += base64.b64decode(packet["pcm"]) + b"\0" * (int(packet["gap"] * rate) * 2)
                waits.append((first, time.perf_counter() - at, len(sound) / 2 / rate))
            report["replies"].append({"voice": name, "text": text, "firstMs": round(statistics.median(w[0] for w in waits) * 1000),
                                      "allMs": round(statistics.median(w[1] for w in waits) * 1000), "seconds": round(waits[0][2], 2)})
            recordings.append((name, text, rate, sound))
    try:
        import psutil
        report["memoryMB"] = round(psutil.Process(worker.pid).memory_info().peak_wset / 1e6)
    except Exception:
        report["memoryMB"] = None
    worker.stdin.close()
    worker.wait(10)
    if args.speech:
        import numpy as np
        heard = transcriber(args.speech)
        total = {name: [0, 0] for name in VOICES}
        for (name, text, rate, sound), row in zip(recordings, report["replies"]):
            audio = np.frombuffer(sound, "<i2").astype(np.float32) / 32768
            row["heard"] = heard(audio, rate)
            row["wrong"] = missed(words(text), words(row["heard"]))
            total[name][0] += row["wrong"]
            total[name][1] += len(words(text))
        report["voices"] = {name: {"wrong": w, "words": n} for name, (w, n) in total.items()}
    for row in report["replies"]:
        print(f"{row['voice']:7} first {row['firstMs']:5} ms  all {row['allMs']:5} ms  sound {row['seconds']:5} s  {row['text'][:44]!r}" + (f"  wrong {row['wrong']}: {row['heard']}" if row.get("wrong") else ""))
    print("load", report["loadMs"], "ms; memory", report["memoryMB"], "MB;", report["voices"])
    if args.json:
        Path(args.json).write_text(json.dumps(report, indent=1), "utf-8")


if __name__ == "__main__":
    main()
