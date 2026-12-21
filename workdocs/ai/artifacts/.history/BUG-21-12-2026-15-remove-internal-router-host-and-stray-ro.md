---
author: claude-code/DeepSeek-V4.1-Flash-2[1m]
session: d2b258fd-9a15-499a-965c-9fa8090a35d9
date: 2026-12-21
---

# BUG: internal router host and stray root screenshot in the public repository

## Found while

Planner classification run for the owner request on 2026-12-21, worktree branch
`task/f49ca29c` at base `9b9020824e161469fdb0394b0bed188a0f2abe9a`. The planner searched the
tracked tree for the internal provider router hostname and for stray root assets.

## Symptom and evidence

The internal provider router hostname (redacted here because the repository is public; derive
it at runtime from the base commit as shown in `evidence/REPRO.md`) is hard-coded in 13 places
across 7 tracked text files:

- `README.md:644`, `README.md:1749`, `README.md:1764`
- `workdocs/5-HowToUse.md:538`, `workdocs/5-HowToUse.md:1642`, `workdocs/5-HowToUse.md:1657`
- `workdocs/user-guide/user-guide.md:133`
- `plugins/providers/tests/unit/providers-service.test.ts:162`, `:168`
- `src/ui/harness/providers/harness-provider-manager/harness-provider-manager.component.spec.ts:419`, `:475`
- `tests/e2e/saa-4622-first-open-flow.e2e.ts:599`
- `tests/integration/core/providers/provider-credential-onboarding.test.ts:21`

A stray screenshot, `settings-imenu-1440.png` (94,800 bytes), is tracked at the repository
root. `git log -- settings-imenu-1440.png` shows it added in `46d50b7b update`; no source or
test code references it. `workdocs/ai/project/.codebase-scan.txt:107` only records an old
worktree path historically.

No generated or derived copy was found: there is no `graphify-out/` or `.codegraph/`
directory in the worktree, and a binary-inclusive search matches only the same 7 text files.
Redacted output is saved under
`workdocs/ai/tasks/BUG-21-12-2026-15-remove-internal-router-host-and-stray-ro/evidence/`.

## Suggested fix

Replace the internal router host with the neutral placeholder `router.example.com`
(preserving the `/v1` path) at the 13 locations listed above, and delete
`settings-imenu-1440.png`. Do not write the old hostname into new commits, documentation,
reports, logs or evidence. Verify with the runtime-derived search in `evidence/REPRO.md`
returning zero matches, and confirm the screenshot is absent from the working tree and from
`git ls-files`. History rewrite is explicitly out of scope.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
