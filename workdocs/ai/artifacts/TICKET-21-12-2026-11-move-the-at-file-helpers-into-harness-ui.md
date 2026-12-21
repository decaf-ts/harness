---
author: claude/opus-5.5
session: skt-planner (subagent of 2f58d598-8f5d-43b1-a4b3-463d809b5934)
date: 2026-12-21
---

# TICKET: move the whole at-file `files` entry of `@decaf-ts/for-angular` into `src/ui/files`

(The file name keeps its first slug; the scope is the whole entry, per the owner on 2026-12-21.)

## Found while

Owner requests on branch `task/genui-2f58d598`, base `643417f`: "vou tirar ele do for angular, jogar
aqui em harness ui", then "traz a pasta toda de for angular, vou deletar de lá depois, já ajusta os
imports". The library (`/home/demerson/development/pdm/decaf/for-angular`, built into
`angular-lib`) is read-only from here; the owner deletes the entry there afterwards.

## What is missing

The 33 files of `for-angular/src/files` (the `ngx-decaf-at-file-composer`, `-picker`, `-dock`,
`-settings` components, `AtFileService`, locales, types, utils, their specs and READMEs) exist only
in the library. This repository resolves them through `@decaf-ts/for-angular/files`:
`src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts:47-53` imports
five helpers from it, and the client development bundle carries the whole entry. Docs
(`PARITY.md`, `README.md`, `plugins/files/README.md`, `plugins/files/AGENTS.md`,
`plugins/files/workdocs/4-Description.md`, `plugins/files/src/ui/index.ts`) say the UI lives in the
library. No tsconfig path, model, decorator or i18n loader in `src/` names the entry; the
`at.file.*` keys already live in `src/frontend/src/assets/i18n/*.json`.

## Blocked by its absence

Once the owner deletes `for-angular/src/files`, the next library build breaks the workspace chat
`@` picker.

## Suggested start

Spec: `workdocs/ai/specs/features/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui/plan.md`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
