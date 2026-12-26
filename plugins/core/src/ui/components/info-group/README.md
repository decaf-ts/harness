# info-group

`DcfHarnessInfoGroupComponent` (`ngx-decaf-harness-info-group`): one group of the session info box, shared by the plugins
that give a group to it.

```html
<ngx-decaf-harness-info-group title="harness.x.title" [loading]="loading()" [failed]="failed()" (retryEvent)="load()">
  <div [class]="rows.row">...</div>
</ngx-decaf-harness-info-group>
```

- A group with nothing to say is not drawn by its caller: there is no title or line without it.
- `harnessInfoRowTheme` is the class map of the rows.
- **Do not regress:** the line is on top of each group and the box hides the first one.

Spec: `info-group.component.spec.ts`.
