/**
 * @module harness-usage/ui/panels
 * @description The places the usage plugin asks for in the screens of the others: the Account group of the session
 * info box and the view Usage of the orchestration page. The slot `settings.providers.tab` of the providers settings
 * stays empty today: the usage has its own section of the settings (`settings/sections` of `plugin.ts`).
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** What is left at the provider of the conversation, a group of the session info box. */
@panel({
  id: "usage.info.account",
  pluginId: "usage",
  slot: "workspace.info.group",
  title: "harness.ai.usage.account.title",
  order: 70,
  component: "DcfHarnessUsageAccountComponent",
  props: { hostInputs: ["provider", "apiBaseUrl", "apiToken"] },
})
export class UsageInfoAccountPanel {
  static readonly components = {
    DcfHarnessUsageAccountComponent: () =>
      import("./components/account/account.component").then((m) => m.DcfHarnessUsageAccountComponent),
  };
}

/** What one orchestration spent, by task, by agent and by model, a view of the orchestration page. */
@panel({
  id: "usage.orchestration",
  pluginId: "usage",
  slot: "orchestration.view",
  title: "harness.ai.usage.orchestration.view",
  order: 40,
  component: "DcfHarnessUsageScreensComponent",
})
export class UsageOrchestrationPanel {
  static readonly components = {
    DcfHarnessUsageScreensComponent: () =>
      import("./components/screens/screens.component").then((m) => m.DcfHarnessUsageScreensComponent),
  };
}
