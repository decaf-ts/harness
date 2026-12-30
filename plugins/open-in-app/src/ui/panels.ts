/**
 * @module harness-open-in-app/ui/panels
 * @description What the open-in-app plugin adds to the application, declared with `@panel`.
 * @summary One seat: the split button of the Workspace top bar, `workspace.topbar.action`. Nothing
 * here may import a component: `components` holds its loader.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The split button of the Workspace top bar: opens the workspace folder in a discovered application. */
@panel({
  id: "open-in-app.action",
  pluginId: "open-in-app",
  slot: "workspace.topbar.action",
  title: "harness.openInApp.main.aria",
  order: 100,
  component: "DcfHarnessOpenInAppButtonComponent",
  props: { hostInputs: ["workspaceId", "workspacePath", "defaultEditor", "apiBaseUrl", "apiToken"] },
})
export class OpenInAppButtonPanel {
  static readonly components = {
    DcfHarnessOpenInAppButtonComponent: () =>
      import("./components/button/button.component").then((m) => m.DcfHarnessOpenInAppButtonComponent),
  };
}
