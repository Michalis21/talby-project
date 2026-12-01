# Privacy and data map

Not legal advice. A responsible adult owner and a qualified professional must review this before publication.

| Data | Where it lives | Sent to | Why | Retention | User control |
|---|---|---|---|---|---|
| Microphone audio | RAM on the PC | **Nobody** | Transcription on device | Not stored | Mic off, wake word off by default |
| Transcripts, conversations | Local profile (`%APPDATA%\talby-desktop`) | Cloud provider only for a cloud-routed request (request text and bounded recent turns) | Answering | Until the user deletes | Delete chats, export conversation |
| Personal memory | Local, encrypted vault | Cloud only as context when the user allows | Personalisation | Until deleted | Memory panel export/erase |
| Files in granted folders | User's disk | Cloud only if the user asks a cloud question about that file | File tasks | Not copied | Revoke folder access |
| Shared browser tabs | Chrome | Cloud only when asked about them | Browser help | Not stored | Stop sharing |
| Google identity (email, name, id) | Firebase Auth (Google) | Google | Sign-in | Until account deletion | **Delete account (new)** |
| Gateway account and usage metadata (no prompts; a hash only) | Gateway SQLite | – | Allowance, billing, abuse limits | Requests 93 days, events 180 days | **Download my data, Delete account (new)** |
| Payment details | Stripe | Stripe | Subscription | Stripe's legal retention | Customer portal |
| Model downloads | Hugging Face, GitHub, PyPI (nvidia wheels) | Those hosts see the PC's IP | Fetch models | – | Optional downloads |

## Processors to list in the privacy policy
Google (Firebase Auth), Stripe, Anthropic, OpenAI, Google (Gemini, if enabled), any other enabled model provider, the gateway host, Vercel (website).

## Principles applied in code
Local first; no analytics; no audio leaves the device; prompts not stored server-side; storage limitation by automatic cleanup; access and erasure endpoints; source label on every answer (EU AI Act Art. 50 transparency).

## Open (needs the guardian)
Controller identity; minimum age (Greece sets 15 for consent to online services, Law 4624/2019 Art. 21; other EU countries 13–16; decide with counsel); provider DPAs; privacy policy and terms URLs, which must also be set in the Stripe portal.
