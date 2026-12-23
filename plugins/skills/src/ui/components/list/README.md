# harness-skills-settings

The skill list of Settings > Skills (`<ngx-decaf-harness-skills-settings>`,
`DcfHarnessSkillsSettingsComponent`), shown below the preferences form.

The form (description limit, custom roots, watching) is not here: the settings card draws it from
the `SkillSettings` model (`src/shared/settings/SkillSettings.ts`), loaded and saved by the `skills`
entry of `plugin-settings.registry.ts`.

Server calls come from the injection token `SKILL_LIBRARY_TRANSPORT`; the harness app binds it to
its REST client.

Lists the global skills folder (`~/.decaf-harness/skills`) with search, a switch and a source
preview per skill; imports the skills of Claude Code, Codex CLI and OpenCode (copy or link);
rescans the copies; removes broken links. A switched-off skill is added to `excludedSkills`; no
folder is removed.
