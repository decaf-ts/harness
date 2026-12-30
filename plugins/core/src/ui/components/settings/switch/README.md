# switch

`<ngx-decaf-harness-settings-switch [on]="..." [busy]="..." (toggleEvent)="...">`
(`DcfHarnessSettingsSwitchComponent`): the row that turns a plugin on and off.

- Owns the label (`settings.active.label`), the text that says whether the plugin is on (`settings.active.on` / `.off`,
  `role="status"`) and the switch (`name="enabled"`).
- The caller puts it in its card and does the change: the first settings card of a page (`../card`) and the page that shows
  only the switch (`main` of the application).
- While `busy`, the switch is locked and keeps the position the user chose; then it shows `on`.
- **Do not regress:** the row is `usableWhileOff`: it never fades with the rest of a plugin that is off.

Spec: `switch.component.spec.ts` (`npm run test:frontend -- "<glob>"`).
