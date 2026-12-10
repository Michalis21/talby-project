"""Repeatable benchmark for the adaptive end-of-command pause.

python audio/benchmark_endpointing.py [phrases.json]

Each phrase is what the live words held when the speaker paused, labelled 'done'
or 'more'. With the default 1.2 s pause, the benchmark reports:
  cut-offs:   'more' phrases that would end after the short pause (the person is cut off)
  fast ends:  'done' phrases that end after the short pause (the time saved)
  waited:     total seconds of silence the 'done' phrases still wait
A cut-off is far worse than a slow end, so cut-offs must stay at 0.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import endpointing  # noqa: E402

BASE = 1.2


def run(path, base=BASE):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    pause = lambda text: endpointing.pause_for(base, text, 1.0, 1.0)  # noqa: E731  (preview covers all speech)
    cutoffs = [t for t in data["more"] if pause(t) < base]
    fast = [t for t in data["done"] if pause(t) < base]
    waited = sum(pause(t) for t in data["done"])
    held = sum(1 for t in data["more"] if pause(t) > base)
    return {"done": len(data["done"]), "more": len(data["more"]), "cutoffs": cutoffs, "fast": len(fast),
            "waited": round(waited, 1), "held_longer": held,
            "slow_done": [t for t in data["done"] if pause(t) >= base]}


def main():
    args = [a for a in sys.argv[1:] if a != "-v"]
    path = args[0] if args else Path(__file__).parent / "tests" / "fixtures" / "endpoint-phrases.json"
    r = run(path)
    print(f"finished commands that end fast: {r['fast']}/{r['done']} (silence waited in total {r['waited']} s, {r['waited'] / r['done']:.2f} s each)")
    print(f"unfinished sentences given a longer pause: {r['held_longer']}/{r['more']}")
    print(f"cut-offs: {len(r['cutoffs'])} {r['cutoffs']}")
    if "-v" in sys.argv:
        print("still waits the full pause:", r["slow_done"])
    return 1 if r["cutoffs"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
