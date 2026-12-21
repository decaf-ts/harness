# At-file UI into harness UI

**Approved**: 2026-12-21 - user: "traz a pasta toda de for angular, vou deletar de lá depois, já ajusta os imports" (team mode: plan review waived; verification is the team reviewer's)

## Problem

The at-file (`@path`) UI of the files plugin lives in the library entry `@decaf-ts/for-angular/files`
(`/home/demerson/development/pdm/decaf/for-angular/src/files`, 33 files: four `ngx-decaf-at-file-*`
components, `AtFileService`, locales, types, utils, specs, READMEs). This repository resolves it
through `node_modules/@decaf-ts/for-angular`, a symlink to the git-ignored `angular-lib` build. One
file imports it today:
`src/ui/harness/workspaces/harness-workspace-chat/harness-workspace-chat.component.ts:47-53`
(`MAX_CANDIDATES`, `activeAtQuery`, `candidateRows`, `protectPastedMentions`, `rankEntries`), and
the development bundle carries the whole entry (16 `src/files/**` sources in the base sourcemap).
The owner will delete the entry from the library; after that the next library build breaks the
workspace chat `@` picker.

When this ships the whole entry is a source folder of this repository, `src/ui/files`, reached
through the alias `@harness/files` like the other moved areas; no file of this repository resolves
`@decaf-ts/for-angular/files`, and the workspace chat `@` picker behaves exactly as before.

## Shape

This reuses the library sources verbatim (they equal the build the app runs today, file by file -
`evidence/BASELINE.md`) and the existing `@harness/*` alias pattern instead of writing anything new.
The rules that decide an outcome (ranking, query detection, row naming, paste markers) stay in the
pure `src/ui/files/utils.ts`, which a Jest test under `tests/unit` reaches.

1. library folder `for-angular/src/files` (read-only) -> copied verbatim to `src/ui/files` (new),
   specs and READMEs included; only import specifiers that named the library change
2. `src/frontend/tsconfig.json` (exists) and `src/frontend/src/app/plugins/tsconfig.browser-app.json`
   (exists) - map `@harness/files` to `../ui/files/public-api.ts`, as `@harness/ui` is mapped
3. `HarnessWorkspaceChatComponent` (exists) - imports the five helpers from `@harness/files`, hands
   ranked rows to `ngx-decaf-harness-at-file-picker` (exists, unchanged)
4. out: the client bundle built from `src/ui/files`; no `src/files/**` source of the library left in
   the sourcemaps

```mermaid
flowchart LR
    L["1. for-angular/src/files (exists)"] -->|"1. verbatim copy"| F["src/ui/files (new)"]
    T["2. tsconfig paths (exists)"] --> F
    C["3. HarnessWorkspaceChatComponent (exists)"] -->|"3. import helpers"| T
    C --> P["ngx-decaf-harness-at-file-picker (exists)"]
    F -->|"4. bundled"| B["client build (exists)"]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | nothing - same symbols, same selectors (`ngx-decaf-at-file-*`), same `at.file.*` keys |
| stored data | nothing to migrate |
| readers | the workspace chat `@` picker (C4, C5); the e2e suites that drive the old composer are already broken at base (`BUG-21-12-2026-11`) |

Data: none - the UI code moves; nothing stored is read or written differently.

## Surface

None - nothing consumed outside. `@harness/files` is a compile-time alias of this repository's
client, like `@harness/ui`.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| None - every change is a file copy, an alias line or an import specifier; all reversible by a refactor | - | - |

- Nothing else in this change is hard to reverse

## Criteria

### S1: the entry lives in this repository (P1)

The 33 files of the library entry exist under `src/ui/files` with the same behaviour.

**Acceptance Criteria**

1. The system SHALL hold every file of `for-angular/src/files` at the same relative path under
   `src/ui/files` (33 files: components, services, specs, READMEs, `index.ts`, `public-api.ts`,
   `locales.ts`, `types.ts`, `utils.ts`, `ng-package.json`)
2. The system SHALL keep each moved file identical to its library source except doc comment lines
   that name the module path (`@module`, `@memberOf`, `@example` imports), import lines whose
   only change is the module specifier, README lines naming the entry, and five spec lines that
   break this repository's gates (AD-F1/F2 below)
   - `utils.ts` code -> identical; an `@example` import line -> `@harness/files`
   - `services/AtFileService.spec.ts:87,102,104,117` `collect(...).values;` -> `collect(...);`
     (eslint `no-unused-expressions`; `.values` is a plain property read, no side effect)
   - `components/at-file-composer/at-file-composer.component.spec.ts:99` `'.chat-composer__input'`
     -> `'textarea'` (b7-standards bans the `chat-composer__` hook in `src/ui` specs; the wrapped
     library composer renders exactly one `textarea`)
   - any other code line changed -> C2 fails
3. WHEN the moved `utils.spec.ts` cases run under Jest THEN the system SHALL pass all 23 cases

### S2: the app consumes it from here (P1)

**Acceptance Criteria**

4. The system SHALL resolve `@harness/files` to `src/ui/files/public-api.ts` in every tsconfig that
   maps `@harness/ui` (2 files)
5. WHEN the grep for `for-angular/files` runs THEN the system SHALL print nothing
   - `grep -rn "for-angular/files" src plugins tests --include=*.ts --include=*.json --include=*.md` -> no line
6. WHEN the client is built (`ng build --configuration development`) THEN the build SHALL exit 0 and
   no sourcemap SHALL list a library `src/files/` source, while `src/ui/files/` sources are listed
7. WHEN a user types `@` in the workspace chat composer THEN the system SHALL show the same picker rows as at base
   - `@` -> browse order; a partial name -> same ranked rows and names; `dir/` -> that folder's rows;
     ArrowRight on a folder -> picker inside it; picking a file -> the same `@path` inserted

### S3: the docs say where it lives (P2)

**Acceptance Criteria**

8. The system SHALL name `src/ui/files` / `@harness/files` instead of `@decaf-ts/for-angular/files`
   in `PARITY.md`, `README.md`, `AGENTS.md`, `plugins/files/README.md`, `plugins/files/AGENTS.md`,
   `plugins/files/workdocs/4-Description.md` and `plugins/files/src/ui/index.ts`

## Out of scope

| Excluded | Why |
| --- | --- |
| Deleting `for-angular/src/files` or its stories | library is read-only here; the owner deletes it |
| The library stories `for-angular/src/stories/files/*` | outside the `files` folder; `src/ui` has no Storybook |
| Running the moved Angular component specs | `src/ui/**` specs are not compiled by the client runner at base (`TICKET-20-12-2026-04`) |
| Fixing the e2e suites that drive `ngx-decaf-at-file-composer` | already broken at base, filed as `BUG-21-12-2026-11` |
| Rendering the four `ngx-decaf-at-file-*` components in the app | no behaviour change requested; the app keeps `ngx-decaf-harness-at-file-picker` |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Import of `@decaf-ts/for-angular/agent` inside the moved components (4 files) | keep it unchanged | the owner removes only the `files` entry; `src/ui/agent`'s `DcfChatComposerComponent` has other output names (`send`/`stop`/`atQuery` vs the `sendEvent`/`stopEvent`/`atQueryEvent` the composer template binds), so a switch silently changes the moved composer; the library `agent` entry is already in the base bundle (166 sources). Follow-up: `TICKET-21-12-2026-12` | n |
| Alias name and folder | `@harness/files` -> `src/ui/files/public-api.ts` | mirrors `@harness/ui`, `@harness/gen-ui`, `@harness/slots`, `@harness/agent` | n |
| Specs placement | beside their source in `src/ui/files`, as the 152 existing `src/ui` specs are | owner asked for the specs; `src-boundaries` C22/C25 already fail at base for the same pattern | n |
| Pin for the moved logic | a Jest bridge `tests/unit/frontend/harness-ui/at-file-utils.test.ts` that imports `src/ui/files/utils.spec.ts` | the spec uses only `describe`/`it`/`expect` globals; avoids a second copy of its 23 cases | n |
| Moved library specs that break this repository's gates (review F1: eslint `no-unused-expressions` x4 in `AtFileService.spec.ts`; F2: b7-standards stale `chat-composer__` hook in `at-file-composer.component.spec.ts:99`) | edit exactly those 5 spec lines (AC 2 examples); no production line changes | spec-only, behaviour-neutral edits keep the gates green and keep the owner's "specs too"; excluding the specs from lint/b7 would weaken repository gates, dropping them contradicts the owner | n |
| `@decaf-ts/for-angular` root imports in the moved files | unchanged | the library root stays; only the `files` entry goes | y |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the product matches the source

## Sources

- `workdocs/ai/artifacts/TICKET-21-12-2026-11-move-the-at-file-helpers-into-harness-ui.md` - binding - the task
- Owner, first request: "vou tirar ele do for angular, jogar aqui em harness ui" - binding - move target
- Owner, scope: "traz a pasta toda de for angular, vou deletar de lá depois, já ajusta os imports" - binding - whole folder, imports adjusted
- `AGENTS.md` "Harness, gen-ui, slots and agent components live in `src/ui`" - binding - alias pattern and the ban on the library `agent` entry
