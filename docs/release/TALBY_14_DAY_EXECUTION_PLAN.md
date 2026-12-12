# Fourteen-day release plan

Start at review of the local commits. Each day ends with a recorded artifact or an explicit blocker.

| Day | Acceptance evidence |
|---|---|
| 1 | Compare PR 79 with the isolated fixes and run all Node and audio tests. |
| 2 | Run Windows voice CI including model resume and transcription on the reviewed SHA. |
| 3 | Verify physical wake, cancellation, device switching and foreground focus. |
| 4 | Build a clean installer and record SHA, signature and file hash. |
| 5 | Verify sign-in, offline retry, cancellation and logout after restart. |
| 6 | Interrupt a folder task, revoke access and verify safe recovery. |
| 7 | Exercise upgrade and rollback with disposable profiles. |
| 8 | Measure physical voice latency and first-launch resource use on two devices. |
| 9 | Check English and Greek task completion, keyboard, Narrator and motion preferences. |
| 10 | Compare test-mode billing and provider usage with the cost model. |
| 11 | Review privacy, permissions, support and owner decisions. |
| 12 | Stage the website with the reviewed artifact and validate its hash. |
| 13 | Freeze the candidate and rerun the complete release matrix. |
| 14 | Review P0 receipts and both readiness measures with the owner. Hold if unresolved. |

A slipped gate moves the release date. No scheduled publication is implied.
