/**
 * @module harness-dummy/ui/panels
 * @description What the dummy plugin adds to the application, declared with `@panel`.
 * @summary Nothing here may import a component: `components` holds its loader.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The "Click me" card and tab. */
@panel({
  id: "dummy.ping",
  pluginId: "dummy",
  slot: "sidebar.right.pane.tab",
  title: "dummy.ping.title",
  description: "dummy.ping.description",
  order: 200,
  component: "DcfHarnessDummyPingComponent",
  props: {
    icon: "flask",
    hostInputs: ["apiBaseUrl", "apiToken"],
  },
})
export class DummyPingPanel {
  static readonly components = {
    DcfHarnessDummyPingComponent: () => import("./components/ping/ping.component").then((m) => m.DcfHarnessDummyPingComponent),
  };
}
