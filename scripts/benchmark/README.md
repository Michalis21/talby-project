# Talby voice and action benchmark

This harness measures one exact build on real hardware. The scorer and recorder run anywhere with Node 24.15+. Live sessions need Windows, a microphone and an independent observer.

## Files

- `scenarios.json` holds the shared scenario list. Every product gets the same spoken text in Greek and English, and the list includes the coverage matrix.
- `trial-log.cjs` is a JSON-lines recorder. The host calls `mark(stage)` at `capture_start`, `wake`, `endpoint`, `transcript`, `intent`, `dispatch`, `result` and `verified`.
- `score.cjs` turns one or more logs into a report: `node scripts/benchmark/score.cjs run-*.jsonl --output=report.json`
- `build-hash.cjs` checks the tree against `SOURCE_MANIFEST.json` and prints the build hash that every session must carry.

## Session record

`{"type":"session","sessionId","product":"talby"|"<comparison>","productVersion","buildHash","hardware":{"tier":"entry"|"performance","cpu","gpu","ramGb"},"microphone","locale":"el-GR"|"en-US","noise":"quiet"|"background-conversation","state":"cold"|"warm","mode":"standard"|"enhanced","speaker","listeningSeconds"}`

A comparison product, such as the latest public Nixi, also needs `installProvenance` with the download URL, the installer's `sha256`, the publisher signature and the reviewer. Install it only on a disposable machine, and drive it manually through normal use.

## Trial record

`{"type":"trial","sessionId","trialId","scenarioId","input":"voice"|"text-fixture","wakeExpected","wakeDetected","reference","hypothesis","entities":[...],"stages":{...ms},"action":{"matchesExpected":bool,"proof":{"source":"independent"|"engine"|"none","method","ok":bool}},"unsupported":bool,"unsupportedReason"}`

Add a `{"type":"false-activation","sessionId","at"}` record each time the product wakes during a negative session.

## Scoring rules

- The action denominator is every attempted voice trial whose scenario expects an action. A missed wake, or a trial logged without an `action` record, counts as a failure and is also reported as `actionsMissingRecord`.
- A scenario is either unsupported or attempted within a cell. Marking some trials of a scenario unsupported and attempting others makes the report invalid, and so does a `scenarioId` that is not in `scenarios.json`.
- Action success counts only when `proof.source` is `independent` and `ok` is true, and the observed action matches the expected one. If the only proof is the engine's own message, the trial is reported under `engineOnlyClaimsNotCounted`.
- Latency runs from `capture_start` to `verified` and is taken from successful trials only, as p50 and p95.
- WER is corpus-level and ignores case, accents, punctuation and the Greek final sigma. Named-entity exact match needs each entity to appear as whole words.
- Wake recall and action success are reported with Wilson 95% intervals.
- `text-fixture` trials and `unsupported` trials are counted separately and never enter headline numbers.
- A report is invalid if session identity fields are missing, stage timestamps are out of order, or Talby sessions come from more than one build.
- `coverageGaps` lists every cell of locale × noise × hardware tier that has fewer than two speakers, is missing a cold or warm session, or has no listening time.

## Independent proof per domain

| Domain | Proof |
| --- | --- |
| Timer and reminder | An external stopwatch shows the alert within 2 s of the target. The timer appears in the product's list. |
| App open | An observer process lists a new visible top-level window for the expected executable or package, with no duplicate launch. |
| Spotify (standalone and Store) | The Windows media session for Spotify reports the expected state and track or artist. A track change happens exactly once. |
| Split screen | An observer reads both window rectangles and checks the left and right halves of the same monitor's work area, ±8 px. |

These observer scripts aren't written yet. They need a Windows machine to build and validate.
