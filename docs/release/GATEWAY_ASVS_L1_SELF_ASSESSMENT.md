# Talby gateway: OWASP ASVS 5.0 level 1 self-assessment

Scope: `server/` (the hosted Talby service for accounts, cloud AI and billing) as of 1.0.0-rc.47-dev.19. The gateway is not deployed yet (B-3). This is a self-assessment written from the code and tests, not an independent review. SEC-013 (an outside review before public launch) is still open.

Result: **no level 1 gaps found in the code.** 4 items depend on deployment and are listed at the end. These are the deployment checks: TLS, secrets in the host, backups and alerts.

| ASVS area | What level 1 asks | How the gateway meets it | Evidence |
|---|---|---|---|
| V1 Encoding and injection | Parameterised queries, no string-built SQL or commands | Every query uses `db.prepare(...).run/get(?)` with bound values. No shell or eval. | `server/store.cjs`; grep finds no template SQL with user input |
| V2 Validation and business logic | Validate type, size and allowed values; enforce limits server-side | JSON only (415 otherwise), 100 KB body limit (1 MB for Stripe webhooks), history capped at 24 turns × 20,000 chars, plan budgets and per-user limits enforced on the server | `server/http.cjs` `read()` and `conversation()`; `tests/gateway-security-headers.test.cjs` |
| V3 Web frontend security | Security headers, no framing, no MIME sniffing | `Content-Security-Policy: default-src 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, HSTS (in the gateway and in Caddy), `Cache-Control: no-store` on every response | `tests/gateway-security-headers.test.cjs` |
| V4 API and web service | Methods and routes explicitly allowed; unknown routes refused | Exact `METHOD /path` matching. Unknown routes answer 401 before 404, so they can't be listed without signing in | `server/http.cjs` |
| V6 Authentication | Proven sign-in, no passwords stored, brute-force limits | Google sign-in with PKCE (S256), nonce and verified email; the desktop return address must be `http://127.0.0.1:<port>/callback`. Talby never stores passwords. Per-IP limits on every sign-in route (10–60 per minute) and 180 requests per minute overall | `server/auth.cjs`, `server/policy.cjs` `loopback`/`pkce`; `tests/gateway-auth.test.cjs` |
| V7 Session management | Random tokens, stored hashed, expiry, logout, refresh rotation | 256-bit tokens; only SHA-256 hashes stored. Access expires after 15 minutes, refresh after 30 days. Refresh tokens rotate, and reuse of an old one ends the whole session family. Logout deletes the family. Account deletion removes all sessions | `server/store.cjs` `issue`/`refresh`/`logout`; `tests/gateway-auth.test.cjs`, `tests/account-rights.test.cjs` |
| V8 Authorization | Every account route checks the signed-in user; data limited to that user | `store.authenticate` runs before any `/v1/*` route. Export and delete act on `user.id` only. The operator endpoint needs a separate admin token compared in constant time | `tests/account-rights.test.cjs`, `server/admin.cjs` |
| V9 Self-contained tokens | Validate signature, issuer, audience and expiry | Google ID tokens are checked by `verifyIdentity` (signature, audience, expiry), plus the nonce and `email_verified` | `server/auth.cjs` |
| V10 OAuth and OIDC | PKCE, state, exact redirect URIs | Server-side state (5 minutes, single use), PKCE for both legs, a fixed redirect URI, and a 60-second single-use desktop code | `server/auth.cjs`, `server/store.cjs` `putFlow`/`takeFlow`; `tests/gateway-auth.test.cjs` |
| V11 Cryptography | Standard algorithms, secure randomness, constant-time compares | `crypto.randomBytes`/`randomUUID`, SHA-256, `timingSafeEqual` for PKCE and the admin token. Stripe webhooks are verified with the official library | `server/policy.cjs`, `server/http.cjs` |
| V12 Secure communication | TLS for all client traffic | Caddy terminates TLS with automatic certificates and HSTS. The gateway listens on 127.0.0.1 only, and trusts the client IP header only from loopback | `Caddyfile`, `server/index.cjs`, `server/http.cjs` |
| V13 Configuration | No secrets in code; production can't run with test switches by accident | Keys come from the environment. Live Stripe needs `NODE_ENV=production` plus an explicit switch. No secrets in the repository (REPO-005) | `server/stripe-config.cjs`, `env.example` |
| V14 Data protection | Minimal data; sensitive data not cached or logged | The gateway stores email, plan and usage. Prompts are stored only as hashes for retry safety. `no-store` on every response. Logs carry event codes only | `server/migrations.cjs`, `tests/log-hygiene.test.cjs` |
| V15 Secure coding and architecture | Dependencies current; no known vulnerabilities | npm audit 0 for app and gateway (REPO-008). Electron on a supported major version | release gates in `RELEASE_AND_ROLLBACK_RUNBOOK.md` |
| V16 Security logging and errors | Errors never reveal internals; security events logged without secrets | Unknown failures answer with one plain sentence and log `request_failed` with the error class only. Rate-limit answers carry `Retry-After` | `tests/gateway-security-headers.test.cjs`, `tests/log-hygiene.test.cjs` |

## Depends on deployment (checked when the gateway goes to staging, B-3)
1. **TLS and certificate:** confirm Caddy serves a valid certificate and that HSTS appears on the public address.
2. **Secrets in the host:** Google client secret, Stripe keys, webhook secret and admin token are set as environment variables on the host and never committed or pasted in chat.
3. **Backups:** run `node server/backup.cjs backup` on a schedule and do one restore drill on staging (`WEB-005`).
4. **Alerts:** forward `request_failed` and `gateway_ready` events to an alert (`WEB-006`). This needs the hosting choice first.

## Noted, not a level 1 requirement
- The Stripe webhook route is checked before the per-IP limit, so unsigned requests up to 1 MB are read before being refused. Stripe's signature check makes them harmless. If abuse shows up, put the IP limit first and allow Stripe's published addresses.
- Account deletion needs the exact confirmation phrase but not a fresh sign-in. Level 2 would ask for re-authentication.
