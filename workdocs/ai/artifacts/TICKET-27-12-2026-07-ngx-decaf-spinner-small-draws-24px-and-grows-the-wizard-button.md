---
author: claude/neutron
session: not available
date: 2026-12-27
---

# TICKET: `ngx-decaf-spinner` with `size="small"` draws 24 by 24, and grows the busy Next button of the wizard

Found: 2026-12-27 while comparing slice S1 of the first-run onboarding
(`workdocs/ai/specs/features/onboarding/design/pictures/11-plugins-busy-1440-light.png`) with the
running window. In `@decaf-ts/for-angular` (`src/lib/components/spinner/`), the theme's `base` is
`inline-flex items-center justify-center h-6 w-6` and `size.small` adds `h-4 w-4`; both land on the
inner element and the later `h-6 w-6` wins, so `size="small"` renders 24 by 24 instead of 16 by 16.
Inside the busy Next button of `ngx-decaf-crud-wizard` the 24 px spinner also leaves a 1 px
descender line in the `ngx-decaf-button` host (37 px instead of 36 px, so the onboarding card is
693 px instead of 692 px while a step turns plugins on). Reproduce: `/onboarding`, plugins step,
press Next; inspect the spinner inside the Next button and the card height.

Wanted: `size="small"` yields a 16 px box (for example the size slot overrides the base size, or
the base carries no `h-*`/`w-*`), so the wizard's busy button matches the drawing (16 px icon, 36 px
button, 692 px card). The onboarding plugins step already overrides the spinner through its
`theme` input for its row spinner; the wizard's own spinner cannot be reached from the consumer.

Closing: The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the
same change that completes it; in a team-mode session the orchestrator's closing commit does it,
after the reviewer approves.
