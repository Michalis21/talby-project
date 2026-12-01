# Talby release program: final report (session of 28 November 2026)

## Classification: **DEVELOPMENT IN PROGRESS**

Not a release candidate yet. Ten P0 items are blocked on owner or guardian actions (repository, signing, legal controller, provider keys, hosting, payments), four P0 items are not started (installer, clean-profile start, privacy policy, terms), and r5.3 has not yet run on Windows. The engineering that exists is solid and well tested; the gaps are mostly distribution, legal and live verification.

## 1. Starting state
r5.2 source (all 12 of Mike's conversation fixes + studio drop 5), 143 of 190 catalogue actions working, PC suite 635/636 on r5.1, cloud AI never exercised, no repository, unsigned portable build. Details: CURRENT_STATE_AUDIT.md.

## 2. Most important discoveries
1. No source repository; the source lives in zip files and on D:.
2. Cloud AI has never answered a real request (no keys, no host).
3. GDPR access and erasure were missing (fixed this session).
4. Distribution is unsigned and portable-only, with no updater.
5. Wake word fails in noise; correctly off by default.
6. A responsible adult is legally required for payments, provider terms and data control.

## 3. Competitor findings
Nixi now advertises Mac as well as Windows, plus an agent with multiple AI "brains" in beta. Cowork and ChatGPT Work lead on finished deliverables, scheduling and connectors. Foundable is resolved as foundable.com (Ted, a cloud mascot); "9.10" is unresolved. Talby's defensible v1.0 edge: instant bilingual local actions with trustworthy permissions. See COMPETITIVE_RESEARCH.md.

## 4. Design work
Added the account "Your data" section, built on the Organic Intelligence tokens and checked at 1280 and 390 px. Audit finding: 16 stylesheets still load. Merging the older layers into `studio.css` is the main remaining design-system task (P1). Electron welcome-fit check now passes 5/5 (previously 4/5 on the PC).

## 5. Technical work (r5.3)
- Gateway: `GET /v1/account/export` and `POST /v1/account/delete` (typed confirmation, refuses while Premium is active, rate limited, removes sessions/requests/attempts/user, own data only).
- Firebase build: export of the Google identity Talby holds; deletion through Identity Toolkit `accounts:delete`.
- Desktop: "Download my data" (save dialog) and "Delete account…" (native confirm) in Account & plan; the session is cleared on the device after deletion.
- Tests: `tests/account-rights.test.cjs` (4), two new rendered UI checks.
- Source manifest regenerated: 274 files, build hash `314b2f81…23d0`.
- Patch against r5.2: `talby-release/talby-r5.3.patch`. Full source: `talby-release/Talby-dev-r5.3.zip`.

## 6. AI architecture
Three layers (deterministic, on-device, cloud gateway) and six modes, budget reservations, failover, caching. Verified with fixtures and mocks only. Live calls are blocked on B-2/B-3. See AI_INTELLIGENCE_ARCHITECTURE.md.

## 7. Voice measurements
Decision p95 31 ms. Enhanced voice ready 11–59 s. Synthetic wake 0.93–1.1 s after the clip ends. Noisy wake fails. No human-voice data yet (A-4). See VOICE_PERFORMANCE_REPORT.md.

## 8–9. Integrations and connector limits
Stripe sandbox matches the launch offer (EUR 14.99/month, tax inclusive) and has a portal configuration, but no webhook endpoint and no privacy/terms URLs. Vercel team scope is not authorised. Figma has a View seat only. No GitHub repository. Supabase is unused by Talby. Linear, Notion and Claude in Chrome were not available here. See INTEGRATION_ACCESS_MATRIX.md.

## 10. Tests run this session (Linux cloud, r5.3)
Engine 552 pass / 2 fail (both handoff-zip omissions, not product defects) / 17 Windows-only skipped of 571; account rights 4/4; UI 28/28; Electron text 7/7, images 6/6, studio 5/5; routing 0 local leaks; npm audit 0 (app and gateway).

## 11. Security
No critical defects found in code review of the auth, billing, admin and new account paths. Open: code signing, Firebase key restriction, webhook secret in a hosted environment, independent review, prompt-injection red-team run. See SECURITY_THREAT_MODEL.md.

## 12. Windows
Real-hardware evidence on one PC for build, smoke, focus/split and upgrade. Not tested: clean profile, Windows 10, multi-monitor, DPI, installer. See WINDOWS_COMPATIBILITY_REPORT.md.

## 13. Checklist
RELEASE_READINESS_MASTER.md: 325 items. 65 verified, 166 implemented, 7 in progress, 47 not started, 40 blocked. P0: 48 verified, 57 implemented, 3 in progress, 4 not started, 10 blocked.

## 14. Remaining P0 blockers
Repository (A-1); r5.3 Windows run (A-3); live verification of the v1.0 action set; installer; code signing (B-4); fresh-profile first run; legal controller, privacy policy, terms, age (B-1); provider DPAs; hosted gateway + keys (B-2, B-3) if cloud AI is in v1.0; Stripe webhook endpoint (after hosting).

## 15. Remaining P1
Human voice set; wake-word noise; CSS layer merge; auto-update; uninstall data notice; DPI and multi-monitor; support contact; log scan; ASVS checklist; CI.

## 16. External approvals
See OWNER_GUARDIAN_ACTIONS.md (A: Mike, B: guardian, C: providers, D: optional).

## 17. Preview deployment
None. Vercel access is not authorised for this connection (A-2).

## 18. Branch and commit
No repository exists. Identity of this work: source build hash `314b2f8155227d1dd546a6556be087dccccccc2995f3a17f20e91cbcf97523d0` (`node scripts/benchmark/build-hash.cjs`). The zip checksum is in `talby-release/SHA256-r5.3.txt`.

## 19. Exact next steps
1. Windows thread: test r5.3 on D: (suite, smoke, UI, account rights), rebuild `D:\Talby-dev\current`.
2. After A-1: push r5.3 to a branch, add a Windows CI workflow, open a PR.
3. Add an NSIS installer target with uninstall data notice; test on a clean Windows profile.
4. Merge legacy CSS layers into `studio.css`; re-run all visual checks.
5. After A-4: write the human voice numbers into VOICE_PERFORMANCE_REPORT.md.
6. After B-2/B-3: deploy the gateway to staging, record one live answer per provider, register the Stripe test webhook, run the routing quality and cost benchmark.

## 20. Honest classification
**DEVELOPMENT IN PROGRESS.** With A-1, A-3, A-4, an installer, a fresh-profile run and B-4 done, a free local-only edition can become a **RELEASE CANDIDATE**. Publish readiness also needs B-1.
