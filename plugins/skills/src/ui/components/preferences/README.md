# preferences

`<ngx-decaf-harness-skills-preferences>` (`DcfHarnessSkillsPreferencesComponent`): the form of the `SkillSettings` model,
saved on each change, in Settings > Skills. There is no Update button.

- The custom skill roots are a list of folder fields (`type: "folders"` of the settings item): one
  row per folder with a remove button that names it, and Add folder. The stored list and the
  comma-separated text of the form stay as before; a chosen or committed folder saves at once.
- A save reads `excludedSkills` from the server again, so the switches of the list are never undone.
- An invalid field is sent with its saved value and holds nothing else back.
- A failed read or save shows its reason with Retry; a failed save keeps what was typed.

Spec: `preferences.component.spec.ts`.
