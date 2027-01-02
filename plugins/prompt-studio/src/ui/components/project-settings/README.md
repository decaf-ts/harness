# Prompt Studio project panel (`ngx-decaf-harness-prompt-studio-project-settings`)

Panel of the project of the open prompt: name (editable), id, creation date and the project
variables with add, edit and delete. Opened from the side menu button (`prompt-studio-project-settings-open`)
in its modal, and from the Variables tab link.

## Consumer API

- Inputs: `project` (`ProjectView | null`), `variables` (`Record<string, string>`), `disabled`,
  plus the component contract inputs.
- Output: `savedEvent` `{ project?, variables? }` after a store.

## Behaviour contracts

- Saving the name sends `PATCH /projects/:id` through `updateProject`; saving the variables reads
  the current server list and sends `PUT /prompt-studio/projects/:id/variables` with only the
  intended change applied on top of it (added, edited and removed against the list shown), so a
  variable another tab added meanwhile is kept.
- A blank name, a name outside `[A-Za-z_][A-Za-z0-9_]{0,63}` or a duplicate variable name is
  refused on the panel and nothing is sent.

## Contract spec

`project-settings.component.spec.ts` proves C33. Run:
`npm run test:frontend -- '../../../plugins/prompt-studio/src/ui/components/project-settings/*.spec.ts'`.

## Project file actions (spec 6)

- "Export project" (`prompt-studio-project-export`) opens a confirmation asking whether
  completions go into the file; "Include completions" sends `exportProject(id, { completions: true })`
  and "Without completions" sends `false`; nothing is sent before a choice (C64).
- "Import Project" (`prompt-studio-project-import`) opens a browser file picker built in script
  (`helpers/project-import.ts`), parses the JSON, sends `importProject(id, parsed)` and shows the
  counts, the kept variable names with their stored values (`prompt-studio-import-result`,
  `prompt-studio-import-kept-<name>`) and the names of imported code evaluators stored turned off
  (`prompt-studio-import-code-off`, from `result.codeEvaluatorsOff`); it then refreshes the
  variables and emits `savedEvent`
  with them (C65, C66). A file that is not JSON is refused on the panel before any request.
- "Import Forge Project" (`prompt-studio-project-import-forge`) sits beside "Import Project" and
  submits a Promptmetheus Forge export through the same picker and route (the server converts it);
  its notices (`result.notices`) show as one `prompt-studio-import-notice` line each, translated
  by `promptStudioImportNoticeText` (C69).
