# Engineering guidance integration —28October2026

This register incorporates the user's new master prompt and both supplied PDFs into the existing Talby release work. It does not replace or mark complete the original872-item acceptance checklist or mandatory VOICE-LATENCY-001. The product remains Talby; the unrelated Noetaro project is excluded.

## Provenance and interpretation

- Master prompt: attachment258b2820-844a-4a54-8987-2d0c5457f361/Pasted text.txt,995lines, read in full.
- Innovation lexicon: Lexiko_Kainotomion_AI_2026_GR(1).pdf,13pages, SHA256bcd5bb76c816aa02e162068b8c5e94f345302b43d9f0de184777dc9d8f9f2086.
- Executive Summary (1).pdf,10pages, SHA25642d64ca3a647d62e6ebff3dcfdc7b4d0146afee7ab8b9c718636dcf41276a88f.
- Local extraction/provenance: ../../../work/guidance-20261028/sources.json. Original files are unchanged.

The PDFs are guidance and evidence leads, not proof of working features or independent authority to send data, buy services, change permissions or publish. Company metrics, provider pricing, legal statements and language-support claims in them are unverified until checked against current primary sources before use. Placeholder module names in the summary are not files in this repository. No new cloud ASR/model subscription is introduced by reading these documents.

The summary's proposed≤1.5s wake-to-finished-answer target can include up to5s of user speech and therefore cannot be an unconditional timing gate. Measure wake detection, speech endpoint, transcription, first answer and full completion separately. WER≤5% is a proposed quality objective, not an observed result. Freeze normalization and held-out data before reporting it. A small set of synthetic wake fixtures is not a population estimate of accuracy or false accepts/hour.

Do not apply the summary's suggested automatic LLM transcript correction to action authorization: preserve original uncertain text and ask for review. Do not hardcode `el-GR` into local Whisper; use the actual engine's supported language interface. A model-generated `confirmation=true` must never grant permission. Continue the existing code-enforced permission/approval contracts.

## Current P0 evidence

Installed0.2.10 human test: noisy transcription FAIL and slow wake reported. Quiet timer previously passed. Neither is overwritten by synthetic test results. Exact human misrecognition has not been provided; no human audio was recorded for this investigation.

Matched isolated0.2.10 background fixture reproduced2965ms after padded wake-clip end and premature background transcription. Final v10 development repeat fixtures observed six actual wakes across three runs, including three noisy second wakes929/930/1114ms after clip end. Timings have80ms input granularity and padding; they are not physical-human latency and do not establish p95. The800ms engineering target remains open/FAIL.

The actual local language engine's on-demand loading/idle release passed7integration checks with the pinned model, including unloading a roughly4.99GB process and answering a later question from a new process. This establishes lifecycle behavior for the measured cases, not task-quality or concurrent-workload guarantees.

## Concept mapping

| Lexicon concepts | Decision and actual application | Required evidence / remaining work |
|---|---|---|
|1,9 specialized models/tools|Apply deterministic parser/action handlers before local/cloud conversation. Retain current verified ASR/runtime until controlled comparison supports a replacement.|Intent/slot/semantic task tests; no claimed speedup from chip-design company metrics.|
|2,10 verifiable feedback|Apply actual outcome contracts and owned-window/browser verification already present.|Preserve separate attempted, verified and failed outcomes; expand to remaining adapters.|
|3 heterogeneous benefits|Use task-specific and user-specific observations; no general claim from one user or synthetic speaker.|Held-out Greek/English/mixed input and real-microphone field validation.|
|4,5 transparency/risk|Retain AI identity, local/cloud disclosure and release/security gates.|Current legal review, signing, commercial credentials and clean-machine distribution remain open.|
|6,7 evals/controlled improvement|Apply reproduced defect → bounded fix → regression → unchanged package verification. Retain failed variants.|Repeated wake, cancellation/recovery, background rejection, negative phrases; longer negative corpus and held-out quality remain open. No production self-modification.|
|8 routing|Apply existing local actions/local AI/explicit cloud configuration.|Local-only and provider-failure tests; no silent cloud fallback.|
|11 workflows|Apply explicit correlated voice controls and permission-bound actions.|No duplicate/late action after cancellation, failure or replacement.|
|12 independent checks|Use assertions from real tool/OS outcomes separate from language-model claims.|Do not add multiple agents without measured benefit.|
|13,22 memory|Continue existing inspect/edit/delete memory work; stronger provenance/relevance/staleness isP1.|Persistent deletion, contradictory preferences, privacy settings and account isolation remain to audit.|
|14 retrieval|Defer new vector services until actual document-search needs justify them.|Source identity/citations, inaccessible/stale documents and injection boundaries.|
|15 MCP|Retain existing adapters; do not add protocol machinery for branding.|Concrete integration benefit, schemas, timeouts, cancellation, permissions.|
|16 least privilege|Apply code-enforced per-capability grants and consequential-action approval.|Revocation, malicious webpage/document instructions, argument validation and retry safety.|
|17 cost per success|Keep actual runtime-resource measurements separate from cloud-cost estimates.|No live paid usage yet; measure cost only from configured providers and verified task success.|
|18 observability|Apply privacy-safe health/events; synthetic fixture transcripts remain test-only.|Lifecycle-stage timings and failure diagnosis without raw human audio, credentials or private contents in ordinary logs.|
|19,20 receptionist/invoices|Not Talby's current implementation scope; do not create unrelated products.|Only transfer general verification/approval patterns.|
|21 small voice actions|PrimaryP0: responsive wake, bounded capture, correct commands and current-answer-only pill.|Human noisy/mixed speech remains unresolved.|
|23 evidence UI|Retain outcome honesty; avoid decorative success claims.|UI states must reflect actual work and survive cancellation/stale events.|
|24 outcome pricing|Defer commercial change pending measured unit economics and configured billing.|No invoices, charges or publication from this guidance.|
|25 simulation|Use isolated owned fixtures for regression, explicitly separate from real-user validation.|Not described as full digital twin or production proof.|
|26 multiple agents|Defer: no measured need versus present deterministic workflow.|Added latency/cost/failure surface would require a controlled comparison.|
|27,28 pilots|Plan representative field evaluation afterP0; no invented seven-/fourteen-day results.|Consent, defined sample, baseline and feedback; not a substitute for release gates.|
|29,30 register/filter|This register ties decisions to evidence and remaining gates.|No overall score may hide a critical failure.|

## Execution order

1. Finish current0.2.11 voice/lifecycle package qualification and safe local update. Keep human wake/transcription gates open until real validation.
2. Measure independent startup stages, repeated wake/negative exposure and concurrent ASR/local-AI resource pressure. Fix reproduced failures before introducing new engines.
3. Continue remaining action adapters, memory/privacy/observability audits and1.0 authentication/personalization. Qualify the frozen1.0artifact against every applicable original requirement and the latency addendum. External credentials, signing and specialist review cannot be fabricated.

Full1.0 is not publish-ready. A local development hotfix and passing controlled tests do not establish that status.
