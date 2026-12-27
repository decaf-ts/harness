---
author: claude/neutron
session: not available
date: 2026-12-27
---

# TICKET: `ngx-decaf-input` does not mark the native input as required

Found: 2026-12-27 while verifying slice S3 of the first-run onboarding spec
(`workdocs/ai/specs/features/onboarding/`), accessibility of `design/SPEC.md` section 8 ("required
fields have `aria-required` and the mark of the kit"). In `ngx-decaf-input` (`@decaf-ts/for-angular`,
`src/lib/components/form-elements/input-field/`), the `required` input only reaches
`ngx-decaf-label` (the asterisk); the native `<input>` gets neither `required` nor `aria-required`.
Reproduce: the onboarding workspace step (`plugins/workspaces/src/ui/components/onboarding/`), folder
field with `[required]="true"`, inspect the `<input>` — the placeholder/label carry the mark, the
input has no required state for assistive technology.

Wanted: `ngx-decaf-input` (and the shared form-field directive it extends) reflects `required` on the
native control, e.g. `[attr.aria-required]="required() ? 'true' : null"` (or the native `required`
attribute when no form validation depends on it). The onboarding window and every form with required
fields benefit.

Closing: The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the
same change that completes it; in a team-mode session the orchestrator's closing commit does it,
after the reviewer approves.
