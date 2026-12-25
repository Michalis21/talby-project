"""Is the compact (int8) English speech model as accurate as the one Talby downloads today?

Transcribes the same LibriSpeech dev-clean clips with both, loaded as Talby loads them on a
processor (int8), and prints word error rates. Exit 1 if the compact one is worse by more than
0.1 percentage points. Usage: python compact-model-check.py ORIGINAL_DIR COMPACT_DIR LIBRISPEECH_DIR
"""
import re
import sys
from pathlib import Path

from faster_whisper import WhisperModel

original, compact, corpus = map(Path, sys.argv[1:4])
truth = {}
for trans in corpus.rglob("*.trans.txt"):
    for line in trans.read_text().splitlines():
        key, text = line.split(" ", 1)
        truth[key] = text
files = sorted(corpus.rglob("*.flac"))
files = files[:: max(1, len(files) // 300)][:300]


def words(text):
    return re.sub(r"[^a-z' ]+", " ", text.lower()).split()


def errors(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (x != y))
    return row[-1]


results = {}
for name, folder in (("original", original), ("compact", compact)):
    model = WhisperModel(str(folder), device="cpu", compute_type="int8", local_files_only=True)
    out = [" ".join(s.text for s in model.transcribe(str(f), language="en", beam_size=5)[0]) for f in files]
    total = sum(len(words(truth[f.stem])) for f in files)
    wrong = sum(errors(words(truth[f.stem]), words(o)) for f, o in zip(files, out))
    results[name] = (wrong / total, [words(o) for o in out])
    print(f"{name}: {wrong} wrong of {total} words = {100 * wrong / total:.3f}% word error rate", flush=True)
same = sum(a == b for a, b in zip(results["original"][1], results["compact"][1]))
print(f"identical transcripts: {same} of {len(files)}")
sys.exit(0 if results["compact"][0] <= results["original"][0] + 0.001 else 1)
