# TICKET-02-01-2027-01 - Split LlmService.ts and core ui/api/types.ts (queued behind Prompt Studio)

**Owner of this work:** the session that orchestrates Prompt Studio (branch `DECAF-895-prompt-studio`).

## What is missing

Two files of lot 2 of the spec `workdocs/ai/specs/features/split-long-files/` were left unsplit on purpose, so they
would not collide with Prompt Studio:

- `src/backend/core/llm/LlmService.ts` (2182 lines on `master` at `875597a53`)
- `plugins/core/src/ui/api/types.ts` (3217 lines)

## When

After the Prompt Studio features that edit or use these files are built, and after `master` was merged into the
branch. The branch already adds lines to `LlmService.ts` and `public.ts`: splitting earlier turns that into a
conflict by hand. Do not split on `master` while the branch is unmerged. Measure sizes and importers again first.

## Scope and source of truth

`plan.md` of the spec is approved and binding: section "Lot 2" (target files of both), "Rules of every split",
door 1, and criteria 1, 2, 4, 5, 6, 7, 8, 9 and 10. Use its proofs in `checks.md`; the `verify-*.cjs` scripts of that
folder are models for comparing export sets and moved bodies. Code that Prompt Studio added goes to the file of its
subject in the plan's table; if none fits, add one file named by subject.

Skills to load first: `typescript`, `safe-refactor`, `vitest`, `harness-plugin`, `harness-ui-components`,
`decaf-angular-testing`.

## Do not

- Change a body, a name or a signature. Only moves, `export` on a helper another file needs, and imports.
- Add an `index.ts`, or leave the old file exporting everything again. `BaseLlmService` and `isLlmService` stay in
  `LlmService.ts`; `types.ts` of the core UI becomes the folder `api/types/`, cut by domain.
- Export a helper from a public entry. `public.ts` and `plugins/core/src/ui/common.ts` keep the same names; only the
  `from` changes.
- Split the module state (`let`, `Map`) of the stream reader away from the only code that writes it.
- Create a runtime import cycle. Types cross files with `import type`.
- Add a file to `LONG_FILES`. Remove the line of each split file in the same commit (one commit per file).
- Change assertions or the number of cases of a test. Only import paths and lists of file paths.
- Rename interfaces to the `I` prefix in this work.
- Touch `TaskFlowService.ts` (on hold by the owner).

## Traps found in the earlier rounds

- Tests that read source text must follow the new files: `own-texts.test.ts` (file with `TASK_STATUSES`),
  `persistent-connections.test.ts` and `baseline-inventory.test.ts` (the `llm/` files).
- `.gitignore` has `**/*copy*`: a new file with such a name is silently left out. Check `git status` against the list
  of files you created.
- Documents that name a moved file change in the same commit: grep `AGENTS.md`, `README.md`, `PARITY.md`,
  `workdocs/architecture.md` and `workdocs/ai/project/`.
- Some tests already fail on `master`: see `BUG-01-01-2027-01-tests-already-failing-on-master-before-t.md`. Compare
  before and after; do not "fix" them here.

## Done when

Root `tsc`, front-end `tsc`, `npm run lint`, `npm run build:plugins`, the front-end build, `npm run test:circular`
(no new cycle) and the tests of the area pass; export sets are equal before and after; an agent that did not write the
code reviewed the diff with `git diff --color-moved`. Then move this ticket to `workdocs/ai/artifacts/.history/`.
