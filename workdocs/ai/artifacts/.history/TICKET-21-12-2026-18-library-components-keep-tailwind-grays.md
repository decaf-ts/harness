---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0864260c-1608-4b41-b269-54fccb051d19"
resolved_at: "2026-12-25"
resolution: "duplicate"
resolution_note: "moved to for-angular: TICKET-25-12-2026-09-library-grays-do-not-follow-the-colours.md"
---

# Library components on the workspace screen keep Tailwind grays

`@decaf-ts/for-angular` components (card, tab, button, label, text area, file input, searchbar text, menu) carry `gray-*` and `white` utilities in their own class maps, so the harness class maps cannot replace them. `global.scss` overrides only the split-pane surface and the right-panel search field background.

Deferred: a library theming hook, or a scoped remap of the Tailwind gray variables to the harness tokens (needs an owner decision, because gray steps mean both text and surface).
