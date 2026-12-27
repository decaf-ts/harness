/**
 * @module harness-remote/ui/panels
 * @description What the remote control plugin adds to the session info box, declared with `@panel`.
 * @summary The line belongs to the Environment group and has no `settingsKey`: with the plugin off
 * no line is left in the box.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The remote control line of the Environment group of the session info box. */
@panel({
  id: "remote.info.line",
  pluginId: "remote",
  slot: "workspace.info.environment",
  title: "remote.info.name",
  order: 20,
  component: "DcfHarnessRemoteInfoLineComponent",
})
export class RemoteInfoLinePanel {
  static readonly components = {
    DcfHarnessRemoteInfoLineComponent: () =>
      import("./components/line/line.component").then((m) => m.DcfHarnessRemoteInfoLineComponent),
  };
}

/** What `RemotePlugin` lists. */
export const REMOTE_PANELS = [RemoteInfoLinePanel] as const;
