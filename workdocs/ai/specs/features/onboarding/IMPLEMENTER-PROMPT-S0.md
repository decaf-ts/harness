# Implementer, onboarding slice S0: the wizard of the library takes the actions of a step

You run alone: nobody answers a question. In a doubt take the more careful way, go on, and flag it. Do it yourself: no subagent, no other harness. A denied command is reported, never worked around.

You work in the repository of the library `@decaf-ts/for-angular`, in the folder that `$DECAF_FOR_ANGULAR_DIR` names (the coordinator gives it), on the branch that `bin/lib-sync.sh` of the harness expects (`DECAF-26_newForAngular`). In the harness you only read: `plan.md` (door 4, criteria 1 to 3), `checks.md` (C1 to C3) and `design/SPEC.md` (section 2) of this folder.

## Result

Criteria 1 and 2. Criterion 3 is of the coordinator, below. The library had commit `7c888a14` on 2026-12-27, which emits `pageEvent` and accepts the `pageChange` handler; the harness still has an older build.

## Skills

The ones of that repository: `decaf-angular-component`, `decaf-angular-testing`, `decaf-angular-storybook`; its `AGENTS.md` first.

## What to do

1. In `src/lib/components/crud-wizard/crud-wizard.component.html`, in the row of buttons of the paged mode only, between Back and Next: `<ng-content select="[wizardActions]" />`. No wrapper, no input, no theme slot, nothing in the other mode.
2. In the spec, two tests with these titles: `draws the projected actions between back and next` (first, middle and last page of three) and `keeps the row as it was with nothing projected` (two buttons, no other element). See the first fail before the change.
3. README: one paragraph and one example in "Consumer API", and one line in "Testing". One story with two actions.

Anything else the wizard seems to need is flagged, not done: the look changes by `theme`, the words by `locale`, the wait by the handler.

## Gates and rules

- `NO_COLOR=1 npm run test:fast -- --include='**/crud-wizard.component.spec.ts'` green, all of it; the lint and the type check of that repository over the files touched.
- One commit in the form that repository uses (`DECAF-26 feat(crud-wizard): ...`), by path, with no line that names an AI. No push, no install, no `git stash`, `reset`, `restore`, `rebase` or `amend`. Others may work there: touch only that folder.
- Do not run `bin/lib-sync.sh` of the harness nor any build into it.

## After it, the coordinator runs the sync

Not you. `bin/lib-sync.sh` builds the library from its folder, replaces the whole content of `angular-lib` (ignored by git and shared by every session of the checkout), puts back the link `node_modules/@decaf-ts/for-angular`, and **ends whatever listens on port 4210**. So:

1. ask who uses port 4210 and `angular-lib`; run it with nobody building, testing or serving, and with the owner knowing that his page on 4210 will stop, or with that port already free;
2. keep a copy of `angular-lib` outside the repository, to go back;
3. `npm run lib:sync`; it brings also the other commits of the library since the last sync (12:12 of 2026-12-26), so afterwards run `Build` of `checks.md` and `npm run test:frontend` whole, and compare with a run made before;
4. `test -L node_modules/@decaf-ts/for-angular`, and C3;
5. nothing is committed by this step: `angular-lib` is not versioned.

## End

Answer with the commit, the output line of C1 and C2, the flagged decisions, and as the last line `STATUS: DONE` or `STATUS: BLOCKED - <reason>`.
