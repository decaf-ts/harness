# BUG-22-12-2026-14 — fix round 1

Both refusing findings from `workdocs/ai/tasks/REVIEW-UI-QUEUE.md` (BUG-14) addressed.

## Finding 1 — palette stole focus from a command's own target

Commit `9c76dfd1` adds the failing spec
`harness-command-palette.component.spec.ts > keeps the focus a chosen command moved to its own
target` (opener focused, palette open, `commandSelected` handler focuses an input; at the parent
commit it failed with `expected <button></button> to be <input></input>`).

Commit `00053629` updates the close branch of the open-effect in
`src/ui/harness/command-palette/harness-command-palette.component.ts`: it restores `lastTrigger`
only when the active element is still inside the palette host, the trigger itself, or `BODY`;
when the command moved focus to an external element (page, dialog, field), that focus stays.
`close()` JSDoc and the palette README contract updated. Existing Escape/no-move tests still pass.

## Finding 2 — Escape from the message menu leaked to document handlers

Commit `9c76dfd1` adds two failing specs in `chat-message-actions.component.spec.ts`:
`consumes Escape so document handlers do not see it` (document keydown listener; failed with
`event.defaultPrevented` false) and `keeps an enclosing modal open when Escape closes the menu`
(mounts the component inside the real `DcfHarnessModalComponent`; failed with `expected 1 to be +0`
on `closeEvent`).

Commit `00053629` replaces `(keydown.escape)="closeMenu()"` with
`(keydown.escape)="handleMenuEscape($event)"` on the overflow wrapper and adds
`handleMenuEscape(event: Event)` in `chat-message-actions.component.ts`, which calls
`preventDefault()`, `stopPropagation()` and `closeMenu()`. README contract updated.

## Proofs

Red at `9c76dfd1` (`npm run test:frontend --` for both specs):

```
× keeps the focus a chosen command moved to its own target
  → expected <button></button> to be <input></input> // Object.is equality
× consumes Escape so document handlers do not see it
  → expected false to be true // Object.is equality
× keeps an enclosing modal open when Escape closes the menu
  → expected 1 to be +0 // Object.is equality
      Tests  51 passed | 3 failed (54)
```

Green at `00053629`:

```
 Test Files  2 passed (2)
      Tests  54 passed (54)
```

Live proof on a scratch copy under `/tmp/claude-1000/s/495706334736/scratchpad` (own ports
4651/4652, own `HARNESS__HOME`, `HARNESS__LLM__PROVIDER=mock`, `node_modules` symlinked; copy and
servers removed after the run), real Chrome, palette and message actions mounted through a probe
hook with the real open `DcfHarnessModalComponent`:

```
{
  "select":  { "activeId": "panel-field", "activeTag": "INPUT", "open": false },
  "escape":  { "activeId": "opener", "activeTag": "BUTTON", "open": false },
  "menu":    { "menuOpen": false, "menuRendered": false, "activeIsTrigger": true,
               "modalClosed": 0, "modalDialogPresent": true, "docSaw": [] },
  "errors": []
}
```

- `select`: selecting a command whose handler focuses `#panel-field` leaves focus on the input.
- `escape`: re-opening and pressing Escape with nothing else moving focus restores `#opener`.
- `menu`: Escape on the open menu closes it, returns focus to the trigger, the open modal stays
  open (`closeEvent` not emitted), and the document keydown listener sees no event at all.

ESLint on the changed files: `ESLint: No issues found`.

## Decisions flagged

- Focus restore keeps the previous behaviour when the active element is the trigger, inside the
  palette host or `BODY`, and skips only for an external `HTMLElement` that is not `BODY`; this
  is the smallest reversible check that satisfies the finding.
- `handleMenuEscape` takes `Event` rather than `KeyboardEvent` because Angular's strict template
  types the keydown binding's `$event` as `Event`; it still only runs on the Escape key binding.

## Files changed

- `src/ui/harness/command-palette/harness-command-palette.component.ts`
- `src/ui/harness/command-palette/harness-command-palette.component.spec.ts`
- `src/ui/harness/command-palette/README.md`
- `src/ui/agent/components/chat-message-actions/chat-message-actions.component.ts`
- `src/ui/agent/components/chat-message-actions/chat-message-actions.component.html`
- `src/ui/agent/components/chat-message-actions/chat-message-actions.component.spec.ts`
- `src/ui/agent/components/chat-message-actions/README.md`

Documented symbols updated: `HarnessCommandPaletteComponent.close()` JSDoc, palette README,
`DcfChatMessageActionsComponent.handleMenuEscape()` JSDoc, message-actions README.
Tokens: not available.

STATUS: DONE
