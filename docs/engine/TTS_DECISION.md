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

## Measured on Windows (Kokoro, CI, windows-latest, 22 Dec 2026)
| What | Result |
|---|---|
| Download | 92 MB int8 model + 28 MB voices |
| Load | 0.7 s, 204 MB of memory |
| Speed | 0.44 to 0.59 seconds of work per second of speech, on all four voices |
| Whole short sentence (40 characters) ready | about 1.2 s |
| Peak memory after an 863-character paragraph in one go | 1.39 GB |

Reading: fast enough to keep up once it is speaking, but **not** instant if a reply waits for its whole first sentence, and too heavy if a long text goes in at once. It is only worth shipping if the worker (a) speaks the first clause alone, (b) splits text into short pieces, which should also cap memory (to be measured), and (c) unloads when idle. Until (a) and (b) are measured, the system voice stays the default. The runner has no speakers, so voice quality is still unjudged.

## Decision, 22 Dec 2026: Supertonic 2 as an optional natural voice (CAT-A361)

Kokoro sounds a little better in public listening scores, but on the same 4-core Linux machine it needs several times longer before anything is heard. Speed is Talby's promise, so the faster one is built in and Windows voices stay the default.

| Same machine, 4 threads | "Done." ready | 26 characters | 111 characters | Download | Memory |
|---|---|---|---|---|---|
| Supertonic 2 int8, 5 steps | 0.19 s | 0.24 s | 0.43 s | 85 MB | 283 MB peak |
| Kokoro int8 | 0.84 s | 1.81 s | 5.25 s | about 120 MB | 436 MB peak |

What Talby adds on top of the model (`audio/natural_voice.py`, `src/core/natural-voice.cjs`, `src/ui/speech-out.js`):
- The model leaves up to 0.46 s of silence before a short reply. Talby removes it, so the word is heard that much sooner.
- One voice said nothing at all for "Done." with one starting noise. Every piece is checked, and a silent one is made again.
- A reply starts with a short first piece while the rest is made. Short replies said before start without being made again.
- The voice loads while the person is still speaking and gives its memory back after ten quiet minutes.
- If it fails halfway, the Windows voice continues from the first unsaid word.

It uses the ONNX Runtime and NumPy that the speech worker already ships, so the installer does not grow.

Still open: pleasantness can only be judged by ear on a real PC, and the licence limits in `docs/release/LEGAL_AND_LICENSING_REGISTER.md` must reach the terms before it is advertised or becomes the default. The Kokoro script was removed; its numbers are above.
