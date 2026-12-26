---
author: claude-code/claude-sonnet-5-6
session: 5371d145-c3da-440b-a723-f1d1771b0b40
date: 2026-12-24
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "0f5dad79-ff2a-4038-a8a5-fb1c33add3bf"
resolved_at: "2026-12-25"
resolution: "fixed"
---

# BUG: a chat markdown link ends at the first `)`

- Found during: writing the spec of the markdown (`workdocs/ai/specs/features/plugin-structure`, slice S10, criterion 50).
- Status: open, reproduced by calling the parser.

## Symptom

- `[w](https://a.test/x_(y))` gives a link to `https://a.test/x_(y` followed by the text `)`: the address is wrong.
- `[click](javascript:alert(1))` gives the text `click` followed by a stray `)`. No link is drawn, so it is not a
  safety problem.

Reproduce: `parseChatMarkdown` of either string.

- Added on 2026-12-24 (found while fixing the streaming, `63dbdd78`): in a finished answer, `in [0, 1) with **bold** and
  [docs](./d)` pairs the first `[` with the `]` of the link. The whole stretch becomes one link and `**bold**` shows raw.
  The label of a link must not start at an earlier unmatched `[`.

- Same family: a lone `_`, `*` or backtick pairs with a later one across a link (`_init [docs](./d) word _`), and the raw link shows.
- Streaming only, minor: three unclosed `[` in one paragraph (`[0, 1) word `code` and [0, 1) arr[0`) lose the formatting until
  the end; pass `loneBracket` into the recursion of `completeChatMarkdownInline`.

## Cause

`plugins/chat/src/shared/markdown.ts`, `tokenizeChatMarkdownInline`: the target ends at
`text.indexOf(")", open + 1)`, with no count of the parentheses inside it.

## Suggested fix

Count nested parentheses up to the matching `)`, keep `isSafeMarkdownHref` on the whole target, and add both cases to
the parser's tests.

**The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
