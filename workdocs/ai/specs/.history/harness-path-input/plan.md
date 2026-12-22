# Harness path input

**Approved**: 2026-12-21 - user: "ok, aprovado, commit e push"

## Problem

The harness has no reusable field for choosing a path. The only folder browser lives inside
`harness-new-workspace-dialog` (`handleOpenBrowser`, `loadBrowser`, `handleBrowseInto`,
`handleBrowseUp`, `handleUseFolder`, `handleCreateFolder`), bound to one endpoint
(`HarnessUiApi.workspacePickerList`). A second screen that needs a folder or a file must copy that
code. The browser picks folders only and always writes absolute paths. It has no breadcrumb, no
host folder chooser and no way to pick a file. Two fast clicks can leave the wrong folder's listing
on screen, because a late response is never discarded. In the owner's dsh `InputFolder`
(`saaskit/harness/dsh/src/web-components/InputFolder.tsx`), clicking a folder's name writes it and
closes the list instead of entering it; the owner reports this as the bug "clico na pasta e nao
entra" (user, 2026-12-21). Evidence: the files above; no other path picker exists under `src/ui`
or `plugins/*/src/ui`.

When this ships, a developer drops one `ngx-decaf-harness-path-input` into any screen or modal,
gives it a listing source, and the user types a path or navigates folders to pick a folder or a
file. Clicking a folder always enters it. Everything the workspace dialog's browser does today
still works the same way.

## Shape

This reuses the workspace dialog's browser behaviour (list, up, use, create folder, states), the
dsh `InputFolder` contract (breadcrumb, `startDir` fence, `pickMode`, host chooser), and the kit's
`ngx-decaf-input`, `ngx-decaf-button` and `ngx-decaf-label`, instead of a second copy. Every rule
that changes an outcome (path join, parent path, the `startDir` fence, relative value, stale
response guard, which entries show per `target`) runs in the component class or a pure helper
beside it, reached by its `*.spec.ts` through `npm run test:frontend`.

1. a caller binds `[(value)]`, `target`, `pickMode`, `startDir` and the `listEntries` source ->
   `DcfHarnessPathInputComponent` (door 1) - renders the text input and the browse button
2. the user opens the list -> `DcfHarnessPathInputComponent` (door 1) calls `listEntries(path?)`
   (door 2) with the typed path (its parent folder when a file is picked), or `startDir`, or nothing
   so the source picks its root
3. `listEntries` source (door 2) - a caller adapter; in the harness `HarnessUiApi.workspacePickerList`
   (exists) - returns `{ path, entries: [{ name, type }] }`
4. `DcfHarnessPathInputComponent` (door 1) - drops a response that is not the latest request,
   filters entries by `target`, renders the breadcrumb, up button and rows; entering a folder
   repeats hop 2 with the joined path
5. out: choosing writes `value` (absolute, or relative to `startDir`), emits `valueChange`, closes
   the list; creating a folder calls the optional `createFolder` source (door 2) and lists the
   created path

```mermaid
sequenceDiagram
    participant C as Caller
    participant P as DcfHarnessPathInputComponent
    participant S as listEntries / createFolder source
    C->>P: 1. [(value)], target, pickMode, startDir, sources
    P->>S: 2. listEntries(path?)
    S-->>P: 3. { path, entries }
    P->>P: 4. drop stale, filter by target, render
    P->>S: 4. listEntries(joined path) on enter
    P-->>C: 5. value + valueChange, list closed
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | nothing - no domain term changes |
| stored data | nothing to migrate |
| readers | `harness-new-workspace-dialog` keeps its inline browser unchanged in this feature (Out of scope); its spec must stay green |

Data: none - the component stores nothing; the caller's source owns the filesystem.

```mermaid
stateDiagram-v2
    [*] --> Closed
    Closed --> Loading : browse button
    Loading --> Listed : latest response
    Loading --> Failed : latest request fails
    Listed --> Loading : enter folder, up, breadcrumb, folder created
    Listed --> Closed : use this folder, pick a file, Escape, browse button
    Failed --> Loading : enter folder, up, breadcrumb
    Failed --> Closed : Escape, browse button
```

## Surface

None - no route is added or changed. The component reads only through the sources its caller
passes (door 2).

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. Public API of the shared path input | class `DcfHarnessPathInputComponent`, selector `ngx-decaf-harness-path-input`, folder `src/ui/harness/path-input/harness-path-input/`, exported from `@harness/ui`; inputs `value` (model, `''`), `target: 'folder' \| 'file'` (default `'folder'`), `pickMode: 'absolute' \| 'relative'` (default `'absolute'`), `startDir`, `label`, `placeholder`, `required`, `error`, `ariaDescribedBy`, `disabled`, `listEntries`, `createFolder`, `pickPath`; output `valueChange` (from the model) | the dsh name `InputFolder` and its React `controller` hook: the component also picks files, and Angular signals keep the state inside the component |
| 2. Source contract the caller implements | `listEntries: (path?: string) => Observable<IPathInputListing>` with `IPathInputListing = { path: string; entries: ReadonlyArray<{ name: string; type: 'file' \| 'directory' \| 'other' }> }` (the shape of `WorkspacePickerListing`); `createFolder?: (path: string, name: string) => Observable<string>` (returns the created absolute path); `pickPath?: () => Promise<string \| null>` | the dsh `(dir) => Promise<InputFolderEntry[]>`: it has no listed `path`, so the source cannot pick its root when no path is given (today's "list the server root" behaviour) and entries carry no `type` for file mode |

- Nothing else in this change is hard to reverse

## Criteria

### S1: input and opening the list (P1)

The field is a normal text input, and the browse button opens the list where today's browser does.

**Acceptance Criteria**

1. WHEN the user types in the text input THEN the component SHALL set `value` to the typed text
   and emit `valueChange` with it.
2. The component SHALL forward `label`, `placeholder`, `required`, `error`, `ariaDescribedBy` and
   `disabled` to its `ngx-decaf-label` / `ngx-decaf-input`, and SHALL render the browse button
   labelled with the translated key `harness.pathInput.browse`.
3. WHERE `disabled` is `true` the browse button SHALL be disabled and the list SHALL not open.
4. WHEN the user activates the browse button while the list is closed THEN the component SHALL call
   `listEntries` once with the trimmed `value` when it is non-empty, else with `startDir` when it
   is set, else with no argument. WHERE `target` is `file` and the value is not empty THEN it SHALL
   call it with the parent folder of the value instead, unless the value ends in `/`, which names a
   folder and is listed as it is. (Amended 2026-12-21; owner, asked whether reopening with a file
   already chosen should open the list in that file's folder: "sim, na pasta dele". The `/` rule is
   an implementation decision, not the owner's.)
   - `target` `file`: value `/projeto/docs/leia.md` → `listEntries('/projeto/docs')`; `/leia.md` →
     `listEntries('/')`; `/projeto/docs/` → `listEntries('/projeto/docs/')`; `docs/leia.md` with
     `startDir` `/w` → `listEntries('/w/docs')`
   - value `' /srv/a '` → `listEntries('/srv/a')`; value `''` and `startDir` `/w` →
     `listEntries('/w')`; both empty → `listEntries()`
5. WHEN the user activates the browse button while the list is open THEN the component SHALL close
   it without calling `listEntries`.
6. WHILE a listing request is pending the list SHALL show the translated `harness.pathInput.loading`
   in an element with `role="status"`.
7. IF the latest listing request fails THEN the list SHALL show the error message in an element
   with `role="alert"` and keep its header (up, breadcrumb) usable.
8. WHEN a listing returns no entry the `target` shows THEN the list SHALL show the translated
   `harness.pathInput.empty` in an element with `role="status"`.
9. WHEN two listing requests overlap THEN only the response of the request made last SHALL change
   the list; an earlier response arriving later SHALL be dropped.
   - enter `a`, then `b` before `a` answers, `a` answers last → the list shows `b`'s entries and
     path

### S2: navigating folders (P1)

Clicking a folder enters it; the user moves up and across the trail without leaving the list.

**Acceptance Criteria**

10. WHEN the user clicks a directory row THEN the component SHALL call `listEntries` with the
    listed path joined to the row name, with exactly one `/` between them, and SHALL NOT change
    `value`.
    - path `/srv/` + `a` → `/srv/a`; path `/` + `a` → `/a`; path `/srv` + `a b` → `/srv/a b`
11. The list SHALL render entry names exactly as the source returns them (no case change).
12. WHEN the user activates the up button THEN the component SHALL list the parent of the listed
    path.
    - `/srv/a/b` → `/srv/a`; `/srv` → `/`
13. IF the listed path is `/`, is empty, or equals `startDir` THEN the up button SHALL be disabled.
14. WHERE `startDir` is set the component SHALL never list a path outside `startDir`: the up button
    and the breadcrumb stop at it.
15. The list header SHALL show the listed path as a breadcrumb, one segment per path level; WHEN
    the user activates a segment inside `startDir` (or any segment when `startDir` is not set)
    THEN the component SHALL list that level; segments above `startDir` SHALL render as plain text.
    - listed `/srv/a/b`, no `startDir`, click `a` → `listEntries('/srv/a')`; `startDir` `/srv/a`,
      segment `srv` → not a control
16. WHEN the user presses Escape while the list is open THEN the component SHALL close the list,
    call `preventDefault()` on the event, and leave `value` unchanged.
    - list open → closed, `defaultPrevented` true; list closed → the event is left untouched

### S3: choosing a folder or a file (P1)

The user picks the current folder, or a file in file mode, and the value follows `pickMode`.

**Acceptance Criteria**

17. WHERE `target` is `folder` the list SHALL show only `directory` entries, and the header SHALL
    render the "use this folder" button with the translated key `harness.pathInput.useFolder`.
18. WHEN the user activates "use this folder" THEN the component SHALL set `value` to the listed
    path (in `pickMode`), emit `valueChange` once, and close the list.
19. WHERE `target` is `file` the list SHALL show `directory` and `file` entries, directories first,
    and SHALL NOT render the "use this folder" button.
20. WHEN, with `target` `file`, the user clicks a file row THEN the component SHALL set `value` to
    the listed path joined to the file name (in `pickMode`), emit `valueChange` once, and close
    the list.
21. IF an entry's `type` is `other` THEN the list SHALL NOT show it in either target.
22. WHERE `pickMode` is `relative` the written value SHALL be the chosen path relative to
    `startDir`, with no leading `/`, and `''` for `startDir` itself; WHERE it is `absolute` the
    written value SHALL be the absolute path.
    - `startDir` `/w`, chosen `/w/docs/wiki` → `docs/wiki`; chosen `/w` → `''`; `absolute` →
      `/w/docs/wiki`
23. IF `pickMode` is `relative` and `startDir` is not set THEN the component SHALL write the
    absolute path.
24. The list SHALL give each row a `title` with the path it would write, in `pickMode`.

### S4: creating a folder and the host chooser (P2)

The browser keeps its create-folder row, and the host's own chooser is offered when it exists.

**Acceptance Criteria**

25. WHERE `createFolder` is given the list SHALL render a folder-name input and a create button
    (translated `harness.pathInput.newFolder`, `harness.pathInput.createFolder`); WHERE it is not
    given neither SHALL render.
26. IF the folder name is blank or a create request is pending THEN the create button SHALL be
    disabled.
27. WHEN the user activates create THEN the component SHALL call `createFolder(listedPath,
    trimmedName)` once, clear the name input, and list the returned path (or the listed path
    when the source returns `''`). WHEN the answer arrives after the user went to another folder THEN
    the list SHALL stay where the user is. (Amended 2026-12-21 in review round 2: accepted by the
    orchestrator, reversible, pending the owner's confirmation.)
28. IF `createFolder` fails THEN the list SHALL show its message with `role="alert"` and keep the
    typed name.
29. WHERE `pickPath` is given the component SHALL render a host-chooser button (translated
    `harness.pathInput.chooseOnDisk`); WHEN it resolves a path THEN the component SHALL write it
    as the `value` (in `pickMode`) and emit `valueChange`; WHEN it resolves `null` THEN `value`
    SHALL stay unchanged; IF it rejects THEN the button SHALL hide for the rest of the
    component's life.
30. The component's i18n keys SHALL exist in both `en` and `pt`: `harness.pathInput.browse`,
    `harness.pathInput.loading`, `harness.pathInput.empty`, `harness.pathInput.up`,
    `harness.pathInput.useFolder`, `harness.pathInput.newFolder`, `harness.pathInput.createFolder`
    and `harness.pathInput.chooseOnDisk`.
31. The component's `theme.ts` SHALL hold only colour utilities that are a
    `var(--dcf-harness-*)` token or have their `dark:` counterpart in the same class string.

## Out of scope

| Excluded | Why |
| --- | --- |
| Replacing the inline browser of `harness-new-workspace-dialog` with this component | user: "nao deve se preocupar com isso agora, outra questão"; its spec must stay green (regression guard) |
| Choosing several paths at once | not asked |
| A floating overlay (`ion-popover`, top layer) for the list | user rejected Ionic overlays ("la eh ionic e o css eh bosta pra controlar"); the list renders in flow under the input, as the workspace dialog's browser does |
| Showing the listing's `truncated` flag | today's browser does not show it either |
| Server-side changes to `/workspaces/picker/*` | the component reads through caller sources |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Clicking a folder | enters it; choosing a folder is the "use this folder" button | user answered "sim" to: click only enters, choosing stays in "Usar esta pasta" | y |
| Up button | kept, as in the workspace dialog | user: "pode manter o botao atual de voltar 1 nivel" | y |
| `pickMode` | kept from dsh (`absolute` / `relative` to `startDir`) | user: "se for importante, traga"; the dsh wiki and work-dir fields store workspace-relative paths | y |
| File picking | `target: 'folder' \| 'file'` | user: "deve servir para escolher arquivos, pode ser follder o file" | y |
| Visual rules | decaf skills and the component README rule | user: "isso virou regra ta em readme e na skill dos componentes" | y |
| Name and folder | `DcfHarnessPathInputComponent`, `src/ui/harness/path-input/harness-path-input/` | it picks files too, so `InputFolder` would mislead; product-core UI | y |
| Breadcrumb replaces the plain path label | the listed path renders as breadcrumb segments | dsh navigation; the full path stays readable in the segments | y |
| List placement | in flow under the input, not floating | today's browser is in flow; no Ionic overlay | y |
| Files order in `file` mode | directories first, then files, each in source order | common file-browser order | y |

**Open questions:** none - all resolved or logged above.

## Differences from the source

None - the sources bind only for behaviour, and every behaviour is a criterion. Visual values are
non-binding (see Sources).

## Sources

- `src/ui/harness/workspaces/harness-new-workspace-dialog` (component, README "Behaviour contracts")
  - binding for behaviour - user: "nao pode ter regressão em relação ao comportamento atual do
  input que ja temos" - criteria 2, 4 to 8, 10 to 13, 17, 18, 25 to 28
- `saaskit/harness/dsh/src/web-components/InputFolder.tsx` (commits e639ac46, 3fc4b27b) - binding
  for behaviour, minus the click-chooses bug - breadcrumb, `startDir` fence, `pickMode`, host
  chooser, row titles (criteria 14, 15, 22 to 24, 29)
- same dsh file and `InputFolder.module.css` - non-binding for measurements and look - the decaf
  rules apply
