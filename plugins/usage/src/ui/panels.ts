/**
 * @module harness-usage/ui/panels
 * @description The place the usage plugin asks for in the screens of the others.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The usage as a tab of the providers settings. */
@panel({
  id: "usage.providers",
  pluginId: "usage",
  slot: "settings.providers.tab",
  title: "harness.ai.usage.tab",
  component: "DcfHarnessUsageScreensComponent",
})
export class UsageProvidersPanel {
  static readonly components = {
    DcfHarnessUsageScreensComponent: () =>
      import("./components/screens/screens.component").then((m) => m.DcfHarnessUsageScreensComponent),
  };
}
