# Preview page release brief

The pending state in website/release/manifest.json matches the current release decision. Preserve it until the exact installer passes clean install, upgrade and rollback.

| Section | Recommended content | Acceptance check |
|---|---|---|
| Opening | “Speak or type a reminder on Windows.” Show a real correction. | Captions and a still frame work with motion disabled. |
| Setup | Show first model download size and how to keep typing. | Trial on a slow connection with an interruption. |
| Trust | Explain when audio is active, which actions use cloud and where to revoke permissions. | Walk through each claim on the packaged app. |
| Price | Separate free local tasks from cloud allowances. Explain what happens when limits are reached. | Reconcile displayed limits with server policy before enabling checkout. |
| Download | Keep “Preview in testing” until release approval. Then display build, publisher, size and checksum. | Follow website/QA_CHECKLIST.md and independently compare download hash. |

Check phone and desktop layouts, keyboard order, contrast, reduced motion and both locales. Never present the draft manifest as a live download.
