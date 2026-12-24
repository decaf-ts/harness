# preferences

`<ngx-decaf-harness-skills-preferences>` (`DcfHarnessSkillsPreferencesComponent`): the form of the `SkillSettings` model,
saved on each change, in Settings > Skills. There is no Update button.

- A save reads `excludedSkills` from the server again, so the switches of the list are never undone.
- An invalid field is sent with its saved value and holds nothing else back.
- A failed read or save shows its reason with Retry; a failed save keeps what was typed.

Spec: `preferences.component.spec.ts`.
