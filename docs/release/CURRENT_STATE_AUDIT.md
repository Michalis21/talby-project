# Talby current-state audit

28 November 2026. Source audited: r5.2 (`talby-capabilities/Talby-dev-capabilities-r5.2.zip`, sha256 `564bad8f…2143`), the newest build, which contains studio drop 5 and the 12 conversation fixes. This audit's own changes are r5.3 (see EXECUTION_CHECKPOINT.md). Windows evidence comes from the Windows test thread's runs on Mike's PC (r5.1) and from `CURRENT_STATE.md` (0.2.12 line). Nothing here is taken from earlier summaries without a matching file, test or log.

## What Talby is today

A Windows Electron app (`talby-desktop` 1.0.0-rc.46, Electron 45) with:

- a floating **pill** and a main window, voice and text input;
- a deterministic **command engine** (bilingual English/Greek) that runs 143 of 190 catalogue actions locally: apps, windows, timers, files, clipboard, media, writing, PDFs, scheduling;
- **local speech**: faster-whisper large-v3-turbo on the PC (GPU when available), optional "Hey Talby" wake word (beta, off by default);
- **on-device AI**: Qwen3-4B via llama.cpp (2.5 GB optional download), or Ollama;
- an optional **cloud gateway** (`server/`, Node 24 + SQLite) with Google sign-in, budgeted multi-provider routing (Anthropic, OpenAI, Google, and others) and Stripe subscriptions. It is **not deployed anywhere**. The shipped config has `gatewayOrigin: null` and uses Firebase only for Google sign-in;
- a marketing **website** (`site/`), not deployed.

## Feature states

| Area | State | Evidence |
|---|---|---|
| Command engine and routing | **Verified working** (tests); live on PC for core actions | 552/571 tests on Linux (2 zip-only failures, 17 Windows-only skips); PC 635/636 on r5.1; routing 0 local leaks |
| 12 conversation failures from Mike's chats | **Implemented, unverified live** | `tests/mike-fixes.test.cjs` green; PC live retest pending |
| Manual voice, cancel, follow-up | **Verified** (packaged app, synthetic audio) | 8/8 and 7/7 packaged protocols |
| Greek and English voice with a real human voice | **Implemented but unverified** | Only synthetic audio so far |
| Wake word in a quiet room | **Partially implemented** | 3/4 packaged wake checks |
| Wake word in noise | **Broken** at 5 dB SNR | Second noisy activation missed; mitigated: wake word is off by default |
| On-device AI | **Verified** on PC | Local AI answered in native smoke |
| Cloud AI (Claude, GPT, Gemini) | **Blocked by external dependency** | No API keys; gateway not hosted |
| Intelligence modes (6) | **Verified** (UI and routing) | UI checks; routing evaluation |
| Google sign-in (Firebase) | **Implemented**, earlier PC runs | Live run needs owner Firebase config check |
| Account data download and deletion | **Verified** (tests, new in r5.3) | `tests/account-rights.test.cjs` 4/4; UI 28/28 |
| Stripe subscriptions | **Implemented, test mode only** | Sandbox price and portal exist; no webhook endpoint |
| Calendar and email | **Blocked by external dependency** | Need Google and Microsoft app registration |
| Browser research actions | **Planned only / missing** | 16 of 20 browser actions not built |
| Installer, signing, auto-update | **Missing** | Portable exe only, unsigned, no updater |
| Website hosting | **Blocked** | Vercel connection lacks team approval |
| Design system | **Partially implemented** | Organic Intelligence tokens in `studio.css`; older CSS layers still loaded |
| CI | **Missing** | No GitHub repository |

## Most important discoveries

1. **There is no source repository.** The code lives in zip drops in project files and in `D:\Talby-dev` on Mike's PC. One copy (Documents\Codex Talby) was already lost on 28 Nov. This is the single biggest operational risk.
2. **Cloud intelligence has never answered a real request.** The router, budgets and failover are well tested with mocks, but no provider key exists and the gateway is not hosted. Talby today is a local assistant with an optional local LLM.
3. **The product cannot legally collect money or personal data yet** without a responsible adult as account holder and data controller (Stripe, Google OAuth verification, provider terms, privacy policy).
4. **GDPR account rights were missing.** No way to download or delete an account. Fixed in r5.3 for both the gateway and the Firebase build.
5. **Distribution is not release-grade**: unsigned portable exe, no installer, no updates. SmartScreen will warn every new user.
6. **The wake word still fails in noise.** Keeping it off by default with push-to-talk as the main entry is the right v1.0 call.
7. Engineering quality of what exists is high: strict sandboxing and CSP, budget reservations, idempotent checkout, untrusted-content handling, delete-safety locks, 0 dependency vulnerabilities.

## Connector access verified on 28 Nov

| Connector | What works | Limitation |
|---|---|---|
| GitHub | `gh` available | No repository attached or listed for this project |
| Vercel | Signed in as a Hobby user | Default team "librys" not authorised for this connection; projects cannot be listed |
| Figma | Signed in | **View** seat on a Starter team: can read, cannot create or edit files |
| Supabase | Signed in | No projects. Talby does not use Supabase (it uses Firebase + SQLite) |
| Stripe | "Librys sandbox", test mode only | Live mode not connected (correct) |
| Firecrawl | Works | Used for competitor pages |
| Linear, Notion | Not available in this session | No issues or pages written |
| Claude in Chrome | Not available in this cloud session | Browser QA done with Playwright and Electron under Xvfb instead |
