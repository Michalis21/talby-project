# Test strategy

| Layer | Tool | Where | Latest result |
|---|---|---|---|
| Engine unit and integration | `npm test` (node:test, link-guard) | CI Linux and windows-latest, Windows PC | Linux r5.3: 552 pass, 2 zip-only fail, 17 Windows-only skip of 571. PC r5.1: 635/636 |
| Account rights (new) | `tests/account-rights.test.cjs` | Linux | 4/4 |
| Routing and action evaluation | `scripts/evaluate-routing.cjs`, `evaluate-actions.cjs` | Linux | 0 local leaks; p95 31 ms |
| Rendered UI | `scripts/ui-interface-check.cjs` (Playwright + Chrome) | Linux | 28/28 (2 new account-rights checks) |
| Electron rendering | `electron-text-size-check`, `electron-image-check`, `electron-studio-check` under Xvfb | Linux | 7/7, 6/6, 5/5 |
| Native Windows smoke | `electron . --smoke-test` (`.github/workflows/native-smoke.yml`) | CI windows-latest, fresh profile; PC | CI 157/157 (r7.3, 1 Dec); PC 155/157 (r5.1) |
| Packaged voice protocols | Python worker with synthetic audio | PC | manual 8/8, follow-up 7/7, wake 3/4 |
| Audio engine | pytest | PC | 48 |
| Dependency audit | `npm audit` | Linux | 0 findings |

## Evidence levels (never mixed up)
Unit-tested → integration-tested → Linux rendered → Windows PC tested → human hardware tested → release candidate verified. Only the last two count for voice accuracy.

## Rules
Every fix gets a regression test (English and Greek where language matters). Test scripts carry the delete-safety lock and refuse to run against links outside the Talby folder. Nothing writes to `C:`; PC tests run under `D:\Talby-dev`.

## Gaps
CI runs on GitHub Actions (Linux, Linux UI, Windows) for every pull request; no clean-VM install test; no human voice set; no live provider tests. The 2 handoff-zip omissions (release-acceptance script, admin page) are restored.
