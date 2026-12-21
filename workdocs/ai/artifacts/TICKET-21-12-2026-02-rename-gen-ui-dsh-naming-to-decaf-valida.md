---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# TICKET: rename gen-ui dsh naming to decaf - validate_decaf_ui tool and decaf-ui fence

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

Owner: there is no "dsh ui" here, it is the harness UI; the tool must be called
`validate_decaf_ui` and the naming has to change.

## What is missing

1. Tool `validate_dsh_ui` -> `validate_decaf_ui`. `grep -rln validate_dsh_ui` (excluding
   `node_modules`, `dist`, `.git`, `upstream`, `graphify-out`, `workdocs/ai`) finds 20 files:
   `PARITY.md`, `README.md`, `plugins/gen-ui/{AGENTS.md,README.md,skills/genui/SKILL.md,workdocs/4-Description.md}`,
   `plugins/gen-ui/src/backend/{bundle,prompts}.ts`, `plugins/gen-ui/src/backend/tools/genui.tools.ts`,
   `plugins/gen-ui/src/shared/{config,fence-repair}.ts`, `plugins/gen-ui/src/shared/genui/guard.ts`,
   `workdocs/5-HowToUse.md`, `workdocs/user-guide/storyboard.scenario.ts`, and 6 tests
   (`tests/integration/server/{genui-plugin-boot,genui-plugin-inactive,saa-3804-background-flows}.test.ts`,
   `tests/integration/server/fixtures/p9v-plug-rows.ts`, `tests/unit/plugins/gen-ui/{tools,visual-kind}.test.ts`).
2. Fence ```` ```dsh-ui ```` -> ```` ```decaf-ui ````. `grep -rlE "dsh-ui"` with the same exclusions
   (plus `.history`) finds 46 files, among them `src/ui/gen-ui/fence.ts`,
   `src/ui/gen-ui/index.ts`, `src/ui/agent/components/chat-message/chat-message.component.ts`,
   `plugins/gen-ui/src/shared/{fence-language,fence-resolve}.ts`,
   `plugins/gen-ui/src/shared/genui/{spec,parse-partial,guard}.ts`, `runtime/schema.ts`,
   `i18n/{en,zh}.ts`, `src/frontend/src/assets/i18n/{en,pt}.json`,
   `plugins/extensions-marketplace/src/catalog.ts`, the genui skill and skill provider,
   `plugins/gen-ui/package.json`, `AGENTS.md`, docs and 12 test/spec/fixture files. Rerun the grep for the
   exact list before starting.

## One-way door

The fence name is a public model-output protocol and persisted conversations contain
```` ```dsh-ui ```` fences. The parser (frontend `fence.ts` and plugin `fence-language.ts`/
`fence-resolve.ts`) must keep reading `dsh-ui` as an alias forever; the prompt and the skill teach
only `decaf-ui`. Decide whether the old tool name stays as a deprecated alias for one release (old
sessions replay tool calls by name). Spec route (`spec-fast`): more than 10 files and a public
contract.

## Blocked by its absence

Owner naming rule; prompts and UI still say "dsh".

## Suggested start

Rename behind one constant per side (tool name, fence language list with the legacy alias), then
the docs, `PARITY.md` (record the rename in the transformation map) and tests. Proof: a real-model
turn emits ```` ```decaf-ui ```` and calls `validate_decaf_ui`; an old session with a `dsh-ui`
fence still renders.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
