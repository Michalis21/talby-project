# Required voice latency acceptance —27October2026

Human field report on the installed0.2.10: recognition is still wrong with ordinary background sound; wake activation also lags. This is FAIL evidence for those field conditions, not negated by synthetic fixture passes.

Additional requirement VOICE-LATENCY-001: reduce the measured delay from the end of the wake phrase to the actual listening state substantially, preserve negative-phrase rejection and complete command capture, and verify this on both matched local before/after audio fixtures and the actual user's microphone. Measure cold startup separately from warmed wake response. A green functional test without timing data or a human field check does not pass this requirement.

Engineering targets for the warmed enhanced-GPU path are p95 at or below800ms after the reference wake clip completes, with at least50% reduction if the reproduced slow baseline exceeds that budget. These are product targets, not measurements or universal guarantees. CPU behavior, startup time, sample size, concurrent workloads and background conditions must be reported separately. No latency may be inferred from the final transcript timestamp alone.

The original872-item checklist is retained unchanged. The additional mandatory requirement lives in acceptance-ledger.json supplemental and is enforced by the same release gate. Its status starts FAIL until final1.0 evidence meets the requirement.
