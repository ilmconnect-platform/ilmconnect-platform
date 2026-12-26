# IlmConnect Feature Preservation and Value Review

**Status: planning and governance document. No existing feature is removed, hidden, or changed by this document.**

## Product decision

Do not delete a feature merely because it is optional, used by a smaller group, or not part of the first release. Preserve the agreed product scope. Keep nonessential modules independently deployable and, where appropriate, behind feature flags so they do not slow or destabilize the core learning experience.

A feature is not automatically valuable just because it was requested. Review it against user need, safety, privacy, accessibility, reliability, operating cost, and overlap. A review may recommend improving, combining the presentation of, postponing, or making a feature optional; removal requires explicit Founder approval and a documented impact assessment.

## Preserve the agreed scope

| Area | Intended user value | Release treatment |
|---|---|---|
| Student learning feed, lectures and PDF notes | Access learning resources | Core |
| Teacher profiles, approval and governance | Trusted teaching and accountability | Core |
| Tests: MCQ and written answers; protected answer keys | Practice and assessment | Core |
| Multilingual dictionary and learning support | Understand difficult terms | Core |
| Government jobs and scholarships | Find verified opportunities | Core |
| Notifications and deadline reminders | Avoid missing relevant updates | Optional, user-controlled |
| Everyday tools, calendar and task reminders | Support daily organization | Optional, modular |
| Public-service explainers with official sources | Understand procedures | Optional, carefully verified |
| Private document organization | Keep personal learning records organized | Optional, private by default |
| Accessibility and low-bandwidth support | Make the platform usable by more people | Cross-cutting requirement |
| AI policy controls, audit and Founder review | Govern automated decisions | Security-critical |
| Camera, profile photo and video tools | Support teaching and profiles | Modular; test on real devices |
| Future AI helpers | Expand assistance responsibly | Staged, evidence-led |

## How to review a feature without cutting it

For every feature, record:
- User problem and intended beneficiaries.
- Whether it is core, optional, cross-cutting, or security-critical.
- Whether another feature already solves the same problem.
- Privacy, safeguarding, accessibility and abuse risks.
- Performance and storage impact, including low-end Android devices and weak networks.
- Cloud operating cost and support burden.
- Unit, integration, accessibility, responsive-layout and device tests.
- Owner, status, dependencies and a rollback/disable plan.

Possible review outcomes are: keep as-is; improve; combine duplicate entry points while preserving capability; keep optional; postpone implementation; or propose retirement. Postponement is not deletion. Retirement is prohibited without explicit Founder approval.

## UI and performance guardrails

- Keep the existing blue visual identity and primary learning journey.
- Do not add a button for every feature to the home screen.
- Group optional capabilities in a clearly named tools area; use progressive disclosure and lazy loading.
- A module failure must not break navigation, sign-in, lecture playback, tests, uploads or other unrelated modules.
- Use consistent existing components, spacing and responsive breakpoints.
- Check keyboard/screen-reader labels, touch targets, loading, empty, offline and error states.
- Measure bundle size, startup time, memory use and network requests before and after each module.
- Require screenshot/regression checks at mobile, tablet and desktop widths.

## Automation and Founder time

- Cloud jobs can perform scheduled checks, source refresh, expiry detection, routine reports and retryable background work without relying on the Founder’s phone.
- AI may prepare recommendations and low-risk drafts within approved policy; it cannot approve its own work, alter protected safeguards, deploy production changes, or make irreversible/high-impact decisions without authorized human approval.
- Founder review should be a concise queue: what changed, why, evidence/source, risk, proposed action, and approve/reject/defer controls.
- If the Founder is unavailable, safe routine work continues; sensitive actions wait. No approval is inferred from silence.

## Release gates

No feature is enabled broadly until its tests, security review, responsive checks, and rollback plan pass. New modules remain on the feature branch until explicitly approved. No production migration, deployment, public launch, or PR merge is authorized by this document.

## Universal access: serve different needs without forcing every feature on everyone

IlmConnect should be useful to people with different ages, languages, abilities, devices, education levels and connectivity. This is a design requirement, not a promise that every person needs every module.

- **Language:** provide clear Urdu and English foundations, then expand Sindhi and other supported languages with reviewed terminology. Let users choose their language; do not assume it from location.
- **Learning level:** explain concepts in plain language, offer appropriate class/board context, and make advanced detail optional.
- **Accessibility:** support readable contrast, scalable text, keyboard navigation, screen-reader labels, captions/transcripts where feasible, and alternatives to video-only learning.
- **Connectivity and devices:** keep essential learning paths lightweight, make loading and retry states clear, avoid unnecessary background downloads, and test on lower-memory phones and slower networks.
- **Privacy and control:** collect only data needed for a stated purpose; make reminders and notifications opt-in and controllable; keep private documents private by default; explain permissions before camera or file access.
- **Different needs:** let users ignore or hide optional tools without losing access to core learning. Do not infer sensitive personal characteristics to decide what they can see.

## Practical review sequence

1. Protect the core journey first: account access, approved learning content, lecture/PDF access, tests and protected answer keys.
2. Verify trust and safety foundations: teacher approval, complaint handling, role checks, privacy boundaries and durable audit history.
3. Verify opportunity information: government-only jobs, official scholarship sources, eligibility evidence, closing dates and quarantine for uncertain listings.
4. Add or improve optional everyday tools only behind modular boundaries, with user controls and independent failure handling.
5. Before release, record evidence for functional tests, security tests, accessibility, mobile/tablet/desktop layout, low-bandwidth behavior, performance and rollback readiness.

A feature's priority may change as evidence arrives, but its existence in the agreed scope does not authorize silent removal. Any proposed retirement must identify affected users, alternatives, migration/retention needs and a rollback path, then wait for explicit Founder approval.
