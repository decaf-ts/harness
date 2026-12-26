---
author: claude-code/claude-opus-5-6
session: 0f5dad79-ff2a-4038-a8a5-fb1c33add3bf
date: 2026-12-24
---

# BUG: typing a decimal or a negative number in a settings field saves another number

- Status: open. Severity: medium. Found by the review of `3222cc48`; the same on its parent commit.

## Symptom

In Chromium, in a number field of the settings, typing `1.5` saves 51, `-5` saves 5 and `1e3` saves 3. The partial text is wiped while
typing. A whole value set at once (paste, test) is right.

## Cause

Not isolated. The suspect is the number input of the library, which is read-only from here: check first whether it can be fixed in
the harness settings form.

## Test

Real keyboard input, key by key: `1.5`, `-5`, `1e3`, and a field that only takes whole numbers.

**The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it.**

## Cause found, 2026-12-25

It is in the number field of the library (`workdocs/ai/reports/INVESTIGATION-BUG-25-12-2026-16.md`). Owner: the bug is opened in the for-angular repository, `BUG-25-12-2026-01-number-field-rewrites-the-text-while-typ.md`. Here it waits for the fixed library.
