# Security threat model

Scope: Windows desktop app, local speech and AI, Chrome extension bridge, desktop helper, hosted gateway (not yet deployed), Firebase sign-in, Stripe. Reference: OWASP ASVS 5.0 (level 1 for the gateway, level 2 controls where cheap).

## Assets
Account sessions; local conversations and memory; files in granted folders; browser tabs the user shares; payment state; provider API keys (server only); operator admin token.

## Trust boundaries and controls

| Threat | Boundary | Control in code | Evidence | Residual |
|---|---|---|---|---|
| Prompt injection from web pages, documents, copied text, selections | content → model | `src/core/untrusted.cjs` strips hidden Unicode, grows fences so text can't close them and labels it data; the planner sees only the person's own words; answers about content are shown, never run; plan review before multi-step runs; destructive verbs need confirmation | `tests/prompt-injection.test.cjs` (20 attacks) | Low: a model can still be misled into a wrong answer, which the person sees |
| AI-written text typed into a terminal runs as a command | model → keyboard | At most one line is typed into a terminal and never a line break (JS guard and system helper); Ctrl+C is never sent to a console | `tests/prompt-injection.test.cjs` case 16 | Low |
| Standing instructions planted through a writing-style sample | content → saved settings | The sample is fenced as data; only a short description (at most a few sentences) is kept, never the sample | `tests/prompt-injection.test.cjs` case 15; `tests/write-mode.test.cjs` | Low |
| Exfiltration through links or images in answers | model → screen | App CSP allows images only from the app itself; links open only through `safeLink` and show their host name before opening | `src/ui/rich-text.js`, `tests/privacy-data-map.test.cjs` (CSP) | Low |
| Model authorising itself | model → actions | Folder access and extension policy enforced by the app, not the model | folder-access, extension-policy tests | Low |
| Duplicate external actions on retry or failover | gateway/runtime | Request ids, 409 on duplicate, interrupted dispatch never replayed | hybrid-engine, workflow tests | Low |
| Renderer compromise (XSS) | page → Node | sandbox, contextIsolation, no nodeIntegration, CSP `default-src 'self'` | main.cjs, index.html | Low |
| Session or free AI key theft | device storage | `src/core/secure-file.cjs`: DPAPI via safeStorage only, no plaintext fallback, private temp file then atomic rename; 15-min access tokens, rotating refresh, reuse kills the family | `tests/secure-file.test.cjs`, `tests/gateway-auth.test.cjs`; Windows smoke checks the bytes on disk | Low |
| Brute force and abuse | internet → gateway | IP rate limits; auth, export (20/min), delete (10/min) limits; global and free daily budgets | http.cjs | Medium until hosted with a WAF |
| Cross-user data access | gateway | Every query keyed by authenticated user id; export test proves no other user's rows | account-rights tests | Low |
| Operator endpoint exposure | gateway | 32+ char token, hashed constant-time compare; consumer sessions get 403 | hybrid-engine test | Low |
| Payment fraud or double charge | Stripe | Signed webhooks, idempotency keys, live mode gated on production flag | billing tests | Webhook endpoint not yet registered |
| Destructive file operations | file tools | Delete lock, link-guard, safe temp roots | safe-temp tests | Low |
| Supply chain | npm, model downloads | Pinned versions, 0 audit findings, publisher-pinned model hashes verified before load | npm audit; speech manifests | Medium: binaries unsigned |
| Tampered installer | distribution | SHA-256 checksums | SHA256.txt | **High until code signing** |
| Firebase API key abuse | Google Cloud | Public by design | – | Restrict key to Identity Toolkit and Secure Token (owner) |
| Leaking secrets in logs | logs | The desktop app writes no log files; the gateway logs fixed event codes and error categories; no prompts in the gateway DB (hash only) | `tests/log-hygiene.test.cjs`, `tests/log-scan.test.cjs` (a day of use with planted secrets) | Low |
| Undisclosed data flows | app → internet | Every web address in app and gateway code must be in the data map; no analytics | `tests/privacy-data-map.test.cjs` | Low |

## Open items before public launch
Code signing; Firebase key restriction; webhook secret in the hosted environment; independent review. Done: the 20-attack red-team run (2 Dec), the log scan (2 Dec), and the repository with CodeQL on every pull request.

## Review record
Reviewed on 2 December 2026 against the code on main (1.0.0-rc.47-dev.23), row by row. Every test this model names must exist; `tests/threat-model.test.cjs` checks that.

## Speech asset verification cache (from 1.0.0-rc.47-dev.18)
Enhanced voice keeps `verified-assets.json` in the model cache folder so unchanged model files aren't hashed again on every start. Only successful checks are stored, keyed by resolved path, expected SHA-256 and file identity (size, mtime, ctime, inode, device). Any change means a full hash. Link, size and extra-DLL checks always run. Executable files (.dll, .exe, .pyd, .so) are never cached and are hashed on every start, because a same-user attacker could overwrite one in place and restore its timestamps. A corrupt or missing cache only costs speed.

## Gateway ASVS level 1 self-assessment (from 1.0.0-rc.47-dev.19)
See `GATEWAY_ASVS_L1_SELF_ASSESSMENT.md`. No level 1 gaps were found in the code. Four checks wait for deployment: TLS, host secrets, scheduled backups and alerts. New tests: `tests/gateway-auth.test.cjs` (sign-in, PKCE, refresh reuse), `tests/gateway-security-headers.test.cjs` (headers, errors, limits) and `tests/log-hygiene.test.cjs`. The gateway now also sends HSTS itself.
