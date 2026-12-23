---
author: claude-code/glm-5.3-flash
session: usage-and-claude-cli-closing
date: 2026-12-23
priority: normal
---

# The usage `places.spec.ts` expectations predate the CLIs tab of the providers settings

Found on 2026-12-23 running `check_proofs.py` for the `usage-accounts` spec after the closing pass:
`Run ui` exits 1 and three proofs fail in `plugins/usage/src/ui/places.spec.ts`. The product is
right; the expectations are stale. Track J (spec `claude-cli-provider`) added the CLIs tab to the
providers settings after track D froze these proofs, and nobody re-ran the usage UI proofs since.

## What was being done

Closing pass of the two specs; `Run ui` corrected in `checks.md` to the glob that finds the specs
(`../../../plugins/...`), then the full run.

## Symptom and evidence

- C42 "off has no tab and no page": with the usage plugin off, the test expects **no** tabs in the
  providers section; it now sees one — the CLIs tab, which another plugin owns and which must stay.
- C44 "the providers stay as they are in the first tab": expected
  `[["By key","true"], ["Other","…"]]`, received `[["By key","true"], ["CLIs","false"], …]`.
- C45 "the tab comes from the slot": expected `['By key', 'Other']`, received
  `['By key', 'CLIs', 'Other']` (`places.spec.ts` about line 221).

Each failure is the CLIs tab appearing where the test assumed only usage's tab could be.

## Suggested fix

Update the three expectations to the current, correct tab list: C42 asserts that no usage tab
remains (filter by label or by the usage slot id) instead of an empty list; C44 and C45 expect
`['By key', 'CLIs', 'Other']` — or, better, assert the presence of the two tabs each check is about
without pinning the whole list, so the next tab any plugin adds does not reopen this. Needs the
owner's word, since the checks freeze the proofs.

## Blocked by its absence

`check_proofs.py usage-accounts` cannot go fully green: the run exits 1 and proofs.md keeps three
fail rows, so the spec's closing gate stays red for a stale reason, not a product one.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
