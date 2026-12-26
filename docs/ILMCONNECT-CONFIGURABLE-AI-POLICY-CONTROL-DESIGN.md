# IlmConnect configurable AI policy control — design

**Status: design proposal only. Not an implemented settings screen, database migration, live permission change, or AI activation.**

## 1. Goal

Provide the single Founder with a safe control panel to change approved AI operating rules through structured forms, without editing source code for every routine policy adjustment. The control panel must make the current rules understandable and show exactly what a proposed change will affect.

This is a policy-management layer, not permission for an AI agent to rewrite its own safety rules or platform governance.

## 2. What may be configurable

Use validated, versioned settings for routine operational choices, for example:

- Government-job discovery: approved official-source categories, evidence required, review thresholds, expiry handling, and alert preferences.
- Scholarship discovery: eligible opportunity types, required official evidence, funding labels, eligibility fields, and review thresholds.
- Content review: language preferences, topic categories, moderation queues, and escalation thresholds.
- Notifications: enabled event types, quiet periods, and delivery preferences.
- Educational assistance: supported languages, subject/class coverage, and response-format preferences.

Every setting must have a defined type, allowed values/range, default, owner, scope, and effective date. Free-text instructions must not be treated as executable code or as authority to bypass validation.

## 3. Non-editable safety and governance boundaries

Ordinary settings forms must not be able to disable or weaken:

- student privacy, data minimisation, access controls, and the prohibition on selling student data or sensitive-profile ad targeting;
- official-source verification and the rule that uncertain job/scholarship listings remain in review rather than being auto-published;
- answer-key confidentiality and role separation;
- restricted-grant purpose limits, finance approval gates, and audit integrity;
- the single-Founder rule and the prohibition on delegates or AI changing Founder identity/authority;
- legal, safeguarding, security, and platform-level access controls.

If a future change genuinely requires revisiting a protected boundary, it must use a separate documented governance and security review—not a routine AI settings form—and must not be self-approved by the AI.

## 4. Change lifecycle

1. Founder opens a settings form and sees the current active policy version.
2. Founder edits typed fields; the interface validates ranges, dependencies, and required evidence.
3. System displays a before/after diff, affected modules, risks, and a preview using sample data.
4. The change is saved as a draft and has no operational effect.
5. Founder explicitly reviews and approves the draft. High-impact changes may require an independent reviewer where law or governance requires it.
6. Approved policy becomes a new immutable version with actor, timestamp, reason, scope, and approval record.
7. AI workers read only the active approved version. They must not edit or approve policy.
8. Founder can roll back by activating a prior version; history is retained and never overwritten.

No setting change should silently publish a job, award a scholarship, expose student data, spend money, or change a user's role.

## 5. Roles and permissions

- Founder: view all policy settings, draft, approve, activate, and roll back within protected boundaries.
- Delegate: may edit only explicitly assigned low-risk settings if the Founder grants that scope; cannot approve high-impact changes, expand their own scope, alter protected boundaries, or change Founder authority.
- Student/teacher: no access to internal AI policy controls.
- AI worker/service identity: read-only access to the active policy version for its assigned task; no policy write or approval permission.

## 6. Reliability and audit requirements

- Store policy versions as append-only records; corrections create a new version.
- Record actor, timestamp, reason, changed fields, previous/new values, approval, and activation result.
- Validate policy schema server-side; never trust browser-only validation.
- Reject unknown keys, invalid types, unsafe ranges, and conflicting settings.
- Use atomic activation so workers see either the old complete version or the new complete version, never a partial update.
- If policy storage, validation, or audit recording fails, retain the last known-good active policy and stop the affected automated action safely.
- Cache only a signed/versioned active snapshot with a clear expiry and safe fallback.
- Keep secrets and service credentials outside client-visible settings.

## 7. Disposable acceptance tests

Before any live implementation, test in an isolated environment:

- invalid values, unknown keys, and conflicting settings are rejected;
- draft changes do not affect workers;
- only Founder approval activates a protected/high-impact policy version;
- delegates cannot approve beyond their granted scope or escalate themselves;
- AI worker identities cannot create, edit, approve, or activate policies;
- protected privacy, verification, answer-key, finance, and Founder invariants cannot be disabled through forms;
- failed audit or activation leaves the previous policy active;
- concurrent edits do not overwrite each other;
- rollback activates a complete prior version and preserves the full history;
- uncertain listings remain quarantined even if a configurable discovery threshold is changed.

## 8. Staged implementation

1. Document and review the policy schema and protected boundaries.
2. Build a read-only Founder settings view with current version and audit history.
3. Add draft forms, validation, diff, and sample-data preview.
4. Add explicit approval, atomic activation, and rollback.
5. Connect one low-risk module at a time, starting in test mode.
6. Complete security, privacy, abuse, recovery, and concurrency tests before considering production activation.

## 9. Explicit non-goals

This document does not create a live settings screen or policy database, change Supabase, activate AI discovery/publishing, enable scheduled workers or Edge Functions, change permissions, merge PR #1, or deploy. Those steps require separate implementation, tests, and explicit Founder authorization.
