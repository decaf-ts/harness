# empty

`<ngx-decaf-harness-settings-empty>` (`DcfHarnessSettingsEmptyComponent`): the empty state for the inside of a card or
of a framed section. It is the library empty state without its own border, fill and shadow. **Every plugin screen uses
it**; `tests/unit/structure/settings-empty-state.test.ts` refuses `ngx-decaf-empty-state` in a plugin template.

- Inputs: `title` and `subtitle` (text or translation key), `icon`, `showIcon`, `theme`, `className`.
- It needs a card or frame around it: alone on a page it has no surface.
- **Do not regress:** `bg-transparent` without `!` stays in the theme; the application styles read that class name.

Spec: `empty.component.spec.ts` (`npm run test:frontend -- "<glob>"`).
