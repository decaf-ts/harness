---
author: claude-code/implementer
session: suite-red-implementer
date: 2026-12-22
---

# Full suite red after the skills, commands, files, hooks and webhook parity specs

## Found while

A full suite run on a clean clone of commit `980b64eb`, before the release. Most failures were
green at `f4c88f0`; the parity specs merged since then changed product inventories and the plugin
catalogue.

## Symptom

The full suite showed red cases outside the accepted `BUG-22-12-2026-20`:

- `tests/integration/server/creator-plugin-boot.test.ts` STEP 2: creator catalog had 12 skills
  instead of 5.
- `tests/integration/server/files-plugin-boot.test.ts` STEP 2: 3 user messages instead of 2 and
  no workspace references in the asserted text.
- `tests/integration/server/plugin-add-remove-symmetry.test.ts` STEP 3: post-toggle `byKind`
  contained the 7 built-in commands instead of `{}`.
- `tests/integration/server/workflow-skills-completeness.test.ts` STEP 1: catalog had 75 skills
  instead of 68.
- `tests/unit/plugins/board-bundles.test.ts`: workspaces bundle no longer contributed
  `workspaces.files`.
- `tests/integration/server/p9m-catalogue-live.test.ts`: P6 matrix missed `harness-hooks` and
  `harness-webhook`; the live render failed on the hooks `agent/created:emit` placeholder
  description.
- `tests/unit/parity/baseline-inventory.test.ts`: the `web` profile bundles carried `"commands"`.
- `tests/integration/server/p9v-plugin-contributions-live.test.ts`: two cases failed on
  `PLUG-workspaces-132` (`inspectorTab:workspaces.files` absent).
- `src/frontend/src/app/plugins/terminal-panel.registration.spec.ts` C1:
  `No provider found for InjectionToken HARNESS_PREFERENCES_API`.

## Evidence

The machine `~/.agents/skills` holds 7 `ai-memory-*` skills; `defaultSkillRoots` scans that
folder, and three suites booted without isolating `HOME`. The removed `workspaces.files`
inspectorTab was dropped when the files tab moved to the files plugin. The commands bundle added
built-in command contributions to the web profile. The hooks and webhook plugins added new live
plugins and event-handler/route surfaces without description metadata.

## Expected

All listed cases green without weakening assertions, with hooks and webhook inventory rows added
last and without editing `plugins/hooks` or `plugins/webhook`.

## Suggested fix

Isolate `HOME` in the three suites; update the exact inventories (commands bundle baseline,
built-in commands in the catalog baseline, dropped workspaces inspector tab, P6 matrix rows);
provide the right-panel preferences and workspace context mocks in the terminal panel spec; and
derive a real catalogue description for unannotated event-handler and route surfaces in the
plugin contribution context. See the flow report for proofs and commits.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same
change that completes it; in a team-mode session the orchestrator's closing commit does it, after
the reviewer approves.
