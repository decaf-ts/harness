---
author: claude-code/claude-sonnet-5-6
session: 5371d145-c3da-440b-a723-f1d1771b0b40
date: 2026-12-24
---

# BUG: a chat markdown link ends at the first `)`

- Found during: writing the spec of the markdown (`workdocs/ai/specs/features/plugin-structure`, slice S10, criterion 50).
- Status: open, reproduced by calling the parser.

## Symptom

- `[w](https://a.test/x_(y))` gives a link to `https://a.test/x_(y` followed by the text `)`: the address is wrong.
- `[click](javascript:alert(1))` gives the text `click` followed by a stray `)`. No link is drawn, so it is not a
  safety problem.

Reproduce: `parseChatMarkdown` of either string.

## Cause

`plugins/chat/src/shared/markdown.ts`, `tokenizeChatMarkdownInline`: the target ends at
`text.indexOf(")", open + 1)`, with no count of the parentheses inside it.

## Suggested fix

Count nested parentheses up to the matching `)`, keep `isSafeMarkdownHref` on the whole target, and add both cases to
the parser's tests.

**The agent that resolves this MUST move this file to `<bugs-history-dir>` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.**
