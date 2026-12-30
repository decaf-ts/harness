# `@decaf-ts/harness-core/ui/slots`

The slot contract of the harness, part of the core plugin: a framework-neutral slot registry with an Angular
outlet component (`../components/slot-outlet/`). Plugins declare named slots and register components against
them; host layouts render the active entries at the matching outlet. The application reads this entry at start,
so nothing it exports may reach a settings component, and `shared/` of a plugin may not import it.

The source is compiled by the application (`paths` of the `tsconfig` files); nothing is installed.

## Surface

| Export | Purpose |
| --- | --- |
| `HarnessLayoutModel`, `HarnessPageModel`, `uislot`, `getModelUiSlots` | The layout contract (`layout-model.ts`): a section a plugin gives extends `HarnessLayoutModel`, a routed page `HarnessPageModel`, and both fill positions with `@uislot(Component \| Model, props?, options?)` (`@uislot(Component, slot?, props?, options?)` also works). In a layout every position is drawn in place; in a page `main` is drawn in the body and the others go to the shell region of the same name. |
| `SlotRegistry` | Declares slots and registers component entries against them. |
| `SLOT_ROOT` | Reserved root slot key. |
| `DcfHarnessSlotOutletComponent` (`ngx-decaf-harness-slot-outlet`) | Renders the active entries of one slot. |
| `SLOT_REGISTRY` | Angular `InjectionToken` for the shared registry instance. |
| `SLOT_ROOT`, `normalizeSlotTheme` | Registry helpers. |
| `slotThemeAttributes`, `slotThemeScope`, `slotThemeToken`, `slotThemesMatch`, `SLOT_SCOPE_ATTRIBUTE`, `SLOT_THEME_ATTRIBUTE` | Theme isolation helpers. |
| `SlotComponent`, `SlotElectContext`, `SlotEntrySnapshot`, `SlotKind`, `SlotNodeSnapshot`, `SlotRegistration`, `SlotScope`, `SlotSelector`, `SlotSpec` | Framework-neutral contracts. |

## Usage

```ts
import { Component } from "@angular/core";
import { DcfHarnessSlotOutletComponent } from "@decaf-ts/harness-core/ui/slots";

@Component({
  standalone: true,
  imports: [DcfHarnessSlotOutletComponent],
  template: `<ngx-decaf-harness-slot-outlet name="toolbar.actions" theme="dark" />`,
})
export class ToolbarComponent {}
```

`DcfHarnessSlotOutletComponent` accepts a required `name` slot key, an optional `theme`
token stamped on every mounted entry, and an optional scope override. Projected
content is shown only when the slot has no active entry.

## License

See `../../../LICENSE.md` of the plugin.
