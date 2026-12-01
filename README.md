# Talby Engine · 1.0 RC47 (candidate) · build 1.0.0-rc.47-dev.23 (r7.3)

This private source snapshot is for an engineering handoff. Talby is a Windows assistant. Users speak or type a request. The product interprets it, resolves the relevant target and permissions, then executes or asks what it needs to know. Local inference and the optional cloud gateway answer general questions.

## Start here

Use Node.js 24.15 or later. The included engine tests use built-in Node modules. On Windows PowerShell:

```powershell
$env:TALBY_SPEECH_TEST_ROOT = Join-Path $PWD '.test-work'
node --test --test-isolation=none tests/*.test.cjs
node scripts/evaluate-actions.cjs
node scripts/evaluate-actions.cjs --sequences
```

Audio engine tests (Python 3.13, `pip install -r audio/tests/requirements-test.txt`):

```powershell
cd audio; python -m pytest tests test_install_model.py
```

Expected for this candidate: 237 engine test cases, of which 3 Spotify media-session cases run only on Windows; 42/42 utterance routes; 14/14 sequence routes; 182 audio cases. The routing fixtures, including `tests/fixtures/everyday-routes.json`, use text and mock decisions. They do not execute actions, use the microphone or call a model, and are not voice reliability evidence. Live measurement uses `scripts/benchmark` (see its README).

## Cloud checks (GitHub Actions)

Every pull request and every push to `main` runs `.github/workflows/ci.yml`, so nothing waits for a PC to be on:

- **Linux:** syntax check, package guard, the full engine suite, routing and action evaluation, audio pytest, and `npm audit` for the app and the gateway.
- **Linux UI:** the rendered interface and UI state checks in Chrome, and the Electron text, image, studio and display-scaling checks under a virtual display.
- **Windows (`windows-latest`):** builds both C# helpers with the .NET Framework compiler, then runs the full suite including the Windows-only tests, and the audio tests.
- **Native smoke (`native-smoke.yml`):** starts the real app with `--smoke-test` on a fresh Windows profile (157 checks: local actions, encrypted storage, folder access, Chrome bridge protocol, window focus and split on an owned test window). The result is in the job summary.
- **Installer:** run the CI workflow by hand with "Also build the unsigned installer and portable app" ticked. The files are kept for 3 days. They are unsigned until the owner adds a signing certificate.
- **Helpers:** when `TalbyDesktopHost.cs` or `TalbySystemHost.cs` changes, run "Rebuild Windows helpers" on the branch. It compiles both on Windows and commits the executables with their manifests.

## Source map

| Area | Entry points |
| --- | --- |
| Request normalization, deterministic dispatch decisions and bilingual aliases | `src/core/command-request.cjs`, `request-routing.cjs`, `intent.cjs`, `plans.cjs` |
| Action contracts, execution, evidence and recovery | `src/core/action-registry.cjs`, `action-executor.cjs`, `action-target.cjs`, `runtime.cjs`, `workflow-history.cjs` |
| Permissions and targets | `folder-access.cjs`, `extension-policy.cjs`, `desktop-bridge.cjs`, `browser-bridge.cjs` under `src/core` |
| Device speech and handoff | `src/core/voice.cjs`, `voice-health.cjs`, `voice-inbox.cjs`, `followup-session.cjs`; Python entry point `audio/worker.py` |
| Local and cloud inference | `src/core/local-ai.cjs`, `local-speech.cjs`, `gateway.cjs`; `server/router.cjs`, `routing-policy.cjs`, `providers.cjs`, `store.cjs` |
| Windows and Chrome adapters | `desktop/native-host`, `browser/native-host` C#; Chrome protocol workers in `browser/extension` |
| Personal workflow shortcuts | `src/core/personal-memory.cjs`, `memory-vault.cjs`, `memory-transfer.cjs` |

`src/ui/commands.json` is a machine-readable runtime dependency, with no renderer in the archive. The Electron application composition stays in the full repository. For reintegration, start in `src/main.cjs` at `command`, `executeCommand`, `executeLocal` and `dispatchLocal`; the latter two connect validation and runtime receipts to the platform adapters. The optional gateway likewise needs its separately configured dependencies and deployment setup. Hosted auth and billing are represented by server source only. Native helpers require the full repo build pipeline, sealed extension assets and generated binaries. Firebase adapter source is present; the sign-in page and live service configuration are outside this bundle. No installed executable is supplied.

`SOURCE_MANIFEST.json` gives the exact source paths and SHA-256 hashes, including this README and `package.json`. `node scripts/benchmark/build-hash.cjs` checks the tree and prints the build hash. This snapshot identifies working-tree content by hashes. It does not claim that every source file came from a single clean commit. Keep the archive private and check ownership and third-party terms before redistribution.
