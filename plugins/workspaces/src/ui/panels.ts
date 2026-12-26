/**
 * @module harness-workspaces/ui/panels
 * @description The groups the workspaces plugin gives to its own session info box, declared with `@panel`.
 * @summary Nothing here may import a component.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** Folder, and what other plugins say of it. */
@panel({
  id: "workspaces.info.environment",
  pluginId: "workspaces",
  slot: "workspace.info.group",
  title: "harness.workspace.info.environment",
  order: 10,
  component: "EnvironmentComponent",
  props: { hostInputs: ["sessionId", "workspaceId", "provider", "apiBaseUrl", "apiToken"] },
})
export class EnvironmentPanel {
  static readonly components = {
    EnvironmentComponent: () =>
      import("./components/environment/environment.component").then((m) => m.DcfHarnessWorkspacesEnvironmentComponent),
  };
}

/** Conversation and cost. */
@panel({
  id: "workspaces.info.conversation",
  pluginId: "workspaces",
  slot: "workspace.info.group",
  title: "harness.workspace.info.conversation",
  order: 50,
  component: "ConversationComponent",
  props: { hostInputs: ["sessionId"] },
})
export class ConversationPanel {
  static readonly components = {
    ConversationComponent: () =>
      import("./components/conversation/conversation.component").then((m) => m.DcfHarnessWorkspacesConversationComponent),
  };
}
