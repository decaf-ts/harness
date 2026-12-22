# Checks: Settings > Skills (lane `skills`)

`SL` = `src/core/skills/SkillLibrary.ts`; `UI` = `src/ui/harness/settings/harness-skills-settings/`.
Proofs: `T-lib` = `tests/unit/core/skills/skill-library.test.ts`, `T-http` = `tests/integration/server/skills-library.test.ts`,
`T-ui` = `UI/harness-skills-settings.component.spec.ts`, `walk` = the browser walk of the fix round (REPORT.md).

| id | behaviour | our file | proof | result |
| --- | --- | --- | --- | --- |
| S1 | List shows the skills of the global folder (`~/.decaf-harness/skills`), name and description | SL | T-lib, T-http | proven: T-lib "lists the global folder with name, description and raw source"; T-http "lists, scans, imports and switches a skill off without removing it". The HTTP list also carries excluded names found outside the folder |
| S2 | Heading "Installed N" counts the filtered rows | UI | T-ui | proven: T-ui "lists the skills with their state and filters by name" |
| S3 | Search filters by name, case-insensitive | UI | T-ui | proven: same T-ui test (upper-case query) |
| S4 | Switch per skill; label Installed / Not installed; writes `excludedSkills`, keeps the folder | UI, SL | T-ui, T-lib | proven: T-ui "switches a skill through excludedSkills" and the state labels test; T-http (switched-off skill keeps its content) |
| S5 | Eye button opens a preview: title "Preview · name", path, raw SKILL.md, fullscreen, Close; works for a switched-off skill | UI | T-ui | proven: T-ui "previews a skill source" (a switched-off row, title, source, Close) and "toggles the fullscreen preview" |
| S6 | Empty state "No skills in the global skills folder." | UI | T-ui | proven: T-ui "shows loading, empty and error states". Not seen at 390 px when empty |
| S7 | Row whose source is gone shows the error; warning row "Source missing: names" with Consolidate, which removes the broken link | SL, UI | T-lib, T-ui | proven: T-lib "marks a broken link and removes it on consolidate"; T-ui "warns about a missing source, consolidates and rescans" |
| S8 | Rescan button re-copies copied skills from their source and re-reads the list; a missing source keeps the copy | SL, UI | T-lib, T-ui | proven: T-lib "re-copies from the source on refresh and keeps the copy when the source is gone"; same T-ui test (button) |
| S9 | Import scans Claude Code, Codex CLI, OpenCode folders recursively; folder needs SKILL.md with name and description; kebab folder name | SL | T-lib | partly proven: T-lib "scans the external harness folders with their skip reasons" (Claude Code, nested folder, missing description, kebab name, OpenCode not installed). A skill found under OpenCode: not proven |
| S10 | Skip reasons: duplicate in this scan; name already taken by a hand-made folder | SL | T-lib | proven: same T-lib test |
| S11 | Import copy (stamps `imported-from`) or symlink; per item imported / skipped / failed; hand-made folder never overwritten | SL | T-lib | proven: T-lib "imports by copy and by symlink, and never overwrites a hand-made folder", "reports an import that cannot be written as operationFailed and goes on"; T-ui "shows the rows that failed or were skipped, and a failed request" |
| S12 | Import refuses a source outside the three harness folders | SL | T-lib, T-http | proven: T-lib "refuses a source outside the harness skill folders", "refuses a skill whose SKILL.md leads outside the import folders"; T-http "refuses a bad request and a source outside the agent folders" |
| S13 | Dialog: select all with n/m, collapsed group per harness (group checkbox, folder, count, not installed), candidates with description and skip reason | UI | T-ui | proven: T-ui "imports the selected candidates from collapsed groups", "selects and clears one group with its checkbox" |
| S14 | Dialog footer: found count, Copy/Symlink mode with help, "Import to Global" disabled with nothing selected, result summary, failed rows | UI | T-ui | proven: same two import T-ui tests and "shows the rows that failed or were skipped" |
| S15 | Block-scalar front matter (`description: >-`) reads as text | `src/core/skills/SkillFsProvider.ts` | T-lib | proven: T-lib "reads block-scalar descriptions" |
| S16 | Loading and error states on the list | UI | T-ui | proven: T-ui "shows loading, empty and error states". Dark and 390 px of these two: not proven |
| S17 | Preferences group kept (description limit, custom roots, watch); the excluded-names text field is gone | UI, registry | T-ui | proven: T-ui "saves the preferences and keeps the switched-off names" |
| S18 | Neither the list nor the import reads or writes through a link that leaves the trusted folders (guard of S11 and S12) | SL | T-lib | proven: "does not list what a link in the folder reaches outside it and the import folders", "never writes the import marker through a linked SKILL.md", "does not re-copy from a source that now leads outside" |

## Fix round

| id | behaviour | our file | proof | result |
| --- | --- | --- | --- | --- |
| F1 | The source of each copy is a `SkillImport` row; no `.imports.json` is read or written | `src/server/models/SkillImport.ts`, `SkillsApiService.ts` | T-http, walk | proven: no file in the folder, one row per copy on disk, rescan copies the changed source |
| F2 | "Scan again" never writes over a folder that is not an import; its record is forgotten; `.` and `..` refused | SL | T-lib, walk | proven: T-lib "never rescans over a folder that is not our import, nor through `.` or `..`"; walk: a folder replaced by hand keeps its text and loses its row |
| F3 | Importing a switched-off skill again switches it on | `SkillsApiService.ts` | T-http, walk | proven |
| F4 | Front matter: plain values over several lines, nested keys ignored, only a matched pair of quotes removed | `src/core/skills/SkillFsProvider.ts` | T-lib, walk | proven: T-lib "reads plain values over several lines, matched quotes, and ignores nested keys" |
| F5 | Saving a skill that is a link (folder or `SKILL.md`), in any writable layer, answers 409; the original is unchanged; a linked root is followed | `src/core/skills/SkillFsProvider.ts` | T-lib, walk | proven: both link cases in T-lib for `user`, `project` and `custom`; C24b (linked root); walk: folder link, `user` layer |
| F6 | Empty state is the library component with an icon | UI | T-ui, walk | proven |
| F7 | One failing copy does not stop the others | SL | none | not proven |
| F8 | Switching on a skill whose name differs from its folder | `SkillsApiService.ts` | none | not proven |
| F9 | A linked source folder is copied as a real folder, at import and on rescan; the original is unchanged | SL | T-lib | proven: "copies the folder behind a linked source, at import and on rescan, never writing the original" |

## Left out
- A master switch for widgets and its "disabled" text: we have no widget hub.
- A picked folder with toggles (`skillsRoot`): `customRoots` covers it.
- Deleting the folder when a skill is switched off.
- A persisted catalog with cached content: the list reads the disk; only copy sources are recorded.
- Chinese strings: our app ships `en` and `pt`.
- Skills of marketplace plugins.
