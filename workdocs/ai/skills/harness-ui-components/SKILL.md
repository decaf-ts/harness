---
name: harness-ui-components
description: Make any harness UI component - search before creating, pick the plugin that owns it, name it, lay out its folder, style it, and reuse menus, dialogs and transport. Use when creating, placing or changing a component, screen or panel - "create a component", "plugin screen", "add a panel", "criar componente", "tela do plugin", "novo painel", "onde fica o componente". Do NOT use for settings pages and settings models (harness-settings), how a plugin declares itself or its backend (harness-plugin), component internals of the decaf library (decaf-angular-component), or styling details (decaf-angular-styling).
---

# Harness UI components

**Mandatory order**, root `AGENTS.md`, "Creating or changing a plugin": this skill before any file, then `../harness-plugin/references/decorators.md`, and the structure test when done.

**This skill answers: how do I make a component?** What a plugin is and how it declares itself: `harness-plugin`. How to make a settings page: `harness-settings`. Which shared harness component goes in a screen and which inputs and outputs it takes: `harness-ui` (`../harness-ui/SKILL.md`).

Owner rule (`workdocs/ai/project/instructions.md`, Decisions): **a plugin owns its UI.** `src/frontend` is only the app shell. This wins over page or plugin skills that say otherwise.

| You are about to | Read first |
|:--|:--|
| Write any component | [which-component](./references/which-component.md): what we already have, when to wrap, when a new one is allowed |
| Add a menu, a selector, a confirmation or a large panel | [menus-and-dialogs](./references/menus-and-dialogs.md) |
| Load or save data | [transport](./references/transport.md) |
| Write a component, a layout or a handler: its decorators | skill `harness-plugin`, [decorators](../harness-plugin/references/decorators.md) |
| Attach a panel to a slot | skill `harness-plugin`, "Where each side registers" |
| Show or edit something the server keeps | skill `harness-plugin`, `references/feature-end-to-end.md`: the model is the one in `src/shared`, never another one here |

## Search before writing (mandatory)

No component is written before these four searches, in this order. Stop at the first that serves:

1. **The screen itself.** Look at the screen you are changing and its neighbours: something similar there is the one to use. Same element, other content.
2. **The harness.** `plugins/*/src/ui`, `plugins/core/src/ui` (shared components are exported by `@decaf-ts/harness-core/ui/common` or `@decaf-ts/harness-core/ui`) and what is still in `src/ui`.
3. **The library.** `@decaf-ts/for-angular` and its entries.
4. **What an existing one becomes when wrapped**: the base element inside, our part on top.

Only then a new one, after telling the owner its name, what it shows and why the four searches failed. The report lists what was reused and where.

## Where it goes

| The component | Folder | Import |
|:--|:--|:--|
| Belongs to a plugin's capability (the normal case) | `plugins/<id>/src/ui/components/<name>/` | `@decaf-ts/harness-<id>/ui` |
| Serves many plugins | `plugins/core/src/ui/components/<name>/` (or `undrawn/<name>/` when no route, slot or template draws it yet); `components/settings/` only for what was made for settings | `@decaf-ts/harness-core/ui/common` when every plugin takes it, else `@decaf-ts/harness-core/ui` |

`plugins/core` holds the settings components, the PIN, the plugin shell, the slots (`@decaf-ts/harness-core/ui/slots`, sources in `plugins/core/src/ui/slots`, outlet in `components/slot-outlet/`), the shared components, services and contracts of `@decaf-ts/harness-core/ui/common` (`plugins/core/src/ui/common.ts`), the undrawn components (`plugins/core/src/ui/undrawn`) and the token stylesheets (`plugins/core/src/ui/styles`). `ui/common` takes no settings component, and the light entries `ui/slots`, `ui/menu` and `ui/markdown` import nothing of the core outside their folders. Putting another kind in core widens what `plugins/core/AGENTS.md` says it holds, so tell the owner first.

```
plugins/<id>/src/
  shared/     isomorphic contracts, DTOs, models; no node:*, @nestjs/*, @angular/*
  backend/    server side
  ui/         Angular only
    plugin.ts, panels.ts, shell.ts   what the application loads at start: no component
    public-api.ts                 the ./ui entry
    components/<name>/            one folder per component
    transport/                    injection token + default HTTP client
    services/  helpers/  i18n/
```

- `ui/` imports `../shared`, `@decaf-ts/harness/shared`, `@decaf-ts/harness-core/ui/common`, the core entries (`/ui`, `/shell`, `/slots`, `/menu`, `/markdown`), the `@harness/*` entries still under `src/ui`, `@decaf-ts/for-angular*` and another plugin's `ui`. Never a `backend/`, never `src/frontend`: take API base, token and ids as inputs or injection tokens.
- What must last goes through the transport to the server (skill `harness-plugin`, `references/persistence.md`). Browser storage is only for the look of this browser and unsaved drafts; tabs and panes of the right panel live in the memory of the page.

## Colours of a state

Keyboard focus (`focus-visible:outline-*` and the focus rings of menus, selectors and rows) takes `--dcf-harness-color-brand-primary` - the theme's brand purple, replaced by every palette. The focus border of the composer and of form fields stays the grey `--dcf-harness-alias-border-focus` (a decision the owner left open, TICKET-23-12-2026-01).

## Icon-only buttons and tooltips

An icon-only button names itself with the kit tooltip `[ngx-decaf-tooltip]` (`DcfTooltipDirective`),
never with a native `title` or `[title]`. Keep the accessible name (`ariaLabel`/`aria-label`); the
directive describes the control and leaves its own name untouched.

```html
<ngx-decaf-button
  type="button"
  [unstyled]="true"
  [ariaLabel]="'harness.git.comment.add' | translate"
  [ngx-decaf-tooltip]="{ text: ('harness.git.comment.add' | translate), limit: 0, position: 'bottom' }"
  (clickEvent)="commentRequest.emit()"
>
  <ngx-decaf-icon name="message" [size]="13" aria-hidden="true" />
</ngx-decaf-button>
```

- `limit: 0` shows the balloon for any text length; the default `limit` of 30 hides short labels.
- A parent element must not carry a native `title` over a kit tooltip: the browser shows the native
  one on top of the balloon. Put the text on the control that needs it (or a `[ngx-decaf-tooltip]` on
  that control) and leave the ancestor without `title`.
- The directive removes its balloon on destroy, so a row that leaves a virtualised list leaves no
  tooltip behind.
- `tests/unit/structure/icon-button-tooltips.test.ts` fails on an icon-only button in any plugin
  template that uses a native `title`; its pending table of older offenders outside `plugins/git`
  only goes down.

## Folder and names

Copy the structure of `plugins/core/src/ui/components/settings/tabs/`: `<name>.component.ts` (`@Dynamic()`, standalone, `OnPush`, `templateUrl`, `styleUrl`), `.component.html`, `.component.scss`, `theme.ts` (`I...Theme` interface and a `as const satisfies` class map), `.component.spec.ts` (`decaf-angular-testing`), `README.md`, and one `export { ... } from` line in `public-api.ts`.

- **Folder and files** never repeat `harness` or the plugin name: inside a plugin a component is named only by what it is (`card`, `list`, `item`).
- **Class**: `Dcf` + `Harness` + the plugin as its folder is named (`Providers`, not `Provider`) + what it is + type (`Component`, `Directive`, `Service`, `Pipe`, `Guard`). `plugins/core` leaves `Core` out and takes the grouping folder, if any.
- The `Page` suffix is only for routed pages (`src/frontend`); a screen built as a component is a `Component`. A routed page is a page model, `src/frontend/src/app/pages/<name>/<Name>Page.ts` with the class `<Name>Page`; the suffix `PageModel` is not used in new files.
- **Selector**: the kebab name with `ngx-decaf-` instead of `Dcf`. Interfaces and theme constants take no `Dcf`.

| File | Class | Selector |
|:--|:--|:--|
| `plugins/providers/src/ui/components/list/list.component.ts` | `DcfHarnessProvidersListComponent` | `ngx-decaf-harness-providers-list` |
| `plugins/core/src/ui/components/settings/card/card.component.ts` | `DcfHarnessSettingsCardComponent` | `ngx-decaf-harness-settings-card` |

These rules apply to what is created now and win over the `decaf-*` skills for names. The selector of a component of a plugin always follows them, an older one too: the structure test refuses another. Other older names stay, as does what is still in `src/ui`: they are public API, so never rename them as a side task and never copy them.

## Wiring a new plugin `ui/`

The app compiles the source. References: `plugins/dummy/src/ui` (the smallest; only an example, so it is not in the files below) and `plugins/terminal/src/ui`, imported as `@decaf-ts/harness-terminal/ui`, guarded by `tests/unit/structure/plugin-structure.test.ts`.

| File | Add |
|:--|:--|
| `src/frontend/tsconfig.json`, `src/frontend/tsconfig.spec.json`, `src/frontend/src/app/plugins/tsconfig.browser-app.json` | in each `paths`: `@decaf-ts/harness-<id>/ui` to `src/ui/public-api.ts`, `.../ui/shell` to `src/ui/shell.ts` and `.../shared` to `src/shared/index.ts` |
| `src/frontend/src/app/plugins/tsconfig.browser-app.json` | the plugin `src/ui/**/*.ts` and `src/shared/**/*.ts` in `include`, `src/ui/**/*.spec.ts` in `exclude` |
| `src/frontend/src/tailwind.css` | `@source "../../../plugins/<id>/src/ui/**/*.{html,ts}";` |
| `plugins/<id>/tsconfig.json` | `src/ui` in `exclude` |
| `plugins/<id>/package.json` | Angular, `@decaf-ts/for-angular` and other ui-only packages as optional peers |

The specs need no wiring: `tsconfig.spec.json` and `angular.json` already take `plugins/*/src/ui/**/*.spec.ts`.

Example of what a plugin owns: the chat. `plugins/chat` holds every element of the conversation
(`ngx-decaf-harness-chat` and its parts, such as `ngx-decaf-harness-chat-composer`, in
`src/ui/components/<name>/`), its services and tokens, and the contracts others may read
(`@decaf-ts/harness-chat/shared`). The page that places it binds it: `plugins/workspaces/src/ui/components/chat/`.

## What stays in `src/ui`

Every screen lives in the plugin that owns it (`plugins/<id>/src/ui`, `@decaf-ts/harness-<id>/ui`) or in the shared core plugin (`plugins/core/src/ui`: `@decaf-ts/harness-core/ui/common`, `@decaf-ts/harness-core/ui`, and slots in `plugins/core/src/ui/slots` / `@decaf-ts/harness-core/ui/slots`; styles in `plugins/core/src/ui/styles`). `src/ui` holds only what belongs to no plugin: the Storybook mock app (`stories/`, `@harness/stories/*`) and test support (`testing/`, `@harness/testing/*`). Never import through `@decaf-ts/for-angular/...` library entries. Do not add a new capability to `src/ui`, and a new root entry needs the owner's word.

- Side menu of the Workspace: every section is `ngx-decaf-harness-workspaces-pinned` (Pinned, Agents with `agents`, Orchestrations) or `ngx-decaf-harness-workspaces-conversations` (Sessions), owned by `plugins/workspaces/src/ui/components`; a new section reuses one of them instead of a new component.

## Styling

- Tailwind utilities only, in `theme.ts` or the template. No BEM or semantic class names, no `styles:` metadata, no `style` attributes, no hex/rgb.
- Colours: `var(--dcf-harness-*)` tokens of `plugins/core/src/ui/styles/tokens.css` (they flip under `.dcf-palette-dark`), or Tailwind palette tokens with the `dark:` pair. Never `prefers-color-scheme`.
- New classes and hooks use the `dcf-` prefix. Library components before native elements.
- **A library component is changed only through variables** (`plugins/core/src/ui/styles/variables.css` or `tokens.css`): never restyle an input, select, checkbox, button, card, menu or `ion-*` element. When no variable serves, the change belongs in the library.

## Prompt Studio dashboard and file dialogs

The Prompt Studio screen (`plugins/prompt-studio/src/ui/components`) owns three components added
with the dashboard and export/import spec; read each README before changing them:

- `dashboard` (`ngx-decaf-harness-prompt-studio-dashboard`): project totals, completions by model
  and provider as two bar charts with legends, tokens and spend per local day for 30 days (one
  series per currency), latest completion, unpriced note (singular for one), total spend amounts
  separated by `, `, and the empty project view with "New Prompt", "Import Project" and
  "Import Forge Project" (same picker and route; import notices listed).
- `export-prompt` (`ngx-decaf-harness-prompt-studio-export-prompt`): "How to display variables?"
  (Value/Name) and txt/csv/xlsx/json; opened from Preview and the workspace completions actions.
- `export-completions` (`ngx-decaf-harness-prompt-studio-export-completions`): "Apply search and
  filters" (disabled with "No search or filters active..."), the include flags, csv/xlsx/json and
  the single-completion export opened from a completion card or its dialog.

The file picker and download of project files and exports go through
`plugins/prompt-studio/src/ui/helpers/project-import.ts` and `helpers/download.ts`; the picker is
built in script so no native `<input type="file">` sits in a template. "Import Forge Project"
(`prompt-studio-project-import-forge` in the project panel, `prompt-studio-dashboard-import-forge`
in the empty view) submits a Promptmetheus Forge export through that same picker and import
route; `promptStudioImportNoticeText` translates each import notice code.

The evaluator form's code type (`evaluator-form`, spec `prompt-studio-code-evaluator`) draws
`ngx-decaf-harness-text-editor` with `path="evaluate.js"` and the starting example of the evaluate
function; the evaluator list confirms a code evaluator with
`ngx-decaf-harness-chat-code-block` (code block from core `ui/common`) before turning it on,
sends `confirmCode: true` with the confirmed row's `baseUpdatedAt`, and reloads the row after a
stale `409`. Both `evaluator-form` (on the Code field) and `evaluator-list` (when a code
evaluator is listed) read `transport.codeSandbox()` (`GET /prompt-studio/code-sandbox`, `{ bwrap,
networkIsolated }`) and show `harness.promptStudio.evaluators.codeNetworkNotice` (en/pt:
"Network is not isolated..." / "A rede não está isolada...") when `networkIsolated` is false —
the sandbox fell back to Bubblewrap without the network namespace or to isolated-vm alone; the
code still runs inside the isolated-vm isolate with no network API. The backend runner and
sandbox paths are documented in `plugins/prompt-studio/README.md`.

## Before reporting done

- No model or interface repeats one of `src/shared`; no component repeats one we have; every new one was told to the owner.
- `tests/unit/structure/plugin-structure.test.ts` passes: export, template, spec, README, `@Dynamic`, selector and wiring of each
  component. Its table of pending work only goes down, and a new plugin starts at zero. How to run only it: skill `harness-plugin`,
  [decorators](../harness-plugin/references/decorators.md), The test.
- **A new or changed component leaves with its documentation, in the same change:** its `README.md` (what it is, inputs, outputs,
  handlers, behaviour, gotchas) and the skill that names it: the list of shared components here, and the slots, settings or
  models of `harness-plugin` and `harness-settings` when it touches them. No skill covers it: add it to the closest one, or
  create one. An internal fix that changes nothing for who uses it needs neither.
- The spec ran: check its name in the output of `npm run test:frontend`.
- Frontend typecheck and `npm run lint` pass.
- Looked at in the running application, light and dark, wide and 390 px; report it in words and delete the screenshot.
- A page that needs a workspace while none exists draws `ngx-decaf-harness-workspaces-first` (`plugins/workspaces/src/ui/components/first`), which opens the new-workspace dialog at once (the dialog preselects Default unless the catalog has it archived, and omits `projectId` on Create unless the person chose a project or a `folder`/`repository` suggestion is shown; `plugins/workspaces/src/ui/components/harness-new-workspace-dialog/README.md`); the Orchestration entry uses it.
