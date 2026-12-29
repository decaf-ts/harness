/**
 * @module harness-agents/ui/panels
 * @description The place the agents plugin asks for in the screens of the others: the read-only
 * conversation of a task in the drawer of the board (`orchestration.conversation`).
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The conversation of a task, read only, in the drawer window of the board. */
@panel({
  id: "agents.run.conversation",
  pluginId: "agents",
  slot: "orchestration.conversation",
  title: "agents.run.conversation.title",
  order: 10,
  component: "DcfHarnessAgentsRunConversationComponent",
})
export class AgentsRunConversationPanel {
  static readonly components = {
    DcfHarnessAgentsRunConversationComponent: () =>
      import("./components/run/conversation.component").then(
        (m) => m.DcfHarnessAgentsRunConversationComponent
      ),
  };
}
