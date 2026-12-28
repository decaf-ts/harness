---
author: claude/neutron
session: not available
date: 2026-12-27
---

# TICKET: onboarding window — Enter in a field does not press Next

Found: 2026-12-27 while verifying slice S3 of the first-run onboarding spec
(`workdocs/ai/specs/features/onboarding/`), keyboard path of `design/SPEC.md` section 8
("Enter in a field presses Next, but not in a list that is open"), on the demo server at
`/onboarding`, step 3 ("Seu primeiro workspace"). Filling the folder with an existing path and
pressing Enter inside the field sends no request and moves nothing: the page stays.

Wanted: the onboarding window (`plugins/core/src/ui/components/onboarding/`) handles Enter on the
content of a step (for example on the step host) and runs the same gate as Next — kept off when an
open list (a select or a menu listbox) is focused, and while the step is busy. The wizard of the
library wraps the pages in a `<form novalidate>` with no submit handler, so nothing happens today.

Closing: The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the
same change that completes it; in a team-mode session the orchestrator's closing commit does it,
after the reviewer approves.
