# Product architecture

```
 Pill / main window (sandboxed renderers, CSP)          Website (static, site/)
        │ preload IPC (allow-listed channels)
 Electron main (src/main.cjs)
   ├─ Command engine: request-routing → intent → action-registry → action-executor → runtime receipts
   ├─ Permissions: folder-access, extension-policy, plan review, confirmations
   ├─ Voice: voice.cjs ⇄ Python worker (audio/worker.py, faster-whisper, wake activation)
   ├─ Speech out: speech-output / standard-speech
   ├─ On-device AI: local-ai (llama.cpp) or ollama
   ├─ Desktop helper (C#, named pipe) · Browser bridge (Chrome extension + native host)
   ├─ Memory vault (encrypted), atomic JSON store, workflow history
   └─ Account: firebase-account (Google sign-in) or gateway client
                     │ HTTPS
 Gateway (server/, Node 24, SQLite) — not deployed
   ├─ auth (Google OIDC + PKCE), sessions, rate limits
   ├─ router: classify → routing-policy → providers (stream) → settle cost
   ├─ billing (Stripe Checkout, portal, webhooks)
   ├─ account rights: /v1/account/export, /v1/account/delete   (new r5.3)
   └─ operator financials (admin token)
```

Data stays on the PC unless a request is routed to the cloud. The gateway stores request metadata, never prompts.
