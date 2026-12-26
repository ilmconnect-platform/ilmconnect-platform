# IlmConnect Everyday Essentials — Product and UX Contract

Status: proposal for staged implementation. This document does not change the live application, navigation, permissions, or deployment.

## Product goal

Make IlmConnect useful beyond lectures without turning the home screen into a crowded collection of buttons. People have different needs, so the platform should offer a small set of optional, discoverable tools rather than assume every user needs every feature.

## Everyday essentials

1. **Learn and understand** — multilingual dictionary, translation and plain-language explanations; keep education content central.
2. **Find verified opportunities** — Pakistan government jobs and scholarships only where applicable; show issuing authority, original official source, eligibility, dates and open/closed status. Quarantine uncertain listings for review.
3. **Plan daily tasks** — optional reminders and a simple calendar for study, application deadlines and personal tasks. Notifications are opt-in and adjustable.
4. **Understand public services** — explain government-service processes in simple Urdu, Sindhi and English, with links to official sources and a visible “last checked” date. Never submit applications or represent a user without explicit confirmation.
5. **Organize learning documents** — private notes and document checklists with clear ownership, access controls and deletion/export options. Do not expose private files through public feeds.
6. **Accessible communication** — readable typography, keyboard/screen-reader labels, captions/transcripts where available, low-bandwidth mode and language choice.

## UX rules that protect the existing design

- Keep the current visual identity, bottom navigation and primary learning journey stable.
- Add any new area as one optional “Everyday Tools” entry, not a row of new home-screen buttons.
- Use progressive disclosure: show a short list first; open detailed tools only when selected.
- Each tool must be independently loadable and removable behind a feature flag.
- Lazy-load nonessential modules; avoid loading large libraries or remote data on the home screen.
- Reuse existing spacing, typography, button styles and responsive breakpoints. Do not introduce a second design system.
- Every interactive control needs a clear label, keyboard/touch support, loading state, empty state and recoverable error state.
- Preserve the existing layout when a tool is unavailable or offline; show a small neutral fallback rather than a broken blank panel.
- New navigation or layout changes require screenshot checks at narrow mobile, tablet and desktop widths before release.

## Automation and human oversight

- Scheduled cloud jobs may refresh official-source metadata, check expiry dates and prepare reminders without relying on the Founder’s phone being online.
- AI-generated explanations must identify uncertainty and link to sources; unverified information must not be published as fact.
- Reminders are opt-in. Users control notification categories and frequency.
- AI workers may prepare drafts and routine reports but cannot change safeguards, access private user content without authorization, approve their own outputs, move money, or deploy changes.
- Sensitive or irreversible actions remain behind explicit authorized human approval.
- If source verification, permission checks or durable audit logging fail, the affected operation stops safely.

## Privacy and safeguarding

- Collect only data required for a selected feature; do not require profile completion to use general tools.
- Keep private notes, personal reminders and uploaded documents private by default.
- Do not infer sensitive personal attributes from usage or personalize opportunities using protected characteristics.
- Public-service information is guidance, not a substitute for official decisions or professional advice.
- Health-related content, if ever added, must remain general educational information and direct users to qualified help for personal medical decisions.
- Provide age-appropriate defaults and do not expose minors to age-restricted services or content.

## Delivery gates

1. Audit current routes and components before implementation; identify reusable UI and avoid duplicating controls.
2. Build the tool registry and feature flags without changing the existing home screen.
3. Add one low-risk module at a time, with unit tests and accessibility checks.
4. Run responsive screenshot comparison and regression tests for existing navigation, forms and buttons.
5. Test on real Android and iPhone devices before enabling broadly.
6. Keep all changes on a feature branch until explicitly approved; no production migration, deployment or public launch without approval.

## Acceptance criteria

- Existing learning routes, styling and primary buttons remain functional.
- Disabled or failed modules do not break the home screen.
- A user can ignore all optional tools and continue using core education features.
- Language, reminder and accessibility settings are user-controlled.
- Private data remains private under role and row-level access checks.
- CI covers module behavior and existing navigation regressions before release.
