"""Repeatable benchmark for how steady live words are in the pill.

python audio/benchmark_partials.py [fixtures.json]

For each scenario it replays the preview decodes and counts characters already on
screen that a later update replaced. "raw" shows every decode as it arrives (the
behaviour before stabilisation); "stabilised" shows stable words plus a tentative
tail. "solid rewrites" counts replaced characters inside the part shown as stable,
which must be 0 (counted in words; only the last stable word may change punctuation or casing). The fixtures are synthetic; real decodes are measured on a PC.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from stabilize import Stabilizer, _key, rewrites  # noqa: E402


def run(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    totals = {"raw": 0, "stabilised": 0, "solid": 0, "final_match": 0, "scenarios": 0}
    rows = []
    for scenario in data["scenarios"]:
        stab, raw_shown, stab_shown, solid_shown = Stabilizer(), "", "", ""
        raw_cost = stab_cost = solid_cost = 0
        for decode in scenario["decodes"]:
            windowed = decode.startswith("…")
            raw_cost += rewrites(raw_shown, decode)
            raw_shown = decode
            stable, tentative = stab.update(decode, windowed=windowed)
            shown = " ".join(p for p in (stable, tentative) if p)
            stab_cost += rewrites(stab_shown, shown)
            before, after = [_key(w) for w in solid_shown.split()], [_key(w) for w in stable.split()]
            solid_cost += sum(1 for x, y in zip(before, after) if x != y) + max(0, len(before) - len(after))
            stab_shown, solid_shown = shown, stable
        final = scenario["decodes"][-1].lstrip("… ")
        matched = stab_shown.endswith(final)
        rows.append((scenario["name"], raw_cost, stab_cost, solid_cost, matched))
        totals["raw"] += raw_cost
        totals["stabilised"] += stab_cost
        totals["solid"] += solid_cost
        totals["final_match"] += matched
        totals["scenarios"] += 1
    return rows, totals


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent / "tests" / "fixtures" / "partial-hypotheses.json"
    rows, totals = run(path)
    print(f"{'scenario':40} {'raw':>5} {'stab':>5} {'solid words':>11}  final words shown")
    for name, raw, stab, solid, matched in rows:
        print(f"{name:40} {raw:5} {stab:5} {solid:11}  {'yes' if matched else 'NO'}")
    cut = 100 * (1 - totals["stabilised"] / totals["raw"]) if totals["raw"] else 0
    print(f"\nRewritten characters: raw {totals['raw']}, stabilised {totals['stabilised']} ({cut:.0f}% fewer); "
          f"stable-text rewrites {totals['solid']}; final words shown {totals['final_match']}/{totals['scenarios']}")
    return 0 if totals["solid"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
