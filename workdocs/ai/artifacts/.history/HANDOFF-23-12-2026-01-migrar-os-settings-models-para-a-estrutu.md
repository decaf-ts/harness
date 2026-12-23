---
generated_at: 2026-12-23T00:37:24Z
author: claude-code/claude-sonnet-5-6
session: da09d83a-5581-448d-b329-488b6601be6a
goal: "Migrate the settings models to the structure approved on BrowserSettings"
resolved_by: "claude-code/claude-opus-5-6"
resolved_session: "f8494da2-10d4-4633-aa7e-b9c9c70e2695"
resolved_at: "2026-12-23"
resolution: "resumed"
---

# Handoff — settings models migration

## Goal of next session

**Step 1, before anything else: ask the owner what else must be done besides this migration.** The owner
said this is only one part of the work and another part is coming. Start nothing before that answer.

Then migrate the remaining settings models to the structure below.

## How the owner works (learned the hard way)

- Answer in Portuguese, short and direct. Say only what was asked.
- A question gets an answer only: no edit, no agent, until told.
- Orchestrator mode: delegate to subagents; implement yourself only when explicitly asked. Never commit,
  back up or delete without being asked.
- Read the skills before delegating, and name in the brief the ones that teach the thing being changed
  (model decoration: `decaf-angular` + `decaf-angular-pages/references/model-template.md`).
- Show a proposed structural change with full paths before doing it; do one model first, let the owner look.
- Finish everything, then build and restart once.

## Approved structure

Reference (uncommitted): `plugins/browser/src/shared/models/BrowserSettings.ts` and
`plugins/browser/src/shared/settings.ts`.

1. Every field is declared `@uielement("ngx-decaf-harness-settings-item", { label, type, ... })`. Booleans
   pass `switcher: true`; selects pass `type: "select"`, `options`, `startEmpty: false`.
2. The `id` field: `@pk()`, `@hidden()` (from `@decaf-ts/ui-decorators`), and
   `@uielement(item, { label })`. No `hidden: [...]` list.
3. One constant per model, `DEFAULT_<X>_SETTINGS`, holding every default including `id`. No separate
   `<X>_SETTINGS_ID`, no per-field initializers (`field!: type`), no constructor loop.
4. Constructor: `super(data); Object.assign(this, DEFAULT_X);`. `super({ ...DEFAULT_X, ...data })` does NOT
   work: `Model`'s constructor ignores its argument and `@model()` applies the original `new` arguments
   after the constructor (`decorator-validation` 1.26.2).
5. `@required()` on every field except the ones that may really be blank. When in doubt, ask the owner.
6. A select without `@required()` always draws a blank option in the library.
7. Do not touch `.js` import specifiers: the owner decided to keep them.

Component: `plugins/settings/src/ui/components/item/` (`DcfHarnessSettingsItemComponent`). It receives the
field props and draws the input itself (`ngx-decaf-checkbox` for booleans, `ngx-decaf-crud-field`
otherwise), without label or helper. A prop reaches the input only if the item declares it as an `input()`.
`section` must not wrap such a field again.

## State of play

- Branch `refactoring`, HEAD `db3cfe90`, 34 modified/untracked files, none committed in this round
  (required fields, language "Default" option, settings item, BrowserSettings, sidebar fix).
- Another session moved the back end to `src/backend/{core,server,plugins,...}` (`cec081d7`). Paths quoted
  in older notes as `src/core` or `src/server` are stale. Tests were not rerun after that merge together
  with these uncommitted changes.
- Done: `plugins/settings` and `plugins/workspaces` own their settings; only `BrowserSettings` is on the new
  structure; the drawer is never collapsed below the split pane (spec only, not seen in a browser).
- Survey of what remains (read-only, made before the back-end move; verify each row):

| Model | What must be handled |
|:--|:--|
| `plugins/git/src/shared/models/GitSettings.ts` | `DEFAULT_GIT_SETTINGS` lacks `id`, `enabled`, `redactDiff`; `commitModel` hides through a function, not verified in the item |
| `plugins/terminal/src/shared/models/TerminalSettings.ts` | defaults in three places, one from the environment; `type: "string"` should be `text`; no `@required` |
| `plugins/settings/src/shared/models/GeneralSettings.ts` | move enums/constants out first, or the defaults constant creates an import cycle with `shared/settings.ts`; logo/favicon keep the asset row |
| `plugins/workspaces/src/shared/models/WorkspaceSettings.ts` | same cycle; options are functions |
| `plugins/webhook/src/shared/models/WebhookSettingsForm.ts` | the constant has `enabled`, the model has `ingress`; `enabled` on the instance is read as the plugin switch; the service uses the constant keys as the body allowlist |
| `plugins/workflow/src/shared/models/WorkflowPreferences.ts` | defaults only in the service (environment); draws `updatedAt` |
| `src/shared/settings/SkillSettings.ts` | list vs text for `customRoots`; `SKILL_SETTINGS_ID` private in SettingsService; copy arrays per instance |
| `plugins/files/src/shared/models/FilesSettings.ts` | defaults from a function; three custom validators, `subType`/`validationMessage` not declared by the item; no `@required` |

- `updatedAt` stays out of the constants (the services stamp it). `Object.assign` copies array references:
  give lists a copy per instance.
- Shown on the settings page but never saved (no `registerModel`, no load/save): GenUI, Memory, Modlens.
- Keep their own component: hooks, commands, providers, the skills library list (the `SkillSettings` form
  above it still migrates), files extras, theme palette, branding asset row.
- Suggested order: Git and Terminal; General and Workspace; Webhook; WorkflowPreferences and Skills; Files.

## Open decisions

- `GitSettings.commitModel`: blank means "harness default model". Keep blank, or store `default` and require it?
- `WorkflowSettings` is a second settings model of the workflow plugin, against "one per plugin".
- GenUI, Memory, Modlens: should they persist at all?
- Sidebar state does not seem to persist. It is one `localStorage` key
  (`src/frontend/src/app/components/shell/store/sidebar-state.ts`), but
  `src/frontend/src/app/services/page-slots.service.ts` forces a state on page entry and restores the
  previous one on leaving. Proposed fix (remove force/restore), not reproduced, awaiting the owner's OK.
- A pinned menu comes back collapsed after shrink and widen (the library clears the pin); no ticket.
- Skill `harness-ui-components`, `screen-from-model.md`, still teaches `hidden: [...]`, against the decaf skills.
- `workdocs/ai/project/instructions.md` line ~13 still lists "settings" as core in `src/ui`;
  `plugins/workspaces` has no `AGENTS.md`.
- `asset-row.component.spec.ts`: 2 failures (upload size error text), no bug file.
- `BrowserSettings` still deviates from the decaf skills: no `helperText`, limits only in the patch validator,
  constructor signature.

## Skills to use

- `harness-plugin` — one model per plugin, persistence, shared folder rules.
- `harness-ui-components` — the settings item and where components live.
- `decaf-angular` and `decaf-angular-pages` — how a model is decorated (`model-template.md`).
- `decaf-angular-renderer` — how the item receives and renders the field.
- `decaf-angular-testing` — specs for item and screens.

## Artifacts

- Reference model: `plugins/browser/src/shared/models/BrowserSettings.ts`
- Item component: `plugins/settings/src/ui/components/item/item.component.ts`
- Test of required fields (untracked): `tests/unit/plugins/required-fields.test.ts`
- Project decisions: `workdocs/ai/project/instructions.md`
- Commits of this session's earlier work: `5e82f3d9`; commit subject format `DECAF-895 <summary>`, no AI attribution.
- Run: `npm start` (web `http://127.0.0.1:4210`, API `:3480`); the current server was started through the
  app preview. A plugin change needs `npm --prefix plugins/<id> run build` and a restart.
