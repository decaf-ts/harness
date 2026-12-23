> 2026-12-23: no longer holds for the chat, which is its own plugin (`plugins/chat`), not part of one `plugins/harness-ui` (`STATE.md`, AD-074).

# Plugin-owned UI packaging (terminal as pilot)

- Date: 2026-12-21
- Status: proposal, pending review
- Scope: how the harness UI is packaged and where each component lives, so that a
  consumer can import one capability (for example the terminal) on its own, the
  way `@decaf-ts/for-angular/<entry>` works today.

## 1. Problem

Two organisation problems, observed in the current checkout.

### 1.1 The UI cannot be consumed from outside

`@decaf-ts/for-angular` is one library project that publishes one npm package
with 21 secondary entry points (`src/<entry>/ng-package.json`, imported as
`@decaf-ts/for-angular/<entry>`). The harness intended the same for `src/ui`,
but stopped halfway:

- `src/ui/{agent,files,gen-ui,harness,slots,terminal}` each have an
  `ng-package.json` and a `public-api.ts` (secondary-entry shape).
- There is no primary entry (`src/ui/ng-package.json`), no library project that
  runs ng-packagr, and no `exports` entry for the UI in any `package.json`
  (`@decaf-ts/harness` exports only `.`, `./cli`, `./sdk`, `./shared`).
- The `@harness/*` aliases exist only in `src/frontend/tsconfig*.json`. They
  work for the app shell and for nothing else.

### 1.2 Each capability is split across three or four places

Using the terminal as an example:

| Location | Content |
|:--|:--|
| `plugins/terminal/src/backend`, `shared` | backend, contracts, models |
| `plugins/terminal/src/ui/index.ts` | only re-exports models from `shared`; no component |
| `src/ui/terminal/` | the real Angular component, PTY client and session fold |
| `src/frontend/src/app/plugins/terminal-panel.registration.ts` | the wiring |

The same pattern repeats:

- `files`, `gen-ui`, `memory`, `modlens`, `workflow`, `dummy`: `src/ui/index.ts`
  only re-exports models from `shared`.
- `board`, `projects`, `providers`, `runners`, `workspaces`, `cost`, `evals`,
  `studio-*`: no UI in the plugin; their screens live in
  `src/ui/harness/{board,projects,providers,runners,workspaces,...}`.
- `browser` is the exception: a real component inside the plugin
  (`plugins/browser/src/ui/browser-panel.component.ts`), against the current
  "every component in `src/ui`" rule.
- The shell imports plugin subpaths directly (`@decaf-ts/harness-*/ui`,
  `@decaf-ts/harness-files/shared`).
- `plugins/terminal/src` also keeps root-level shims (`contracts.ts`,
  `errors.ts`, `config.ts`, `interactions.ts`, `http/`, `services/`, `tools/`,
  `models/`) duplicating `shared/` and `backend/`.

Root cause: the current rule (`AGENTS.md`, `workdocs/ai/project/instructions.md`:
"every UI component in `src/ui`; the plugin keeps backend, models and
registration") cuts every capability in half. The plugin is not self-contained,
and the UI library depends on plugin models.

## 2. Decision proposed

**Every package, the harness core included, follows one contract: a plugin owns
its UI.** Each plugin package has up to three layers with fixed names and roles:

| Layer | Role | Build | Export |
|:--|:--|:--|:--|
| `src/shared/` | isomorphic contracts, DTOs, models, errors | tsc | `./shared` |
| `src/backend/` | Node/Nest services, controllers, tools, bundle | tsc | `./backend` (and `.` for the loader) |
| `src/ui/` | Angular components, transports, helpers | ng-packagr | `./ui` |

Each layer is optional, but when present it has this name and this role.

Inside `ui/`, every component follows the `decaf-angular-component` skill:
`components/<name>/` with `<name>.component.{ts,html,scss,spec.ts}`, `theme.ts`
and `README.md`.

The core UI (shell, chat, agent, slots, theme, styles, testing) also becomes a
plugin package: `plugins/harness-ui` (`@decaf-ts/harness-ui`), UI only. Only the
host stays at the repository root, because the plugin loader (`src/plugins`) and
the server (`src/server`) are what load plugins; a plugin cannot contain its own
loader.

Target layout:

```
plugins/harness-ui/        @decaf-ts/harness-ui   core UI: shell, chat, agent, slots, theme
plugins/gen-ui/src/ui/     renderer and components now in src/ui/gen-ui
plugins/files/src/ui/      browser and preview now in src/ui/files
plugins/terminal/src/ui/   terminal now in src/ui/terminal
plugins/<x>/src/ui/        screens now in src/ui/harness/{board,projects,providers,runners,workflow,memory,...}
src/                       host only: shared, core, server, plugins, sdk, acp, cli
src/frontend/              app only: routes, registrations, boot, i18n
src/ui/                    removed
```

## 3. Terminal as the pilot

### 3.1 Folder

```
plugins/terminal/                          @decaf-ts/harness-terminal
├─ package.json
├─ README.md, AGENTS.md
├─ tsconfig.json                           tsc: src/shared + src/backend (exclude src/ui)
└─ src/
   ├─ index.ts                             "."  -> shared + backend (loader entry)
   ├─ shared/                              isomorphic: runs in Node and in the browser
   │  ├─ index.ts
   │  ├─ contracts.ts                      PTY DTOs: TerminalPtySnapshotFrame, ...
   │  ├─ errors.ts
   │  ├─ interactions.ts
   │  ├─ constants/
   │  └─ models/  TerminalSettings, TerminalInteraction
   ├─ backend/                             Node/Nest, loaded by the host only
   │  ├─ index.ts, bundle.ts
   │  ├─ config.ts                         TerminalEnvironment (moved out of shared/)
   │  ├─ http/TerminalController.ts        /terminal/pty/* endpoints
   │  ├─ pty/TerminalPtyService.ts
   │  ├─ services/  Approval, Interaction, Questions, Surface
   │  └─ tools/ask-user-question.tool.ts
   └─ ui/                                  Angular, ng-packagr -> "./ui"
      ├─ ng-package.json, public-api.ts, README.md
      ├─ components/
      │  └─ terminal/
      │     ├─ terminal.component.ts/.html/.scss/.spec.ts
      │     ├─ theme.ts
      │     └─ README.md
      ├─ transport/
      │  ├─ terminal-pty.transport.ts      TerminalPtyTransport interface + injection token
      │  └─ terminal-pty.client.ts(+spec)  default HTTP implementation (talks to backend/http)
      ├─ helpers/terminal-session.ts(+spec)
      └─ testing/xterm.stub.ts
```

### 3.2 Allowed imports

```
ui/  ───────► shared/  ◄─────── backend/
 │                                 │
 ├─► @decaf-ts/for-angular(/terminal)   ├─► @nestjs/common, @decaf-ts/for-nest
 ├─► @angular/*, @ngx-translate/core     └─► @decaf-ts/harness-plugin-sdk
 └─► @decaf-ts/harness-ui/*  (core UI)
ui/ ──✗──► backend/      shared/ ──✗──► ui/, backend/, node:*, @nestjs/*, @angular/*
```

`@decaf-ts/harness-ui` never imports another plugin; plugins may import it.

### 3.3 `package.json`

```jsonc
{
  "name": "@decaf-ts/harness-terminal",
  "exports": {
    ".":         "lib/  (shared + backend, tsc)",
    "./shared":  "lib/shared (tsc)",
    "./backend": "lib/backend (tsc)",
    "./ui":      "dist/ui (ng-packagr, fesm2022)"
  },
  "dependencies": {                       // used by shared/
    "@decaf-ts/core": "...", "@decaf-ts/decoration": "...",
    "@decaf-ts/decorator-validation": "...", "@decaf-ts/db-decorators": "...",
    "@decaf-ts/ui-decorators": "...", "reflect-metadata": "..."
  },
  "peerDependencies": {                   // used only by backend/ or only by ui/
    "@nestjs/common": "...", "@decaf-ts/for-nest": "...",
    "@decaf-ts/harness-plugin-sdk": "...", "@decaf-ts/logging": "...",
    "@angular/core": "...", "@angular/common": "...",
    "@decaf-ts/for-angular": "...", "@ngx-translate/core": "...",
    "@xterm/xterm": "...", "@xterm/addon-fit": "...",
    "@decaf-ts/harness-ui": "..."
  },
  "peerDependenciesMeta": { /* every peer above: { "optional": true } */ }
}
```

### 3.4 Three consumers

```ts
// 1. Harness host (Node): the loader loads "." -> the bundle registers controller, PTY, tools
//    plugins.enabled = ["@decaf-ts/harness-terminal"]

// 2. Harness app (src/frontend): wiring only
import { TerminalComponent } from "@decaf-ts/harness-terminal/ui";
// the registration binds it to the right-panel slot; default transport = host HTTP

// 3. Third-party Angular app, no harness, its own backend
import { TerminalComponent, TERMINAL_PTY_TRANSPORT } from "@decaf-ts/harness-terminal/ui";
providers: [{ provide: TERMINAL_PTY_TRANSPORT, useClass: MyWebSocketPty }]
// npm does not install Nest (optional peer); the app already has Angular and for-angular
```

### 3.5 Changes required in the current terminal

1. `shared/config.ts` uses `LoggedEnvironment` from `@decaf-ts/logging` and is
   server configuration: move it to `backend/config.ts`, so `shared/` drops
   `logging`.
2. `shared/models` use `@pk`/`@table` from `@decaf-ts/core`: it stays in
   `dependencies` because it is isomorphic and `@decaf-ts/for-angular` already
   depends on it. To confirm in the spec.
3. The `./ui` export points today at the tsc build (`lib/esm/ui`); it moves to
   the ng-packagr output.
4. The transport is only an `input()` today; add an injection token
   (`TERMINAL_PTY_TRANSPORT`) so a consumer swaps it through DI.
5. Remove the root-level shims in `plugins/terminal/src`.
6. Move `src/ui/terminal/*` to `plugins/terminal/src/ui/`.
7. `@xterm/*` leaves the root `package.json` and becomes an optional peer of the
   plugin.

## 4. Why this choice

### 4.1 A plugin owns its UI, instead of a central UI library owning all screens

Alternative rejected: keep every component in a central UI library and leave
plugins with `shared` only.

- A capability is one unit to enable, test, version and publish. Splitting it
  between `plugins/<x>` and `src/ui/<x>` makes every change touch two packages
  and lets them drift (today the plugin `ui/` folders are empty re-exports).
- A consumer that wants the terminal imports one package, not a UI library plus
  the plugin that holds its models.
- It already happens in `browser`; the rule matches the code that works instead
  of the rule that is being bypassed.

### 4.2 A `ui/` folder, instead of `components/`, `services/`, `helpers/` flat next to `shared/` and `backend/`

Not strictly required, but kept because it is a build and import boundary, not
only tidiness:

1. **Compiler.** `shared/` and `backend/` compile with tsc for Node; the UI
   compiles with ng-packagr. One folder means one `exclude: ["src/ui"]` in the
   plugin tsconfig and one `ng-package.json`. Flat folders need one exclude per
   folder, and every new folder is an exclude someone forgets.
2. **Name clash.** `backend/` already has `services/`. An Angular `services/` at
   the same level invites importing a Nest service into the browser.
3. **Export.** One folder equals one subpath (`./ui`) and one `public-api.ts`.
   Flat, the entry would sit in `src/` next to the backend `index.ts`.
4. **Lint boundary.** `eslint.config.js` has one `no-restricted-imports` block
   per folder. With `ui/` the rule is one line ("only `../shared`, never
   `../backend`"); flat, it is four identical blocks.

### 4.3 The core UI is a plugin too, but the host stays at the root

The core UI follows the same contract (`plugins/harness-ui`), so there is no
special case. The host does not move: `src/plugins` (the loader) and
`src/server` are what load plugins, and a plugin cannot contain its own loader.

### 4.4 One package per plugin, dependencies split by layer

Alternative rejected: separate `-ui` packages per plugin (for example
`@decaf-ts/harness-terminal-ui`). It doubles the package count and reintroduces
the split in 4.1.

Cost of a single package: a consumer that installs it for the UI alone would
also download the backend dependencies (`@nestjs/common`,
`@decaf-ts/for-nest`, ...), and a backend-only host would download Angular.
The bundle is not affected: the import is `./ui` only, and the lint boundary
keeps Nest out of the browser build. The cost is install weight only.

Mitigation: split dependencies by the layer that uses them.

| Kind | Declared in | Examples |
|:--|:--|:--|
| used by `shared/` | `dependencies` | `@decaf-ts/decorator-validation`, `decoration`, `ui-decorators`, `reflect-metadata` |
| used only by `backend/` | optional `peerDependencies` | `@nestjs/common`, `@decaf-ts/for-nest`, `integrations`, `logging` |
| used only by `ui/` | optional `peerDependencies` | `@angular/*`, `@decaf-ts/for-angular`, `@ngx-translate/core`, `@xterm/*` |

A missing optional peer is not installed and raises no error.

| Consumer | What it already has | What npm installs from the plugin |
|:--|:--|:--|
| Angular app using only the UI (no harness, own backend or none) | Angular, for-angular | `dependencies` + UI peers it already has |
| Node host using only the backend | Nest, for-nest | `dependencies` + backend peers it already has |

This holds only with two contract rules:

1. **`shared/` uses isomorphic packages only.** If a `shared/` model used
   something from `for-nest`, that package would land in `dependencies` and the
   UI-only consumer would download it.
2. **No `ui/` component hardcodes the harness backend.** Any component that
   talks to a server receives its transport by input or provider; the HTTP
   client is only the default. The terminal already has the `transport` input;
   it gains a DI token.

Remaining risk: optional peers are not checked at install time. A host with the
wrong Nest version fails at boot, not at `npm install`. The integration test
that boots the host with the plugins enabled catches it.

## 5. Enforcement (proposed checks)

- Import boundaries per layer in `eslint.config.js`, covered by
  `tests/unit/structure/import-boundaries.test.ts`: `ui/` never imports
  `backend/`; `shared/` imports no `node:*`, `@nestjs/*`, `@angular/*`;
  `@decaf-ts/harness-ui` imports no plugin.
- A structure test over every `plugins/*/package.json`: no package imported only
  by `backend/` or only by `ui/` is listed in `dependencies`.
- Every `ui/components/<name>/` has `theme.ts`, `README.md` and a spec.
- `src/frontend` declares no component (wiring only).
- `ng-packagr` builds every `plugins/*/src/ui` entry, and a fixture Angular app
  with no harness imports `@decaf-ts/harness-terminal/ui` and builds.

## 6. Impact and rollout

- Around 6 UI entries and about 119 components under `src/ui` move; aliases,
  ng-packagr build, lint boundaries, tests, `AGENTS.md`,
  `workdocs/ai/project/instructions.md` (its "every UI component lives in
  `src/ui`" decision is reversed) and `PARITY.md` change with them.
- Proposed order: write a `spec-lean` spec with this contract and its checks;
  migrate the terminal as the pilot; then migrate the rest plugin by plugin, with
  `plugins/harness-ui` (core UI) and the boundary cases `gen-ui` and `files`
  after the pilot validates the build.

## 7. Open points for review

1. Name of the core UI package: `@decaf-ts/harness-ui` under
   `plugins/harness-ui`.
2. Confirm that `@decaf-ts/core` (used by `shared/` models) is acceptable as a
   hard dependency for a UI-only consumer.
3. Whether optional peers are enough, or Angular and Nest dependencies should be
   enforced by a post-install check.
4. Whether `plugins/harness-ui` is loaded by the plugin loader (UI
   contributions through a manifest) or is only a workspace package consumed by
   `src/frontend`.
