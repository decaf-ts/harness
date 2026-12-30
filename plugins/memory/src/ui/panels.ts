/**
 * @module harness-memory/ui/panels
 * @description The line the memory plugin gives to the session info box: whether it is on, with no component.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** Memory on or off, with the way to its settings. */
@panel({
  id: "memory.info",
  pluginId: "memory",
  slot: "workspace.info.environment",
  title: "harness.memory.info",
  order: 20,
  props: { settingsKey: "memory" },
})
export class MemoryInfoPanel {
  static readonly components = {};
}
