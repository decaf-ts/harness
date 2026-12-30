---
generated_at: 2026-12-24T06:12:37Z
author: claude/opus-5.6
session: cb063c12-582b-4d62-ae5f-020f42692857
goal: "Implement the spec that moves Gen UI and slots into their plugins"
resolved_by: "claude/claude-opus-5-6"
resolved_session: "cb063c12-582b-4d62-ae5f-020f42692857"
resolved_at: "2026-12-24"
resolution: "fixed"
---

# Move Gen UI into its plugin and slots into the core plugin

## Where it stands (2026-12-24, 06:35)

Everything but the Gantt (S5) is built, in `/home/demerson/development/pdm/harness/.claude/worktrees/genui-slots`, branch `tmp/genui-slots-core`, 19 commits, not merged and not pushed. The stories and the Storybook were withdrawn by the owner. Three independent verifications: every finding closed but S5; the fixes of the third one (`622eb7c9`, `8a6ac1d7`) were read by the orchestrator only.

**Deviation that waits for the owner.** Criterion 32 says that the harness holds no `echarts` dependency. The line stays in the root `devDependencies`, because the `charts` entry of the library imports the package statically (`TICKET-24-12-2026-04` of `for-angular`). C32 in `checks.md` was rewritten to allow that one line. The text of criterion 40 also waits for him (`TICKET-24-12-2026-06`), and so does `progress` out of range, which the server now holds at the limit instead of refusing.

What is left: the word of the owner to install `@worktile/gantt`, `date-fns`, `@date-fns/tz` and `html2canvas` in the worktree; then the run described in the ai-memory page `prompts/genui-slots-c9-gantt.md` (project `decaf-ts-harness`), a last independent Verifier, and the merge into `refactoring`.

## Goal of next session

Implement `/home/demerson/development/pdm/harness/workdocs/ai/specs/features/harness-gen-ui-plugin-migration/plan.md`. Next step of the spec: `checks.md`, then build, then the independent Verifier (`spec-lean`).

## State of play

- Repository `/home/demerson/development/pdm/harness/`, base branch `refactoring`. Nothing of this spec is built. The spec folder and this file are new and not committed.
- The plan was approved on 2026-12-24. On the same day the owner added S9: `src/ui/slots` becomes part of `plugins/core`. S9 does not depend on the other slices and is mostly moves and imports: a good first commit.
- Order inside Gen UI: S1 (Storybook) first, then S2, then S3 to S8. S5 (Gantt) and the Apex part of criterion 29 wait for a version of `for-angular` that has tickets 01 and 02 of 2026-12-24.
- Those two tickets are being resolved now, in `/home/demerson/development/pdm/decaf/decaf-ts/for-angular/`, by the session that wrote this. When the owner says they are ready, `npm run lib:sync` brings them. The script builds the library, replaces `angular-lib/` and **stops the server on port 4210**: ask the owner before running it.
- Working copy: own worktree and branch; merge only when the owner says.

## What changed in for-angular on 2026-12-24

- `harness-ui`, `gen-ui`, `files`, `slots` and `primitives` do not exist there any more. No code of the harness imports them; only a few `.md` files name them.
- Their stories are read from its commit `334ad371`, their old code from `db39302b`.
- `DcfChatMessageComponent` of its `agent` entry no longer draws Gen UI (`sessionId`, `hasGenui`, `genuiContext` and `presentationSpec` left). The harness has its own copy in `src/ui/agent` and does not use that one.
- Its catalogs still hold the `harness.*` and `at.*` texts: 512 keys used by the harness exist only there. Do not ask for their removal before they are copied to the catalogs of the harness.
- **`twitter-text` left its dependencies.** `src/ui/gen-ui/social-text.ts` imports it and no `package.json` of the harness declares it: it is installed only because the published `for-angular` 1.7.2 asks for it. Declare `twitter-text` `3.1.0` (and `@types/twitter-text` `3.1.10` in development) in the plugin that receives the file, `plugins/gen-ui`, and in the root while the file is in `src/ui`. An install needs the word of the owner.
- The stylesheet was measured: the harness compiled with the library before and after the removal loses 47 classes, and no file of the harness uses any of them.

## Open decisions

- S9 has two assumptions marked `n`: the entry `@decaf-ts/harness-core/ui/slots` in place of the alias `@harness/slots`, and the names `DcfHarnessSlotOutletComponent` / `ngx-decaf-harness-slot-outlet`. Follow them unless the owner objects.
- `plugins/voice` belongs to another session: S9 changes only an import line in two of its files. Agree on the moment.

## Traps

- Read "Creating or changing a plugin" in `AGENTS.md` before any file. Never loosen a structure rule nor add a row to `PENDING`.
- `plugins/core/src/ui/shell.ts` may not import a component, and the full entry `/ui` carries every settings component: that is why slots get their own entry.
- No browser validation, no end-to-end test, no own CSS token, only Gen UI stories. The owner looks at Storybook himself.
- This repository is public and its `workdocs/ai` is tracked. In `for-angular` the owner stopped tracking that folder for this reason; for the harness he has not decided. Ask before committing the spec or this file.
- `TICKET-22-12-2026-65` planned to bring every moved story to `src/stories`. The spec replaces it for Gen UI only: stories sit beside the component, in the plugin.

## Skills to use

- `spec-lean`: checks, build and Verifier of this plan.
- `harness-plugin`: structure and wiring, always, with `references/decorators.md`.
- `harness-ui-components`: names, folders, reuse search.
- `decaf-angular-component` and `decaf-angular-styling`: `theme.ts`, README, accessibility, kit classes.
- `decaf-angular-storybook`: the stories. The updated version, with the frame, is the one of `/home/demerson/development/pdm/decaf/decaf-ts/for-angular/workdocs/ai/skills/decaf-angular-storybook/`.

## Rules of the owner

Portuguese in the chat, short, caveman full. Files in English. Decide instead of giving the question back. Never stop his servers (4210, 3480, 6006). No push, commit, install or merge without his word. Commit `DECAF-895 type(scope): summary`, no AI attribution.

## Artifacts

- `/home/demerson/development/pdm/harness/workdocs/ai/specs/features/harness-gen-ui-plugin-migration/plan.md`
- `/home/demerson/development/pdm/decaf/decaf-ts/for-angular/workdocs/ai/artifacts/TICKET-24-12-2026-01-apex-scatter-funnel-heatmap-and-treemap.md` and `TICKET-24-12-2026-02-gantt-height-by-rows-read-only-help-and.md` (in `.history/` once resolved)
- `/home/demerson/development/pdm/harness/workdocs/ai/artifacts/TICKET-22-12-2026-65-integrate-storybook-and-adapt-the-moved-stories.md`
