# tabs

`DcfHarnessSettingsTabsComponent` (`ngx-decaf-harness-settings-tabs`): `ngx-decaf-tab` over the
cards of a settings page, never inside one.

```html
<ngx-decaf-harness-settings-tabs [tabs]="tabs" [(activeIndex)]="active">
  <ng-template let-tab>...</ng-template>
</ngx-decaf-harness-settings-tabs>
```

Declared in a layout model, each tab with the model it draws and no template:

```ts
@uislot(DcfHarnessSettingsTabsComponent, {
  tabs: [
    { title: "settings.skills.installed", layout: SkillsInstalledModel },
    { title: "settings.skills.preferences", layout: SkillsPreferencesModel },
  ],
})
override main!: string;
```

- No inset, so the tab list lines up with the edges of the cards.
- Every panel stays mounted: what was typed is still there after visiting another tab.
- **Do not regress:** the library tab takes any `ng-template` in its content as the template of its
  panels. Project one, and put structural directives inside it.

Spec: `tabs.component.spec.ts`.
