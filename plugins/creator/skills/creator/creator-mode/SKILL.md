---
name: creator-mode
description: Author and ship live decaf harness contributions from a natural-language request. Use for creator-mode work that must go from request to decorator metadata to an installed, enabled, verified contribution with minimal tokens and no host edits.
---

# Creator mode

Creator mode turns a request into a live harness contribution on a running app:
understand the request, choose decorator metadata, write the smallest
`shared/` model plus entry, install, enable, verify. No rebuild of the harness,
no host page edit.

This is the composite loop. Load one specialist skill only when the step needs
more depth:

| Step | Skill |
|---|---|
| Panels/pages/flow/theme/locale/events | `harness-ui-contrib` |
| Provider/model/settings | `harness-provider` |
| Stylesheet/tokens | `harness-theme` |
| Package/install/release | `harness-plugin-publish` |

If the with-ai decaf-ts skills are unavailable, this skill still works: the
specialist skills are conveniences, not a runtime dependency.

> Creator mode does not bypass trust or approval. `harness_plugins` mutations
> (enable/disable/install/remove/update/update_config) run code with process
> trust and are approval-gated; `list` is read-only and free. The model-facing
> `harness_improve` tool drives `create`/`plan`/`build`/`preview`/`diff`/`get`/
> `list`/`audit`/`cancel` only; a human must review the preview/diff and
> approve/apply on the creator console (`POST /creator/requests/:id/approve` and
> `/apply`). Approval is human-only (D3) and bound to the preview digest (D6
> apply re-checks the digest).

## The loop (with token budgets)

| Step | Do | Tool | Budget |
|---|---|---|---|
| 0. Classify | Name the contribution kinds and the plugin id; one sentence | reasoning | <=150 tokens |
| 1. Inspect | Read live plugins, skills, tools, config (secrets redacted) | `harness_inspect` | <=400 |
| 2. Design | Map each requested behavior to the smallest decorator set; list ids/slots | `harness-ui-contrib` tables | <=500 |
| 3. Write | Scaffold or edit only `src/shared/`, the entry, and the needed backend file | file tools / scaffold | <=1500 |
| 4. Build | Author `files` or a local source, then confined build/preview/diff | `harness_improve` `{ action: "build" }` / `preview` | <=300 |
| 5. Install | Human approves and applies the previewed digest on the console | console `/creator/requests/:id/approve` + `/apply` | <=300 |
| 6. Enable | Explicitly enable, then read the catalog | `harness_plugins enable` | <=200 |
| 7. Verify | Confirm the contribution and the visible outcome | catalog / `harness_inspect` | <=500 |
| 8. Report | Name files, ids, commands, result; stop | response | <=200 |

Stop at the first failing step and report the exact command and error. Do not
retry install/enable blindly.

## Step 0-2: choose metadata, not code

| Request shape | Smallest surface |
|---|---|
| "Add a panel/tab/card" | `@panel` on a `@model()` + `@uimodel()` class in `src/shared/` |
| "Add a page/screen" | `@page` on a model in `src/shared/` |
| "Do X at boot/session start" | `@flow` + an imperative `ctx.bus`/service registration disposed via `ctx.effect` |
| "Change colors for the plugin" | `@theme` + one scoped CSS file |
| "Add translations" | `@locale` + `{lang}.json` files |
| "Add a provider/model" | a service in `src/backend/` registered with `registerLlmProvider` (`harness-provider`) |
| "Add a build-time generator/doclet" | `@generator` on a class in `src/shared/` + the `generator` capability |
| "Click should do X" | `@uion`/`@uionclick` on the model field |
| "Add a tool/controller" | imperative bundle registration in `src/backend/` |

Rules: one contribution kind per requested behavior; namespace every id with
the plugin id (`notes.sidebar`, not `sidebar`); keep models in `shared/` so the
backend and UI agree.

## Step 3: minimum file set

```text
src/shared/<name>.model.ts     # decorated contribution(s)
src/shared/plugin.ts           # defineBundle({ name, contributions })
src/index.ts                   # exports shared + backend
src/backend/<name>.ts          # only for tools/services/controllers/providers
package.json                   # decaf.plugin apiVersion 2
```

Use the scaffold for a new package (`harness-plugin-publish` section 1) and add
files rather than rewriting the layout. Every imperative registration must be
pushed through `ctx.effect(...)`.

## Step 4-7: make it live

```text
npm run build
harness_plugins { "action": "install", "target": "<package dir or npm spec>" }
harness_plugins { "action": "list" }        # installed, enabled=false
harness_plugins { "action": "enable", "target": "<package name>" }
GET /plugins/ui-contributions               # revisioned catalog
harness_inspect                             # plugins, skills, tools, config
```

Verify the specific outcome, not just "enabled": the panel, page, flow step, theme or
locale is in the catalog with its ids and slot, or the provider/models appear in
`llmProviders` and `LlmSelector`. The web client does not mount plugin panels, pages or
themes generically today: say so instead of claiming a visible change. Then disable once and confirm the
contribution disappears within one catalog revision; re-enable to leave the
requested state.

## Worked example

Prompt: *"Add a Notes tab to the sidebar with an editable title and a dark
theme, and make it live."*

1. Classify: plugin `notes`; one panel, one theme.
2. Inspect: harness healthy; no `notes` plugin installed.
3. Design: `@panel({ id: "notes.sidebar", slot: "sidebar.right.pane.tab" })`;
   `@theme({ name: "notes-dark", stylesheets: ["./theme/notes-dark.css"] })`.
4. Write `src/shared/notes-panel.model.ts` and `notes-theme.ts`, the CSS file,
   import both in `src/shared/plugin.ts`, set the manifest capabilities
   `["panels", "models"]` (the `theme` alias also normalizes to `panels`).
5. `npm run build` -> exit 0.
6. `harness_plugins install target=<dir>` -> installed, disabled.
7. `harness_plugins enable target=@acme/notes` -> enabled, no error.
8. Verify: catalog has `panel:notes.sidebar` and `theme:notes-dark`.

Result: two decorated classes, one CSS file, one entry export, one manifest,
and the panel/theme are in the catalog with no host change.

## Guardrails

- Metadata over boilerplate: do not add a bundle for what a decorator already
  registers; use the bundle only for services/tools/controllers/events.
- Do not edit the host shell, the slot vocabulary, or other plugins.
- Do not write tests "to save time"; hand verification to the Tester.
- Never put secrets in a model, skill, prompt, manifest, or example. Use
  `settings.fields[].envVar` + `type: "secret"`.
- Same `kind`+`id` replaces; cross-plugin collisions fail activation, so scope
  ids.
- Ask before enabling process trust. If the request is only to author, stop
  before install/enable. Never approve/apply a creator request yourself: human
  review on the creator console is required.
- Report the exact files, ids, commands, and result. If blocked, name the
  blocker and the owner.

Token budget: a typical request spends ~3-4k tokens total, under 1.2k on this
skill when the specialist section is not needed. Prefer one specialist skill
per request; do not load the whole suite.
