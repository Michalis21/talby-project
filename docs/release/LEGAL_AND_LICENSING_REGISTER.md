# Legal and licensing register (8 Dec 2026)

Evidence-based register for release gate F. It records what was checked, how, and what is still open. It is **not legal advice**, and nothing here certifies compliance. Items marked **Lawyer** need review by a qualified professional before public distribution. Talby has no legal entity yet; the drafts must not invent one (see OWNER_GUARDIAN_ACTIONS.md).

Status key: **OK** checked and no action needed · **Done** fixed in this round · **Open** action needed · **Lawyer** needs qualified review.

## 1. What ships inside the installer

| Item | Version | Licence (checked where) | Commercial use / redistribution | Obligations | Status |
|---|---|---|---|---|---|
| Electron (with Chromium, Node.js) | 45.0.0 | MIT; Chromium notices in `LICENSES.chromium.html` shipped by Electron | Yes | Keep Electron's `LICENSE` and `LICENSES.chromium.html` in the install folder (electron-builder does this by default) | OK, confirm on the built installer (gate H) |
| Python runtime (bundled for voice) | 3.12 embeddable | PSF License | Yes | Keep `LICENSE.txt` in the runtime folder | OK |
| faster-whisper | 1.2.1 | MIT (wheel METADATA) | Yes | Keep licence. Talby replaces its `audio.py` with a PCM-only adapter (`scripts/prepare-speech-runtime.py`), documented in the file header | OK |
| CTranslate2 | 4.8.3 | MIT (`notices/upstream/ctranslate2-LICENSE.txt`) | Yes | Keep licence | OK |
| tokenizers | 0.23.3 | Apache-2.0 (`notices/upstream/tokenizers-LICENSE.txt`) | Yes | Keep licence and NOTICE | OK |
| onnxruntime | 1.31.0 | MIT | Yes | Keep licence and ThirdPartyNotices | OK |
| pocketsphinx (wake pre-filter) | 5.0.4 | BSD-2-Clause | Yes | Keep licence | OK |
| webrtcvad-wheels | 2.0.14 | MIT (wrapper) + BSD-3 (WebRTC VAD code) | Yes | Keep both notices | OK |
| sounddevice + PortAudio | 0.5.6 | MIT / MIT-style | Yes | Keep licence | OK |
| numpy, huggingface_hub, PyYAML, httpx2, others in `notices/python-inventory.json` | see inventory | MIT, BSD, Apache-2.0, PSF-2.0; tqdm is MPL-2.0 AND MIT (file-level copyleft: shipped unmodified, source link noted) | Yes | Keep licences | Done: licence column filled from PyPI metadata on 8 Dec |
| **PyAV (`av`)** | 16.1.0 | BSD-3 wrapper, **but the Windows wheel bundles FFmpeg with libx264 and libx265 (GPL-2.0+), libopenh264, libmp3lame** (checked by listing the wheel on 8 Dec) | GPL and codec-patent obligations if shipped | **Not shipped**: `scripts/package-voice.py` excludes `av`, `av.libs` and `av-*.dist-info`, and the PCM adapter removes the import. Keep it that way | OK, and now enforced by package-guard |
| Instrument Serif font | 400 normal/italic | SIL OFL 1.1 (`notices/upstream/InstrumentSerif-OFL.txt`) | Yes, not sold alone | Ship OFL text | OK |
| Inter Tight font | latin, greek subsets | SIL OFL 1.1 | Yes, not sold alone | Ship OFL text | **Done**: `notices/upstream/InterTight-OFL.txt` added (was missing) |
| Talby mascot, logo, wordmark, scene art (`src/ui/assets`, `site/`) | — | Owner's own work (stated in earlier rounds) | — | Keep the source files and a dated record of who made them | Open: owner confirms origin of each image (A-list) |

## 2. Downloaded on first use (not in the installer)

| Item | Source (pinned) | Licence | Notes | Status |
|---|---|---|---|---|
| Speech model, standard | `Systran/faster-whisper-small` @ 536b066 | MIT (Whisper weights, OpenAI) | `notices/upstream/Whisper-LICENSE.txt` | OK |
| End-of-turn model | Smart Turn v3.2 (from the `pipecat-ai` 1.19.0 wheel), pinned by hash in `audio/turn_model.py`; sound-picture code from the same wheel, derived from Hugging Face Transformers | BSD-2-Clause (model and code, `audio/turn/LICENSE`); Apache-2.0 (the Transformers-derived part) | `audio/turn/LICENSE`, the header of `audio/turn_model.py` | OK |
| Speech model, English | `Systran/faster-whisper-small.en` (revision in `audio/speech-english-manifest.json`) | MIT (Whisper weights, OpenAI) | `notices/upstream/Whisper-LICENSE.txt`; used when English is the only spoken language | OK |
| Speech model, enhanced | `dropbox-dash/faster-whisper-large-v3-turbo` @ 0a363e9 | MIT (conversion of OpenAI whisper-large-v3-turbo, MIT) | Third-party conversion: keep the pinned SHA-256 | OK |
| On-device AI model | `unsloth/Qwen3-4B-Instruct-2507-GGUF` Q4_K_M @ a06e946 | Apache-2.0 (Qwen3-2507 release; `notices/upstream/Qwen-LICENSE.txt`) | Unsloth quantisation of Alibaba's model; Apache-2.0 permits commercial use | OK |
| llama.cpp runtime (CPU, Vulkan) | b11852 release zips | MIT (`notices/upstream/llama-cpp-LICENSE.txt`) | | OK |
| NVIDIA CUDA/cuDNN runtime (optional GPU speech) | PyPI wheels, cuBLAS 12.4.5.8, cuDNN 9.5.1.17 | NVIDIA proprietary EULAs | Downloaded from PyPI to the user's PC, not redistributed by Talby | Lawyer: confirm on-demand download from PyPI is outside the redistribution terms |
| Speech synthesis | Windows voices through the browser speech API | Part of Windows | Nothing redistributed | OK |
| Natural voice (optional, off until the person asks for it) | Supertonic 3 int8, `sherpa-onnx-supertonic-3-tts-int8-2026-05-11` from the sherpa-onnx GitHub release (hashes in `audio/voice-natural-manifest.json`) | Code MIT (`notices/upstream/Supertonic-LICENSE.txt`); model OpenRAIL-M per its README (`notices/upstream/OpenRAIL-M-LICENSE.txt`, reference text) | Commercial use is allowed, but its Attachment A limits must reach users through Talby's terms. Item (l) excludes medical advice, which matters when a health answer is read aloud; the licensor may also restrict misuse remotely | **Lawyer and owner**: add the use limits to the terms, and compare the reference text with the licence on the model's own page (that site can't be reached from the build machine), before it is advertised or made the default |

**Not used**, so their restrictions don't apply: openWakeWord pretrained models (CC BY-NC-SA 4.0), Piper voices, Porcupine, any cloud speech API. A test should keep it that way (see section 6).

## 3. Cloud providers (optional, user-owned)

| Provider | How Talby uses it | Terms to respect | Status |
|---|---|---|---|
| OpenRouter | User signs in with their own account; requests use the user's key and free models | User must meet OpenRouter's age and terms; underlying model providers may log prompts on free routes | Open: say in the sign-in screen that free models may log prompts (privacy policy draft says it) |
| Google sign-in | Identity only | Google API Services User Data Policy; OAuth consent screen verification before public launch | Open (owner, B-list) |
| GitHub Releases, Hugging Face | Download hosts | Public downloads, no account | OK |

## 4. Brand and trademark (searched 8 Dec 2026)

- WIPO Global Brand Database, word "TALBY": 2 results. **KDDI (Japan), class 9, registered until 2034** (a KDDI phone brand, Japan only). Spectrum Brands (US), class 11 plumbing, cancelled Jan 2026. No EUIPO or Greek national mark found.
- USPTO: only the cancelled plumbing mark. No live US mark.
- **Unregistered use found:** "Talby" AI app at gettalbyapp.store (AI for billing errors, Instagram @gettalbyapp). Same name, also AI software. Earlier use may give them rights in some countries even without registration.
- Risk: medium. Not a blocker for a free private preview. **Lawyer** before paid or wide launch: clearance in the EU and US for classes 9 and 42, and decide whether to file an EUIPO application (about €850 for one class; owner decision, costs money).
- Competitor names appear only in internal research docs, not in the app or website. The website must not use competitor logos or imply partnerships. Status: OK in current copy (checked `site/index.html` for ChatGPT, Claude, Gemini, Nixi, Cowork: none).

## 5. Privacy and AI transparency (EU)

- **GDPR:** data stays on the PC by default (voice, transcripts, memory, files). Data map: `PRIVACY_AND_DATA_MAP.md`. New in this round: imported memory facts are stored in the encrypted personal memory, can be removed one by one, are never sent anywhere except as context to the on-device model or, if the user turned it on, their own OpenRouter route. Health, beliefs, sexuality, contact details, credentials and ID numbers are dropped before review (GDPR art. 9 categories plus identifiers). Status: Done in code; the privacy policy draft needs one paragraph on imported facts (Open).
- **EU AI Act art. 50** (transparency for systems that interact with people; applies from 2 Aug 2026): Talby must make clear it is an AI. The app names itself an AI assistant in onboarding and the website. **Lawyer:** confirm wording and whether synthetic speech needs marking; check the status of the Digital Omnibus changes to the AI Act timeline before relying on any date.
- **Age:** OpenRouter and Google require users to meet their minimum ages. The owner is under 18, so account, payment, store and legal steps need the guardian (B-list). Talby must not offer cloud sign-in to users below the provider's age. Status: Open (terms draft states 16+ for the cloud route; lawyer to confirm).

## 6. Guards added or still needed

- Done: Inter Tight OFL notice.
- Done: `scripts/package-guard.cjs` (runs before every build) now refuses to package PyAV (`av`, `av.libs`) or any openWakeWord or Piper file. Test: `tests/package-guard.test.cjs`.
- Done: licence column in `notices/python-inventory.json` (PyPI metadata, 8 Dec).
