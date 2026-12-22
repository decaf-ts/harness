# REPORT - TICKET-22-12-2026-02-harness-modal-resize-has-no-keyboard-way

**Base commit:** a77a84863119c5dfb42a40acab1dec0d4ee3666d

**Artifact:** `workdocs/ai/artifacts/TICKET-22-12-2026-02-harness-modal-resize-has-no-keyboard-way.md`

## Playbook: feature

Ticket route. New behaviour in one component, no spec. The coordinator gave the planner and the
implementer steps to the same run, so there is no `IMPLEMENTER-PROMPT.md`.

## Throughput

- **Blocking first steps:** the i18n key, a shared file, committed on its own while it is clean.
- **Independent workstreams:** none, one component.
- **Shared mutable state:** `en.json`, `pt.json` and `PARITY.md`, edited only when clean.
- **Smallest safe decomposition:** one implementer.

## Decision

- **Data shape:** a key press is the same operation as a drag, a pixel delta given to `resizeModal`,
  and writes the same `draggedSize`. A pure `resizeKeyDelta` maps the key to the delta.
- **Role:** the handle becomes a focusable `role="separator"` with its value, as the corner handle of
  the app shell already is (`src/frontend/src/app/components/shell/resize-handle/`). That component
  is not reused: it lives in the app, which `src/ui` must not import.
- **Steps:** 16 px, as in that analog, and 64 px with Shift.
- One obvious shape, so no proposals subagent.
- No new public input: the name is a translation key, `harness.modal.resize`.

## Files to change

- src/ui/harness/modal/harness-modal/ (component, template, theme, `modal-resize`, specs, README)
- src/ui/harness/README.md
- src/frontend/src/assets/i18n/en.json, pt.json
- PARITY.md

## Live scenario

Keyboard only, on the probe page (`evidence/probe`): open the modal, Tab to the resize handle, see
its focus ring, change the size with the arrows and with Shift+arrow, reach both limits, Tab on to the
first control. With fullscreen on, no Tab stop is the handle. Pass: every step holds, and Escape closes.

## Complexity

- Score: 3
- Justification: one component, one i18n key, no data and no contract change.

## Regression test

required: keyboard resize cases in `harness-modal.component.spec.ts` and `modal-resize.spec.ts`,
written first; the existing modal specs guard the drag.

## Baseline gates

Modal specs at the base: 57 passed. `tsc` app and spec, `eslint`: pass (harness-modal round 2).

## Implementation

| Commit | Content |
| --- | --- |
| `209f2ae` | `harness.modal.resize` in `en.json` ("Resize dialog") and `pt.json` ("Redimensionar janela") |
| `155d9ed` | Keyboard resize, specs, component README, `src/ui/harness/README.md`, `PARITY.md` |

The handle is a focusable `role="separator"` and the last Tab stop of the dialog. Arrows change one axis
by 16 px, Shift+arrow by 64 px. Keys and drag share `resizeModal`, `measure()` and `draggedSize`, so the
limits, the reset on close and the fullscreen behaviour are the same. The handle announces the width as
its value and "width × height" as its text. Keys with Alt, Ctrl or Meta are left to the browser, and a drag
in progress wins over the keyboard. No public input was added.

### Proofs

| Proof | Result |
| --- | --- |
| New specs before the code (`evidence/before-specs.log`) | 12 failed, 59 passed |
| Modal specs after, official runner (`evidence/after-specs.log`) | 72 passed; also 72 with the `'../../ui/...'` path form |
| `harness-new-workspace-dialog` specs | 18 passed |
| `tsc` app, `tsc` spec, `eslint`, both structure scripts of harness-modal | pass |
| harness-modal reviewer's drag scripts on the new build (`evidence/after-drag-*.log`) | same values as in its fix round 1 |

For a while the official runner did not compile, because another task was widening the shared spec
program. The modal specs passed then with a config limited to them, and later with the official runner.

### Live scenario

Chromium, keyboard only (`evidence/keyboard.js`, `evidence/after-keyboard.log`). Every step holds.

| Step | Before | After |
| --- | --- | --- |
| Tab stops | no handle | handle after the footer, then back to the header |
| Name and value | - | "Resize dialog", 512, from 320 to 1248, "512 × 236" |
| Focus ring | - | 2 px solid, visible on the screenshots |
| Right, Left, Down, Up from 512x236.44 | - | 528, 512 wide; 252.44, 236.44 high |
| Shift+Right, Shift+Down | - | 576 wide, 300.44 high |
| Limits | - | 1248x768 and 320x200 |
| Fullscreen | - | no Tab stop is the handle |
| Escape | closes, focus on the opener | same |

Screenshots: `evidence/{before,after}-{wide,390}-{light,dark}.png`. In the "after" ones the handle has
focus and the dialog is one Shift+Down taller.

### Decisions and deviations

- `DECISION FLAGGED FOR REVIEW: role="separator" with the width as value vs a button` - a button promises
  that Enter does something, and the shell's corner handle already uses the separator. A separator
  has one value, so the height is only in the text.
- `DECISION FLAGGED FOR REVIEW: steps of 16 and 64 px vs other values` - 16 is the step of the shell handle.
- `DECISION FLAGGED FOR REVIEW: tests and code in one commit vs the failing tests first in their own` - the
  shared spec program would not have compiled for the other tasks in between; the failing run is saved.
- On a dialog shorter than 200 px the first key press also raises its height to the minimum, as the
  drag does.
- The handle keeps the native `title` tooltip, like the other icon buttons of the modal.
- The announced maximum is measured when the handle gets focus or a key, not while the window resizes.

### Frontend report

- **Reference Map:** target `src/ui/harness/modal/harness-modal/`; analog
  `src/frontend/src/app/components/shell/resize-handle/` (template and `handleKeydown`); kit
  `ngx-decaf-icon`, `DcfTranslatePipe`; token `--dcf-harness-fg` for the ring.
- **Verified:** keyboard operation, name, visible focus in both palettes and widths, 24x24 target.
- **Not checked:** screen reader output, Firefox, Safari.

**Documented symbols:** `resizeKeyDelta`, `measure`, `handleResizeKeydown`, `handleResizeStart`, `bounds`,
`currentSize`, `announcedSize`, `minWidth`, `resizable`, `draggedSize`, `IModalBounds`, `resizeStep`,
`resizeLargeStep`, `resizeHandle`, `minSize`.

## Tokens

- planner and implementer (one run): not available
