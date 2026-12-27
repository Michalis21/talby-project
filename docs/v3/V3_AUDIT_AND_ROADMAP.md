# Talby V3: project audit, architecture plan and roadmap

15 December 2026. Base: PR #79 head `ca8eb6f` (193 commits ahead of `main` at `78e07d6`). The readiness register (`docs/release/RELEASE_READINESS_MASTER.md`, 388 rows) is the detailed inventory; this page summarises it and adds the V3 view. "Implemented" means code plus automated tests; "Verified" means a real Windows run (CI or Mike's PC) proved it. Code existing is not counted as working.

## 1. State of the repository

| Item | State |
|---|---|
| `main` | `78e07d6` (PR #80, register). CI green on main for website, Ollama, voice. |
| PR #79 `claude/project-thread-49t4ts` | All PULSE work since 8 Dec (voice steadiness, Calm design, cinematic first run, turtle waves, authentic/personal plan, polish phases 1–2, P2 high contrast, P4 crash report). Not merged. Windows CI on its last two commits was still running when V3 started. |
| PR #78 | Dependabot minor/patch bump, open since 9 Dec. |
| V3 branch | `claude/project-thread-ifa4x6`, based on PR #79 head, PR targets #79's branch so the diff shows only V3. |
| Tests | ~180 test files, ~1,200 Node tests; Python audio tests; 11 workflows incl. real-app smoke on `windows-latest`. |
| Score at hand-off | 83% weighted, 263/388 Verified (68%), P0 88%. |

## 2. Inventory by area

Counts are register rows (Verified / Implemented / In progress / Not started / Blocked).

| Area | Requested | Implemented (code + tests) | Tested on real Windows | Remaining |
|---|---|---|---|---|
| Core engine and routing | 10 | 10 | 7 | Live PC retest of Mike's 12 phrases (CORE-006/7/8) |
| Actions catalogue (190) | 190 | 143 | 136 | Hardware controls need one PC run (A-3); browser research A115–A131 |
| Computer use (window read, numbered controls, click by name, show numbers, "what's this") | Since R5 | Yes | Yes (A225, CI) | **No outcome check after a click**; no multi-step loop across apps (CAT-A186 Not started); no visual fallback for apps without accessibility data |
| Agentic plans | CAT-A186–A188 | 5-step model plans over registered actions, review card | A187/A188 | A186 cross-app workflow; A149 weekly plan flaky |
| Voice | 17 | 15 | 8 | Endpointing on real mics; Greek secondary; hands-on latency vs competitors (A-8) |
| AI routing (on-device first, own a third-party router) | 13 | 11 | 7 | Google verification for email (B-1, owner) |
| Personalization (5-step first run, memory, "how I knew") | A210–A223 | Yes | Most | Memory import scene, welcome back, replay intro |
| Design (Calm, glow, turtle) | A208–A215 | Yes | Rendered UI CI | 28 stylesheets layered by load order (see §3) |
| Windows readiness / packaging | 21 | 19 | 9 | Code signing (owner), Store listing |
| Security and privacy | 23 | 18 | 13 | Legal review of privacy text (PRIV-001/2, owner) |
| Payments | 7 | 4 | 4 | Live Stripe (owner); **pricing model conflicts with the no-paid-AI rule** (§3) |
| Website | 13 | 10 | 9 | Public launch gates |
| Proactive assistant ("Tolby") | New in V3 | **None** (briefing, close-the-day and carry-over exist) | — | Build in V3 |

### PULSE thread leftovers now owned here

| Item | State |
|---|---|
| Phase 2: B1 change your mind mid-sentence, N4 mic doctor, B6 play back what Talby heard, N5 second-try rescue | Built, unit-tested; register rows to add/mark after Windows CI on `ca8eb6f` |
| Voice fix c2a2ade (`@contextmanager` on the wrong function) | Pushed; needs the voice smoke to pass |
| P2 high contrast (A241) | Implemented |
| P4 crash report you control | Built; needs register row CAT-A242 |
| P3, P5, P6 region formats, P7, P8; phase 4 (B2–B5, N3, N6, N8) | Not built |

## 3. Weak foundations found

1. **Pricing contradicts a standing rule.** `PRICING_MODEL.md` (10 Nov) has the company paying up to US$4 of cloud inference per Premium user. Mike's rule since then: he funds no AI. V3 pricing (PRICING_V3.md) removes company-funded inference entirely.
2. **`src/main.cjs` is 3,048 very long lines (400 KB).** Every feature wires in there, which makes review and regression risk grow with each round. V3 rule: new behaviour goes in small pure modules under `src/core/` with their own tests, and `main.cjs` only calls them. No big-bang split (too risky without PC testing).
3. **28 stylesheets whose order decides the result** (`calm.css` "final", then `intro.css` last). Works, but each redesign layered on top. Consolidation is a later, screenshot-tested job, not V3 scope.
4. **Clicks were "fire and hope".** `desktop-act` reported "Read the window again to see what changed" after a click, so the user did the verification. V3 Build 1 fixes this.
5. **No proactive layer** despite the data already on the PC (tasks, reminders, downloads, disk, calendar link). V3 Build 2 adds it with explicit permission levels.
6. No duplicated systems found among planning/plans/agent-plan, personal-context/personal-memory/memory-vault, or the three correction modules: each has a distinct job.

## 4. V3 architecture (safest path)

Talby keeps its three-layer design and does not copy Skydive's live-video loop:

1. **Instant layer:** deterministic intents (sub-millisecond decision) for the hundreds of everyday commands. Costs nothing, works offline.
2. **Structured computer-use layer:** Windows UI Automation reads only connected windows as named controls; every act is checked (V3: re-read and report what changed); consequential steps need approval; undo journal.
3. **Model layer:** on-device Qwen3 4B; optional free cloud through the user's own a third-party router sign-in, only when the request is hard (free-eligibility.cjs).

Plus **Tolby**, a background observer that reads only signals Talby already holds on the PC, with three levels: Observe (off by default → on asks), Suggest, Execute with authorization. Nothing runs while the PC is off; there is no cloud background work in V3.

## 5. Prioritised roadmap

| # | Work | Why first | Acceptance |
|---|---|---|---|
| 1 | Land PR #79: Windows CI green on `ca8eb6f`, register rows for phase 2 and P4 | Foundation everything sits on | All CI jobs green; register re-scored |
| 2 | **Outcome check after desktop clicks** (Build 1) | Agentic execution must verify, not report | Unit tests for the change description; Windows smoke reports a real change |
| 3 | **Tolby: "What did I miss?" with Observe / Suggest / Execute** (Build 2) | The differentiator no competitor has on Windows for free | Unit tests per signal and per level; no action without approval |
| 4 | Pricing V3 with zero company-funded inference | Unblocks commercial readiness | Model script + sensitivity table |
| 5 | Talby-vs-Skydive benchmark harness (Talby side measured, Skydive column "unverified") | Every marketing claim needs evidence | Repeatable task list, results file |
| 6 | CAT-A186 cross-app workflow on the plan runner, using the outcome check | Closes the biggest agentic gap | ai-smoke proof on Windows |
| 7 | Owner actions: code signing, Google verification, PC run (A-3, A-8), legal review | Release blockers only Mike can do | See OWNER_GUARDIAN_ACTIONS.md |
| 8 | Remaining polish (P3, P5–P8, phase 4) | Valuable, not blocking | Per item |
