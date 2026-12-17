# Talby release audit · 12 December 2026

**Decision: hold public release.** The current candidate is the head of [PR 79](https://github.com/Michalis21/talby-project/pull/79), commit `4da7d7d`, 192 commits ahead of main (`78e07d6`). PR 79 is open. PR 78 updates dependencies independently. The product version is identical on both app revisions. Use the SHA in every test handoff. The local test checkout also has an untracked sign-in page. A successful login-page check there cannot establish clean-package readiness.

## What the evidence supports

| Area | Finding and release implication |
|---|---|
| Windows voice | [CI run 48537414616](https://github.com/Michalis21/talby-project/actions/runs/48537414616) passed 243/244 checks. The model verified, but microphone startup repeatedly failed. The timing step then lacked its clip manifest. Treat that timing failure as missing measurements. |
| Native, AI, browser, website | The native Windows smoke, on-device AI, live browser, website, media, general CI and CodeQL workflows returned success on the candidate. Their coverage is narrower than all customer configurations. |
| Onboarding and permissions | Personalization already stores language, goals and boundaries. Folder access scopes grants to a verified profile. Preserve these implementations. Retest revocation and interrupted writes before extending workflows. |
| Account and distribution | PR 79 lacked the Firebase page. Commit d508c19 tracks the existing local page with retry support. Verify packaged sign-in and live configuration. The update feed and verification key are unset in release-config.json. Signing and release approval remain owner gates. |
| Website and revenue | The homepage promises free everyday use. Stripe defaults to test mode and gates live mode explicitly. Source review does not establish a working public download, active production billing or margins. Cost per successful cloud task requires actual usage and provider charges. |
| Maintenance and privacy | The README describes a source handoff although the checkout contains the Electron renderer. The same displayed version identifies different source trees. These ambiguities already affected testing. The voice regression test uses generated audio and stores no user recording. |

## Initial readiness measures

The existing master register reports **83%** using partial credit and **26 open P0 items**. Keep it as the detailed tracker. For a conservative initial estimate under the directive's nine weights, the table below counts only Verified rows in representative register groups. Blocked rows are excluded following the register's owner-exclusion convention; some blocked rows may also have technical dependencies. These are proxies, particularly OPS for reliability. They do not constitute a complete revalidation of all 388 rows.

| Area | Weight | Verified / eligible | Register selection |
|---|---:|---:|---|
| Core | 20 | 15/25 | ACT, CORE, WIN IDs |
| AI | 15 | 7/11 | AI |
| Voice | 10 | 8/16 | VOICE |
| Experience | 10 | 8/10 | UX |
| Permissions and security | 10 | 10/13 | SEC |
| Performance | 10 | 0/2 | Category contains speed or latency |
| Testing and reliability | 10 | 1/6 | OPS |
| Installer and updates | 10 | 3/10 | PKG |
| Website | 5 | 9/11 | WEB |

**Technical evidence baseline: 51%** (weighted sum, rounded). **Owner checklist completion: 7%** (1 of 14 top-level A/B actions explicitly marked complete in OWNER_GUARDIAN_ACTIONS.md; includes conditional actions). Both are evidence measures. Neither estimates time remaining. No increase for the local fix until it passes the candidate release gate.

## Engineering progress

The decorator for the worker's stream context manager had moved onto the adjacent microphone-comparison function. Every caller using the normal stream context therefore failed before reading samples, and the worker reported a hardware error. Restored the decorator to the stream, added a stream lifetime regression test, and made Windows voice CI exercise the shipped worker before the long smoke run.

Before the fix, the worker returned a microphone error on a known virtual device. Afterwards the same Windows command returned 6,400 bytes at 16 kHz. The regular worker independently emitted input-open and model-ready events using the existing local model. Audio tests: 314 passed, 3 skipped. The separate model-installer test could not complete collection on this host because Windows denied symlink creation (1314). See [current results](TALBY_RELEASE_READINESS.md) for subsequent Electron runs and [measurements](TALBY_PERFORMANCE_BENCHMARKS.md) for voice latency.

## Competitive checks and execution order

Nixi advertises free local Windows dictation and discloses an unsigned beta. Benchmark identical utterances on identical hardware before making latency or accuracy claims. Cowork documents connected-folder scope and long-running document work; for Talby, a useful comparable measure is whether an interrupted task can resume after the user revokes a folder grant. These are vendor descriptions reviewed 12 December, not measured head-to-head results. [Nixi](https://heynixi.app/) · [Claude Desktop](https://support.claude.com/en/articles/10065433-install-claude-desktop)

1. **Days 1–3, P0.** Review this patch on top of current PR 79, rerun the complete Windows voice job, then test physical microphone selection, reconnect and cancellation. Keep a failure receipt if any stage fails.
2. **Days 4–6, P0.** Install from a clean artifact. Test sign-in, permission revocation, restart, update and rollback with a disposable profile. Record the installer checksum and SHA.
3. **Days 7–10, P1.** Measure cold/warm startup, spoken request latency and task completion on two Windows configurations. Reconcile plan claims and actual provider costs with test-mode Stripe.
4. **Days 11–14, P1.** Run accessibility and website/download checks on the final candidate. Re-score using release evidence and owner sign-off. Keep public release on hold while critical items remain.
