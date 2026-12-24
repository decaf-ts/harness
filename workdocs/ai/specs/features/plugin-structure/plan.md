# Plugin structure: empty the pending table

**Approved**: pending - the owner approves this spec before any build; no words of the owner are recorded yet

## Problem

`tests/unit/structure/plugin-structure.test.ts` holds a table, `PENDING`, of what older plugins still owe to the structure contract. At
`88a5f661` it names twelve plugins. While a name is there, the test accepts the gap: a component with no spec can break with nobody told, a
component missing from the `/ui` entry cannot be used by another plugin, a Node import in `shared/` breaks the browser build the day a
screen imports it, and two creator tables depend on one map of the server to stay off the generated routes. The next agent that copies one of these plugins copies the gap.

When this ships, only `voice` is left in the table, and any other plugin that breaks the contract fails the test at its first commit. A
person using the application sees no difference.

## Shape

Reuses the structure test as the acceptance of each slice, the specs that already draw these screens (`SkillsLayoutModel.spec.ts`,
`CommandsLayoutModel.spec.ts`, `ProvidersLayoutModel.spec.ts`, `CliLayoutModel.spec.ts`) as models of how to mount them, and the fake
transport of git. No rule that changes an outcome is added: the rules of the contract run in `plugin-rules.ts`, which the root Jest reaches.

One slice per plugin, in this order, each delivered and shown to the owner on its own: workspaces, memory, skills, git, core, creator,
browser, files, commands, chat, providers. No slice needs another one. They run one after the other, since all of them edit `PENDING`.

1. a slice edits its plugin -> `plugins` (exists) - missing file, moved file, missing export or missing spec
2. `plugin-rules.ts` (exists) - reads the plugin as text and lists what breaks the contract; not changed
3. `plugin-structure.test.ts` (exists) - compares that list with `PENDING`; the slice takes its plugin out of the table
4. out: the test passes with a shorter table

```mermaid
flowchart LR
    A["1. plugins: the slice"] --> B["2. plugin-rules.ts"]
    B --> C["3. plugin-structure.test.ts, without the entry"]
    C --> D["4. green: next plugin"]
```

**What each slice changes**

| Slice | Missing today | Change | Product code |
| --- | --- | --- | --- |
| S1 workspaces | `AGENTS.md` | write it | none |
| S2 memory | `src/shared/defaults.ts` imports `node:crypto` | `digestJson` and `newMemoryId` move to `src/backend/helpers/identity.ts` | moved, same bodies |
| S3 skills | spec of `preferences` | write it | none |
| S4 git | specs of `commit-rows`, `session` | write them | none |
| S5 core | specs of `settings/form`, `settings/preview` | write them | none |
| S6 creator | 2 tables out of a `models` folder, without `@expose("never")` | one file each in `src/backend/models/`, with the decorator | moved, one decorator each |
| S7 browser | `src/ui/public-api.ts` | rename `src/ui/index.ts`, which already exports both components | renamed |
| S8 files | `src/ui/public-api.ts` with 4 components | rename `src/ui/index.ts` and add `DcfHarnessFileFrameComponent`, the only one it does not export | renamed, one export |
| S9 commands | exports of `form`, `import`; specs of `form`, `import`, `list` | 2 lines, 3 specs | two exports |
| S10 chat | specs of `at-file-picker`, `markdown`, `mic-button`, `navigation` | write them | none |
| S11 providers | exports and specs of `list`, `models`, `pane` and of `accordion`, `quota` (`src/cli/ui`) | 5 lines, 5 specs | five exports |

**Changes underneath**

| Front | What changes |
| --- | --- |
| stored data | nothing to migrate: the tables `harness_creator_requests` and `harness_creator_audit` keep name, columns and key |
| readers | `/ui` paths of browser and files in three tsconfigs point at the renamed file; the import name does not change |
| readers | four creator suites simulate only part of `@nestjs/common`; the real `@decaf-ts/for-nest` does not load over that, so they also simulate `expose` (measured, see REPORT.md) |

Data: none - no entity, column or relation is added or changed

## Surface

None - no route is added and no signature changes

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| two names leave the public entry `@decaf-ts/harness-memory/shared` (and `/ui`, which serves the same build) | `digestJson`, `newMemoryId` exported by `src/backend/index.ts`, so by `@decaf-ts/harness-memory` and `/backend` | write both without Node: a synchronous SHA-256 by hand, to keep names nobody imports from `shared` |
| `@decaf-ts/harness-creator` loads `@decaf-ts/for-nest` | `"@decaf-ts/for-nest": "^1.2.0"` in `peerDependencies`, `optional: true` in `peerDependenciesMeta`, as `plugins/commands/package.json`, and the same lines in `package-lock.json` under `plugins/creator` | leave it undeclared: the import resolves here only because the root installs it |
| seven more component names in the `/ui` entries of commands and providers, one in files | `export { X } from "./components/<name>/<name>.component";`; for the CLIs, `"../cli/ui/components/<name>/<name>.component"` | none: the contract asks for them |

- Nothing else in this change is hard to reverse

## Criteria

Each criterion is proven by the check with the same number (`checks.md`).

### S1: workspaces (P1)

The plugin says its boundaries to whoever edits it.

**Acceptance Criteria**

1. WHEN the structure test runs with no `workspaces` entry in `PENDING` THEN it SHALL pass, with `plugins/workspaces/AGENTS.md` present

### S2: memory (P1)

`shared/` can be loaded by a browser build without Node modules.

**Acceptance Criteria**

2. WHEN the structure test runs with no `memory` entry in `PENDING` THEN it SHALL pass
3. The memory backend SHALL keep the same digests and ids
   - `digestJson({ a: 1 })` → `015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862`; `{ a: 1, b: undefined }` → the same digest; two calls of `newMemoryId()` → two different v4 UUIDs
4. The package root and `/backend` SHALL export `digestJson` and `newMemoryId`, and `/shared` SHALL export neither
5. WHEN a memory View is compiled and memory is then written THEN the View SHALL keep serving the revision it was compiled with

### S3: skills (P1)

The preferences form is guarded on its own.

**Acceptance Criteria**

6. WHEN the structure test runs with no `skills` entry in `PENDING` THEN it SHALL pass
7. WHEN the form has loaded and `commit` runs with nothing changed THEN the component SHALL hold the stored values, have no Update button and send no request
8. WHEN a field is changed THEN the component SHALL save it with the `excludedSkills` the server holds at that moment
   - loaded with `["beta"]`, server now at `["beta", "gamma"]` → the request carries `["beta", "gamma"]`
9. IF one field is invalid THEN the component SHALL send that field with its saved value and the other changes as typed
10. IF the first read fails THEN the component SHALL give the reason in a `role="alert"`, and Retry SHALL read again and draw the form
11. IF a save fails THEN the component SHALL keep what was typed and the reason, and Retry SHALL send the same values again

### S4: git (P1)

The commit rows and the session side are guarded on their own.

**Acceptance Criteria**

12. WHEN the structure test runs with no `git` entry in `PENDING` THEN it SHALL pass
13. WHEN a user presses a commit row THEN the component SHALL emit that entry; only the row whose full hash is `selected` SHALL be `aria-pressed="true"`
    - two entries → two list items with hash, subject and author, in a list named by `label`
14. The commit rows SHALL turn refs into names
    - `HEAD -> main` with current branch `main` → `main`, marked current; `tag: v1` → `v1`, not current; a bare `HEAD` → no ref
15. The commit rows SHALL give every row of a page the same rail width, and words for the age
    - linear history → 28 px; a merge of two lanes → more than 28 px in every row; a commit of ten days ago → its date, not a key
16. The session side SHALL group the operations by path in the order received, with a size only for a write or edit that worked
    - 10 characters → `10 B`; 2048 characters → `2.0 KB`; a read or a failed edit → no size; a running and a failed one → their flags
17. WHEN a user presses the filter Edit THEN the component SHALL keep only the edits and mark that filter `aria-pressed="true"`; each kind SHALL carry its count
18. The session side SHALL tell apart failed, empty and filtered to nothing, and SHALL emit the operation a user presses
    - `failed` → a `role="alert"`; no operations → the empty text; only reads with the filter Write → the filter text

### S5: core (P1)

Every settings page of the product goes through these two components.

**Acceptance Criteria**

19. WHEN the structure test runs with no `core` entry in `PENDING` THEN it SHALL pass
20. WHILE `autosave` is on the form SHALL have no Update button and SHALL say with `commitEvent` that a value is ready
    - typing alone → nothing; leaving the field, or Enter in an input → one event; Enter in a text area → nothing
21. WHILE `autosave` is off the form SHALL have its Update button and SHALL emit no `commitEvent`
22. WHERE `fields` is given the form SHALL draw only those names; WHERE `gate` names a switch the other rows SHALL be hidden while it is off
23. The preview SHALL present the content as text, with its heading and path
    - `<b>x</b>` → those characters, and no `b` element
24. WHEN a user closes the preview with its button, with the control of the window or with Escape THEN it SHALL emit `closed` once for each

### S6: creator (P1)

The two tables follow the contract and stay off the generated routes by their own declaration.

**Acceptance Criteria**

25. WHEN the structure test runs with no `creator` entry in `PENDING` THEN it SHALL pass, for `table-place` and `backend-expose`
26. WHEN the console is on THEN the bundle SHALL register `CreatorRequest` and `CreatorAuditEvent`, in this order
27. The server SHALL keep both models off the generated CRUD routes
28. WHEN a request goes through plan, build, approval, apply and rollback THEN the pipeline SHALL persist it as before

### S7: browser (P1)

The entry has the name every other plugin uses.

**Acceptance Criteria**

29. WHEN the structure test runs with no `browser` entry in `PENDING` THEN it SHALL pass
30. The structure test of the plugin SHALL read `ui/public-api.ts` as the entry and refuse a component it does not export
31. The repository SHALL name `plugins/browser/src/ui/index` in no tracked file outside `workdocs/ai`, and the specs of the plugin SHALL pass

### S8: files (P1)

The same, for files.

**Acceptance Criteria**

32. WHEN the structure test runs with no `files` entry in `PENDING` THEN it SHALL pass, with the four components exported
33. The repository SHALL name `plugins/files/src/ui/index` in no tracked file outside `workdocs/ai`
34. The specs of the plugin SHALL pass over the renamed entry

### S9: commands (P1)

The rows and the two windows are guarded on their own.

**Acceptance Criteria**

35. WHEN the structure test runs with no `commands` entry in `PENDING` THEN it SHALL pass, for `public-api` and `component-spec`
36. WHEN the state opens a new command THEN the form SHALL start empty in the scope being listed, and Cancel SHALL close it with no request
37. IF the name or the prompt is refused THEN the form SHALL give the reason on that field and send nothing, and typing in the field SHALL clear it
38. WHILE a created command is edited the form SHALL offer Delete and neither name nor scope as fields; a refused confirmation SHALL delete nothing
39. WHEN the import window opens THEN it SHALL list each program closed, with how many commands it can import, and say which is not installed
40. WHEN a user uses Select all THEN the window SHALL take every importable candidate, and a second use SHALL take none; a skipped one SHALL stay disabled with its reason
41. WHEN a user imports as a link THEN the request SHALL carry `mode: "symlink"`, the counts SHALL appear, and each failure SHALL have a `role="alert"` with its name; Rescan SHALL clear selection and result
42. The list SHALL tell loading, empty and failed apart, and Retry SHALL read again
43. The list SHALL offer on each row only what can be done with it
    - created → switch, edit, delete; built-in name over a file not ours → no switch, no edit, delete disabled; `registrationError` → its text in a `role="alert"`
44. WHEN a user deletes a linked command THEN the confirmation SHALL be asked as for a link, and a failed delete SHALL give its reason and keep the row

### S10: chat (P1)

Four parts of the conversation are guarded on their own.

**Acceptance Criteria**

45. WHEN the structure test runs with no `chat` entry in `PENDING` THEN it SHALL pass
46. The file picker SHALL keep the active row inside the list
    - 3 candidates and index 9 → the third is selected and named by `aria-activedescendant`; no candidates → none
47. WHEN a user clicks a candidate THEN the picker SHALL emit `pick` once, 100 ms later, whatever is pressed meanwhile; Escape SHALL emit `dismiss`; `navigateActive` SHALL emit `navigate` for a folder and nothing for a file
48. The file picker SHALL tell loading, failed (with the message), empty and truncated apart
49. The markdown SHALL draw each block as its element
    - a level 2 heading → `h2`; a list from 3 → `ol` with `start="3"` and its nested list; a table → `th` and `td`; a code fence → the code block with its language
50. IF a link target is not safe THEN the markdown SHALL draw it as text; an `http(s)` link SHALL open in a new tab with `rel="noopener noreferrer"`
    - `javascript:alert(1)` → no `a`; `./file` → an `a` with no `target`; `<img src=x>` → those characters, and no `img`
51. WHILE the text streams the markdown SHALL keep an open fence as a code block, with no caret, and SHALL draw one caret when the last block is text
52. WHILE disabled, its default, the microphone button SHALL stay focusable with `aria-disabled="true"` and emit nothing
53. WHILE enabled the microphone button SHALL emit `toggleEvent` once for each click, reflect `recording` in `aria-pressed`, and use `label` as name and tooltip
54. WHEN a user presses a mark of the navigation THEN it SHALL emit the id of that message; the active mark alone SHALL have `aria-current`; with no messages there SHALL be no `nav`
55. WHEN a mark is pointed at or focused THEN its card SHALL appear with title and reply, stay while one of the two holds, and leave after both end

### S11: providers (P1)

The five parts of the settings of the providers are guarded on their own.

**Acceptance Criteria**

56. WHEN the structure test runs with no `providers` entry in `PENDING` THEN it SHALL pass, for `public-api` and `component-spec`, `src/cli/ui` included
57. The list SHALL tell loading, empty and failed apart, and Retry SHALL read again
58. WHEN a user presses an arrow, Home or End on a tab THEN the list SHALL select and focus the right one, turning at both ends; only the selected tab SHALL have `tabindex="0"`
59. WHEN the list is destroyed THEN it SHALL save what was typed and drop a draft the server cannot take
60. WHEN a user renames a provider THEN Enter SHALL save the name, and Escape or a blank name SHALL keep the old one
61. WHEN a user asks to remove a provider THEN the pane SHALL ask with the titles of its sessions escaped, and remove only on confirm
62. The status part SHALL tell saving, saved and refused apart, and Retry SHALL send the refused change again; for a program, the header SHALL have its facts and no menu
63. The models SHALL offer a search only above 8 models, and it SHALL match id and name
64. IF the window holds a repeated id, an id with a space or a token count that is not a positive integer THEN the models SHALL refuse it on that field and keep the window open
65. WHEN a user fetches the models THEN the unknown ones SHALL be added turned off and the known ones left as they are; a refusal SHALL give its reason
66. WHILE the state is of a program the models SHALL offer only the fetch and the switches
67. WHEN a user opens a row of the accordion THEN it SHALL be the only one open, with `aria-expanded` and the region it controls; pressing it again SHALL close it
68. The accordion SHALL tell loading, empty and failed apart, and leaving it SHALL save what was typed
69. WHEN a user creates a profile THEN the quota SHALL send the trimmed name and empty the field; a blank name SHALL keep the button disabled
70. WHEN a user saves a token THEN the quota SHALL send it, empty the field and say it was saved; the token SHALL appear nowhere in the page
71. The quota SHALL tell its states apart, and offer Remove only for a profile that is neither the terminal nor the default
    - signed out → sign in; `unsupported`, `unauthorized`, `unavailable` → a text each; `stale` → the windows with a note; Refresh → asks again without the stored answer

### S12: the end of the queue (P1)

Run with the last plugin of the queue.

**Acceptance Criteria**

72. The `PENDING` table SHALL hold `voice` and nothing else
73. The rules of the structure test SHALL be the ones of the base commit
74. The folder `plugins/voice` SHALL be the one of the base commit
75. The specs that import the changed entries from outside SHALL pass: `plugins/usage`, the settings registry and the main page

## Out of scope

| Excluded | Why |
| --- | --- |
| `voice` | another session works on it; the owner releases it later |
| moving the layouts of skills, commands, hooks and providers to `HarnessSettingsHandler` | noted by the owner's handoff as not ordered |
| the base class of `CommandsBodyModel` | the owner decides when `commands` comes; S9 does not touch `CommandsLayoutModel.ts` |
| an exception declared by the plugin itself, and the `@uislot` quirk of a child class | talked about, not ordered |
| old names of components (`HarnessWorkspaceFilesTab`, `BrowserPanelComponent`) | public names; the contract does not ask for a rename |
| `Buffer` in `byteLength` of `plugins/memory/src/shared/defaults.ts` | a global of Node, not an import; the contract does not reach it and no screen calls it |
| visual check | the owner validates in the application; no agent opens a browser |
| `CreatorRequest` and `CreatorAuditEvent` in the map of `src/backend/server/module.ts` | the second barrier stays |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| a missing spec finds a bug | a `BUG-*.md`, no fix in the slice, and the wrong behaviour is not pinned | the queue changes no behaviour; the owner orders fixes | n |
| the entry of browser and files | renamed, no `index.ts` left behind | two entries drift; nothing imports the old path but the lines the slice changes | n |
| the layout specs already cover part of S3, S9 and S11 | the new specs mount the component alone and do not copy those cases line by line; the old ones stay | the contract asks for one spec per component; the layout specs prove the parts together | n |

**Open questions:**

- open - does `CommandsBodyModel` keep `HarnessLayoutModel` as its base? Recommendation: change it to `Model`, as the contract says for an inner class, in a commit of its own, when the owner answers. No slice waits for it.

## Differences from the source

None - no source draws anything

## Sources

- `workdocs/ai/artifacts/HANDOFF-24-12-2026-01-bring-every-plugin-but-voice-to-the-stru.md` - the goal, the order and the owner's rules
- `tests/unit/structure/plugin-structure.test.ts` and `plugin-rules.ts` at `88a5f661` - what is missing
- `workdocs/ai/skills/harness-plugin/references/decorators.md` - the contract

## Skills

Read in this order, by path; the slice says which ones apply (`IMPLEMENTER-PROMPT.md`).

- `workdocs/ai/skills/harness-plugin/SKILL.md` and `references/decorators.md` - mandatory before any file of a plugin
- `workdocs/ai/skills/harness-ui-components/SKILL.md` - slices with a component: S3 to S5, S7 to S11
- `workdocs/ai/skills/harness-settings/SKILL.md` - settings screens: S3, S5, S9, S11
- `workdocs/ai/skills/decaf-angular-testing/SKILL.md` - every new spec
- `workdocs/ai/skills/decaf-angular-component/SKILL.md` - what a component must keep, read while testing it
- `/home/demerson/development/saaskit/utils/ai/skills/angular/SKILL.md`, `.../typescript/SKILL.md`, `.../vitest/SKILL.md` - asked for by `decaf-angular-testing`
- `/home/demerson/development/saaskit/utils/ai/skills/handoff/SKILL.md` - only to file a bug found on the way
- `/home/demerson/development/saaskit/utils/ai/skills/code-reviewer/SKILL.md` - the reviewer
