# Review head gates (group 3)

Worktree `/home/demerson/development/pdm/harness/.claude/worktrees/genui`, branch
`task/genui-2f58d598`, base `cf7d325230df8f697295a87bbe5ed4c188410364`, head `a67816a`.
Task commits reviewed: `49d9f82`, `8a7c490`, `fa65336`, `342581e`, `fe7eaf4`, `a67816a`.
Gates rerun one heavy command at a time, foreground, at the head.

| Gate | Command | Result at head |
| --- | --- | --- |
| Root typecheck | `npx tsc -p tsconfig.json --noEmit` | exit 0 (`TypeScript: No errors found`) |
| Frontend typecheck gate | `cd src/frontend && test "$(npx tsc -p tsconfig.app.json --noEmit 2>&1 \| grep 'error TS' \| grep -vc TS6059)" = 0` | exit 0 |
| Scoped ESLint | `npx eslint <changed core/server/shared/ui ts files> --no-warn-ignored` | exit 0 (`ESLint: No issues found`) |
| Root build | `npm run build` | exit 0 (`Scripts built successfully.`); `prebuild` rewrote `src/frontend/src/environments/environment.ts`, left uncommitted |
| Run unit | `NODE_OPTIONS="--experimental-vm-modules --max-old-space-size=8192" npx jest tests/unit/core/llm/selector.test.ts tests/unit/frontend/harness-ui/workspace-queue-state.test.ts --verbose` | `Test Suites: 2 passed, 2 total`; `Tests: 18 passed, 18 total`; exit 0 |
| Run server | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=4096" npx jest tests/integration/server/session-fork.test.ts --verbose` | `Test Suites: 1 passed, 1 total`; `Tests: 3 passed, 3 total`; exit 0 |
| Provider/default-model integration | `NODE_OPTIONS="--experimental-vm-modules --preserve-symlinks --max-old-space-size=4096" npx jest tests/integration/server/ai-providers-routing.test.ts tests/integration/server/session-default-model.test.ts --runInBand` | `Test Suites: 2 passed, 2 total`; `Tests: 6 passed, 6 total`; exit 0 |

Run unit test names at head (`selector.test.ts`, `workspace-queue-state.test.ts`):

- `✓ custom provider lists the configured model with active true and no catalogue models` (C6)
- `✓ refreshCustomProvider orders configured, override, default selection and environment models without duplicates` (C7)
- `✓ refreshCustomProvider leaves a plugin-replaced custom provider untouched` (C7)
- `✓ defaultSelectionProblem rejects a stale custom model and resolves the configured one` (C10)
- `✓ custom provider has no catalogue default and keeps an empty model permissive` (C8)
- `✓ queues messages under the session-scoped storage key` (C23)
- `✓ restores queued messages per session and ignores malformed storage` (C24)
- `✓ removes the stored queue when drained or cleared` (C25)

Run server test names at head (`session-fork.test.ts`):

- `✓ POST /sessions/:id/fork creates a child at the assistant turn boundary without archiving the source` (C19)
- `✓ POST /sessions/:id/fork returns 400 for an unknown message and 404 for an unknown session` (C21)
- `✓ forked child keeps the copied prefix and parentSessionId while the source keeps its history` (C22)

The unit tests exercise the real `LlmSelector` and the pure queue helper against a
storage interface stub; the server suite boots the real harness from `lib/` on the RAM
adapter. No internal-unit mocks.

Full `npm run test:all` / `test:integration` was not run by the reviewer, per the
dispatch (`BUG-21-12-2026-10`).
