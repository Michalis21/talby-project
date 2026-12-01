# TALBY 1.0 — MASTER RELEASE ACCEPTANCE CHECKLIST
## The Final Verification, Remediation, and Publish-Readiness Gate

**Role:** Act as the independent release auditor, principal engineer, senior product designer, security reviewer, QA lead, AI systems architect, product operations lead, and commercial readiness reviewer for Talby.

**Mission:** Determine whether Talby has actually earned its Version 1.0 release.

This is the final acceptance checklist for the first official version of Talby. It is intended to be used after the planned Version 1.0 implementation work has been completed.

The objective is not to praise the work, generate another roadmap, or declare victory because the application builds successfully. The objective is to prove that Talby is a coherent, reliable, secure, usable, commercially viable product that can be distributed to real users.

**The rule is absolute: Talby 1.0 is not complete until every applicable mandatory checkpoint has passed with evidence, every release blocker has been resolved, and all remaining limitations are honestly disclosed.**

A technically incomplete feature cannot pass because its UI looks finished. A design defect cannot pass because the backend works. A broken installer cannot pass because automated tests pass. A product with unverified security or economics cannot be described as fully launch-ready.

Do not fabricate evidence, test results, configurations, credentials, benchmarks, revenue projections, certifications, or product functionality.

---

# OPERATING RULES

## Rule 1 — Inspect the actual product

Work from the real repository and available development environment.

Inspect the source code, Git status, package configuration, application framework, dependencies, environment configuration, backend, authentication, persistence, interfaces, integrations, testing infrastructure, release configuration, and existing documentation.

Review the actual implemented product and compare it with the previous Talby requirements, including the floating assistant pill, voice interaction, T–A–L–B–Y personalization experience, authentication, user preferences, assistant execution, AI model routing, permissions, and Windows distribution.

Do not assume previously discussed requirements were implemented.

Do not use screenshots, prior AI responses, planning documents, or feature lists as proof that functionality works.

## Rule 2 — Use exactly four statuses

Every checklist item must receive one of the following statuses:

- **PASS:** The requirement applies and has been verified with sufficient evidence.
- **FAIL:** The requirement applies and has not been met.
- **BLOCKED:** Verification or implementation is prevented by a specific external dependency, missing access, unavailable environment, or other demonstrable blocker.
- **N/A:** The requirement genuinely does not apply to this product or its defined release scope. Explain why.

Do not use "mostly passed," "probably fine," "looks good," or "implemented" as substitutes for the four statuses.

A feature can be implemented but still FAIL because it has not been tested adequately.

A test must not receive PASS simply because it was not observed to fail.

## Rule 3 — Evidence is compulsory

For every PASS, provide evidence appropriate to the requirement. Depending on the checkpoint, that may include:

- A repository file path and relevant implementation.
- A test name and actual execution result.
- A build or packaging command and its exit status.
- A reproducible manual test scenario.
- A verified runtime result.
- A security scan and review findings.
- A measured performance result.
- A confirmed configuration or provider response.
- A validated business calculation and its source data.

Screenshots may support visual findings but cannot prove authentication, persistence, security, or real action execution.

Do not expose private user information, credentials, access tokens, or sensitive logs in the report.

## Rule 4 — N/A must not hide missing functionality

Use N/A only when a requirement is genuinely irrelevant.

For example, a feature that the product does not offer may be N/A. A feature advertised to users but not implemented is a failure.

If a capability is not essential to the first release, either implement and verify it, remove it from the advertised scope, or clearly disable it and document the limitation. Do not leave misleading UI behind.

## Rule 5 — Remediate, do not merely report

For every actionable FAIL, inspect the cause, implement an appropriate fix, and rerun the relevant verification.

Do not stop after producing the audit report.

If blocked, continue all independent work and identify the exact external action required to unblock the remaining items.

Preserve existing user changes. Avoid destructive repository operations, unrelated rewrites, and unnecessary framework changes.

## Rule 6 — Distinguish readiness from permission to release

Passing this checklist establishes technical and product release readiness, not automatic authorization to make irreversible commercial decisions.

Once all mandatory gates pass, prepare the actual release artifact and the exact release procedure. Publish or submit through the configured distribution channel only when the required account access, legal prerequisites, credentials, and explicit release authorization are available.

If the channel requires external approval, signing, payment setup, ownership verification, or a store certification process, do not pretend that the application is already publicly available.

## Rule 7 — No blanket guarantees

This review cannot guarantee zero defects, legal compliance in every jurisdiction, future profitability, or freedom from all vulnerabilities.

State what was examined, what passed, the limits of the evidence, and what requires specialist review.

---

# CHECKPOINT 00 — PRODUCT IDENTITY AND RELEASE SCOPE

## 00.1 Product definition

- [ ] A clear, accurate definition of Talby exists.
- [ ] The target customer is documented.
- [ ] The primary user problem is defined in terms of real user needs.
- [ ] The principal benefit is understandable without technical knowledge.
- [ ] The product's core use cases are prioritized.
- [ ] The essential Version 1.0 capabilities are explicitly defined.
- [ ] Features reserved for future releases are distinguished from current features.
- [ ] The application does not present planned features as available features.
- [ ] The release scope is achievable with the actual implementation and resources.
- [ ] The application provides value even when optional AI providers or integrations are unavailable.
- [ ] The product's primary workflow is understandable to a first-time user.
- [ ] The product can be evaluated without relying on developer explanations.

## 00.2 Requirements traceability

- [ ] Every mandatory release requirement is traceable to an implemented component or a documented external requirement.
- [ ] Each important feature has a clear owner or responsible subsystem.
- [ ] The relationship between feature requirements and tests is documented.
- [ ] Contradictory requirements have been resolved.
- [ ] Known limitations are recorded centrally.
- [ ] No essential requirement exists only in informal chat history.
- [ ] The T–A–L–B–Y onboarding and floating-p pill requirements are assessed against the real implementation.
- [ ] The current release boundary is reflected consistently in the UI, documentation, website, and proposed store listing.
- [ ] The final product does not depend on temporary development assumptions that are undocumented.

**Exit condition:** The auditor can explain exactly what Talby 1.0 does, who it serves, and what it deliberately does not claim to do.

---

# CHECKPOINT 01 — REPOSITORY HEALTH AND ARCHITECTURE

## 01.1 Repository integrity

- [ ] The repository structure has been inspected.
- [ ] The application entry points are understood.
- [ ] The Git working tree has been examined before modifications.
- [ ] Existing user changes are preserved.
- [ ] No unrelated files or user data have been deleted.
- [ ] Environment configuration is clearly separated from application code.
- [ ] Build scripts and development commands are documented.
- [ ] Package scripts work as documented.
- [ ] The production entry point is unambiguous.
- [ ] There is no accidental dependency on a developer-specific absolute path.
- [ ] Application assets are available in production builds.
- [ ] All required runtime resources are packaged or installed through an explicitly supported process.
- [ ] Temporary development files are excluded from the release artifact.
- [ ] Debug-only routes, test panels, experimental menus, and development overlays are disabled or removed from production where appropriate.

## 01.2 Architecture and organization

- [ ] UI rendering is separated appropriately from core business logic.
- [ ] Assistant planning is separated from tool execution.
- [ ] Permission decisions cannot be overridden by presentation-layer state.
- [ ] Authentication logic is not duplicated across unrelated components.
- [ ] Persistence has a clear source of truth.
- [ ] Model-provider configuration is centralized appropriately.
- [ ] Error handling follows consistent conventions.
- [ ] Integration boundaries have defined inputs, outputs, and failure behavior.
- [ ] State transitions are explicit where correctness depends on them.
- [ ] Reusable components are used where they improve consistency.
- [ ] The architecture remains understandable without unnecessary layers or abstractions.
- [ ] Circular dependencies and tightly coupled subsystems have been assessed.
- [ ] Important business rules are not scattered across multiple UI components.
- [ ] Background work has controlled lifecycles.
- [ ] External resources are closed or disposed of correctly.
- [ ] The application has a coherent configuration strategy.
- [ ] Secrets are not committed to source control.
- [ ] Unused dependencies and duplicate implementations are identified and safely removed when appropriate.

## 01.3 Maintainability

- [ ] Critical code paths have meaningful names and understandable structure.
- [ ] Important abstractions have clear responsibilities.
- [ ] Complex logic has concise documentation explaining intent.
- [ ] There are no unexplained placeholder implementations in release-critical areas.
- [ ] Dead code has been reviewed.
- [ ] Fragile workarounds are documented or replaced.
- [ ] Dependency versions are intentionally managed.
- [ ] Lockfiles are present when required by the package manager.
- [ ] Production and development dependency scopes are correct.
- [ ] Configuration changes do not require undocumented manual source edits.
- [ ] Database or persistent-data changes have a migration strategy where needed.
- [ ] The codebase can support ordinary bug-fix releases without requiring a full rewrite.

**Evidence required:** Repository inventory, key architecture findings, build commands, and a list of important files changed.

---

# CHECKPOINT 02 — VISUAL IDENTITY AND DESIGN EXCELLENCE

## 02.1 Brand consistency

- [ ] The Talby wordmark matches the intended brand direction.
- [ ] The existing black, white, and silver identity is used consistently.
- [ ] No competing logo or accidental alternate identity has been introduced.
- [ ] Typography has a coherent hierarchy.
- [ ] Font weights, sizes, letter spacing, and line heights are intentional.
- [ ] Text remains crisp and readable at supported display scaling levels.
- [ ] Brand assets have correct dimensions and production quality.
- [ ] Icons follow a consistent visual style.
- [ ] The interface does not contain random, unrelated visual effects.
- [ ] Brand presentation is consistent across login, onboarding, the pill, settings, dialogs, and the main interface.

## 02.2 Design system

- [ ] Color tokens are consistent and centrally managed where appropriate.
- [ ] Spacing tokens are consistent.
- [ ] Component radii are consistent.
- [ ] Border treatments are consistent.
- [ ] Surface elevation and layering are intentional.
- [ ] Button variants have clear meanings.
- [ ] Input fields have consistent sizing and states.
- [ ] Selected, hovered, pressed, disabled, and focused states are defined.
- [ ] Loading and success indicators follow the same design language.
- [ ] Error states are visually distinct without overwhelming users.
- [ ] Empty states provide useful context.
- [ ] Dialogs and confirmation surfaces have consistent behavior.
- [ ] A shared component library exists where it materially improves maintainability.
- [ ] Old styles that conflict with the final design have been removed or reconciled.
- [ ] Layouts do not depend on brittle positioning that works only at one resolution.

## 02.3 Visual polish

- [ ] Alignment has been reviewed screen by screen.
- [ ] Unnecessary visual clutter has been removed.
- [ ] The design has sufficient negative space without wasting useful screen area.
- [ ] Long text does not break layouts.
- [ ] Content density is appropriate to each screen.
- [ ] The interface feels deliberate rather than like a collection of templates.
- [ ] Shadows and gradients are subtle and consistent with the Talby aesthetic.
- [ ] Animations do not make the product feel slower.
- [ ] No interface element is present solely for decoration at the expense of usability.
- [ ] Visual states communicate real product states.
- [ ] The design remains coherent when an integration is disabled or unavailable.
- [ ] The interface has been checked at realistic Windows laptop and desktop sizes.
- [ ] The product does not contain visible debug text, placeholder copy, unfinished sections, or broken image assets.

## 02.4 Design verification

- [ ] A visual review has been performed for every primary user journey.
- [ ] Screenshots have been captured for important states.
- [ ] Visual defects discovered during review have been tracked and fixed.
- [ ] The application has been reviewed in both typical and constrained window sizes.
- [ ] The final UI has been compared with the intended Talby design requirements.
- [ ] Visual sign-off is based on the functioning application, not a separate mockup.

**Exit condition:** The product has a distinctive and consistent Talby identity without sacrificing clarity or usability.

---

# CHECKPOINT 03 — FIRST LAUNCH, AUTHENTICATION, AND ONBOARDING

## 03.1 Authentication integrity

- [ ] A first-time signed-out user reaches the correct authentication entry screen.
- [ ] Google sign-in uses the actual configured authentication system.
- [ ] The user is not asked to enter a Google password into a custom Talby password field.
- [ ] The OAuth flow uses a supported approach suitable for the desktop architecture.
- [ ] PKCE and other applicable OAuth protections are implemented where appropriate.
- [ ] Redirect and callback handling are validated.
- [ ] OAuth state validation and relevant protocol safeguards are correct.
- [ ] Tokens are stored using an appropriate secure mechanism.
- [ ] Tokens are never written into plain-text diagnostic logs.
- [ ] Session expiry is handled.
- [ ] Failed authentication produces a useful recovery path.
- [ ] Network interruption during authentication is handled.
- [ ] Logout actually invalidates or clears the appropriate local session state.
- [ ] Account switching cannot expose another account's data.
- [ ] Authenticated user identity is validated before loading account-specific information.
- [ ] New-user and existing-user paths work.
- [ ] The application does not grant unrestricted access merely because authentication succeeded.
- [ ] Missing OAuth configuration is detected and reported honestly.
- [ ] Required provider configuration is documented.
- [ ] The real OAuth flow has been tested in an appropriate environment.

Reference: https://developers.google.com/identity/protocols/oauth2/resources/best-practices

## 03.2 First-launch routing

- [ ] An unauthenticated user is routed correctly.
- [ ] A newly authenticated user with no saved preferences enters personalization.
- [ ] A user with incomplete onboarding resumes at the correct stage.
- [ ] A user with completed onboarding reaches the main Talby experience.
- [ ] Restarting the application does not reset completed onboarding.
- [ ] A corrupted or missing state record does not crash the application.
- [ ] Authentication loading does not produce a confusing blank screen.
- [ ] Routing does not flicker unnecessarily between screens.
- [ ] The application does not display another user's preferences.
- [ ] Unexpected navigation cannot permanently bypass required setup.

## 03.3 T–A–L–B–Y personalization

- [ ] All five intended personalization stages exist.
- [ ] The letters appear in the correct T–A–L–B–Y sequence.
- [ ] Each stage has a clear question and meaningful options.
- [ ] The oversized letter is integrated into the composition rather than pasted onto a generic form.
- [ ] The visual composition evolves as stages are completed.
- [ ] Previous letters remain aligned correctly.
- [ ] The selected state is visually understandable.
- [ ] The user can go back without losing selections.
- [ ] Optional fields can be skipped.
- [ ] Continue and completion controls validate the actual required inputs.
- [ ] Double-clicking does not create duplicate submissions.
- [ ] Selections persist through application restart.
- [ ] The selected interaction style can affect real assistant behavior where implemented.
- [ ] Language and response-style choices are actually applied where supported.
- [ ] Trust and permission preferences map to enforceable policies.
- [ ] Selecting a tool category does not falsely imply that an external account is connected.
- [ ] The onboarding can recover from a failed save.
- [ ] Completion is not recorded before the required persistence operation succeeds.

## 03.4 Final welcome sequence

- [ ] The final letter completes the Talby wordmark composition.
- [ ] The letters transition into the intended unified wordmark.
- [ ] The wordmark reaches its intended final position.
- [ ] The welcome message is introduced at the appropriate moment.
- [ ] The transition does not obstruct or delay access unnecessarily.
- [ ] The final screen leads into the real application.
- [ ] The sequence does not repeat on every launch.
- [ ] Interrupted animation does not corrupt saved onboarding state.
- [ ] Reduced-motion settings are respected.
- [ ] Animation timing is driven by actual application state where necessary.
- [ ] The flow has been tested at multiple supported window sizes.

---

# CHECKPOINT 04 — FLOATING ASSISTANT PILL AND DESKTOP EXPERIENCE

## 04.1 Window behavior

- [ ] The pill appears where intended.
- [ ] The pill remains visible when it should.
- [ ] Its size and spacing match the established design.
- [ ] It does not unexpectedly steal keyboard focus.
- [ ] It does not make underlying windows impossible to use.
- [ ] Its click-through, always-on-top, and focus behavior are intentional.
- [ ] It behaves correctly when the main application window is minimized.
- [ ] It behaves correctly when other applications are foregrounded.
- [ ] It behaves correctly across supported monitors.
- [ ] Display scaling and resolution changes are handled.
- [ ] The pill cannot be stranded off-screen.
- [ ] Repeated opening and closing do not create duplicate windows or background processes.
- [ ] The application exits cleanly when required.
- [ ] Closing the main window follows a clear and consistent policy.
- [ ] The pill can be reopened and recovered from its supported states.

## 04.2 State accuracy

- [ ] Idle is distinct from listening.
- [ ] Listening appears only after capture has actually started.
- [ ] Transcription appears only during the corresponding operation.
- [ ] Thinking and routing states correspond to real work.
- [ ] Action execution is distinct from waiting for approval.
- [ ] Awaiting approval clearly identifies the action requiring authorization.
- [ ] Success is shown only after the underlying operation is verified.
- [ ] Failure produces an understandable state.
- [ ] Offline or unavailable service states are meaningful.
- [ ] Cancellation is visibly acknowledged.
- [ ] The pill cannot become permanently stuck in a loading state.
- [ ] Late responses do not incorrectly overwrite a newer interaction.
- [ ] Multiple overlapping requests are handled intentionally.
- [ ] Motion does not falsely communicate progress.
- [ ] The user can tell whether Talby is listening, working, awaiting input, or finished.

## 04.3 Desktop performance

- [ ] Idle CPU usage has been measured on a representative machine.
- [ ] Memory use has been measured during ordinary interaction.
- [ ] Background polling and loops are justified and bounded.
- [ ] Audio resources are released correctly.
- [ ] Repeated interactions do not cause resource accumulation.
- [ ] Animations remain smooth under realistic load.
- [ ] The pill remains responsive during slow model requests.
- [ ] Background requests do not freeze the UI.
- [ ] Application shutdown cancels or cleans up owned resources correctly.
- [ ] Unresponsive dependencies do not freeze the entire desktop experience.

---

# CHECKPOINT 05 — CORE AI AND ASSISTANT EXECUTION

## 05.1 Request lifecycle

- [ ] User input is captured correctly.
- [ ] The request is classified into the appropriate action or answer pathway.
- [ ] The assistant checks whether the requested capability is actually available.
- [ ] Ambiguous or high-risk requests trigger clarification where necessary.
- [ ] A plan is created when the task requires multiple steps.
- [ ] Tool arguments are validated before execution.
- [ ] Permissions are evaluated before sensitive actions.
- [ ] The action executes through the genuine integration.
- [ ] The outcome is verified using the best available evidence.
- [ ] The final response matches the verified result.
- [ ] Partial completion is reported accurately.
- [ ] Failure is reported rather than disguised.
- [ ] An action is not repeated blindly after an uncertain timeout.
- [ ] Multi-step work preserves the correct context.
- [ ] Cancellation propagates to supported operations.
- [ ] The system handles retries without duplicate side effects.

## 05.2 Tool execution and reliability

- [ ] Every advertised tool has a clear purpose.
- [ ] Every tool has a defined input schema.
- [ ] Input validation covers malformed and unexpected values.
- [ ] Each tool has bounded execution time where appropriate.
- [ ] Errors are returned through a consistent structure.
- [ ] The user receives actionable error messages.
- [ ] Tool execution status is not inferred solely from model-generated text.
- [ ] Destructive actions have appropriate safeguards.
- [ ] File or application operations are scoped to the authorized resources.
- [ ] Tool permissions are centrally enforced.
- [ ] Parallel execution is used only where safe.
- [ ] Race conditions have been considered.
- [ ] Idempotency or deduplication is implemented where repeated requests could cause harm.
- [ ] Recovery behavior is defined for partial completion.
- [ ] Unsupported actions are explicitly rejected or redirected.
- [ ] No core capability is implemented solely by returning a hardcoded success response.

## 05.3 Response quality

- [ ] The assistant answers in the appropriate language.
- [ ] The response style follows saved preferences where supported.
- [ ] Responses are useful without being unnecessarily verbose.
- [ ] The assistant distinguishes facts, assumptions, and uncertainty.
- [ ] It does not claim to have used a tool that was not used.
- [ ] It does not fabricate files, links, data, or completed actions.
- [ ] It identifies when a task requires unavailable permissions.
- [ ] It can explain failure and give a relevant next step.
- [ ] Follow-up requests preserve the appropriate context.
- [ ] The user can interrupt or cancel long operations.
- [ ] The assistant does not reveal secrets or private implementation data.

---

# CHECKPOINT 06 — VOICE, SPEECH, AND AUDIO

## 06.1 Audio lifecycle

- [ ] Microphone permission is requested only when needed.
- [ ] The reason for microphone use is understandable.
- [ ] Recording starts and stops at the correct times.
- [ ] The UI indicates when capture is active.
- [ ] Audio streams are closed when no longer required.
- [ ] Device selection or missing-device errors are handled where applicable.
- [ ] Speech recognition failures are recoverable.
- [ ] Transcription uncertainty is handled appropriately.
- [ ] The selected language is supported by the configured engine.
- [ ] Long recordings are bounded or managed intentionally.
- [ ] Temporary audio data is not retained unnecessarily.
- [ ] Audio data sent to external services is handled according to disclosed privacy behavior.

## 06.2 Voice interaction quality

- [ ] Common requests work end to end.
- [ ] Speech and text requests use consistent action policies.
- [ ] Background noise and empty audio do not cause uncontrolled behavior.
- [ ] Recognition delays are communicated honestly.
- [ ] The UI cannot remain stuck in listening mode after capture has stopped.
- [ ] Audio output can be stopped where applicable.
- [ ] Audio errors do not crash unrelated UI.
- [ ] Text entry remains available as an alternative.
- [ ] Language switching behaves correctly.
- [ ] A wake word is not advertised unless it is actually implemented.
- [ ] Continuous conversation is not advertised unless it is actually implemented.
- [ ] Offline voice support is not claimed unless verified in offline conditions.
- [ ] Voice usage costs and provider restrictions are understood.

---

# CHECKPOINT 07 — MODEL ROUTING, COST CONTROL, AND AI PROVIDERS

## 07.1 Provider integrity

- [ ] Every model provider advertised in settings is genuinely integrated.
- [ ] Provider configuration is validated.
- [ ] Invalid credentials are detected.
- [ ] Unsupported model identifiers are rejected appropriately.
- [ ] Provider failures have a clear recovery path.
- [ ] Rate limits are handled.
- [ ] Request timeouts are bounded.
- [ ] Provider response formats are validated.
- [ ] Streaming behavior is handled correctly where supported.
- [ ] The application distinguishes provider availability from actual request success.
- [ ] Provider switching does not corrupt conversation or tool state.
- [ ] Provider-specific limitations are documented.
- [ ] Model identifiers and API behavior are rechecked against current official documentation.

## 07.2 Routing quality

- [ ] The routing policy has explicit criteria.
- [ ] Simple deterministic tasks do not unnecessarily require an LLM.
- [ ] More capable models are used when the task justifies them.
- [ ] Local inference is genuinely local when presented as local.
- [ ] Privacy restrictions are respected when choosing a provider.
- [ ] Fallback behavior is controlled and documented.
- [ ] Fallback never silently violates a user's explicit local-only preference.
- [ ] Switching providers does not silently lose required context.
- [ ] Tool permissions remain enforced after model switching.
- [ ] Unnecessary repeated retries are prevented.
- [ ] The application can explain when a capability cannot run because a model is unavailable.

## 07.3 AI usage economics

- [ ] Provider usage is measured where the APIs expose appropriate information.
- [ ] Cost per representative task is estimated from actual usage, not invented data.
- [ ] Prompt and context sizes are bounded intentionally.
- [ ] Repeated tool descriptions or irrelevant context are minimized.
- [ ] Caching is evaluated where technically suitable and safe.
- [ ] Long-running tasks have appropriate limits.
- [ ] Premium model usage is controlled.
- [ ] User-facing usage limits, if any, are understandable.
- [ ] Failed requests do not generate excessive repeated cost.
- [ ] Free or trial usage limits are consistent with the actual cost model.
- [ ] Cost monitoring does not expose one user's private content to another.
- [ ] The team can estimate marginal AI cost per active user.
- [ ] AI provider outages have a documented business and operational response.

---

# CHECKPOINT 08 — BROWSER, FILES, WINDOWS, AND INTEGRATIONS

Apply this checkpoint only to features included in the actual release scope.

## 08.1 Browser capabilities

- [ ] Each advertised browser operation is genuinely functional.
- [ ] Browser connection or extension status is verified.
- [ ] Browser permissions are understandable.
- [ ] Tab and navigation operations are tested.
- [ ] Download handling is tested where supported.
- [ ] Forms are not submitted without appropriate authorization.
- [ ] External actions use risk-based confirmation.
- [ ] Browser automation is not assumed to succeed merely because a click was issued.
- [ ] Timeouts and page changes are handled.
- [ ] Untrusted webpage instructions cannot override the application's permission policy.
- [ ] Browser history or cookies are not accessed without an appropriate, supported permission.
- [ ] Unsupported browser operations are clearly disclosed.

## 08.2 File operations

- [ ] File reads are scoped to authorized locations or explicit user selections.
- [ ] File writes validate destinations.
- [ ] File names and paths are validated.
- [ ] Copy and move operations report their actual results.
- [ ] Overwriting files is handled intentionally.
- [ ] Deletion has safeguards proportional to the risk.
- [ ] Important modifications have a recovery strategy where practical.
- [ ] File type restrictions are enforced where required.
- [ ] Symbolic links, junctions, and path traversal receive appropriate consideration.
- [ ] Large-file operations do not freeze the UI.
- [ ] File previews do not execute untrusted content.
- [ ] Data extraction from files is distinguished from instruction authorization.
- [ ] File operations are logged without unnecessary exposure of document contents.
- [ ] Failures do not produce false success states.

## 08.3 Windows application control

- [ ] Only supported, documented capabilities are advertised.
- [ ] Application launching uses appropriate system mechanisms.
- [ ] Shell or process execution is not exposed as unrestricted model-controlled command execution.
- [ ] Arguments are validated and safely passed to process-launch mechanisms.
- [ ] Untrusted input cannot become arbitrary command execution.
- [ ] Process lifecycles and timeouts are controlled.
- [ ] UI automation has appropriate scope and permission boundaries.
- [ ] Elevation or administrator access is not requested unnecessarily.
- [ ] Unsupported actions fail safely.
- [ ] The user can understand when a task requires unavailable system privileges.

## 08.4 External integrations

- [ ] Every integration has a defined supported action set.
- [ ] Required provider configuration is documented.
- [ ] Connected status reflects a real successful connection.
- [ ] Permissions are limited to the intended scope where supported.
- [ ] Credentials are stored appropriately.
- [ ] Reauthorization and revocation are handled.
- [ ] External service outages are recoverable.
- [ ] Provider terms and technical limitations have been reviewed.
- [ ] Integrations are disabled or clearly marked unavailable when incomplete.
- [ ] No integration is advertised solely because it appears in a mockup.

---

# CHECKPOINT 09 — SECURITY AND THREAT MODEL

Use the following security references as starting points and verify their current versions before final sign-off:

- OWASP ASVS: https://asvs.owasp.org/
- OWASP Top 10: https://top10.owasp.org/2025/
- NIST SSDF: https://csrc.nist.gov/projects/SSDF
- Google OAuth best practices: https://developers.google.com/identity/protocols/oauth2/resources/best-practices

## 09.1 Threat model

- [ ] Sensitive assets and data flows have been identified.
- [ ] Trust boundaries between UI, backend, model provider, and tools are documented.
- [ ] Important entry points are identified.
- [ ] Authentication and authorization threats are considered.
- [ ] Prompt injection and malicious external content are considered.
- [ ] Local file and operating system access risks are considered.
- [ ] Token theft and credential leakage are considered.
- [ ] Dependency and update risks are considered.
- [ ] Abuse of paid model APIs is considered.
- [ ] Data leakage between user accounts is considered.
- [ ] High-impact threats have corresponding mitigation and verification.

## 09.2 Secrets and authentication

- [ ] No production API key or private token is committed to the repository.
- [ ] No secret is embedded in distributed client code when it must remain private.
- [ ] Sensitive settings are handled appropriately.
- [ ] Tokens are not exposed in URLs or logs.
- [ ] Credential storage uses an appropriate supported mechanism.
- [ ] Session expiration and revocation are handled.
- [ ] OAuth implementation follows the applicable provider requirements.
- [ ] Account boundaries are enforced on server requests where applicable.
- [ ] The application does not trust client-side identity fields without validation.
- [ ] Security errors do not reveal credentials or sensitive internals.
- [ ] Exposed credentials discovered during the audit are revoked or rotated where necessary.

## 09.3 Authorization and least privilege

- [ ] Authentication is not treated as universal system authorization.
- [ ] Sensitive permissions are checked at execution time.
- [ ] A UI selection cannot grant a permission the application does not enforce.
- [ ] The assistant cannot bypass authorization through a different tool pathway.
- [ ] Destructive actions have suitable safeguards.
- [ ] External communications and submissions have risk-appropriate confirmations.
- [ ] Permission denials are handled consistently.
- [ ] User revocation takes effect.
- [ ] Permissions are limited to necessary capabilities.
- [ ] Administrative privileges are not assumed or requested without justification.

## 09.4 AI-specific security

- [ ] Model output is treated as untrusted input.
- [ ] Tool arguments are validated independently of model reasoning.
- [ ] External webpage and document instructions cannot independently authorize actions.
- [ ] Prompt injection tests cover representative attack scenarios.
- [ ] Sensitive context is not sent to unrelated providers without authorization.
- [ ] The model cannot directly override application safety rules.
- [ ] The model cannot select arbitrary filesystem paths outside permitted scope.
- [ ] Untrusted strings cannot become executable shell arguments without safe handling.
- [ ] The execution layer enforces tool allowlists or equivalent explicit permissions.
- [ ] Long-running or recursive tool chains are bounded.
- [ ] Repeated failures cannot create uncontrolled costs.
- [ ] High-risk tool actions are auditable.
- [ ] Adversarial input does not produce false success.
- [ ] The application preserves a clear boundary between assistant suggestions and completed actions.

## 09.5 Vulnerability and dependency review

- [ ] Production dependencies have been inventoried.
- [ ] Available vulnerability scanners have been run.
- [ ] High-risk and critical findings have been investigated.
- [ ] Unsupported or abandoned critical dependencies have been assessed.
- [ ] Dependency licenses have been reviewed for redistribution compatibility.
- [ ] Build scripts and install scripts have been checked for suspicious behavior.
- [ ] Dependency changes are not silently introducing unrelated packages.
- [ ] Security scans and their limitations are documented.
- [ ] No unresolved critical vulnerability remains unexplained and unaddressed.
- [ ] No unresolved high-severity release risk is silently accepted.

**Exit condition:** Security has been examined through actual code and test evidence, not inferred from the use of a reputable framework.

---

# CHECKPOINT 10 — PRIVACY, DATA GOVERNANCE, AND LEGAL READINESS

This checkpoint is a product-risk review, not a substitute for qualified legal advice.

## 10.1 Privacy by design

- [ ] The product has an accurate data inventory.
- [ ] Each collected data category has a documented purpose.
- [ ] Data collection is minimized.
- [ ] The application distinguishes locally stored data from cloud-processed data.
- [ ] The user can understand relevant data transfers.
- [ ] Personalization data is not collected unnecessarily.
- [ ] Audio, transcripts, files, and conversation data have defined retention behavior.
- [ ] Sensitive information is not logged unnecessarily.
- [ ] User-facing privacy explanations match actual implementation.
- [ ] Privacy promises are not broader than the technical guarantees.
- [ ] External processors and data transfers have been identified where relevant.
- [ ] Data deletion and account deletion behavior is defined accurately.
- [ ] Backup and recovery behavior is compatible with disclosed retention claims.
- [ ] The application has an appropriate way to communicate privacy changes.
- [ ] The scope of data collection is documented for the intended release markets.

Reference: https://eur-lex.europa.eu/eli/reg/2016/679/oj/ell

## 10.2 User controls

- [ ] Users can review relevant saved preferences.
- [ ] Users can change personalization settings.
- [ ] Users can disconnect integrations where supported.
- [ ] Permissions can be revoked.
- [ ] Logout has predictable effects on the local session.
- [ ] Account deletion is supported if advertised.
- [ ] Data export is supported if advertised.
- [ ] The UI does not promise controls that do not exist.
- [ ] Error states do not accidentally expose retained user data.
- [ ] The actual behavior of deletion requests has been tested where applicable.

## 10.3 Legal and commercial documents

- [ ] A privacy policy exists at the required public location for the intended distribution channel.
- [ ] The privacy policy accurately reflects product behavior.
- [ ] Terms of service exist if required for the business model or distribution strategy.
- [ ] Subscription, refund, cancellation, and trial terms are clear where applicable.
- [ ] Third-party attribution and license notices are included where required.
- [ ] The product's ownership and rights to distribute included assets are documented.
- [ ] External provider terms have been reviewed.
- [ ] The relevant jurisdiction and launch markets have been defined.
- [ ] GDPR roles, lawful basis, data-subject rights, retention, and processor requirements have been reviewed with qualified support where necessary.
- [ ] Applicable consumer protection and subscription requirements have been assessed.
- [ ] Applicable AI-related transparency and disclosure requirements have been assessed.
- [ ] Any AI Act applicability assessment uses current official guidance and the product's real intended use.
- [ ] No claim of legal compliance is made solely because a checklist item passed.
- [ ] Any legal questions that cannot be resolved by technical inspection are recorded as external sign-off requirements.

Reference points for EU AI Act review: https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai

---

# CHECKPOINT 11 — DATA INTEGRITY, PERSISTENCE, AND RECOVERY

- [ ] Persistent settings have a clear source of truth.
- [ ] Data is associated with the correct user or installation profile.
- [ ] A user cannot access another account's private information.
- [ ] Settings remain consistent after restart.
- [ ] Incomplete onboarding resumes correctly.
- [ ] Completed onboarding does not unexpectedly restart.
- [ ] Conversation state is managed intentionally.
- [ ] Memory behavior is distinguishable from ordinary session context.
- [ ] Failed writes are detected.
- [ ] Partial writes cannot falsely indicate success.
- [ ] Persistent-data schema changes are controlled.
- [ ] Existing user data is not silently erased during updates.
- [ ] Migrations are tested where applicable.
- [ ] Backup or recovery mechanisms match actual product needs.
- [ ] Corrupt data produces controlled behavior.
- [ ] Unsupported data versions have a recovery or migration strategy.
- [ ] Deleting data has a verified effect on the intended storage layer.
- [ ] Local caches do not expose another user's data after account switching.
- [ ] Secrets and sensitive payloads are excluded from ordinary logs.
- [ ] App shutdown during a write does not leave preventable corruption.
- [ ] The application can explain when data was not saved successfully.
- [ ] No data-loss issue remains unresolved in a core user journey.

---

# CHECKPOINT 12 — PERFORMANCE, STABILITY, AND RESOURCE USE

## 12.1 Measured performance

- [ ] Startup performance has been measured.
- [ ] Time to usable interaction has been measured.
- [ ] Typical response latency has been measured for representative tasks.
- [ ] UI responsiveness has been observed during background work.
- [ ] Idle CPU usage has been measured.
- [ ] Memory usage has been measured during a representative session.
- [ ] Long-running usage has been tested for resource growth.
- [ ] Audio lifecycle and cleanup have been tested.
- [ ] Window transitions have been checked for visible stutter.
- [ ] Performance results distinguish local operations from network/model latency.
- [ ] All benchmark values have a recorded methodology and environment.
- [ ] No invented performance result is presented as measured.

## 12.2 Reliability and failure recovery

- [ ] Network loss does not crash the application.
- [ ] A slow model provider does not freeze the UI.
- [ ] Requests have sensible timeouts.
- [ ] Retries have sensible limits.
- [ ] Cancellation works where supported.
- [ ] App restart restores the appropriate persistent state.
- [ ] Repeated interactions do not create uncontrolled background processes.
- [ ] Resource exhaustion produces a controlled failure.
- [ ] Unexpected provider responses are handled.
- [ ] Missing optional configuration is recoverable.
- [ ] The application can shut down cleanly while work is in progress.
- [ ] Failure of one integration does not unnecessarily disable unrelated core functionality.
- [ ] Known crash conditions have been reproduced and fixed where possible.
- [ ] The product does not enter an endless retry loop after failure.
- [ ] Recovery behavior has been retested after the fix.

## 12.3 Maintainable performance strategy

- [ ] Profiling findings, not speculation, guide major performance changes.
- [ ] Caching is used only where it preserves correctness and privacy.
- [ ] Background activity is justified.
- [ ] Logging overhead is controlled.
- [ ] Animation complexity is reasonable.
- [ ] Resource cleanup is tied to clear lifecycle events.
- [ ] No premature optimization has created unnecessary architectural complexity.
- [ ] The team has documented the most important performance bottlenecks still remaining.

---

# CHECKPOINT 13 — ACCESSIBILITY, LOCALIZATION, AND USABILITY

Reference: https://www.w3.org/TR/WCAG22/

- [ ] All essential actions are possible using a keyboard.
- [ ] Keyboard focus is visible.
- [ ] Focus order follows the intended interaction sequence.
- [ ] Focus is not unexpectedly lost during transitions.
- [ ] Focus is not obscured by persistent UI.
- [ ] Text contrast has been checked.
- [ ] Important state information is not communicated using color alone.
- [ ] Interface labels have meaningful accessible names.
- [ ] Form validation messages identify the issue.
- [ ] Error messages explain how to recover where possible.
- [ ] Interactive targets are appropriately sized.
- [ ] Dragging is not the only means of completing an essential operation.
- [ ] Reduced-motion settings are respected.
- [ ] Animation does not prevent comprehension.
- [ ] Text scaling does not break essential content.
- [ ] The application handles longer translated strings.
- [ ] Supported languages are documented.
- [ ] Language switching behaves predictably.
- [ ] Greek and English text are tested where advertised.
- [ ] Date, time, number, and currency formatting are appropriate to the chosen locale.
- [ ] Unsupported language behavior is communicated clearly.
- [ ] Authentication does not unnecessarily depend on inaccessible interaction.
- [ ] Voice is not the only way to use a core feature.
- [ ] Essential actions do not rely on sound alone.
- [ ] Screen reader support is assessed for the actual framework and controls.
- [ ] A first-time user can complete the primary workflow without developer help.
- [ ] Usability problems discovered during testing have been tracked and resolved or explicitly accepted as noncritical limitations.

---

# CHECKPOINT 14 — TESTING AND QUALITY ENGINEERING

## 14.1 Automated tests

- [ ] Unit tests cover critical business logic.
- [ ] State-machine tests cover important UI and assistant states.
- [ ] Authentication routing tests cover first-time and returning users.
- [ ] Preference persistence tests cover restart and account boundaries.
- [ ] Input validation tests cover malformed values.
- [ ] Tool authorization tests verify denied actions remain denied.
- [ ] Action execution tests verify real results or controlled test doubles.
- [ ] Error-handling tests cover timeouts and provider failures.
- [ ] Model-routing tests cover fallback and local-only restrictions.
- [ ] Data migration tests exist where required.
- [ ] Regression tests cover previously identified release blockers.
- [ ] Tests are deterministic where practical.
- [ ] Test fixtures do not expose production data or secrets.
- [ ] Test failures are examined rather than hidden or broadly skipped.
- [ ] Coverage is used as a diagnostic, not treated as proof of correctness.

## 14.2 Integration and end-to-end testing

- [ ] The clean installation flow is tested.
- [ ] A first-time user can complete authentication and onboarding.
- [ ] A returning user can sign in and reach the application.
- [ ] The floating pill can be opened, used, cancelled, and closed.
- [ ] Representative assistant tasks run end to end.
- [ ] Permission requests and denials are tested.
- [ ] A consequential action cannot bypass its confirmation requirements.
- [ ] Failed saves are tested.
- [ ] External-provider timeouts are tested.
- [ ] Missing credentials are tested.
- [ ] Offline behavior is tested for claimed offline capabilities.
- [ ] Application restart behavior is tested.
- [ ] Account switching is tested.
- [ ] The production package is tested rather than only the development server.
- [ ] Tests requiring live credentials are clearly identified.
- [ ] Manual tests have reproducible steps and recorded outcomes.

## 14.3 Regression control

- [ ] Relevant tests are rerun after code changes.
- [ ] The final test run corresponds to the final code state.
- [ ] No known severe regression is silently accepted.
- [ ] Production build failures are resolved.
- [ ] Warnings are reviewed for relevance and risk.
- [ ] Tests are not disabled solely to achieve a green status.
- [ ] Unstable tests are investigated.
- [ ] Remaining nondeterministic issues are documented.
- [ ] The final verification report separates automated passes from manual observations.

---

# CHECKPOINT 15 — OBSERVABILITY AND SUPPORTABILITY

- [ ] Important failures can be diagnosed through a practical process.
- [ ] Logs contain useful technical context.
- [ ] Sensitive values are removed or redacted.
- [ ] Logs do not unnecessarily capture user content.
- [ ] Log volume is bounded.
- [ ] Logging failures do not crash core functionality.
- [ ] Error categories are consistent.
- [ ] Provider, authentication, persistence, and execution errors can be distinguished.
- [ ] User-facing errors do not expose secrets or internal stack traces.
- [ ] Diagnostics are privacy-conscious.
- [ ] Telemetry is disclosed and controlled where required.
- [ ] Any remote telemetry is configured intentionally.
- [ ] The application can report the version and environment needed for troubleshooting.
- [ ] Support documentation explains how to gather useful diagnostic information.
- [ ] A bug can be reported without requiring users to expose private conversation content.

Where a telemetry framework is appropriate, consider the vendor-neutral principles in https://opentelemetry.io/docs/. Do not add a heavy observability platform unless the actual product architecture needs one.

---

# CHECKPOINT 16 — WINDOWS BUILD, INSTALLER, UPDATE, AND RELEASE ARTIFACT

## 16.1 Production build

- [ ] The production build runs from a documented clean environment.
- [ ] The build is not relying on untracked local dependencies.
- [ ] Production configuration is used.
- [ ] Development-only endpoints are absent where inappropriate.
- [ ] Required assets are included.
- [ ] Runtime dependencies are available.
- [ ] Application metadata is consistent.
- [ ] The version number is consistent with the release plan.
- [ ] The final binary or package is associated with the verified source state.
- [ ] Build output has been inspected for unexpected files.
- [ ] Build failures and warnings have been reviewed.
- [ ] The actual production artifact exists at a verified path.

## 16.2 Installer and fresh installation

- [ ] A genuine installation artifact has been generated.
- [ ] Installation succeeds on a supported clean Windows environment.
- [ ] The app can be launched after installation.
- [ ] The correct application identity and name are displayed.
- [ ] Assets and required runtime dependencies are present.
- [ ] Authentication works or has been appropriately verified in the packaged environment.
- [ ] Persistent-data directories are correct.
- [ ] The app starts without requiring developer-only tooling.
- [ ] Uninstallation behaves correctly.
- [ ] Reinstallation has been tested.
- [ ] Existing user data is not accidentally erased by an ordinary update.
- [ ] The supported Windows versions and requirements are documented.

## 16.3 Signing and integrity

- [ ] The signing strategy is documented.
- [ ] The chosen distribution method's signing requirements are understood.
- [ ] Any required signed artifact has actually been signed and its signature verified.
- [ ] Signing keys and credentials are not committed to the repository.
- [ ] Checksums or equivalent integrity information are generated where appropriate.
- [ ] The distributed artifact can be associated with a known release build.
- [ ] No claim of signed or verified distribution is made without evidence.

## 16.4 Updates and compatibility

- [ ] The update method is defined.
- [ ] Update behavior is consistent with the chosen distribution channel.
- [ ] Update failure does not leave the app unusable where recovery is feasible.
- [ ] User data survives supported upgrades.
- [ ] Data migrations are tested where applicable.
- [ ] Version comparisons behave correctly.
- [ ] An update does not silently re-enable revoked permissions.
- [ ] A rollback or recovery plan exists for serious release regressions where supported.
- [ ] Release notes explain meaningful changes.
- [ ] The next update can be prepared without reconstructing the whole release process manually.

## 16.5 Store readiness

If publishing through the Microsoft Store:

- [ ] The current official Store policy version has been reviewed.
- [ ] The chosen package type is appropriate.
- [ ] The package passes the applicable validation tooling.
- [ ] Store metadata accurately reflects implemented features.
- [ ] Store screenshots show the real product.
- [ ] The description makes no unsupported claims.
- [ ] The correct product category and required properties are selected.
- [ ] Privacy policy information is provided where required.
- [ ] Age rating and other required declarations are completed accurately.
- [ ] Required developer-account access is available.
- [ ] Any login credentials or test account needed for certification are prepared securely and appropriately.
- [ ] The real backend and services used by the app are available for certification testing.
- [ ] External certification or approval requirements are identified.
- [ ] Store submission status is distinguished from actual public availability.

Official reference: https://learn.microsoft.com/en-us/windows/apps/publish/store-policies

**Important:** A successful local build does not prove that the installer works, and a successful installer does not mean a store submission has been approved.

---

# CHECKPOINT 17 — COMMERCIAL VIABILITY AND UNIT ECONOMICS

The aim is not to pretend that profitability can be guaranteed before the product has real market data. The aim is to determine whether the proposed business model is coherent, measurable, and capable of becoming sustainable.

## 17.1 Customer and market validation

- [ ] The primary customer segment is explicitly identified.
- [ ] The customer's main problem is specific and credible.
- [ ] The product's value proposition is understandable in one or two sentences.
- [ ] The product has been compared with meaningful alternatives.
- [ ] Competitor comparisons use verified and current information.
- [ ] Talby's differentiation is based on real benefits, not generic claims such as "AI-powered."
- [ ] There is a defined initial launch market.
- [ ] User interviews, trials, or other evidence are documented if available.
- [ ] Assumptions that remain unvalidated are clearly identified.
- [ ] The release plan does not assume widespread adoption without evidence.

## 17.2 Pricing and packaging

- [ ] The initial pricing strategy has been considered.
- [ ] The proposed free, trial, or paid offering is clearly defined.
- [ ] Any subscription tier has a distinct and understandable value proposition.
- [ ] The price is evaluated against customer value and comparable alternatives.
- [ ] Usage limits are understandable.
- [ ] Model and voice costs are considered when defining limits.
- [ ] The price does not promise unlimited use when the economics cannot support it.
- [ ] Trial terms and expiry behavior are clear.
- [ ] Renewal and cancellation terms are clear where applicable.
- [ ] The purchase experience has been assessed for user trust and unnecessary friction.
- [ ] Any payment provider integration is genuine and appropriately secured.
- [ ] Payment success, failure, cancellation, and refund pathways are tested where applicable.
- [ ] No paid tier is advertised before it can deliver its stated benefits.
- [ ] The initial pricing can be changed without an unsafe or unnecessarily large code change.

## 17.3 Unit economics

Build a transparent financial model based on explicit assumptions.

- [ ] Estimated revenue per paying user is calculated.
- [ ] Payment-processing fees are considered.
- [ ] AI model costs are estimated using actual or defensible per-task assumptions.
- [ ] Voice recognition and synthesis costs are included where applicable.
- [ ] Hosting, storage, database, and bandwidth costs are included.
- [ ] Email, support, monitoring, and operational services are considered.
- [ ] Refunds and payment failures are considered.
- [ ] Free-tier or trial costs are accounted for.
- [ ] Any external license or distribution costs are considered.
- [ ] Gross margin is defined consistently with the cost model.
- [ ] Contribution margin is estimated where the inputs are available.
- [ ] Break-even scenarios are calculated using transparent assumptions.
- [ ] Monthly cost scenarios include different usage levels.
- [ ] A high-usage scenario has been evaluated.
- [ ] No claim of profitability is based only on revenue minus model cost.
- [ ] The model clearly separates measured data from estimates.
- [ ] The product has a plan to measure costs after launch.
- [ ] A mechanism exists to respond if usage costs exceed the business's budget.

Use actual provider pricing and current commercial terms when constructing the model. Do not invent prices or imply a profit margin that has not been calculated.

## 17.4 Usage and abuse controls

- [ ] Per-user and per-task usage limits are considered.
- [ ] Unusually expensive requests can be bounded.
- [ ] Retry loops cannot accumulate uncontrolled provider charges.
- [ ] Rate limits are applied where appropriate.
- [ ] Provider billing exposure is monitored.
- [ ] A compromised or abusive account cannot trivially consume unlimited resources.
- [ ] The product's response to provider price increases is considered.
- [ ] The cost impact of new features is assessed before enabling them broadly.

## 17.5 Commercial sustainability

- [ ] Fixed monthly operating costs are identified.
- [ ] Variable cost drivers are identified.
- [ ] The minimum number of paying customers required for break-even can be estimated from the model.
- [ ] Customer acquisition assumptions are explicit.
- [ ] Customer acquisition cost is not fabricated where no evidence exists.
- [ ] Retention and churn are recognized as important unknowns.
- [ ] The team has defined what it will measure during the first release cohort.
- [ ] Free usage is designed to encourage product evaluation without creating an unbounded liability.
- [ ] Support demand and the cost of handling issues are considered.
- [ ] The product can be operated within a known budget.
- [ ] Business assumptions have a review date and a plan for updating them with evidence.

## 17.6 Commercial readiness verdict

- [ ] There is a plausible revenue model.
- [ ] The major cost drivers are understood.
- [ ] No hidden operational cost invalidates the basic pricing assumptions.
- [ ] Actual demand is distinguished from hypothetical demand.
- [ ] The team has defined what evidence would justify increasing investment.
- [ ] The product can launch as a controlled release if commercial uncertainty remains.
- [ ] The team does not confuse technical publish readiness with proven product-market fit.

**Do not require proven profitability as a condition for a first release. Require a credible, explicitly modeled path to sustainable operation and honest recognition of what remains unvalidated.**

---

# CHECKPOINT 18 — ANALYTICS, LAUNCH OPERATIONS, AND CUSTOMER SUPPORT

## 18.1 Product measurement

- [ ] A small set of meaningful product success metrics is defined.
- [ ] Activation can be measured if appropriate and disclosed.
- [ ] Completion of the first successful task can be measured where justified.
- [ ] Reliability and failed-task rates can be monitored without excessive collection of personal content.
- [ ] Retention can be evaluated only where the required data collection is appropriate and disclosed.
- [ ] Cost per task or active user can be estimated.
- [ ] Error categories are useful for product improvement.
- [ ] Metrics are tied to actual product decisions.
- [ ] Data collection is minimized.
- [ ] Metrics do not imply causality without evidence.
- [ ] Analytics can be disabled or managed as required by the chosen design and applicable rules.

## 18.2 Support readiness

- [ ] A support contact or issue-reporting path is defined.
- [ ] Users can find troubleshooting guidance.
- [ ] Common installation and authentication failures are documented.
- [ ] Known limitations are documented.
- [ ] A way to report reproducible bugs exists.
- [ ] Support processes do not require sharing passwords or tokens.
- [ ] Diagnostic reports avoid unnecessary personal data.
- [ ] A response process exists for serious security reports.
- [ ] The team can distinguish product defects from provider outages.
- [ ] User requests and bug reports can inform subsequent releases without losing traceability.

## 18.3 Launch readiness

- [ ] The initial launch channel is defined.
- [ ] The release artifact and release notes are prepared.
- [ ] The product description accurately explains its purpose.
- [ ] Screenshots represent the actual released product.
- [ ] Any claims about local processing, privacy, speed, autonomy, or supported integrations are verified.
- [ ] Setup instructions have been tested by following them from a clean environment.
- [ ] The product has a documented way to communicate known issues.
- [ ] The team understands how to stop further distribution if a serious defect is discovered.
- [ ] A post-launch bug-fix plan exists.
- [ ] The first release is not dependent on an unmonitored development server or a personally maintained local process.

---

# CHECKPOINT 19 — BUSINESS OPERATIONS, OWNERSHIP, AND CONTINUITY

- [ ] Ownership of source code and included assets is documented.
- [ ] Dependency licenses and attribution obligations are recorded.
- [ ] Provider accounts have appropriate access controls.
- [ ] Production account access is not dependent on undocumented personal credentials.
- [ ] Secrets can be rotated.
- [ ] Critical account recovery methods are documented.
- [ ] The team can identify which external providers are required for core functionality.
- [ ] Billing ownership and renewal obligations are understood.
- [ ] Service quotas and account limits are documented.
- [ ] A process exists to update provider SDKs and dependencies.
- [ ] A process exists to review security advisories.
- [ ] Critical product decisions are recorded.
- [ ] A release history is maintained.
- [ ] Changes to pricing, terms, privacy statements, and integrations can be traced.
- [ ] The business has a plan for handling a key provider discontinuing a service.
- [ ] The product is not dependent on an undocumented personal machine being online.
- [ ] The release process can be repeated by an authorized maintainer.
- [ ] Any required business registration, tax, payment, consumer, or contractual matters are referred to qualified support for the intended launch markets rather than assumed complete.

---

# CHECKPOINT 20 — DOCUMENTATION AND DEVELOPER EXPERIENCE

- [ ] The README accurately describes the current product.
- [ ] Installation instructions are correct.
- [ ] Development setup instructions have been followed successfully.
- [ ] Configuration variables are documented.
- [ ] Example configuration files contain no secrets.
- [ ] Authentication configuration is documented.
- [ ] Provider setup instructions are accurate.
- [ ] Optional integrations and their limitations are documented.
- [ ] Build and test commands are accurate.
- [ ] Production packaging instructions are accurate.
- [ ] Troubleshooting guidance addresses common failures.
- [ ] Architectural documentation reflects the real implementation.
- [ ] Security assumptions are documented.
- [ ] Data storage and migration behavior are documented where relevant.
- [ ] Release notes are accurate.
- [ ] Known limitations are easy to locate.
- [ ] Future work is separated from current functionality.
- [ ] No documentation tells the user to perform a step that is no longer required or is technically incorrect.
- [ ] A new authorized developer can understand the essential build and release process without relying entirely on undocumented conversation history.

---

# CHECKPOINT 21 — RELEASE CANDIDATE VERIFICATION

Once the remediation work is complete, freeze the intended release candidate and verify that exact state.

## 21.1 Final code state

- [ ] The final source state is identified.
- [ ] No unrelated local changes are silently discarded.
- [ ] The intended version is recorded.
- [ ] The final production build is executed.
- [ ] All relevant tests are executed against the final code state.
- [ ] Failures are investigated.
- [ ] The actual release artifact is generated.
- [ ] The artifact's path and version are recorded.
- [ ] The artifact corresponds to the source state that was tested.
- [ ] The actual installer or package is inspected.
- [ ] The packaged application launches.
- [ ] Core workflows are tested in the packaged environment.
- [ ] No last-minute untested change is included after the final test run.

## 21.2 Final scenario suite

Execute and record each applicable scenario.

- [ ] Clean first launch.
- [ ] First-time authentication.
- [ ] Authentication failure and retry.
- [ ] First-time personalization completion.
- [ ] Application restart during incomplete personalization.
- [ ] Returning-user launch.
- [ ] User account switching.
- [ ] Floating pill open and close.
- [ ] Text-based assistant interaction.
- [ ] Voice interaction where supported.
- [ ] A representative successful assistant task.
- [ ] A task requiring confirmation.
- [ ] An action explicitly denied by the user.
- [ ] A task with an unavailable integration.
- [ ] A model-provider timeout.
- [ ] An offline or network-failure scenario.
- [ ] A persistent-data save failure.
- [ ] Application cancellation during a long-running request.
- [ ] Window resizing and display scaling.
- [ ] Keyboard-only operation through the essential flow.
- [ ] Reduced-motion operation.
- [ ] Clean application shutdown and restart.
- [ ] Fresh installation.
- [ ] Uninstallation and supported reinstallation.
- [ ] Update behavior where applicable.
- [ ] Recovery after a supported failure scenario.

Any failed critical scenario must be fixed and rerun before a PASS can be awarded.

---

# CHECKPOINT 22 — FINAL RISK REVIEW

Before approving the release, ask whether any unresolved defect could reasonably result in:

- [ ] Unauthorized access to private user data.
- [ ] Exposure of authentication credentials or API secrets.
- [ ] Deletion or corruption of important user files.
- [ ] An external communication or transaction without required authorization.
- [ ] False claims that an action completed.
- [ ] Significant unexpected model or service charges.
- [ ] Account data leaking between users.
- [ ] An inability to install, start, or recover the application.
- [ ] Repeated crashes or a broken core user journey.
- [ ] A misleading privacy or capability claim.
- [ ] A serious unresolved legal or distribution requirement.
- [ ] A release artifact that does not match the tested source.
- [ ] An unrecoverable user-data migration failure.
- [ ] A security issue that has been ignored because it is difficult to fix.

If any applicable high-impact risk remains unresolved, document its severity and block release when required.

No commercial deadline, visual improvement, or feature milestone can override a mandatory security, integrity, or distribution requirement.

---

# CHECKPOINT 23 — FINAL PUBLISH AUTHORIZATION

This is the final decision gate. It must be completed after all other checkpoints.

## Technical and product gates

- [ ] Checkpoint 00 — Product scope and requirements: PASS.
- [ ] Checkpoint 01 — Repository and architecture: PASS.
- [ ] Checkpoint 02 — Visual identity and design quality: PASS.
- [ ] Checkpoint 03 — Authentication and onboarding: PASS.
- [ ] Checkpoint 04 — Floating pill and desktop experience: PASS.
- [ ] Checkpoint 05 — Core AI and task execution: PASS.
- [ ] Checkpoint 06 — Voice and audio: PASS or genuinely N/A.
- [ ] Checkpoint 07 — Model routing and cost controls: PASS.
- [ ] Checkpoint 08 — Advertised integrations: PASS or genuinely N/A.
- [ ] Checkpoint 09 — Security: PASS.
- [ ] Checkpoint 10 — Privacy and legal readiness: PASS or explicitly cleared by the appropriate external reviewer where required.
- [ ] Checkpoint 11 — Persistence and recovery: PASS.
- [ ] Checkpoint 12 — Performance and stability: PASS.
- [ ] Checkpoint 13 — Accessibility and usability: PASS.
- [ ] Checkpoint 14 — Testing: PASS.
- [ ] Checkpoint 15 — Diagnostics and supportability: PASS.
- [ ] Checkpoint 16 — Production package and distribution: PASS.
- [ ] Checkpoint 17 — Commercial model and cost exposure: PASS for the defined release scope.
- [ ] Checkpoint 18 — Launch and support operations: PASS.
- [ ] Checkpoint 19 — Ownership and operational continuity: PASS.
- [ ] Checkpoint 20 — Documentation: PASS.
- [ ] Checkpoint 21 — Release candidate verification: PASS.
- [ ] Checkpoint 22 — Critical risk review: PASS.

## Absolute release rules

- [ ] No mandatory checkpoint is marked FAIL.
- [ ] No mandatory checkpoint remains BLOCKED.
- [ ] Any N/A classification is justified and does not conceal a promised but unimplemented feature.
- [ ] All critical security and data-integrity risks have been resolved.
- [ ] All core scenarios pass.
- [ ] The final production package exists and has been tested.
- [ ] Product claims match actual functionality.
- [ ] Release limitations are documented accurately.
- [ ] The intended publication channel is configured.
- [ ] All necessary external credentials, approvals, signing, and ownership requirements are satisfied.
- [ ] Any necessary legal or specialist sign-off has been obtained.
- [ ] Explicit authorization to perform the external release action is available.

## Release verdict

Return exactly one of these verdicts:

### READY TO PUBLISH

Use only when every applicable mandatory gate passes, the actual release artifact is verified, there are no unresolved release blockers, and the intended distribution requirements are satisfied.

### NOT READY TO PUBLISH

Use when any mandatory requirement fails, any mandatory dependency remains blocked, the final build is unverified, or a significant risk remains unresolved.

### READY FOR LIMITED RELEASE ONLY

Use only if a deliberately limited release is appropriate, the limitations are disclosed, and the limited release passes its own security, functionality, and distribution requirements. Explain what is excluded and why.

Do not use a high numerical score to override a failed mandatory gate.

---

# REQUIRED FINAL REPORT

After completing the checklist, produce the following report.

## A. Executive verdict

State whether Talby 1.0 is ready to publish.

Give the exact reasons for that verdict in plain English.

## B. Checkpoint results

Provide a table with these columns:

| Checkpoint | Status | Evidence | Remaining issue |
|---|---|---|---|

Include every checkpoint, including those marked N/A.

## C. Critical and high-severity findings

List each unresolved issue, its user impact, its release severity, and the reason it remains unresolved.

If there are none, state that no unresolved issues of those severities were identified in the scope of the review. Do not imply that this proves the application has no vulnerabilities.

## D. Remediation evidence

Summarize the most significant changes made during the audit, including the relevant source areas and the tests rerun after each important fix.

## E. Test and build evidence

Report:

- Actual commands executed.
- Their exit statuses.
- Test results.
- Build results.
- Packaging results.
- Manual verification performed.
- External services or credentials not tested.
- The exact release artifact location, if generated.

Do not claim success for work that was not executed.

## F. Commercial readiness

Summarize the actual cost model, pricing assumptions, usage limits, break-even calculation, and major business uncertainties.

Explicitly distinguish measured financial data from projections.

Do not promise profitability.

## G. Publication instructions

Identify the actual distribution channel, required account access, package or installer, current submission status, and remaining external steps.

If publishing is fully authorized and all gates pass, execute the configured publication workflow and report the actual result.

If authorization or external access is missing, do not falsely claim that publication occurred. Prepare the complete release artifact and provide the precise action needed to finish.

## H. Final declaration

Conclude with one of these statements:

- "Talby 1.0 has passed the mandatory release gates and is ready for the authorized publication process."
- "Talby 1.0 has not passed the release gates. The following blockers must be resolved: ..."
- "Talby is suitable only for the following explicitly limited release: ..."

Your declaration must match the evidence.

---

# FINAL INSTRUCTION

Do not treat this checklist as documentation to fill out mechanically. Treat it as a set of conditions that the real product must satisfy.

Inspect the application. Test it. Fix it. Verify the fixes. Build the real release artifact. Retest the final state. Evaluate the economics. Document what remains uncertain. Refuse to pass requirements that lack evidence.

Every applicable mandatory item must be verified before Talby 1.0 can be declared complete.

**The release is earned through demonstrated quality, not declared through confidence.**

Begin with the real repository, proceed through every checkpoint, implement the necessary corrections, and continue until the product is genuinely ready or the remaining blockers are precisely documented.