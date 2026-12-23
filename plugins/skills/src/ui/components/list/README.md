# list

`<ngx-decaf-harness-skills-list>` (`DcfHarnessSkillsListComponent`): the global skills folder in Settings > Skills. Each
skill is a settings item with a switch, a preview and a delete button; the folder is rescanned and the skills of Claude
Code, Codex CLI and OpenCode are imported from here.

The rows are in a settings card and the infinite list of the settings (`ngx-decaf-harness-settings-rows`). The title, the
buttons, the count and the search are in `../../layout/SkillsLayoutModel.ts` and reach the list through
`../../handlers/section.handler.ts`.

Server calls come from the injection token `SKILL_LIBRARY_TRANSPORT`; its default is `SkillsClient` on the address and
token of the application.

Delete removes only the link of a linked skill. It is off for a switched-off name the folder does not hold.
