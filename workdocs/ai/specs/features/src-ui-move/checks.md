# What is left of `src/ui` goes to the plugins: checks

Build: `npm run lint`; `npx tsc -p tsconfig.json --noEmit`; `npx tsc -p src/frontend/tsconfig.app.json --noEmit`; `npx tsc -p src/frontend/tsconfig.spec.json --noEmit`; `npx tsc -p src/frontend/src/app/plugins/tsconfig.browser-app.json --noEmit`; `npm run storybook:types`
Run same: `node workdocs/ai/specs/features/src-ui-move/evidence/compare-ui.mjs --root . --from $(cat workdocs/ai/specs/features/src-ui-move/evidence/part-base) --meant workdocs/ai/specs/features/src-ui-move/evidence/meant.txt`
Run homes: `npx vitest run tests/unit/structure tests/unit/frontend/harness-ui --reporter=verbose`
Run menu: `npm run test:frontend -- '../../../plugins/workspaces/src/ui/**/*.spec.ts' 'src/app/components/**/*.spec.ts'`
Run page: `npm run test:frontend -- '../../../plugins/{core,files,git,terminal,workspaces}/src/ui/**/*.spec.ts'`
Plan: `workdocs/ai/specs/features/src-ui-move/plan.md`

17 checks in 5 slices · 5 one-way doors · 0 open

`evidence/part-base` holds the commit a part starts from; the implementer of the part writes it before the first edit. C1 to C5 are proven again at the end of every part. A difference that is meant (a template written twice today and once after the split, a selector a rule refuses) is a line of `evidence/meant.txt`
with its reason, and the reviewer judges each one.

## Checks

### S1 - nothing changes for a person

**C1** - Test ids, texts, roles, elements, storage keys and routes are the same, each as many times (AC 1)
Proof: run same | same test id
Proof: run same | same text
Proof: run same | same role or name
Proof: run same | same element
Proof: run same | same storage key
Proof: run same | same route

**C2** - Every spec title that existed exists (AC 2)
Proof: run same | same test title

**C3** - The whole front-end run passes; what fails is only what failed at `part-base`, by name (AC 2, 6)
Proof: `npm run test:frontend`

**C4** - The first load gains at most 5 kB; no lazy screen is in it (AC 3)
Proof: `node workdocs/ai/specs/features/src-ui-move/evidence/first-load.mjs build/part-before build/part-after --limit 5120`

**C5** - Classes and selectors are the same, but for the selectors the structure rules refuse, listed in the report (AC 1, 4)
Proof: run same | same classes
Proof: run same | same selector

### S2 - the side menu

**C6** - The sections are components of `plugins/workspaces`, each with template, theme, spec and README; the application holds none (AC 5)
Proof: run homes | ✓ the side menu of the Workspace is in its plugin

**C7** - The list does what it did, in one workspace and in all: the 95 tests of today, moved with their titles (AC 6)
Proof: run menu | ✓ HarnessWorkspaceSessionsList

**C8** - Settings and the Workspace draw the same actions, in icons, in a list and in the rail (AC 6, 7)
Proof: run menu | ✓ DcfHarnessWorkspacesActionsComponent draws the same actions in icons, in a list and in the rail

### S3 - the rest of the Workspace

**C9** - No plugin but `workspaces` names `WorkspaceService`, and its files are there (AC 8)
Proof: run homes | ✓ only the workspaces plugin and the application name WorkspaceService

**C10** - Files, git and terminal follow the open page by the contract (AC 9)
Proof: run page | ✓ TerminalPlugin holds the stream and the tabs of the server only while it is on
Proof: run page | ✓ provideHarnessPlugins draws the screen with the injector of the plugin

### S4 - the core

**C11** - The core imports no plugin beyond its list of today, and what two plugins take is in it (AC 10)
Proof: run homes | ✓ no plugin takes a new one

**C12** - The build serves the same icons and compiles the same styles (AC 11)
Proof: `diff -r --exclude=README.md build/part-before/browser/assets build/part-after/browser/assets`
Proof: run homes | ✓ [C1] angular.json styles and compiled cascade order

### S5 - the old place ends

**C13** - `src/ui` has only `agent`, `stories` and `testing` (AC 12)
Proof: run homes | ✓ src/ui holds only what belongs to no plugin

**C14** - Nothing names `@harness/ui` or `@harness/files` (AC 13)
Proof: run homes | ✓ nothing names the entries of the old place

**C15** - Every plugin follows the structure rules with an empty table of pending work (AC 5, 12)
Proof: run homes | ✓ every plugin of the folder follows the rules

**C16** - The links between plugins are the ones of the list, and the list has none that is gone (AC 14)
Proof: run homes | ✓ no plugin takes a new one

**C17** - The module map and the documents name the new places; `UNUSED.md` lists what the agent folder holds (AC 15, 16)
Proof: run homes | ✓ C7 AGENTS module map lists src/ui and every plugins directory
Proof: run homes | ✓ C36 the agent folder holds only what UNUSED.md lists

## Coverage

| Set (size) | Member -> proof | Unproven |
| --- | --- | --- |
| parts (4) | 1 C1-C8 · 2 C1-C5, C9, C10 · 3 C1-C5, C11, C12 · 4 C1-C5, C13-C17 | - |
| doors (5) | 1 C11 · 2 C9, C10 · 3 C4, C8 · 4 C4 · 5 C13 | - |
| what must be the same (9 kinds) | test id C1 · text C1 · role or name C1 · element C1 · storage key C1 · route C1 · test title C2 · classes C5 · selector C5 | - |
| states of the side menu (5) | icons C8 · list C8 · rail C8 · one workspace C7 · all workspaces C7 | - |
| `src/ui` folders that stay (3) | agent C13, C17 · stories C13 · testing C13 | - |

## Swept

- validation: n/a - nothing is entered or parsed anew
- failure modes: C7, the load, archive and restore failures the list already tests
- idempotency: n/a - no write changes
- authorization: existing - the token goes by the same client; C1 holds the routes
- concurrency: C7, the notices that arrive during a load
- data lifecycle: C1, the storage keys: a draft or a queue kept before the move is read after it
- dependency failure: C10, a plugin that is off
- state transitions: C7, C8
- observability: n/a - nothing is logged anew

## Handoff

- **Settled mid-build:** none
- **Dispatched:** none
- **Boundary:** none
- **Abandoned:** `undrawn` parts of the conversation in the chat plugin: its rules of colour and radius refuse them (`evidence/TRIAL.md`)
- **Walked:** none; the owner looks at the application, `plan.md` is a move and draws no new screen
