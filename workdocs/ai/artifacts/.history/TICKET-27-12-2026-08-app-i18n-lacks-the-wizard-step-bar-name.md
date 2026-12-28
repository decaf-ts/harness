---
author: claude/neutron
session: not available
date: 2026-12-27
---

# TICKET: the application i18n lacks `component.crud_wizard.steps`, the accessible name of the wizard bar

Found: 2026-12-27 while wiring the first-run onboarding window
(`plugins/core/src/ui/components/onboarding/`) to `ngx-decaf-crud-wizard`. The library template names
the bar with the fixed key `component.crud_wizard.steps` (`[attr.aria-label]="'component.crud_wizard.steps' | translate"`),
but `src/frontend/src/assets/i18n/en.json` and `pt.json` have no `crud_wizard` group under `component`,
so the step bar is announced with the raw key. Reproduce: open `/onboarding` and read the `nav`
`aria-label` in the accessibility tree.

Wanted: `"component": { "crud_wizard": { "steps": "Steps" } }` in `en.json` and
`"Passos"` in `pt.json` (the drawing uses "Passos").

Closing: The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the
same change that completes it; in a team-mode session the orchestrator's closing commit does it,
after the reviewer approves.
