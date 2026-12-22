# harness-settings-tabs

`DcfHarnessSettingsTabsComponent` (`ngx-decaf-harness-settings-tabs`): `ngx-decaf-tab` inside a
settings card.

```html
<ngx-decaf-harness-settings-tabs [tabs]="tabs" [(activeIndex)]="active">
  <ng-template let-tab>...</ng-template>
</ngx-decaf-harness-settings-tabs>
```

- Only the tab list has the inset of the card, so the rows of a panel reach both edges.
- Every panel stays mounted: what was typed is still there after visiting another tab.
- **Do not regress:** the library tab takes any `ng-template` in its content as the template of its
  panels. Project one, and put structural directives inside it.

Spec: `harness-settings-tabs.component.spec.ts`.
