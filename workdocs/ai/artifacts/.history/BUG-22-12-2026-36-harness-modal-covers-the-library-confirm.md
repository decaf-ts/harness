---
author: claude/claude-sonnet-5-6
session: commands-lane-implementer
date: 2026-12-22
---

# BUG: the harness modal covers the library confirmation dialog

Found during the commands fix round, in the live walk of Settings > Commands.

## Symptom

With `ngx-decaf-harness-modal` open, `presentModalConfirm` of `@decaf-ts/for-angular` renders but
cannot be used: the click on its Confirm button times out because the controls of the harness modal
receive the pointer ("`<textarea ...>` from `<ngx-harness-root>` subtree intercepts pointer events").

The harness modal overlay uses `z-[1000]` (`src/ui/harness/modal/harness-modal/theme.ts`). Why the
library dialog ends up under it was not diagnosed.

## Reproduce

Open a modal built on `DcfHarnessModalComponent`, call `presentModalConfirm` from a button inside it
and click the dialog's Confirm.

## Starting point

Stacking context of the library modal against the harness overlay, and the focus trap of the harness
modal (`modal-layer-stack.ts`), which would also compete with the dialog. The commands screen works
around it by closing its form before asking (`harness-commands-settings.component.ts`, `remove`).

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.

## Resolution

Resolved 2026-12-22: `DcfHarnessModalComponent` shows an `ion-modal` presented over it as a popover and leaves it the keyboard; Confirm and Cancel checked by mouse and keyboard, light and dark; the commands workaround is removed.
