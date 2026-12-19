# B16 fix round 1 — implementer report

Task: `working/harness-ui-b12-b16-fix1.md` (workspace `default`, project `decaf-ts-harness`, page id
`01a28c8b-e08b-7633-ab47-d51cb109c332`, `truncated: false`, 1,771 chars), read with `memory_read_page`;
followed `working/harness-ui-b13-b14-fix1.md` -> `working/harness-ui-b15-fix1.md` ->
`working/harness-ui-b10-fix1.md` -> `working/harness-ui-b8-fix1.md` -> `working/harness-ui-b7-fix1.md`
-> `working/harness-ui-b3-fix1.md` and `working/harness-ui-parallel-rules.md` with the B12/B16
substitutions.

Worktree: `/home/demerson/development/pdm/harness/.claude/worktrees/harness-ui-s1`, branch
`spec/harness-ui-tokens-and-elements`, head at start `6e052df`
(`DECAF-895 refactor(ui-harness): batch B18 decaf standards`). Reviewer report:
`evidence/B16-REVIEWER-REPORT.md` (CHANGES REQUESTED, blocking F1-F3). All three fixed.
B12 blockers are in `evidence/B12-FIX1-IMPLEMENTER-REPORT.md` and the first commit.

## B16-F1 — AA contrast: missing dark focus outline and dark `primary-400` progress fills

- `src/ui/agent/components/chat-suggested-actions/theme.ts:13` `item`:
  added `dark:focus-visible:outline-primary-300` beside the light
  `focus-visible:outline-primary-600`.
- `src/ui/agent/components/chat-tool-tracker/theme.ts:53,56` `connectorFill` and `progressFill`:
  `dark:bg-primary-400` -> `dark:bg-primary-200` (both occurrences).

`grep -rn 'primary-400\|text-error-400'` over the eight B16 folders returns no matches.

Proof (`contrast_checker.py <fg> <bg> --json`):

| Pair | Ratio | AA text | AA UI |
| --- | --- | --- | --- |
| old dark focus outline `#171717` on `#171717` | 1.00 | fail | fail |
| old dark focus outline `#171717` on `#101828` | 1.01 | fail | fail |
| old tracker fill `#5a5a5a` on track `#364153` | 1.49 | fail | fail |
| new outline `primary-300 #868686` on `#171717` | 4.92 | pass | pass |
| new outline `#868686` on `#101828` | 4.87 | pass | pass |
| new fill `primary-200 #a9a9a9` on `#364153` | 4.38 | n/a (UI) | pass (3:1) |

`tests/unit/frontend/harness-ui/b16-standards.test.ts` gained a guard test: any `primary-400`,
any `dark:*text-error-400`, and any theme literal with a light `focus-visible:`/`focus-within:`
outline without its `dark:` counterpart fails; it also pins the two new pairs.
`evidence/B16-IMPLEMENTER-REPORT.md` contrast line corrected to the resolved head tokens
(`error-300 #d78f85` / `error-400 #c26256` / `error-600 #7e0004`).

## B16-F2 — `chat-tool` spec invalid selector `[data-slot="trigger"]-label`

`src/ui/agent/components/chat-tool/chat-tool.component.spec.ts:172,178` now query
`[data-slot="trigger-label"]`, matching the template hook. Proof: jsdom query returns
`null` for the old selector and `"Show details"` for `[data-slot="trigger-label"]`; the
template hook regex matches and both spec selectors are migrated (2 occurrences).

## B16-F3 — vacuous theme-slot assertions and no-op slot

- Removed the no-op `triggerLabel: 'min-w-0'` slot from
  `src/ui/agent/components/chat-tool/theme.ts` (interface + object) and its template binding
  in `chat-tool.component.html` (the span keeps `data-slot="trigger-label"` as its semantic hook).
- Rewrote the `outerHTML` substring loops in the five specs to per-slot `data-slot` queries
  asserting **every** matching element carries **every** token of the theme slot string:
  - `chat-telemetry.component.spec.ts`: 22 slot assertions (`trigger`, `context-title`, etc.),
    including `empty`.
  - `chat-tool.component.spec.ts`: 12 slot assertions (`tool-name`, `pane-title`, `trigger`,
    etc.); `triggerLabel` removed from the loop.
  - `chat-tool-tracker.component.spec.ts`: 14 slot assertions (`step-label`, `connector-fill`,
    `progress-fill`, etc.); the status-fallback loop now asserts root `data-status` and the
    translated `[data-slot="status"]` text for each of the four statuses (replaces the
    meaningless `not.toContain(status)`).
  - `chat-tool-weather.component.spec.ts`: 9 slot assertions per rendered state (`loading` and
    `error` mounted in their states); removed the vacuous `not.toContain('__')`.
  - `chat-workflow-status.component.spec.ts`: 14 slot assertions (`empty` included); the status
    loop also asserts the step row `data-status`.

Mutation proof (jsdom harness evaluating the real template bindings against the real `theme.ts`):

```
B16 chat-telemetry: baseline 22/22 pass, 0 fail; mutations 22/22 caught
B16 chat-tool: baseline 12/12 pass, 0 fail; mutations 12/12 caught
B16 chat-tool-tracker: baseline 14/14 pass, 0 fail; mutations 14/14 caught
B16 chat-tool-weather: baseline 9/9 pass, 0 fail; mutations 9/9 caught
B16 chat-workflow-status: baseline 14/14 pass, 0 fail; mutations 14/14 caught
```

On-disk mutations, restored by sha256:

```
B16 html chat-tool header binding removed -> exit 1, restored=true
   FAIL baseline B16 chat-tool [data-slot="header"]: [data-slot="header"] missing flex
B16 tracker fill primary-200 -> primary-400 -> exit 1, restored=true
   ✕ keeps AA-safe dark focus outlines and progress fills on the B16 themes
B16 suggested-actions dark focus outline removed -> exit 1, restored=true
   ✕ keeps AA-safe dark focus outlines and progress fills on the B16 themes
```

## Gates

- `./node_modules/.bin/tsc -p tsconfig.json --noEmit` -> `TSC_EXIT=0`.
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui/(b12-standards|b16-standards)" --runInBand --verbose` -> `Test Suites: 2 passed, 2 total; Tests: 18 passed, 18 total` (`b16-standards` 9/9).
- `NODE_OPTIONS="--experimental-vm-modules" ./node_modules/.bin/jest --testPathPatterns="tests/unit/frontend/harness-ui" --runInBand` -> `Test Suites: 1 failed, 17 passed, 18 total; Tests: 2 failed, 173 passed, 175 total`; only accepted baseline `tokens-css.test.ts` `[C1]`/`[C10]` missing `dist/client2/browser/styles.css`.
- `(cd src/frontend && flock /tmp/harness-ui-ng.lock ../../node_modules/.bin/ng build --configuration development)` -> `BUILD_EXIT=1`, 43 `ERROR` blocks outside B12/B16; grep for the 11 B12/B16 folder paths -> 0 matches.
- `./node_modules/.bin/eslint` on the changed TS/spec/test files -> exit 0, zero diagnostics.
- `git diff --check -- <B16 paths>` -> clean.
- Visual verification: `not visually verified` (accepted environment; build emits no bundle; dev server 4210 untouched).

## Files changed (B16)

- `src/ui/agent/components/chat-suggested-actions/theme.ts`
- `src/ui/agent/components/chat-telemetry/chat-telemetry.component.spec.ts`
- `src/ui/agent/components/chat-tool/chat-tool.component.html`
- `src/ui/agent/components/chat-tool/chat-tool.component.spec.ts`
- `src/ui/agent/components/chat-tool/theme.ts`
- `src/ui/agent/components/chat-tool-tracker/chat-tool-tracker.component.spec.ts`
- `src/ui/agent/components/chat-tool-tracker/theme.ts`
- `src/ui/agent/components/chat-tool-weather/chat-tool-weather.component.spec.ts`
- `src/ui/agent/components/chat-workflow-status/chat-workflow-status.component.spec.ts`
- `tests/unit/frontend/harness-ui/b16-standards.test.ts`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B16-IMPLEMENTER-REPORT.md`
- `workdocs/ai/specs/features/harness-ui-tokens-and-elements/evidence/B16-FIX1-IMPLEMENTER-REPORT.md` (new)

Commit: exact-pathspec method (`git add --pathspec-from-file`, then
`git commit -m "DECAF-895 fix(ui-harness): batch B16 review round 1" --only --pathspec-from-file`),
only the paths above. The commit verification output (`git log --oneline -3`,
`git status --short -- <folders>`) is quoted in the final implementer report.

### Tokens

- implementer B16 fix round 1: input: not available, output: not available (harness exposes no
  token usage).

STATUS: DONE
