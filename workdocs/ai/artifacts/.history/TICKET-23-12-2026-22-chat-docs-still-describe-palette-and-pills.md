---
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# TICKET: chat docs still describe the palette and pill radius

Found while moving the chat to theme tokens (commit `19cd76c6`); not fixed there.

- `plugins/chat/src/ui/components/message/README.md` (around line 46): says the attachment and action
  chips use the `warning` palette scale. The theme uses `--dcf-harness-color-warning`.
- `plugins/chat/src/ui/components/at-file-picker/theme.ts` (JSDoc summary): says colours come from
  `gray-*`, `white`, `primary-*` and `error-*`. The class map uses harness tokens.
- `DESIGN.md`, "Badges and pills": says pills are `rounded-full`. In the chat, holders of text now
  take `rounded-lg` (see "Shapes").

Expected: the three texts describe the current tokens.
