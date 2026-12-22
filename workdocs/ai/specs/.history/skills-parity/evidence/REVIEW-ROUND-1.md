# Skills parity — reviewer round 1 (incremental re-review)

Commits under review: `fcd92232` (symlink tests, failing evidence), `980b64eb` (`SkillFsProvider` fix + evidence), `d55b050c`, `dfad7911` (review/doc evidence only). At the current head; code change limited to [SkillFsProvider.ts](file:///home/demerson/development/pdm/harness/src/core/skills/SkillFsProvider.ts) (`load`, `observeMutation`) plus the two test files.

## Fix inspected

- `load()` now resolves `candidate.path` with `realpath` and compares it with each root's `realpath`; `readSkillFile` still re-checks confinement against `realRoot`. A missing candidate returns `undefined`.
- `observeMutation()` keeps the syntactic check and adds a `realpathSync` fallback for an existing target and root.
- Tests: unit `loads and saves skills through symlinked project, user and custom roots while refusing an escaping symlink inside a symlinked root`, unit `watches a symlinked root and notifies on a change inside the linked target`, integration `[C24b] serves source and saves through a symlinked custom root and still refuses an escaping entry`.

## Own runs at head

- `tsc -p tsconfig.json --noEmit`: exit 0. eslint on the three changed files: exit 0.
- Skills unit suites (`skill-fs-provider-parity`, `skill-registry-parity`, `skill-catalog-parity`, `skill-preferences`): 4 suites, 15 tests passed (includes both new symlink tests).
- Skills integration (`tests/integration/server/skills-parity.test.ts`): 1 suite, 14 tests passed (includes `[C24b]`).
- Probe on a fresh scratch copy of HEAD (`mktemp -d` under the scratchpad, `git archive HEAD`, `node_modules` linked with `ln -sfn`, `npm run build` exit 0, compiled `lib/cjs`):

```
names: ["foo"]
fooLoaded: true
escapeRefused: true          // escaping symlink absent from catalog and load() undefined
savedThroughLink: true       // custom root symlink writes to the real target
savedLoaded: true
observeReal: true
observeOutside: false
complete: true
```

Log also shows the escaping entry skipped with `symlink leaves its root`. The watcher on a symlinked root is covered by the new unit test (passed); the source endpoint and save through a linked root by `[C24b]` (passed, real HTTP server).

## Flagged decisions

- `observeMutation` canonical fallback alongside the `load` fix: sound; same symlink-mismatch class, reversible, probe confirms it accepts a real-target path inside the root and refuses an outside path.
- Unit test overriding preferences via `registry.configure(...)` on the shared service singleton: sound; keeps the test isolated without touching production code.

## Findings

None. Prior refusing finding (symlinked skill root listed but not loadable) is fixed with run proof.

Tokens: not available

APPROVED
STATUS: DONE
