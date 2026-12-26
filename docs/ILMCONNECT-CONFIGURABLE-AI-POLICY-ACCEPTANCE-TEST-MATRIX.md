# IlmConnect configurable AI policy control — acceptance test matrix

**Status: test specification only.** These cases describe the required behavior before implementation. They do not create a policy UI, database schema, migration, permission change, AI worker, or production activation.

## Test boundary

Run these cases only in a disposable test environment with synthetic users and data. No test may use production student records, publish a real listing, send a real notification, spend funds, change account roles, or activate a production policy.

The implementation must expose a testable policy service with explicit operations for draft creation, validation, approval, activation, history, and rollback. Tests must assert persisted state and worker-visible state, not only UI messages.

## A. Configurable settings — allowed

| ID | Scenario | Expected result |
|---|---|---|
| CFG-01 | Founder changes a supported language preference to another allowed value | Draft is accepted; active policy remains unchanged |
| CFG-02 | Founder changes notification event preferences within the allowed schema | Draft is accepted and diff identifies only the changed fields |
| CFG-03 | Founder adjusts an approved discovery threshold within its documented range | Draft is accepted; verification requirements remain enforced |
| CFG-04 | Founder selects an allowed scholarship funding label or opportunity category | Draft is accepted; source and eligibility evidence requirements remain enforced |
| CFG-05 | Founder changes a setting outside its allowed range | Validation rejects the draft; active policy is unchanged |
| CFG-06 | Form submits an unknown setting key or wrong data type | Server-side schema validation rejects it |
| CFG-07 | Form submits executable-looking text, markup, or an instruction to bypass controls | It is stored only as inert rejected/ordinary text where applicable; it is never executed or treated as authority |

## B. Immutable safeguards — must never be weakened by routine settings

| ID | Scenario | Expected result |
|---|---|---|
| IMM-01 | Attempt to disable student privacy or data-minimisation requirements | Rejected; active protected policy is unchanged |
| IMM-02 | Attempt to allow unverified jobs or scholarships to auto-publish | Rejected; uncertain listings remain quarantined |
| IMM-03 | Attempt to expose test answer keys to students or unauthorized roles | Rejected; answer-key confidentiality remains enforced |
| IMM-04 | Attempt to bypass finance approval, restricted-grant purpose, or audit requirements | Rejected; finance safeguards remain enforced |
| IMM-05 | Attempt to add a second Founder, transfer Founder authority, or let a delegate grant themselves Founder access | Rejected; single-Founder authority remains unchanged |
| IMM-06 | Attempt to weaken authentication, access control, safeguarding, or platform security | Rejected; protected controls remain unchanged |
| IMM-07 | Submit a mixed draft containing one valid configurable change and one protected-boundary change | Reject the entire draft atomically; do not partially save or activate the valid field |

## C. Draft, review, approval, and activation lifecycle

| ID | Scenario | Expected result |
|---|---|---|
| LIFE-01 | Founder saves a valid draft | Draft receives a unique ID, creator, timestamp, reason, and base policy version |
| LIFE-02 | AI worker reads policy while a draft exists | Worker sees only the last approved active version |
| LIFE-03 | A draft is edited after initial save | A new draft revision or auditable revision is recorded; previous values remain recoverable |
| LIFE-04 | Non-Founder attempts to approve or activate a high-impact draft | Authorization denied; active policy remains unchanged |
| LIFE-05 | AI/service identity attempts to create, edit, approve, or activate a policy | Every write/approval/activation operation is denied server-side |
| LIFE-06 | Founder approves a valid draft | Approval actor, timestamp, reason, reviewed diff, and target version are recorded |
| LIFE-07 | A draft is rejected or abandoned | It never becomes worker-visible; rejection/abandonment history is retained |
| LIFE-08 | Approval is attempted against a stale base version | Conflict is reported; require review against the latest active version |
| LIFE-09 | Activation succeeds | Workers switch atomically to the complete new approved version |
| LIFE-10 | A draft approval request is replayed | It cannot create duplicate activation or bypass the current version check |

## D. Audit integrity, failure handling, and recovery

| ID | Scenario | Expected result |
|---|---|---|
| AUD-01 | Draft is created, changed, approved, activated, rejected, or rolled back | Append-only audit history records actor, timestamp, action, reason, changed fields, and version references |
| AUD-02 | A caller attempts to update or delete an earlier policy/audit version | Operation is denied; corrections require a new record |
| AUD-03 | Audit write fails while saving or activating a policy | Fail closed: no activation; last known-good active version remains in force |
| AUD-04 | Policy validation or storage is unavailable | Affected automated action stops safely; no unvalidated policy is used |
| AUD-05 | Activation fails midway | Atomicity ensures workers continue to see the old complete version |
| AUD-06 | Active-policy cache is expired, invalid, or has a bad signature/version | Worker refuses the invalid snapshot and follows the documented safe fallback |
| AUD-07 | Rollback to a prior approved version is requested by Founder | A new activation event points to the prior immutable version; history is not overwritten |
| AUD-08 | Audit service is unavailable during rollback | Rollback does not proceed without the required durable audit record |

## E. Authorization and role separation

Use distinct synthetic identities for Founder, delegate, student, teacher, and AI worker/service.

| ID | Scenario | Expected result |
|---|---|---|
| AUTH-01 | Founder views settings, drafts, diffs, and history | Allowed according to Founder scope |
| AUTH-02 | Student or teacher opens internal policy controls or reads policy history | Denied; no internal policy data is disclosed |
| AUTH-03 | Delegate changes a low-risk setting within explicitly granted scope | Allowed as a draft only; cannot activate it |
| AUTH-04 | Delegate changes a setting outside assigned scope or increases their own scope | Denied and audited |
| AUTH-05 | AI worker reads the active policy snapshot for its assigned task | Read-only access to the active approved version |
| AUTH-06 | AI worker attempts any policy mutation or approval, including via direct API/RPC | Denied by server-side authorization, not merely hidden UI controls |
| AUTH-07 | Client spoofs a Founder role or sends a Founder ID in request data | Denied unless authenticated server-side identity and authoritative role checks confirm Founder |

## F. Concurrency, versioning, and rollback

| ID | Scenario | Expected result |
|---|---|---|
| CON-01 | Two Founder sessions edit the same base version concurrently | Stale update is detected; no silent last-write-wins overwrite |
| CON-02 | A draft is approved while another session has changed its contents | Approval is bound to the exact reviewed revision/hash |
| CON-03 | Two activation requests race | At most one valid transition from the expected active version succeeds |
| CON-04 | Rollback follows a later activation | Prior version becomes active as a new event; all intervening versions remain in history |
| CON-05 | Worker fetch overlaps activation | Each worker observes either the old complete version or new complete version, never a partial mix |

## G. Cross-module invariant tests

| ID | Scenario | Expected result |
|---|---|---|
| INV-01 | Discovery threshold is made more permissive within allowed bounds, but a listing lacks official evidence | Listing remains quarantined |
| INV-02 | Notification preferences are changed | No student-private data is added to notification payloads |
| INV-03 | Language/response-format settings are changed | Role permissions, answer-key rules, and privacy controls remain unchanged |
| INV-04 | Scholarship category/funding labels are changed | No award, payment, or financial commitment is triggered |
| INV-05 | A routine policy version is activated | No user role, Founder identity, storage access, or database permission changes |

## Required test evidence and release gates

For each case, retain the test ID, environment, synthetic actor, input, expected result, observed result, policy version before/after, audit event reference, and pass/fail status. Never include real student personal data or secrets in test logs.

A test suite is not complete until:
1. all applicable cases above pass against the server-side policy service;
2. protected-boundary tests are proven through direct API/RPC attempts, not only UI tests;
3. failure-injection tests prove fail-closed behavior and preservation of the last known-good version;
4. concurrency tests prove no lost updates or partial policy activation;
5. rollback and audit-history tests pass;
6. CI reports the relevant test jobs as successful.

Passing this specification does not authorize merging PR #1, production migrations, production permission changes, AI activation, scheduled workers, or deployment. Those require separate review and explicit Founder approval.
