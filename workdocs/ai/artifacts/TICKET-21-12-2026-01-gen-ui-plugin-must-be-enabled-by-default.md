---
author: claude/opus-5.5
session: not available
date: 2026-12-20
---

# TICKET: gen-ui plugin must be enabled by default

## Found while

Owner review of the workspace chat on branch `spec/harness-ui-tokens-and-elements` at `61fba8b`, 2026-12-20: a live run with the real model (`custom` provider, model `pdm`) and the static code check of this filing (planner run, `grep`/`sed` on the checkout). Claims marked *(live)* come from that run and were not re-run while filing; everything else cites the code.

Owner decision (a requirement, not a question): gen-ui comes enabled by default.

## What is missing

A fresh install/boot does not enable `@decaf-ts/harness-genui`:

- `.env.template:58` - `PLUGINS__ENABLED__0=` (empty); the local `.env.local` has no
  `PLUGINS__ENABLED__0` either *(live)*.
- `src/core/config.ts:152-159` - default `plugins.enabled: []`.
- `src/plugins/PluginLoaderService.ts:530` and `:747` - a plugin is enabled only when it is in
  `config.enabled`.
- `bin/init-env.mjs` (onboarding) has no plugin step (`grep -n "PLUGIN\|plugin" bin/init-env.mjs`
  returns nothing).
- `package.json:191` already depends on `@decaf-ts/harness-genui` `^0.3.0`; `plugins/gen-ui` is in
  `build:plugins` (`package.json:85`).

Without it `GET /plugins` reports genui `enabled=false` and the system prompt carries no gen-ui
instructions; with it the prompt has "Render reply UI with a `dsh-ui` JSON block" and
`validate_dsh_ui` (25191 chars) *(live)*.

## Suggested start

Pick one place for the default and say why: the config default in `src/core/config.ts`
(`enabled: ["@decaf-ts/harness-genui"]`, still overridable by `PLUGINS__DISABLED__N`, which wins),
plus `.env.template` documenting it, plus onboarding writing it. Watch the indexed `__N` env
accumulation (`PLUGINS__ENABLED__0` set by an operator must not silently drop gen-ui unless they
mean it; document the rule). The plugin must be built (`npm run build:plugins`) for a boot to find
it; a missing build must degrade, not fail the boot.

## Acceptance proof

Fresh env from `.env.template`, `npm run build:plugins`, boot the API: `GET /plugins` shows genui
`enabled=true`; the assembled system prompt of a new session contains the gen-ui instructions and
the validate tool; `PLUGINS__DISABLED__0=@decaf-ts/harness-genui` turns it off. Integration tests:
`tests/integration/server/genui-plugin-boot.test.ts`, `genui-plugin-inactive.test.ts`.

The agent that resolves this MUST move this file to `workdocs/ai/artifacts/.history/` in the same change that completes it; in a team-mode session the orchestrator's closing commit does it, after the reviewer approves.
