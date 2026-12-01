# Talby release-readiness master register

Single source of truth for release readiness. Re-scored 01 December 2026 against r7.3 on GitHub (1.0.0-rc.47-dev.23). The CSV next to this file holds the same rows for sorting.

**330 items.** Verified: 84, Implemented: 172, In progress: 4, Not started: 32, Blocked: 38.

**Readiness score:** 62% overall, 79% for P0 (Verified counts 1, Implemented 0.7, In progress 0.3, Not started and Blocked 0). **Open P0 items:** 61, of which Blocked 9 (owner or guardian actions).

| Priority | Verified | Implemented | In progress | Not started | Blocked |
|---|---|---|---|---|---|
| P0 | 63 | 49 | 3 | 0 | 9 |
| P1 | 20 | 112 | 1 | 4 | 6 |
| P2 | 1 | 11 | 0 | 28 | 23 |

Evidence keys: **T** = cloud Linux tests; **PC** = Windows run on Mike's PC; **CS** = CURRENT_STATE.md measurements; **CONN** = connector checks; **CI** = GitHub Actions run (Linux or windows-latest). "Verified" always names its evidence. "Implemented" means code and automated tests exist but no live Windows evidence yet.

Gate rule: no P0 may be open at publish. P0 items that are **Blocked** are listed with their owner action in OWNER_GUARDIAN_ACTIONS.md.

## Changes in this re-score (r7.3 on GitHub (1.0.0-rc.47-dev.23))

- ACT-007: Not started → Implemented
- CAT-A091: Not started → Implemented
- CAT-A092: Not started → Implemented


## Repository & source control

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| REPO-001 | One canonical source repository exists (GitHub, private) holding the full Talby tree, not zip drops | P0 | Implemented | CONN 1 Dec: private repository Michalis21/talby-project holds the full r7.3 tree plus the files the zips had left out; saved to the Talby project for every thread. Branch protection and rulesets need GitHub Pro for private repositories, so main is protected by convention (changes by pull request with green CI) | Owner creates or attaches repo | Repo attached, default branch protected, r5.3 pushed | Lost work (Documents\Codex Talby was lost 28 Nov) |
| REPO-002 | Every release candidate is identified by an exact source hash or commit | P0 | Implemented | SOURCE_MANIFEST.json regenerated for every build, r6.9 included (0 mismatched); scripts/benchmark/build-hash.cjs |  | Manifest regenerated for r5.3 and matches tree | Untraceable builds |
| REPO-003 | Off-machine backup of the source exists in two places | P0 | Verified | CONN 1 Dec: private GitHub repository Michalis21/talby-project (r7.3 onward, every change by pull request) plus every build zip, patch and SHA256 in project files | Repo | Repo + project-files copy both current | Single point of loss |
| REPO-004 | Secret scanning and push protection enabled on the repository | P1 | Blocked | Secret scanning and push protection on private repositories need the paid GitHub Secret Protection add-on. CI runs npm audit; REPO-005 grep stays the guard | Repo | GitHub settings show both enabled | Leaked keys |
| REPO-005 | No secrets committed in source | P0 | Verified | T: grep for sk_live/sk_test/sk-ant/private keys found none; Firebase web key is public by design |  | Scan clean | Credential leak |
| REPO-006 | Firebase web API key restricted to Identity Toolkit and Secure Token APIs | P1 | Blocked | src/service-config.json carries the public key; restriction is a Google Cloud console setting | Owner Google Cloud access | Key restrictions visible in console | Quota abuse on the Firebase project |
| REPO-007 | Snapshot zips include all files the tests need (server admin assets, release-acceptance script) | P2 | Verified | CI 1 Dec: restored scripts/check.cjs, preview.cjs, seal-*.cjs, release-acceptance.cjs, server/admin, docs/release-1.0, browser extension files (byte-exact to src/browser-resources.json) and tests/fixtures/desktop/WindowFixture.cs; the zip-only failures are gone |  | Full suite green from the zip alone | Misleading red results |
| REPO-008 | Dependency audit clean for app and gateway | P0 | Verified | T: npm audit 0 vulnerabilities (app, gateway) |  | Re-run per release | Known CVEs shipped |
| REPO-009 | Electron on a supported major version | P0 | Verified | package.json electron 45.0.0 |  | Within the latest three majors at release | Unpatched Chromium |
| REPO-010 | Continuous integration runs the suite on a Windows runner per push | P1 | Verified | CI 1 Dec: .github/workflows/ci.yml green on main (Linux engine/gateway/audio, Linux rendered UI and Electron, windows-latest helpers + full suite); stale C# helpers are rebuilt and committed by the Windows job | Repo | Green Windows workflow on main | Regressions reach the PC unseen |

## Core engine & routing

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CORE-001 | Engine test suite passes on Windows | P0 | Verified | CI windows-latest 1 Dec: 765/765, 0 skipped (every Windows-only test); Linux 748 pass, 17 Windows-only skips; PC 635/636 (r5.1) |  | PC rerun of r5.3 green | Regressions |
| CORE-002 | Utterance routing fixtures 100% correct | P0 | Verified | T: evaluate-routing, Local only leaks to cloud: 0 |  | No failures | Wrong action executed |
| CORE-003 | Deterministic decision latency p95 under 50 ms | P1 | Verified | T: evaluate-actions p50 0.79 ms, p95 31.4 ms |  | p95 < 50 ms | Sluggish simple commands |
| CORE-004 | Simple local commands never wait for a cloud model | P0 | Verified | T: routing paths deterministic 12/12 in every mode |  | Fixture shows deterministic path | Latency and cost |
| CORE-005 | Local-only mode never sends anything to the cloud | P0 | Verified | T: Local only leaks to cloud: 0 |  | 0 leaks | Privacy breach |
| CORE-006 | Mike's 12 conversation failures fixed with regression tests (EN and EL) | P0 | Implemented | tests/mike-fixes.test.cjs passes on Linux | PC live retest | Each phrase retried live on the PC | Visible failures in daily use |
| CORE-007 | Follow-up context keeps the named song or file across turns | P1 | Implemented | mike-fixes test 6 | PC live retest | Live retest passes | Loops on "Which player" |
| CORE-008 | Clarifying questions never loop more than once | P1 | Implemented | followup-session tests |  | Test plus live check | User frustration |
| CORE-009 | Cancellation stops the current task and any queued voice request | P0 | Verified | CS: packaged manual/cancel/replacement voice 8/8 |  | Live cancel works | Runaway actions |
| CORE-010 | External actions are never duplicated on retry or model switch | P0 | Verified | T: interrupted dispatch never replayed test; duplicate request id refused (409) |  | Tests pass | Double sends or purchases |

## Actions (190 catalogue, summary)

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| ACT-001 | Each of the 190 catalogue actions has an honest status in capabilities/registry.json | P0 | Verified | T: registry 190 entries: 14 verified, 129 implemented, 23 not started, 4 planned, 20 blocked |  | Registry and code agree | Misleading claims |
| ACT-002 | Every v1.0 P0 action is VERIFIED live on Windows, not only implemented | P0 | In progress | 24 of 190 actions verified (capabilities/registry.json); scripts/live-actions-check.cjs adds 10 live Windows checks per PR (29 phrases, EN and EL). Hardware-bound controls (volume, brightness, battery, radios) need the PC test A-3 | PC testing | All v1.0 P0 actions verified with evidence | Broken core features at launch |
| ACT-003 | Unbuilt actions answer honestly instead of inventing a refusal or fake result | P0 | Implemented | mike-fixes 5 (Chrome tabs), registry limitations text |  | Live check of 5 unbuilt phrases | Hallucinated capability |
| ACT-004 | Calendar actions (A132–A140) work with Google and Microsoft accounts | P2 | Blocked | Need OAuth app registration and verification | Owner app registration | Live calendar read and create in a test account | Missing headline feature |
| ACT-005 | Email actions (A152–A160) work with Gmail and Outlook | P2 | Blocked | Restricted Gmail scopes need Google security assessment | Owner app registration | Live search in a test mailbox | Missing headline feature |
| ACT-006 | Browser research actions (A115–A131) work through the Chrome connection | P2 | Not started | registry |  | Live cited summary of two tabs | Weaker than competitors |
| ACT-007 | Screenshot OCR and search (A091–A092) | P2 | Implemented | A091 and A092 implemented with Windows OCR on this PC (src/core/screen-text.cjs, tests/screen-text.test.cjs, real OCR test on windows-latest) |  | Live OCR of a screenshot |  |

## AI intelligence & routing

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| AI-001 | Six intelligence modes (Automatic, Quality, Fast, Cost, Local only, Manual) work and persist | P0 | Verified | T: UI check intelligence modes 1280/390; intelligence-modes tests |  | Checks pass | Confusing settings |
| AI-002 | Router chooses the cheapest route that meets the task quality need | P1 | Implemented | T: hybrid-engine, gateway-intelligence tests | Live keys | Benchmark with real providers | Overspend or poor answers |
| AI-003 | Escalation to a stronger model is visible in the answer | P1 | Verified | T: UI check "moved to a stronger model to finish" |  | Check passes | Opaque behaviour |
| AI-004 | Provider failover keeps context and does not repeat actions | P1 | Implemented | T: gateway tests with mocked providers | Live keys | Live outage drill | Lost answers |
| AI-005 | Model registry prices checked against official pricing pages | P1 | Implemented | server/model-registry.json verifiedAt 2026-11-28 (one entry 2026-10-24) |  | Every entry verified within 30 days of launch | Wrong cost accounting |
| AI-006 | Real Anthropic, OpenAI and Gemini calls succeed through the gateway | P0 | Blocked | No API keys in any environment | Owner API keys and billing | One live answer per provider recorded | Cloud AI does not work at launch |
| AI-007 | Gemini API use is commercially eligible for the owner (age and terms) | P0 | Blocked | Gemini API terms require the developer to be 18+ in many cases | Guardian | Guardian accepts terms or provider dropped | Terms breach |
| AI-008 | Prompt caching used for stable prefixes (Anthropic cache_control, OpenAI automatic) | P1 | Implemented | server/providers.cjs anthropicCacheable | Live keys | Cached token counts appear in usage | Higher cost |
| AI-009 | Per-request budget reservation prevents overspend | P0 | Verified | T: reserve/settle tests; budget and capacity errors |  | Tests pass | Runaway cost |
| AI-010 | Cost per successful task measured | P1 | Implemented | server financials endpoint; AI_USAGE_TELEMETRY.md | Live keys | Report from a live week | Unknown unit economics |
| AI-011 | On-device AI (2.5 GB) installs, answers and idles out | P0 | Verified | CS: local AI answered on PC; local-ai-idle tests |  | PC check | No offline answers |
| AI-012 | Ollama detected and usable as local engine | P2 | Implemented | T: ollama tests |  | Live check with Ollama installed |  |
| AI-013 | Answers show where they came from (PC, cloud, model) | P1 | Verified | T: UI check "answers show where they came from" |  | Check passes | Trust |

## Voice & speech

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| VOICE-001 | Push-to-talk shortcut starts listening with visible feedback under 150 ms | P0 | Implemented | pill listening state; no measured latency on PC | PC measurement | p95 < 150 ms on PC | Feels slow |
| VOICE-002 | Manual voice capture, cancel and replacement work in the packaged app | P0 | Verified | CS: verification/packaged-voice-protocol-0.2.12.json 8/8 |  | Evidence recorded as described | Broken core loop |
| VOICE-003 | Follow-up listening works without the wake word | P1 | Verified | CS: packaged follow-up 7/7 |  | Evidence recorded as described |  |
| VOICE-004 | Greek voice commands recognised | P0 | Verified | CS: exact Greek 23-minute timer recognised (synthetic audio) | Human test | Human Greek test on PC mic | Primary language fails |
| VOICE-005 | English voice commands recognised | P0 | Implemented | Synthetic only | Human test | Human English test on PC mic |  |
| VOICE-006 | Mixed Greek-English utterances handled | P1 | Implemented | command-language tests (text) | Human test | 10 mixed phrases on PC mic |  |
| VOICE-007 | Wake word "Hey Talby" works in a quiet room | P1 | Verified | CS: packaged wake 3/4, quiet activation passes | Human test | Human trial 20 attempts >= 90% |  |
| VOICE-008 | Wake word works in a noisy room (5 dB SNR) | P1 | Blocked | CS: second noisy activation fails; wake word is a beta setting, off by default | Real-room recordings | >= 80% at 5 dB | Missed activations; mitigated by off-by-default |
| VOICE-009 | Wake word false activations under 1 per hour of normal speech | P1 | Not started | No long-run negative test | PC overnight run | Measured rate | Privacy annoyance |
| VOICE-010 | Enhanced voice ready time after launch measured | P1 | Verified | CS: 11–59 s across runs; first start slow |  | p95 < 20 s target | Slow first command |
| VOICE-011 | Only one speech worker runs at a time | P0 | Verified | CS: exactly one worker per sample |  | Evidence recorded as described | Memory and CPU waste |
| VOICE-012 | Microphone audio never leaves the PC | P0 | Verified | Architecture: local Whisper worker; account dialog states it |  | Network capture during voice shows no audio upload | Privacy |
| VOICE-013 | Audio device change (unplug headset) recovers | P1 | Implemented | r6.2 voice patch: headset change recovery with tests. Needs a real unplug test on the PC | PC test | Capture resumes on default device | Silent failure |
| VOICE-014 | Speech output reads answers aloud and "Read that" works | P1 | Implemented | mike-fixes 10 | PC live retest | Live retest |  |
| VOICE-015 | Dictation types into the focused app with corrections word list | P1 | Implemented | dictation tests; UI check dictation settings | PC live test | Live dictation into Notepad |  |
| VOICE-016 | Voice latency stages logged (capture, endpoint, transcription, routing, first token, first speech) | P1 | Implemented | voice-health.cjs; benchmark scripts | PC run | VOICE_PERFORMANCE_REPORT with p50/p95 from 30 human runs | Unknown speed |
| VOICE-017 | First speech model download shows progress, resumes, retries, checks disk space and explains failures | P0 | Implemented | audio/install_model.py resume + reason codes; StandardSpeech retries; tests/standard-speech.test.cjs, audio/tests/test_install_model_resume.py (6). Needs a real first-run download on the PC |  | Plain progress and recovery on a dropped connection | First-run abandonment |

## Desktop (Windows)

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| WIN-001 | Single instance only | P0 | Verified | CI 1 Dec (installer.yml): with the installed app running, a second launch hands over and exits in 0.3 s while the first keeps running |  | Second launch focuses the first | Duplicate assistants |
| WIN-002 | Floating pill positions correctly on multiple monitors and on display change | P1 | Implemented | display-metrics-changed handler | PC with 2 monitors | Manual check | Pill off-screen |
| WIN-003 | High-DPI (125%, 150%, 200%) renders crisply | P1 | Implemented | scripts/electron-dpi-check.cjs: real app at 125/150/200% scaling, 27/27 on r6.7 (simulated display). Needs a real high-DPI laptop | PC test | Screenshots at each scale | Blurry UI |
| WIN-004 | Sleep, resume and lock pause and resume local services | P1 | Implemented | powerMonitor handlers | PC test | Resume check | Stuck mic |
| WIN-005 | Tray menu Quit fully exits within 5 s | P0 | Verified | CI 1 Dec (installer.yml): installed app quits fully in 0.36-0.40 s through requestQuit, the same function the tray and File menu Quit call (quitFromMenu); the tray click itself is not automated | PC test | Measured exit time | Zombie processes |
| WIN-006 | Focus and split real windows | P1 | Verified | PC: smoke focus and split verified r5.1 |  | Evidence recorded as described |  |
| WIN-007 | Native desktop smoke passes | P0 | Verified | PC: smoke 155/157 r5.1 |  | r5.3 rerun |  |
| WIN-008 | Clean start on a fresh Windows user profile | P0 | Verified | CI 1 Dec (installer.yml): the NSIS build installed silently on a clean windows-latest account; first normal start creates the standard profile in 0.3 s and keeps running; the installed app passes the native smoke 157/157 on a fresh profile | Second Windows account or VM | First-run completes on a fresh profile | Broken first launch for every new user |
| WIN-009 | Windows 10 22H2 and Windows 11 both supported or support stated | P1 | Verified | CI 1 Dec: full suite 766/766 on windows-2022 (Windows Server 2022, build 20348, the Windows 10 21H2 code base) after every merge, besides windows-latest; supported: Windows 10 22H2 and Windows 11, 64-bit, stated in KNOWN_LIMITATIONS.md |  | Test or statement | Support burden |
| WIN-010 | Crash recovery restores the last conversation | P1 | Implemented | atomic-store tests |  | Kill test on PC | Data loss |

## Installer, signing & updates

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| PKG-001 | Proper installer (NSIS or MSIX) with Start menu entry and uninstaller | P0 | Verified | PC r6.4: npm run dist built Talby-Setup (217 MB) and installed on Mike's PC; CI 1 Dec: unsigned NSIS build installs silently on a clean account with Start menu and desktop shortcuts and an uninstaller (installer.yml) |  | Install, launch, uninstall on a clean VM | Unprofessional distribution |
| PKG-002 | Executable code-signed with a trusted certificate | P0 | Blocked | Unsigned; SmartScreen will warn | Owner/guardian buys certificate or uses Azure Trusted Signing | signtool verify passes | SmartScreen blocks most users |
| PKG-003 | Version information (product, company, file version) embedded | P1 | Implemented | electron-builder metadata, appId com.talby.desktop |  | File properties show values |  |
| PKG-004 | Automatic updates with signature check | P1 | Implemented | src/core/updater.cjs: Ed25519-signed latest.json, SHA-512 check twice, newer versions only; tests/updater.test.cjs (10). Off until owner key and https feed (A-7, B-6) | Signing, hosting | Update from N-1 to N on a VM | Users stuck on buggy builds |
| PKG-005 | Upgrade from an earlier version preserves chats and settings | P0 | Verified | CS: 0.2.11->0.2.12 preserved 131 messages / 3 chats |  | Repeat for 1.0 | Data loss |
| PKG-006 | Uninstall removes the app and explains how to remove user data | P1 | Implemented | CI 1 Dec: silent uninstall removes the app and both shortcuts and keeps talby.json (installer.yml). The note explaining where data was kept (scripts/nsis/installer.nsh) shows only in an interactive uninstall, which is not automated | Installer | Uninstall leaves only documented AppData | Privacy complaints |
| PKG-007 | SHA-256 checksums published with each artifact | P1 | Implemented | SHA256.txt pattern exists |  | Checksum file per release | Tampered downloads |
| PKG-008 | Microsoft Store submission prepared | P2 | Not started | MICROSOFT_STORE.md | Owner partner account | Package validated |  |
| PKG-009 | Installed Talby finds an existing profile and offers to use it with a backup and no data loss | P0 | Implemented | src/core/profile-location.cjs; tests/profile-location.test.cjs (5); UI checks. Needs Mike to switch to D:\Talby-dev\current\profile on the PC |  | Existing conversations and memory open in the installed app | Lost user data on upgrade |
| PKG-010 | Second launch of the portable exe hands off to the running copy instead of extracting again | P1 | Implemented | scripts/nsis/portable-handoff.nsh, src/core/portable-instance.cjs, tests/portable-handoff.test.cjs; template validated by electron-builder |  | Second launch focuses the open window | Two copies on one profile |
| PKG-011 | Installer download is small enough: the speech model downloads on first voice use instead of shipping inside | P1 | Verified | PC r6.4: installer 217 MB, portable 192 MB (speech model removed from extraResources); dist:offline keeps a full build |  | Installer under 250 MB | Abandoned downloads |

## Accounts & authentication

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| AUTH-001 | Google sign-in through Firebase works end to end | P0 | Implemented | firebase-account.cjs; earlier PC runs | Owner Firebase config | Live sign-in on PC | No accounts |
| AUTH-002 | Sign-out revokes the session on device and server | P0 | Verified | T: gateway signOut tests |  | Evidence recorded as described | Session theft |
| AUTH-003 | Refresh tokens rotate and reuse kills the family | P0 | Verified | T: store.refresh reuse deletes family |  | Evidence recorded as described | Session theft |
| AUTH-004 | Users can download a copy of their account data | P0 | Verified | NEW r5.3: GET /v1/account/export, Firebase export, Download my data button; tests/account-rights 4/4; UI 28/28 |  | Live export on PC | GDPR Art. 15/20 |
| AUTH-005 | Users can delete their account in the app | P0 | Verified | NEW r5.3: POST /v1/account/delete with typed confirmation, refuses while Premium is active; Firebase accounts:delete | Live Firebase test | Live deletion of a test account | GDPR Art. 17 |
| AUTH-006 | Deleted account cannot be used and signing in again creates a fresh account | P0 | Verified | T: account-rights test |  | Evidence recorded as described |  |
| AUTH-007 | Auth errors are plain and recoverable | P1 | Implemented | auth.cjs messages |  | Live cancel and expired-link checks |  |
| AUTH-008 | Sign-in is optional; local features work without an account | P0 | Verified | Account dialog "Talby Local"; T: UI |  | Evidence recorded as described | Forced sign-up |
| AUTH-009 | Rate limits on sign-in, refresh, export and delete | P0 | Verified | server/http.cjs authLimits (export 20/min, delete 10/min added) |  | Evidence recorded as described | Brute force |

## Payments (Stripe)

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| PAY-001 | Stripe stays in test mode until the owner approves live | P0 | Verified | CONN: only "Librys sandbox" (livemode false); code refuses live without production gate |  | Evidence recorded as described | Real charges |
| PAY-002 | Sandbox price matches the launch offer (EUR 14.99/month, tax inclusive) | P1 | Verified | CONN: price_1UdUke... 1499 eur month inclusive; plan-policy LAUNCH_OFFER |  | Evidence recorded as described | Wrong price |
| PAY-003 | Customer portal configured with cancel at period end | P1 | Verified | CONN: bpc_1UdUkf... cancel at_period_end, invoice history |  | Evidence recorded as described |  |
| PAY-004 | Portal shows privacy and terms URLs | P1 | Not started | CONN: privacy_policy_url and terms_of_service_url null | Published legal pages | Both URLs set | Consumer-law gap |
| PAY-005 | Webhook endpoint registered for the hosted gateway | P0 | Blocked | CONN: no webhook endpoints in sandbox | Hosted gateway URL | Test webhook delivers and subscription activates | Paid users stay Free |
| PAY-006 | Checkout idempotent and duplicate-safe | P0 | Verified | T: billing idempotency keys checkout:user:slot:price |  | Evidence recorded as described | Double charges |
| PAY-007 | Live payments need a responsible adult account holder | P0 | Blocked | Stripe requires an adult; owner is a minor per project notes | Guardian | Guardian-owned or guardian-approved account | Account closure |

## Security

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| SEC-001 | Renderer windows sandboxed with context isolation and no Node integration | P0 | Verified | src/main.cjs BrowserWindow webPreferences |  | Evidence recorded as described | RCE |
| SEC-002 | Strict Content Security Policy on app pages | P0 | Verified | src/ui/index.html CSP default-src self |  | Evidence recorded as described | XSS |
| SEC-003 | Gateway sends security headers (CSP, nosniff, frame deny, no-referrer) | P0 | Verified | server/http.cjs |  | Evidence recorded as described |  |
| SEC-004 | Admin endpoint requires a strong operator token, constant-time compare | P0 | Verified | server/admin.cjs; T: hybrid-engine (403 for consumer sessions) |  | Evidence recorded as described | Data exposure |
| SEC-005 | Web pages, files and emails treated as untrusted (prompt injection) | P0 | Implemented | browser-source/document tests; untrusted wrapping |  | Red-team set of 20 injections | Agent hijack |
| SEC-006 | The model cannot grant itself permissions; folder and extension access gated by the app | P0 | Verified | T: folder-access, extension-policy tests |  | Evidence recorded as described | Unauthorised file access |
| SEC-007 | Destructive actions need explicit confirmation | P0 | Verified | T: scheduled ACTION_VERB guard; plan review runs only on Run plan (UI check) |  | Evidence recorded as described | Data loss |
| SEC-008 | Delete-folder safety lock in test and file tools | P0 | Verified | safe-temp tests; link-guard |  | Evidence recorded as described | Repeat of the 28 Nov folder loss |
| SEC-009 | Secrets stored with Windows DPAPI (safeStorage) | P0 | Implemented | safeStorage in main.cjs |  | Inspect stored session file is encrypted | Token theft |
| SEC-010 | Logs contain no tokens, prompts or personal data | P1 | Implemented | Reviewed r6.8: the desktop app writes no log files (stderr only); the gateway logs fixed event codes and error categories. tests/log-hygiene.test.cjs fails if any console call names tokens, prompts, messages, transcripts or emails, or if a log file is opened |  | Log scan of a day of use | Privacy |
| SEC-011 | Formal threat model written | P1 | Implemented | docs/release/SECURITY_THREAT_MODEL.md (r5.3) |  | Reviewed |  |
| SEC-012 | OWASP ASVS 5.0 level 1 self-assessment for the gateway | P1 | Implemented | docs/release/GATEWAY_ASVS_L1_SELF_ASSESSMENT.md: no level 1 code gaps; 4 deployment checks wait for B-3. tests/gateway-auth.test.cjs (6), tests/gateway-security-headers.test.cjs (4). Self-assessment only: SEC-013 outside review still open |  | Checklist completed |  |
| SEC-013 | Independent security review before public launch | P1 | Not started |  | Budget | Report with no criticals | Unknown vulnerabilities |

## Privacy & legal

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| PRIV-001 | Privacy policy published, plain language, lists every processor | P0 | In progress | docs/release/PRIVACY_POLICY_DRAFT.md written (contact librys2026@gmail.com). Needs controller (PRIV-005), legal review (B-7) and publishing | Guardian and legal review | Published URL | GDPR Art. 13 breach |
| PRIV-002 | Terms of service published | P0 | In progress | docs/release/TERMS_OF_USE_DRAFT.md written. Needs legal owner, review (B-7) and publishing | Guardian and legal review | Published URL | Unenforceable terms |
| PRIV-003 | Data map: what stays local and what goes to which provider | P0 | Implemented | docs/release/PRIVACY_AND_DATA_MAP.md |  | Reviewed against code |  |
| PRIV-004 | Age requirement decided and enforced at sign-up (EDPB: children need specific protection) | P0 | Blocked | Not decided | Guardian and legal review | Age gate or 16+ statement in terms | Children's data processed unlawfully |
| PRIV-005 | Data controller identity (a legal person or responsible adult) named | P0 | Blocked | Owner is a minor; controller must be a responsible adult or company | Guardian | Named in privacy policy | No lawful controller |
| PRIV-006 | AI transparency: users told they interact with AI and when output is AI-generated (EU AI Act Art. 50) | P1 | Implemented | Answers labelled with route; onboarding text | Legal review | Reviewed wording | Transparency breach from Aug 2026 |
| PRIV-007 | Retention: request metadata deleted after 93 days, events after 180 | P1 | Verified | server/store.cjs clean() |  | Evidence recorded as described | Storage limitation |
| PRIV-008 | Provider data processing agreements accepted for each cloud provider | P0 | Blocked |  | Guardian accepts DPAs | DPA list in privacy policy | GDPR Art. 28 |
| PRIV-009 | Local memory and conversations can be exported and erased on the device | P1 | Implemented | memory-transfer.cjs; export conversation |  | Live check |  |
| PRIV-010 | Cookie and analytics consent (only if analytics are added) | P2 | Not started | No analytics in product |  | Evidence recorded as described |  |

## Design & UX

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| UX-001 | One coherent design system (tokens, type, spacing, motion) used everywhere | P1 | In progress | studio.css --oi-* tokens; several older layers (nocturne, organic, refine) still loaded |  | Older layers removed or merged; visual audit clean | Inconsistent look |
| UX-002 | Welcome fits without scrolling down to 560 px, standard and extra-large text | P1 | Verified | T: electron-studio-check 5/5 (Linux) |  | PC rerun |  |
| UX-003 | Extra-large text reaches setup and main screens | P1 | Verified | T: electron text 7/7 |  | Evidence recorded as described | Accessibility |
| UX-004 | Keyboard operation and visible focus on dialogs | P1 | Verified | T: UI checks (Escape, arrow keys, focus return) |  | Evidence recorded as described | Accessibility |
| UX-005 | Reduced motion respected | P1 | Verified | T: UI check reduced motion |  | Evidence recorded as described |  |
| UX-006 | Mascot states (idle, listening, thinking, done, error) consistent | P1 | Implemented | mascot.js, mascot-motion.css |  | Visual review of each state |  |
| UX-007 | Account dialog: data rights section | P0 | Verified | NEW r5.3 screenshot account-rights-1280.png / 390.png |  | Evidence recorded as described |  |
| UX-008 | Empty, loading, offline and error states for every main screen | P1 | Implemented | r6.6 ui-states patch: empty, loading, error and offline states; scripts/ui-states-check.cjs 3/3 |  | Inventory with screenshots | Dead ends |
| UX-009 | Website: simulator, menu, FAQ, 404 work at 1280 and 390 | P1 | Verified | T: UI checks website |  | Evidence recorded as described |  |
| UX-010 | Figma file mirrors the shipped design system | P2 | Blocked | CONN: Figma seat is View on a Starter team; cannot create or edit files | Owner upgrades seat | Tokens and screens in Figma | Design drift |
| UX-011 | No placeholder copy or broken buttons in release screens | P0 | Implemented | r6.6 removed leftover placeholder copy; UI check 35/35 on r6.7. Needs a final read-through on the PC |  | Final sweep | Unprofessional |

## Website & hosting

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| WEB-001 | Website deployed to a protected Vercel Preview | P1 | Blocked | CONN: Vercel user librys2026 (Hobby); default team scope "librys" not authorised for this connection | Owner approves team access | Preview URL loads | No preview review |
| WEB-002 | Production website domain and HTTPS | P1 | Blocked |  | Owner buys domain | Domain live |  |
| WEB-003 | Vercel plan suits commercial use | P1 | Blocked | Hobby plan is for non-commercial use | Owner/guardian upgrade to Pro at launch | Pro plan | Terms breach |
| WEB-004 | Hosted gateway (accounts, cloud AI, billing) deployed to staging | P0 | Blocked | gatewayOrigin null in service-config; no host chosen | Owner hosting account and keys | Health endpoint green in staging | No cloud AI or paid plan |
| WEB-005 | Gateway database backups and restore drill | P1 | Implemented | server/backup.cjs restore: verifies backup and copy first, keeps the live db as .before-restore-<time>; tests/gateway-restore-drill.test.cjs (2). Needs a drill on the hosted gateway | Hosting | Restore tested | Data loss |
| WEB-006 | Runtime logs and error alerts for the gateway | P1 | Not started |  | Hosting | Alert fires on a test error | Silent outages |

## Operations & support

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| OPS-001 | Support contact and feedback channel in the app | P1 | Implemented | About > Send feedback: redacted preview, copy/save/email to librys2026@gmail.com; tests/feedback-and-packaging.test.cjs; UI check | Owner support email | Link in Settings | Users stuck |
| OPS-002 | Troubleshooting guide for common failures | P1 | Implemented | TROUBLESHOOTING.md |  | Linked from app |  |
| OPS-003 | In-app diagnostics export for machine-specific problems | P1 | Implemented | action-diagnostics.cjs |  | Live export |  |
| OPS-004 | Release and rollback runbook | P0 | Implemented | docs/release/RELEASE_AND_ROLLBACK_RUNBOOK.md |  | Dry run | Bad release stuck |
| OPS-005 | Known limitations published to users | P1 | Implemented | docs/release/KNOWN_LIMITATIONS.md |  | In release notes | Misleading claims |
| OPS-006 | Real response timings visible so slow steps can be found | P1 | Implemented | r6.7 speed patch (src/core/latency.cjs, Intelligence > Speed); CI 1 Dec: scripts/measure-windows-latency.cjs measures real helper, PowerShell and open-app timings on windows-latest every PR, and installed-check budgets dashboard-ready time (0.6-1.0 s measured). See SPEED_REPORT.md. PC numbers still to come |  | Timings shown for the main request types | Slow app nobody can diagnose |

## Action: Voice control and conversation

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CAT-A001 | Activate Talby by wake phrase (e.g. "Hey Talby, wake up.") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | "Hey Talby" works locally but is a beta setting, off by default: it still misses in noisy rooms (noisy-room trial open). |
| CAT-A002 | Activate by keyboard shortcut (e.g. "Open Talby.") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Ctrl+Shift+Space is registered at start; the live run used a test shortcut, so the real one still needs a live check. |
| CAT-A003 | Start a listening session (e.g. "Start listening.") | P0 | Implemented | tests/speech-output.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Typing or saying “Start listening” opens the microphone the same way as the mic button. Needs voice turned on in Settings. |
| CAT-A004 | Stop listening (e.g. "Stop listening.") | P0 | Verified | tests/command-language.test.cjs; registry: VERIFIED |  | Keep regression test green | Stops the local audio worker; covered by unit tests. |
| CAT-A005 | Cancel the current operation (e.g. "Cancel that.") | P0 | Implemented | tests/speech-output.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | “Cancel that”, “Never mind”, “Forget it”, “Άκυρο” and “Ξέχνα το” cancel the running request and stop any reading aloud. Steps that already finished are not undone. |
| CAT-A006 | Pause an ongoing operation (e.g. "Pause what you're doing.") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Workflow pause exists in the app (Pause button); spoken "pause what you're doing" is misrouted to the music player. |
| CAT-A007 | Resume a paused operation (e.g. "Continue.") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | "Resume my workflow" resumes a saved checkpoint; bare "Continue" is not recognized. |
| CAT-A008 | Repeat the previous response (e.g. "Repeat that.") | P0 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Shows Talby's last answer in this conversation again. Reading it aloud needs text-to-speech (#12). |
| CAT-A009 | Explain available capabilities (e.g. "What can you do?") | P0 | Verified | tests/core.test.cjs; tests/everyday-utilities.test.cjs; registry: VERIFIED |  | Keep regression test green | Help and Explore commands list. |
| CAT-A010 | Follow-up using conversational context (e.g. "Make the second option cheaper.") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Clarifications and Spotify follow-ups keep context; cloud answers do not yet receive history (single message). |
| CAT-A011 | Switch between voice and text (e.g. "Let me type this.") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Composer and voice are both always available; no spoken switch. |
| CAT-A012 | Read an answer aloud (e.g. "Read that aloud.") | P0 | Implemented | tests/speech-output.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Uses the voices installed in Windows. Greek needs a Greek voice (Settings > Time & language > Speech). Talby says it is reading only once speech has started. Long answers are read up to about 4,000 characters. “Always read answers aloud” reads replies to spoken requests. Live Windows check pending. |
| CAT-A013 | Change speaking speed (e.g. "Speak slower.") | P0 | Implemented | tests/speech-output.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | From 0.5× to 2× in steps of 0.25, or an exact value. Saved and read back. |
| CAT-A014 | Change the assistant's voice (e.g. "Use a female voice.") | P0 | Implemented | tests/speech-output.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Chooses among the voices installed in Windows: next voice, female or male (by known voice names), or a voice by name. Plays a short sample. “List voices” shows the choices. |
| CAT-A015 | Switch command and dictation modes (e.g. "Switch to dictation mode.") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Separate shortcuts: Ctrl+Shift+Space for commands, Ctrl+Shift+D for dictation. No spoken mode switch. |
| CAT-A016 | Keep listening for a follow-up (e.g. "Keep listening for my next instruction.") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Follow-up window (3–60 s) setting; spoken request not mapped. |
| CAT-A017 | Handle interruptions (e.g. "Wait, stop.") | P0 | Implemented | tests/speech-output.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | “Wait, stop”, “Stop talking” and “Never mind” stop the current request or reading. A sentence that is half-spoken while Talby is still recording is handled when recording ends, not instantly. |
| CAT-A018 | Natural-language corrections to an instruction (e.g. "No, I meant Excel.") | P0 | Implemented | tests/speech-output.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | “No, I meant Excel”, “Actually, make it 10 minutes”, “No, I meant 70” and “Όχι, εννοούσα Θεσσαλονίκη” re-read the previous request with the change and run it through the usual checks. The first action is not undone. If the change is unclear, Talby asks for the whole request. |

## Action: Apps and operating system

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CAT-A019 | Open an application (e.g. "Open Chrome.") | P0 | Implemented | registry: IMPLEMENTED; CI 1 Dec: the production WindowsApps opens Notepad (0.2-0.5 s), Edge (1.0-2.7 s) and Chrome (1.8-6.2 s) with the window confirmed on windows-latest. Not yet by spoken or typed command in EN and EL |  | Live run on Windows in EN and EL with permission prompt where relevant | Launch is confirmed by finding the app window (read-back); live Windows check pending for this build. |
| CAT-A020 | Close an application (e.g. "Close Spotify.") | P0 | Verified | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window; Notepad closes normally and a separate read finds no window left |  | Live run on Windows in EN and EL with permission prompt where relevant | Asks the app to close normally, so it can still ask to save; Talby never force-closes. Only closes a recognised app, never a window matched by title. Live Windows check pending. |
| CAT-A021 | Switch to an open application (e.g. "Switch to VS Code.") | P0 | Verified | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window |  | Live run on Windows in EN and EL with permission prompt where relevant | Windows can refuse to bring a window forward; Talby then says so and suggests the taskbar. Live Windows check pending. |
| CAT-A022 | Minimize an application (e.g. "Minimize Chrome.") | P0 | Verified | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window |  | Live run on Windows in EN and EL with permission prompt where relevant | Live Windows check pending. |
| CAT-A023 | Maximize a window (e.g. "Maximize this window.") | P0 | Verified | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window |  | Live run on Windows in EN and EL with permission prompt where relevant | "This window" means the app in front when Talby was summoned, remembered for two minutes; otherwise Talby asks which app. Live Windows check pending. |
| CAT-A024 | Restore a minimized window (e.g. "Bring that window back.") | P0 | Verified | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window |  | Live run on Windows in EN and EL with permission prompt where relevant | Live Windows check pending. |
| CAT-A025 | Snap a window left (e.g. "Put this window on the left.") | P0 | Implemented | tests/window-control.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Uses the connected-window flow: the window must be granted in Access & extensions first. |
| CAT-A026 | Snap a window right (e.g. "Put this window on the right.") | P0 | Implemented | tests/window-control.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Uses the connected-window flow: the window must be granted in Access & extensions first. |
| CAT-A027 | Show open windows (e.g. "Show my open windows.") | P0 | Verified | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window; lists app names only, never window titles |  | Live run on Windows in EN and EL with permission prompt where relevant | Lists app names only, not window titles, because titles can hold private text. Live Windows check pending. |
| CAT-A028 | Open a website (e.g. "Open YouTube.") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Allow-listed destinations handed to the browser; page load not read back. |
| CAT-A029 | Open a website by description (e.g. "Open the website where I manage my projects.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A030 | Search for an installed application (e.g. "Find Photoshop on my computer.") | P0 | Verified | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): "Do I have Notepad?" and "Έχω το Notepad;" read the real Start menu and Windows folders |  | Live run on Windows in EN and EL with permission prompt where relevant | Looks through Start menu shortcuts (yours and all users’). Some Microsoft Store apps don’t appear there. Finding doesn’t open the app; opening uses the supported app list. Live Windows check pending. |
| CAT-A031 | Open Windows Settings (e.g. "Open my settings.") | P0 | Verified | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): English and Greek requests open exactly ms-settings: through the production executor |  | Live run on Windows in EN and EL with permission prompt where relevant | Opens one of 23 fixed Windows Settings pages (home, sound, display, update, privacy and others). Opening a page changes nothing by itself. |
| CAT-A032 | Adjust system volume (e.g. "Set my volume to 40 percent.") | P0 | Implemented | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): with no speaker on the runner Talby says "No speakers or headphones are active" and claims no level; tests/system-controls.test.cjs covers the read-back. Needs a PC with speakers |  | Live run on Windows in EN and EL with permission prompt where relevant | Read-back in helper; live Windows check pending. |
| CAT-A033 | Mute or unmute (e.g. "Mute my computer.") | P0 | Implemented | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): honest "no speakers" answer on the runner; needs a PC with speakers |  | Live run on Windows in EN and EL with permission prompt where relevant | Live Windows check pending. |
| CAT-A034 | Adjust display brightness (e.g. "Make my screen brighter.") | P0 | Implemented | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): honest "this display doesn't let Windows change its brightness" on the runner; needs a laptop screen |  | Live run on Windows in EN and EL with permission prompt where relevant | Built-in displays only (WMI); live check pending. |
| CAT-A035 | Toggle Wi-Fi (e.g. "Turn Wi-Fi off.") | P0 | Implemented | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): opens exactly ms-settings:network-wifi and says Talby cannot flip the switch itself yet |  | Live run on Windows in EN and EL with permission prompt where relevant | Opens Wi-Fi settings and says so; Talby can't flip the radio itself yet (WinRT Radio API needed). |
| CAT-A036 | Toggle Bluetooth (e.g. "Turn Bluetooth on.") | P0 | Implemented | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): opens exactly ms-settings:bluetooth and says Talby cannot flip the switch itself yet |  | Live run on Windows in EN and EL with permission prompt where relevant | As 35. |
| CAT-A037 | Toggle Night Light (e.g. "Enable Night Light.") | P0 | Implemented | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): opens exactly ms-settings:nightlight and says Talby cannot flip the switch itself yet |  | Live run on Windows in EN and EL with permission prompt where relevant | Opens Night light settings; no public API to flip it. |
| CAT-A038 | Lock the computer (e.g. "Lock my computer.") | P0 | Implemented | tests/system-controls.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Verified by the lock-screen event; live check pending. |
| CAT-A039 | Check battery status (e.g. "How much battery do I have?") | P0 | Implemented | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): "This computer has no battery. It is running on mains power." matches Windows on the runner; needs a laptop for the battery level |  | Live run on Windows in EN and EL with permission prompt where relevant | Live check pending. |
| CAT-A040 | Change keyboard language (e.g. "Switch my keyboard to Greek.") | P0 | Verified | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): switches the layout of the app in front (Notepad) to English (US) and Windows confirms it; a layout that is not installed gets the Win + Space hint |  | Live run on Windows in EN and EL with permission prompt where relevant | Greek, English (US/UK), German, French, Spanish and Italian, only if that layout is already installed in Windows. Switches the app that was in front when Talby was summoned. Live Windows check pending. |

## Action: Quick utilities

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CAT-A041 | Basic calculations (e.g. "What is 235 multiplied by 17?") | P0 | Verified | tests/calculator.test.cjs; registry: VERIFIED |  | Keep regression test green | Exact rational arithmetic, unit-tested. |
| CAT-A042 | Complex calculations (percentages) (e.g. "What is the percentage increase from 80 to 100?") | P0 | Verified | tests/everyday-utilities.test.cjs; registry: VERIFIED |  | Keep regression test green | Percent of, percent change and part-of-whole. Other formulas go to the language model. |
| CAT-A043 | Convert units (e.g. "Convert 12 inches to centimeters.") | P0 | Verified | tests/everyday-utilities.test.cjs; registry: VERIFIED |  | Keep regression test green | Length, mass, volume, temperature, speed, area and data (decimal). No currency (needs live rates). |
| CAT-A044 | Calculate dates (e.g. "What date is 45 days from today?") | P0 | Verified | tests/everyday-utilities.test.cjs; registry: VERIFIED |  | Keep regression test green | Days, weeks, months, years from or before today; days until a date or holiday; weekday of a date. |
| CAT-A045 | Convert time zones (e.g. "What time is it in New York?") | P0 | Verified | tests/everyday-utilities.test.cjs; registry: VERIFIED |  | Keep regression test green | About 120 cities in English and Greek. Converting a stated time between zones is not yet supported. |
| CAT-A046 | Check the weather (e.g. "What's the weather today?") | P0 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Forecast from Open-Meteo; only the place name and coordinates are sent. Needs a city in the request or a saved one ("My city is Athens"). Needs internet. |
| CAT-A047 | Weather forecast (e.g. "Will it rain tomorrow afternoon?") | P0 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Uses the hourly chance of rain from Open-Meteo for the part of the day asked. Needs internet. |
| CAT-A048 | Set a timer (e.g. "Set a timer for 12 minutes.") | P0 | Verified | tests/timers.test.cjs; tests/core.test.cjs; registry: VERIFIED |  | Keep regression test green | Timer record read back; English and Greek. |
| CAT-A049 | Set multiple timers (e.g. "Set one timer for 10 minutes and another for 25.") | P0 | Implemented | tests/everyday-utilities.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Runs as a two-step local plan; the plan run itself has not been exercised end to end in this build. |
| CAT-A050 | Stopwatch (e.g. "Start a stopwatch.") | P0 | Verified | CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): stopwatch starts and reads 0:01 after a second |  | Live run on Windows in EN and EL with permission prompt where relevant | State logic is unit-tested; the in-app glue is not. Kept in memory, so it resets if Talby restarts. No on-screen stopwatch card yet. |
| CAT-A051 | Focus session (e.g. "Start a 25-minute focus session.") | P0 | Verified | tests/everyday-utilities.test.cjs; tests/timers.test.cjs; registry: VERIFIED |  | Keep regression test green | A labelled timer. No break cycle or do-not-disturb yet. |
| CAT-A052 | Break reminder (e.g. "Remind me to take a break in an hour.") | P0 | Verified | tests/timers.test.cjs; registry: VERIFIED |  | Keep regression test green | Relative-time reminder. |
| CAT-A053 | Random choice (e.g. "Pick one of these randomly: pizza, sushi, tacos.") | P0 | Verified | tests/everyday-utilities.test.cjs; registry: VERIFIED |  | Keep regression test green |  |
| CAT-A054 | Word definitions (e.g. "What does ephemeral mean?") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Answered by the language model (local or cloud); quality not benchmarked. |
| CAT-A055 | Translate a phrase (e.g. "Translate "good morning, how are you" into German.") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Answered by the language model; quality not benchmarked. |
| CAT-A056 | A city's local time (e.g. "What time is it in Tokyo?") | P0 | Verified | tests/everyday-utilities.test.cjs; registry: VERIFIED |  | Keep regression test green |  |
| CAT-A057 | Quick note (e.g. "Note that I need to finish the physics assignment.") | P0 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | "Save a note: …" works (file picker); "Note that …" phrasing not recognized; no notes list. |
| CAT-A058 | Reusable text snippet (e.g. "Save the copied text as my email intro snippet.") | P0 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Saves copied text or Talby's last answer; "Copy my email intro snippet" puts it on the clipboard. Never replaces an existing snippet. Up to 100 snippets of 4,000 characters. |

## Action: Files and folders

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CAT-A059 | Find a file by name (e.g. "Find my chemistry notes.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Inside connected folders, top level only, explicit phrasing. |
| CAT-A060 | Find a file by type (e.g. "Find all PDFs in my Downloads folder.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Extension search inside connected folders, top level only. |
| CAT-A061 | Find recently modified files (e.g. "Show me the files I edited yesterday.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Looks only in connected folders (up to 20,000 items, 6 levels deep); shows the newest 20. |
| CAT-A062 | Find files by content (e.g. "Find the document that mentions the Talby roadmap.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Searches text, Markdown, CSV, JSON, Word and Excel files in connected folders (first 2,000 files). PDFs aren't searched yet. |
| CAT-A063 | Open a file (e.g. "Open my latest presentation.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Opens documents, media and images in connected folders with their usual app. Never opens programs, scripts or shortcuts. Live Windows check pending. |
| CAT-A064 | Preview a file (e.g. "Show me what's inside this PDF.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Reads text, CSV, Word and Excel in connected folders. No PDF text yet. |
| CAT-A065 | Reveal a file in its folder (e.g. "Show me where report.pdf is stored.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Talby can't see a file you've selected yet, so name it ("Rename budget.xlsx…"); for "this file" it asks which one. Opens File Explorer at the file. Live Windows check pending. |
| CAT-A066 | Create a folder (e.g. "Create a folder called Talby Research.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Inside a connected folder with Read & create access. Undo sends the empty folder to the Recycle Bin. |
| CAT-A067 | Create a document (e.g. "Create a text file called meeting notes.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Creates new text files in folders granted create access; never overwrites. |
| CAT-A068 | Rename a file (e.g. "Rename budget.xlsx to Final Budget.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Talby can't see a file you've selected yet, so name it ("Rename budget.xlsx…"); for "this file" it asks which one. Needs Read, create & organize access. Keeps the extension, never replaces a file, can be undone. |
| CAT-A069 | Copy a file (e.g. "Copy report.pdf to my Talby folder.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Talby can't see a file you've selected yet, so name it ("Rename budget.xlsx…"); for "this file" it asks which one. Never replaces a file (picks "name (2)" instead) and checks the copy matches. Up to 2 GB. |
| CAT-A070 | Move a file (e.g. "Move lab.pdf into my Chemistry folder.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Talby can't see a file you've selected yet, so name it ("Rename budget.xlsx…"); for "this file" it asks which one. Needs Read, create & organize access. Never replaces a file; can be undone. |
| CAT-A071 | Organize files by category (e.g. "Sort Downloads by type.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Shows the plan first and runs only after "Go ahead" (within 2 minutes). Needs organize access. Never replaces a file; can be undone. For "these documents" it asks which folder. |
| CAT-A072 | Batch rename (e.g. "Number the photos in Holiday.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Shows the plan first and runs only after "Go ahead". Oldest first, named after the folder (Holiday 001.jpg…). Needs organize access; can be undone. |
| CAT-A073 | Find duplicates (e.g. "Find duplicate documents in this folder.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Compares exact contents (SHA-256) of up to 5,000 files. Lists them; never deletes. |
| CAT-A074 | Create a ZIP (e.g. "Compress the Photos folder into a ZIP file.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Up to 512 MB or 5,000 files. The new ZIP is read back and every file's checksum checked. |
| CAT-A075 | Extract an archive (e.g. "Extract archive.zip.") | P1 | Implemented | tests/file-operations.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Always into a new folder. Refuses unsafe paths, links, encrypted, ZIP64 and zip-bomb archives. Up to 512 MB archives. |
| CAT-A076 | Convert image format (e.g. "Convert logo.png to JPG.") | P1 | Implemented | tests/images.test.cjs; scripts/electron-image-check.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | PNG and JPEG only (HEIC, WEBP, GIF and BMP are refused with a clear message). Saved as a new file; transparent areas become white in JPEG. Needs a folder with Read & create access. |
| CAT-A077 | Resize an image (e.g. "Resize photo.jpg to 800 pixels wide.") | P1 | Implemented | tests/images.test.cjs; scripts/electron-image-check.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | PNG and JPEG up to 50 MB and 80 megapixels; new size up to 20,000 pixels a side. By width, height, both, or a percentage. Saved as a new file beside the original. |
| CAT-A078 | Rotate an image (e.g. "Rotate beach.jpg 90 degrees to the right.") | P1 | Implemented | tests/images.test.cjs; scripts/electron-image-check.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | 90°, 180° or 270°. Saved as a new file; the photo's camera orientation tag and other metadata are not copied, and JPEGs are re-encoded at quality 92. |
| CAT-A079 | Summarize a PDF (e.g. "Summarize report.pdf.") | P1 | Implemented | tests/pdf-text.test.cjs; tests/document-ask.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Text PDFs only; scanned PDFs need text recognition (not yet) and encrypted PDFs are refused. Long documents are summarized from excerpts across the whole file, and the reply says so. Summary quality depends on the AI provider and is not benchmarked. |
| CAT-A080 | Compare two documents (e.g. "Compare these two versions and tell me what changed.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | "Reconcile" compares two tables by key into a PDF; free-text diff not yet. |

## Action: Clipboard and screenshots

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CAT-A081 | Read the clipboard (e.g. "What's currently copied?") | P1 | Implemented | tests/clipboard-screenshots.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Reads copied text only when asked; shows up to 2,000 characters. A copied image is named with its size but not read. Live Windows check pending. |
| CAT-A082 | Search clipboard history (e.g. "Find the link I copied earlier.") | P1 | Implemented | tests/clipboard-history.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Off until you say “Turn on clipboard history”. Kept in memory only (30 items, cleared on exit or “Turn off clipboard history”), with a visible on indicator. Skips passwords and items marked private by password managers. Live Windows run pending. |
| CAT-A083 | Restore a previous clipboard item (e.g. "Copy the previous text I copied.") | P1 | Implemented | tests/clipboard-history.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Uses the opt-in, memory-only clipboard history from #82. Live Windows run pending. |
| CAT-A084 | Save clipboard to notes (e.g. "Save this copied text to my notes.") | P1 | Implemented | tests/clipboard-screenshots.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Uses the normal note save: you choose where the file goes, and Talby reads it back. |
| CAT-A085 | Transform clipboard text (e.g. "Convert the copied text to uppercase.") | P1 | Implemented | tests/clipboard-screenshots.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Upper, lower, title and sentence case, tidy spacing, one line, sort lines, remove duplicate lines, remove formatting, and word count. Each change is read back and can be undone once. Live Windows check pending. |
| CAT-A086 | Translate clipboard text (e.g. "Translate the copied text into English.") | P1 | Implemented | tests/clipboard-screenshots.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | The copied text (up to 12,000 characters) is sent to your chosen AI provider as a question; translation quality is the provider's and is not benchmarked here. |
| CAT-A087 | Summarize clipboard text (e.g. "Summarize what I just copied.") | P1 | Implemented | tests/clipboard-screenshots.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | The copied text (up to 12,000 characters) is sent to your chosen AI provider; summary quality is not benchmarked here. |
| CAT-A088 | Pin a clipboard item (e.g. "Keep this link in my saved clipboard items.") | P1 | Implemented | tests/clipboard-history.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Pinned items are saved as snippets, so they survive a restart; the rest of the history stays in memory only. Live Windows run pending. |
| CAT-A089 | Take a screenshot (e.g. "Take a screenshot.") | P1 | Implemented | tests/clipboard-screenshots.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Captures the display under the pointer, hides Talby during the capture, saves a new PNG in Pictures\Screenshots and reads it back. Live Windows check pending. |
| CAT-A090 | Screenshot one window (e.g. "Capture only Chrome.") | P1 | Implemented | tests/clipboard-screenshots.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Finds the app's window through the Windows controls helper. A minimized window can't be captured. Live Windows check pending. |
| CAT-A091 | Search screenshots (e.g. "Find the screenshot containing the Talby logo.") | P2 | Implemented | src/core/screen-text.cjs (PR #10): "Find the screenshot that says ..." searches the text of the 60 newest screenshots, cached per unchanged file; tests/screen-text.test.cjs. Finds a logo by its text only |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A092 | Text from a screenshot (OCR) (e.g. "Read the text in this screenshot.") | P2 | Implemented | src/core/screen-text.cjs (PR #10): "Read the text on my screen / in this screenshot" with the OCR engine built into Windows, offline, no AI, capture deleted before the answer; tests/screen-text.test.cjs incl. real Windows OCR of rendered text on windows-latest (CI 1 Dec). Needs a run in the installed app |  | Live run on Windows in EN and EL with permission prompt where relevant |  |

## Action: Writing

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CAT-A093 | Dictate into the active application (e.g. "Write this into the current text field.") | P1 | Implemented | tests/dictation.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Ctrl+Shift+D. Clean-up unit-tested (13 tests); typing helper compiles; live Windows check pending. |
| CAT-A094 | Fix spelling and grammar (e.g. "Fix the grammar in this paragraph.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Language model on text pasted into Talby; no selected-text pickup yet. |
| CAT-A095 | Make text more professional (e.g. "Make this sound more professional.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As 94. |
| CAT-A096 | Shorten text (e.g. "Make this much shorter.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As 94. |
| CAT-A097 | Expand text (e.g. "Expand this into a detailed explanation.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As 94. |
| CAT-A098 | Change tone (e.g. "Make this friendlier.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As 94. |
| CAT-A099 | Simplify text (e.g. "Explain this in simple words.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As 94. |
| CAT-A100 | Text to bullet points (e.g. "Turn this into a structured list.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As 94. |
| CAT-A101 | Extract action items (e.g. "Find all the tasks mentioned here.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As 94. |
| CAT-A102 | Generate a title (e.g. "Give this document a better title.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As 94. |
| CAT-A103 | Summarize long text (e.g. "Summarize this in five sentences.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As 94; local model input is capped at 8 KB. |
| CAT-A104 | Translate a document (e.g. "Translate contract.docx into Greek.") | P1 | Implemented | tests/document-ask.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | PDF, Word, Excel and text files in a connected folder. The translation is shown in chat, not saved as a file. Long documents: only the first part (about 5,000 characters) is translated, and the reply says so. Quality depends on the AI provider and is not benchmarked. |
| CAT-A105 | Draft an email (e.g. "Write an email asking for more information.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Text drafted in chat; not placed in a mail client. |
| CAT-A106 | Write a quick message (e.g. "Write a quick message explaining that I will be late.") | P1 | Implemented | tests/planning.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | The AI drafts it in the chat; Talby never sends it. Copy it with “Copy that”. Quality depends on the AI provider and is not benchmarked. |
| CAT-A107 | Social media copy (e.g. "Write a professional LinkedIn announcement.") | P1 | Implemented | tests/planning.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Drafted in the chat, never posted. Quality depends on the AI provider and is not benchmarked. |
| CAT-A108 | Generate an outline (e.g. "Create an outline for this presentation.") | P1 | Implemented | tests/planning.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Drafted in the chat. “This presentation” isn’t read automatically: paste or describe it, or ask about a file with “Summarize deck.pdf”. Quality not benchmarked. |
| CAT-A109 | Rewrite selected text in place (e.g. "Rewrite only the highlighted paragraph.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Needs selection read and replace through the typing helper. |
| CAT-A110 | Correct dictated words (e.g. "Replace the last sentence with this one.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A111 | Save a writing style (e.g. "Save this as my preferred writing style.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |

## Action: Browser and web research

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CAT-A112 | Search the web (e.g. "Search the web for the latest information about this topic.") | P2 | Implemented | tests/mike-fixes.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Opens the results page of Google or of a named site (YouTube, Wikipedia, Amazon, eBay, Skroutz, GitHub, Reddit, Maps and others). Results are not read back into Talby. |
| CAT-A113 | Open search results (e.g. "Open the most relevant result.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A114 | Summarize the current page (e.g. "Summarize this page.") | P2 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Needs the Chrome bridge and a shared tab. |
| CAT-A115 | Questions about the page (e.g. "What are the three most important points here?") | P2 | Not started | registry: PLANNED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A116 | Extract information from a page (e.g. "Find the price and release date on this page.") | P2 | Not started | registry: PLANNED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A117 | Compare webpages (e.g. "Compare these three products.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A118 | Summarize all tabs (e.g. "Summarize everything I have open.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A119 | Search browser history (e.g. "Find the website I visited last week about AI.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A120 | Search bookmarks (e.g. "Find my saved design references.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A121 | Manage tabs (e.g. "Close the tabs I no longer need.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A122 | Group tabs (e.g. "Group all my Talby research tabs together.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A123 | Extract an article's key points (e.g. "Read this article and give me its main arguments.") | P2 | Not started | registry: PLANNED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A124 | Verify a claim across sources (e.g. "Check whether this statement is supported by reliable sources.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A125 | Multi-source research (e.g. "Research this subject using several reliable sources.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A126 | Cited research summary (e.g. "Create a research brief with source links.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A127 | Compare competing products (e.g. "Compare these companies by features, pricing, and limitations.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A128 | Fill in a web form (e.g. "Fill in this form using the information I provided.") | P2 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | One approved field at a time through the Chrome bridge; no multi-field fill. |
| CAT-A129 | Review a form before submission (e.g. "Show me everything you entered before I submit it.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A130 | Download a public file (e.g. "Download the PDF from this page.") | P2 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | "Save this page as PDF" only. |
| CAT-A131 | Research report with sources (e.g. "Research this topic and create a detailed report with sources.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |

## Action: Calendar, tasks and productivity

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CAT-A132 | Today's schedule (e.g. "What's on my calendar today?") | P2 | Blocked | registry: BLOCKED | No calendar connector yet (needs Google/Microsoft sign-in and API approval). | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A133 | Upcoming events (e.g. "What meetings do I have this week?") | P2 | Blocked | registry: BLOCKED | As 132. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A134 | Find free time (e.g. "When am I free tomorrow?") | P2 | Blocked | registry: BLOCKED | As 132. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A135 | Create a calendar event (e.g. "Schedule a meeting for Friday at 3 PM.") | P2 | Blocked | registry: BLOCKED | As 132. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A136 | Move a calendar event (e.g. "Move my meeting to 4 PM.") | P2 | Blocked | registry: BLOCKED | As 132. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A137 | Cancel a calendar event (e.g. "Cancel the meeting tomorrow.") | P2 | Blocked | registry: BLOCKED | As 132. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A138 | Add a location (e.g. "Add the office address to that meeting.") | P2 | Blocked | registry: BLOCKED | As 132. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A139 | Find a time for everyone (e.g. "Find a time when everyone is available.") | P2 | Blocked | registry: BLOCKED | As 132. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A140 | Check conflicts (e.g. "Do I have any overlapping events?") | P2 | Blocked | registry: BLOCKED | As 132. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A141 | Reminder at a clock time (e.g. "Remind me to study at 6 PM.") | P1 | Verified | tests/everyday-utilities.test.cjs; tests/timers.test.cjs; registry: VERIFIED |  | Keep regression test green | Up to 24 hours ahead. A bare hour picks the next of morning or evening. Needs Talby running to notify. |
| CAT-A142 | Recurring reminder (e.g. "Remind me every Sunday to review my week.") | P1 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Daily, weekday or weekly reminders that fire while Talby is running; one missed while it was closed fires once when it starts. |
| CAT-A143 | Create a task (e.g. "Add finish the Talby design to my tasks.") | P1 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | A local task list on this computer. It doesn't sync with Microsoft To Do or Google Tasks yet. |
| CAT-A144 | Task deadline (e.g. "Set the deadline for next Wednesday.") | P1 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Applies to the last task mentioned unless a task is named. Understands weekdays, today/tomorrow, "in N days" and dates (day/month). |
| CAT-A145 | Complete a task (e.g. "Mark that task as finished.") | P1 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | "That task" means the last task mentioned. |
| CAT-A146 | Overdue tasks (e.g. "Show me everything overdue.") | P1 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Local tasks only. |
| CAT-A147 | Prioritize tasks (e.g. "Which three tasks should I do first?") | P1 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Orders by a stated rule (overdue, then soonest deadline, then oldest added). It doesn't judge importance; the answer says so. |
| CAT-A148 | Daily plan (e.g. "Organize my day based on my calendar and task list.") | P1 | Implemented | tests/planning.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Uses your Talby tasks and repeating reminders only; calendar events are not included until a calendar is connected (the reply says so). The AI is told not to invent events. Quality not benchmarked. |
| CAT-A149 | Weekly plan (e.g. "Create a realistic plan for next week.") | P1 | Implemented | tests/planning.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As #148, spread across the weekdays. |
| CAT-A150 | Focus session on a task (e.g. "Help me focus on this assignment for 40 minutes.") | P1 | Verified | tests/everyday-utilities.test.cjs; tests/timers.test.cjs; registry: VERIFIED |  | Keep regression test green | A labelled timer. |
| CAT-A151 | Daily briefing (e.g. "Give me a briefing of today's schedule, tasks, and important updates.") | P1 | Implemented | tests/planning.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Date, weather for your saved place, overdue and due tasks, today’s reminders and running timers, built on this PC without AI. Calendar and email are listed as not connected. Live Windows check pending. |

## Action: Email and communication

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CAT-A152 | Search email (e.g. "Find the latest email about the project.") | P2 | Blocked | registry: BLOCKED | No mail connector yet (Gmail/Outlook API approval needed). | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A153 | Summarize a thread (e.g. "Summarize this conversation.") | P2 | Blocked | registry: BLOCKED | As 152. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A154 | Unanswered emails (e.g. "Show me emails I haven't replied to.") | P2 | Blocked | registry: BLOCKED | As 152. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A155 | Draft an email (e.g. "Draft an email asking for an update.") | P2 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Drafted as text in chat; no mail-client handoff. |
| CAT-A156 | Reply to an email (e.g. "Write a reply to the latest message.") | P2 | Blocked | registry: BLOCKED | As 152. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A157 | Prepare a forward (e.g. "Prepare this email to be forwarded.") | P2 | Blocked | registry: BLOCKED | As 152. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A158 | Label emails (e.g. "Label these messages as Talby Research.") | P2 | Blocked | registry: BLOCKED | As 152. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A159 | Tasks from emails (e.g. "Find all the things I need to do from my latest emails.") | P2 | Blocked | registry: BLOCKED | As 152. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A160 | Email briefing (e.g. "Summarize the important messages I received today.") | P2 | Blocked | registry: BLOCKED | As 152. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A161 | Draft an announcement (e.g. "Write an announcement for this project update.") | P2 | Implemented | tests/planning.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Drafted in the chat, never sent. Quality not benchmarked. |
| CAT-A162 | Draft a Slack or Teams message (e.g. "Prepare a message for the project channel.") | P2 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Drafted as text; no Slack/Teams connector. |
| CAT-A163 | Search team channels (e.g. "Find the latest discussion about this issue.") | P2 | Blocked | registry: BLOCKED | No Slack/Teams connector. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A164 | Meeting summary from history (e.g. "Summarize the decisions made in our latest conversation.") | P2 | Blocked | registry: BLOCKED | As 163. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A165 | Prepare a message for approval before sending (e.g. "Prepare this reply, let me review it, and then ask me before sending.") | P2 | Not started | registry: PLANNED |  | Live run on Windows in EN and EL with permission prompt where relevant | Talby never sends; needs a mail-client handoff. |

## Action: Music, media and meetings

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CAT-A166 | Play or pause music (e.g. "Pause my music.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Spotify via Windows media session ("Pause Spotify"); "Pause my music" asks which player. |
| CAT-A167 | Skip a track (e.g. "Play the next song.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As 166. |
| CAT-A168 | What's playing (e.g. "What's playing right now?") | P1 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Read from window titles: Spotify, VLC, and YouTube, Netflix, SoundCloud or Twitch when they're the active browser tab. Live Windows check pending. |
| CAT-A169 | Music volume (e.g. "Turn the music down.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Changes system volume, not the player's own volume. |
| CAT-A170 | Search for music (e.g. "Find a playlist for studying.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | "Find X in Spotify". |
| CAT-A171 | Control other media playback (e.g. "Pause the video.") | P1 | Implemented | tests/productivity.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Presses the media keys; Windows doesn't confirm the result, so it reports a handoff. Songs and music keep the Spotify flow, or Talby asks which player. Live Windows check pending. |
| CAT-A172 | Meeting briefing (e.g. "Prepare me for my next meeting using the relevant documents and messages.") | P2 | Blocked | registry: BLOCKED | Needs calendar and mail connectors. | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A173 | Create meeting notes (e.g. "Create a document for this meeting.") | P1 | Implemented | tests/deliverables.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | The AI writes the notes from what you tell it or paste; Talby saves a real .docx (headings, lists, tables), reads it back and never overwrites. It does not join or record meetings. Live Windows check pending. |
| CAT-A174 | Summarize a transcript (e.g. "Summarize this transcript and extract decisions.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Language model on pasted transcript; 8 KB local limit. |
| CAT-A175 | Meeting action items with owners (e.g. "List every task and its assigned owner.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | As 174. |

## Action: Deliverables and agentic work

| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |
|---|---|---|---|---|---|---|---|
| CAT-A176 | Professional document (e.g. "Create a polished document using these notes.") | P1 | Implemented | tests/deliverables.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Word (.docx) built on this PC from the AI's answer, with headings, lists and tables. Saved to a connected folder or through a Save dialog, read back to confirm, never overwriting. Opened with LibreOffice in testing; live Word check pending. |
| CAT-A177 | Create a spreadsheet (e.g. "Turn this information into a structured spreadsheet.") | P1 | Implemented | tests/deliverables.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | From a CSV/TSV in a connected folder Talby builds the .xlsx itself (no AI). From a description, the AI writes the table and Talby saves it. New file only, read back to confirm. Live Excel check pending. |
| CAT-A178 | Spreadsheet with formulas (e.g. "Build a spreadsheet with working formulas and summary metrics.") | P1 | Implemented | tests/deliverables.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Total, Average, Min and Max rows use real SUM/AVERAGE/MIN/MAX formulas. Only a safe set of functions and plain cell references is written as formulas; links, web calls, DDE and other sheets are refused. Formulas computed correctly in LibreOffice; live Excel check pending. |
| CAT-A179 | Analyze spreadsheet data (e.g. "Analyze this spreadsheet and identify important patterns.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | CSV/TSV totals and folder reports; Excel read-only text. |
| CAT-A180 | Charts from data (e.g. "Make a chart from sales.csv") | P1 | Implemented | tests/deliverables.test.cjs; scripts/electron-image-check.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Bar chart from a CSV/TSV in a connected folder: a label column and up to 3 numeric columns, at most 24 bars, saved as a new PNG beside the file. Without a named data file Talby asks for one and never invents numbers. Rendering verified in Electron; live Windows check pending. |
| CAT-A181 | Create a presentation (e.g. "Turn this research into a professional presentation.") | P1 | Implemented | tests/deliverables.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | PowerPoint (.pptx) with a Talby-styled cover and one slide per section, built on this PC from the AI's outline. No images or speaker notes yet. Opened in LibreOffice; live PowerPoint check pending. |
| CAT-A182 | Project roadmap (e.g. "Create a roadmap for this project.") | P1 | Implemented | tests/planning.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Drafted as text in the chat (not a Gantt chart or file). Describe the project or ask about a file first. Quality not benchmarked. |
| CAT-A183 | Notes into a project plan (e.g. "Convert these notes into tasks, owners, milestones, and dependencies.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Language model on pasted notes; no structured file. |
| CAT-A184 | Market research report (e.g. "Research this market and produce a detailed report with evidence.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A185 | Brief from multiple files (e.g. "Use these documents to create one consolidated project brief.") | P1 | Implemented | registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Folder brief: up to eight notes into a cited PDF. |
| CAT-A186 | Workflow across applications (e.g. "Review these project documents, update the project task list, and prepare a status report.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A187 | Multi-step browser workflow (e.g. "Research these options, compare them, and prepare the final information in a document.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A188 | Parallel subtasks (e.g. "Research the competitors, analyze the market, and prepare the presentation as separate workstreams.") | P2 | Not started | registry: NOT STARTED |  | Live run on Windows in EN and EL with permission prompt where relevant |  |
| CAT-A189 | Recurring scheduled task (e.g. "Every Monday at 9, give me my briefing") | P1 | Implemented | tests/scheduled.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Runs only requests that change nothing (briefings, weather, plans, questions and summaries), checked when saved and again before each run; anything that would delete, move, send or buy is refused. Runs while Talby is open and idle; a run more than 3 hours late is skipped. Up to 30. The AI has no access to project files unless you name a document. Live Windows check pending. |
| CAT-A190 | Monitor a topic (e.g. "Watch https://example.com/prices and tell me when it changes") | P1 | Implemented | tests/scheduled.test.cjs; registry: IMPLEMENTED |  | Live run on Windows in EN and EL with permission prompt where relevant | Watches one web page you name (hourly or daily, 20-second limit, 3 MB cap) and notifies you when its text changes, quoting new sentences. Watching a whole topic across the web is not supported; Talby says so and offers a page watch. Up to 20 pages, while Talby is open. Live Windows check pending. |
