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

Finn is the voice people get first when they ask for a natural one: chosen by ear by the owner from all four on 22 December 2026.

Still open: the licence limits in `docs/release/LEGAL_AND_LICENSING_REGISTER.md` must reach the terms before the natural voice is advertised or becomes the default. The Kokoro script was removed; its numbers are above.

## Corrected the same day: Supertonic 3 replaces Supertonic 2 (CAT-A367)

The speed numbers above were right, but the earlier check only counted wrong words in six long replies. Fifteen everyday sentences showed the real problem: version 2 swallows small words ("Your battery, 80%"). Slowing it down or giving it more steps did not help. Version 3 has the same interface and does not do it.

Fifteen sentences and 21 common short replies, understood exactly by Whisper small.en on the same 4-core Linux machine:

| Voice | Sentences right, version 2 | Sentences right, version 3 | Short replies right, version 3 |
|---|---|---|---|
| Coral (2) | 12 of 15 | 15 of 15 | 21 of 21 |
| Marina (3) | 6 of 15 | 15 of 15 | 20 of 21 |
| Finn (7) | not measured | 14 of 15 | 20 of 21 |
| Reef (8) | 9 of 15 | 15 of 15 | 20 of 21 |

The miss in the short replies is "Opened Chrome", heard as "Open Chrome"; the Windows voice misses it too ("Opened crow").

| 2 threads | "Done." | 32 characters | 111 characters | Download | Memory |
|---|---|---|---|---|---|
| Version 3 as published | 0.51 to 0.56 s | 0.65 to 0.75 s | 1.27 s | 129 MB | about 345 MB |
| Version 3 in Talby | 0.33 to 0.38 s | 0.45 to 0.53 s | 1.09 to 1.25 s | 129 MB | about 490 MB |

The gain comes from unpacking the compressed weights once instead of on every step. It is still slower than version 2 (about 0.2 s for "Done."), which is why the words Talby says most, and replies that are already certain, are made ahead.

Numbers are turned into words first (`audio/spoken_numbers.py`), because even version 3 read "-3 degrees" as "3 degrees" and "1,250" as "11050".

Upkeep: Supertone has archived the project, so no fixes will come. The files are pinned by hash and come from the sherpa-onnx release.
