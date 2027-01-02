---
author: claude-code/claude-sonnet-5-6
session: 77ffd7db-7a3d-4ea5-a79a-179e57ecc6d4
date: 2027-01-01
---

# TICKET: Consolidate the decaf skills of with-ai with the library skills; check the `app-graph-canvas-*` components

Status: open. The owner wants to discuss it before any work.

## Found while

Deciding which decaf skills to link into this repository, and copying the `decaf-angular*`
skills of for-angular over the copies in `workdocs/ai/skills/`.

## 1. Two sets of for-angular skills

- Library set: `for-angular/workdocs/ai/skills/decaf-angular*`. The 13 folders shared with this
  repository now match it. The copy of 2027-01-01 is not committed yet.
- Older set: `with-ai/skills/decaf-ts/for-angular-*` (`cli`, `common`, `components`,
  `directives`, `engine`, `graph`, `i18n`, `pipes`, `services`, `utils`).
- `saaskit/utils/ai/boosters/decaf-company/skills/decaf-ts/` also holds decaf skills, including
  `for-angular-ascii`, and differs from the with-ai folder (143 against 118 entries).
- The owner says the older set follows the old decaf pattern. The names checked in `pipes`,
  `services`, `utils`, `engine` and `i18n` still exist in for-angular `1.7.3-7`. Their examples
  were not checked against the current pattern.
- Not found in the library set: a dedicated skill for pipes, services, utils or i18n. The three
  `Dcf*Pipe` classes, `NgxTranslateService`, `NgxSpinner` and the locale helpers are not named
  in it. The engine topic is covered by `decaf-angular-renderer`, `-providers` and `-pages`.

## 2. `app-graph-canvas-dock` and `app-graph-canvas-rail`

- Documented in `workdocs/ai/skills/decaf-angular-ui/components/graph-canvas-dock.md` and
  `graph-canvas-rail.md`.
- Both exist in the library source (`src/diagrams/components/graph/components/`) and in the
  installed `1.7.3-7` build (entry `diagrams`). An earlier report in the same session that they
  were missing was wrong: it searched for an `ngx-decaf-` prefix.
- The owner believes no `app-graph-*` component should remain. The library source still declares
  many (`app-graph-renderer`, `app-graph-toolbar`, `app-graph-canvas-rail`, and others). Decide
  whether that prefix is expected or is a rename still to be done in for-angular.

## Suggested start

1. List both skill sets side by side and mark each skill: keep, update, merge or remove.
2. Decide the single owner of decaf skills (library repository or with-ai) and how this
   repository receives them (copy or link).
3. Answer the `app-graph-*` prefix question in for-angular, then correct the skill docs if the
   selectors change.

**The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the
same change that completes it; in a team-mode session the orchestrator's closing commit does it,
after the reviewer approves.**
