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
VOICES = {"Coral": 2, "Marina": 1, "Finn": 7, "Reef": 6}
REPLIES = ["Done.", "Timer set for ten minutes.", "18 percent of 240 is 43.2.", "I opened YouTube and searched for MrBeast.",
           "I found three windows open. The first is your browser, the second is your notes, and the third is the calendar.",
           "The meeting moved to Thursday at three in the afternoon because of the holiday, so I also moved your reminder."]
SHORT = ["Done.", "Okay.", "Okay, fine.", "Stopped.", "Yes.", "No.", "Muted.", "Timer set.", "Paused.", "Got it.", "Sure.", "Undone.", "Cancelled.", "Opened Chrome.", "Hi."]
NUMBERS = {"ten": "10", "three": "3", "first": "1st", "second": "2nd", "third": "3rd"}


def words(text):
    text = re.sub(r"(\d)\s*%", r"\1 percent", text.lower())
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

    def heard(audio, rate):
        smooth = np.convolve(audio, np.ones(3, np.float32) / 3, "same")
        quiet = np.zeros(8000, np.float32)
        at16 = np.interp(np.arange(0, len(audio) - 1, rate / 16000), np.arange(len(audio)), smooth).astype(np.float32)
        segments, _ = model.transcribe(np.concatenate([quiet, at16, quiet]), language="en", beam_size=5)
        return " ".join(s.text.strip() for s in segments)
    return heard


def sweep(folder, heard):
    """One-word replies are the hardest for the model: which voices and starting noises say them clearly?"""
    sys.path.insert(0, str(ROOT / "audio"))
    import natural_voice as nv
    voice, table = nv.NaturalVoice(folder), {}
    for who in range(voice.voices):
        for seed in (7, 1, 2, 3):
            bad = []
            for text in SHORT:
                sound = nv.level(nv.trim(voice.say(text, who, seed=seed), voice.rate))
                got = heard(sound, voice.rate) if sound.size else ""
                if missed(words(text), words(got)):
                    bad.append(f"{text}={got}")
            table[f"{who}/{seed}"] = bad
            print(f"voice {who} noise {seed}: {len(SHORT) - len(bad)} of {len(SHORT)} clear; {bad}", flush=True)
    return table


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("voice")
    parser.add_argument("speech", nargs="?")
    parser.add_argument("--json")
    parser.add_argument("--sweep", action="store_true")
    args = parser.parse_args()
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
    if args.sweep and args.speech:
        report["short"] = sweep(args.voice, heard)
    if args.json:
        Path(args.json).write_text(json.dumps(report, indent=1), "utf-8")


if __name__ == "__main__":
    main()
