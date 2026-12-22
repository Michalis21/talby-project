# Offline neural voice: decision note (21 Dec 2026, engine thread)

Goal: four consistent presets (two female, two male) for Free and Premium, offline, English first. Greek stays on the system voice and is labelled as such.

| Candidate | Licence (checked on the model card, 21 Dec) | Size and speed (upstream claims, not Talby measurements) | Languages | Verdict |
|---|---|---|---|---|
| Kokoro 82M | Apache-2.0, model and voices; 28 English voices | 82M parameters, ~327 MB `.pth` (an ONNX int8 build is smaller); real-time factor under 1 on ordinary CPUs | English (other languages in newer packs, not needed) | **Default candidate.** Clean rights, no gate, no attribution burden beyond the licence text |
| Pocket TTS (Kyutai) | CC-BY-4.0, **gated on Hugging Face** (terms must be accepted and a prohibited-use clause applies); voices are cloned embeddings | 100M parameters, ~200 ms to first audio, ~6x real time on a laptop CPU | en, fr, de, pt, it, es (no Greek) | **Second finalist**, only if its ship terms allow bundling the weights; needs attribution and per-voice rights review |
| Qwen3-TTS 0.6B | not checked | heavier | — | Only if both above fail on quality |
| System voices | OS | instant | OS-dependent | Stays as the fallback and the Greek path |

## Presets (proposal, to be auditioned on a real PC)
Two female and two male Kokoro voices with the clearest articulation, picked by listening on the target machine, not by the model card. Voice identity stays fixed; speed, volume and style are separate controls.

## What must be measured on Windows before anything ships
First audible sample (p50/p95), real-time factor, peak memory, idle memory after unload, interruption stop time, long-paragraph stability, loudness match with the system voice. These can only be produced on a PC; the CI runner has no speakers.

## Integration shape (no renderer rewrite)
A provider interface behind `speechEngine` in `src/main.cjs`: `voices()`, `speak()`, `stop()` stay the same; a local worker produces PCM in small chunks, one playback owner drains a bounded queue, `stop()` flushes it. `src/ui/speech-out.js` stays the fallback. Never show "offline" while a cloud voice is used.

## Measured on Windows (CI, windows-latest, 22 Dec 2026, `audio/spikes/kokoro_bench.py`)
| What | Result |
|---|---|
| Download | 92 MB int8 model + 28 MB voices |
| Load | 0.7 s, 204 MB of memory |
| Speed | 0.44 to 0.59 seconds of work per second of speech, on all four voices |
| Whole short sentence (40 characters) ready | about 1.2 s |
| Peak memory after an 863-character paragraph in one go | 1.39 GB |

Reading: fast enough to keep up once it is speaking, but **not** instant if a reply waits for its whole first sentence, and too heavy if a long text goes in at once. It is only worth shipping if the worker (a) speaks the first clause alone, (b) splits text into short pieces, which should also cap memory (to be measured), and (c) unloads when idle. Until (a) and (b) are measured, the system voice stays the default. The runner has no speakers, so voice quality is still unjudged.

## Next
1. Measure first-clause latency and memory with short pieces (extend `audio/spikes/kokoro_bench.py`).
2. Matched benchmark on a Windows PC (owner or CI with a loopback capture).
3. Decide the four presets by listening.
