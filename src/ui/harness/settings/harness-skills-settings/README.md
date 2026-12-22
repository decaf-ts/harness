# harness-skills-settings

Settings > Skills (`<ngx-decaf-harness-skills-settings>`, `DcfHarnessSkillsSettingsComponent`).

Input `transport: SkillLibraryTransport` (required): the harness app passes its REST client.

Lists the global skills folder (`~/.decaf-harness/skills`) with search, a switch and a source
preview per skill; imports the skills of Claude Code, Codex CLI and OpenCode (copy or link);
rescans the copies; removes broken links; keeps the description limit, custom roots and watch
preferences. A switched-off skill is added to `excludedSkills`; no folder is removed.
