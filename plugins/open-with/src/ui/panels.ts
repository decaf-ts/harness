/**
 * @module harness-open-with/ui/panels
 * @description What the open-with plugin adds to the application, declared with `@panel`.
 * @summary One seat: the split button of the Workspace top bar, `workspace.topbar.action`. Nothing
 * here may import a component: `components` holds its loader.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The split button of the Workspace top bar: opens the workspace folder in a discovered application. */
@panel({
  id: "open-with.action",
  pluginId: "open-with",
  slot: "workspace.topbar.action",
  title: "harness.openWith.main.aria",
  order: 100,
  component: "DcfHarnessOpenWithButtonComponent",
  props: { hostInputs: ["workspaceId", "workspacePath", "defaultEditor", "apiBaseUrl", "apiToken"] },
})
export class OpenWithButtonPanel {
  static readonly components = {
    DcfHarnessOpenWithButtonComponent: () =>
      import("./components/button/button.component").then((m) => m.DcfHarnessOpenWithButtonComponent),
  };
}
