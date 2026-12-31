/**
 * @module harness-agents/ui/panels
 * @description The places the agents plugin asks for in the screens of the others: the read-only
 * conversation of a task in the drawer of the board (`orchestration.conversation`), the read-only
 * conversation of an asked agent in the Workspace window (`workspace.conversation`) and the view
 * Team of the orchestration page (`orchestration.view`).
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

/** The conversation of an asked agent, read only, in the window of the Workspace. */
@panel({
  id: "agents.talk-conversation",
  pluginId: "agents",
  slot: "workspace.conversation",
  title: "agents.run.conversation.title",
  component: "DcfHarnessAgentsRunConversationComponent",
  props: { hostInputs: ["sessionId"] },
})
export class AgentsTalkConversationPanel {
  static readonly components = {
    DcfHarnessAgentsRunConversationComponent: () =>
      import("./components/run/conversation.component").then(
        (m) => m.DcfHarnessAgentsRunConversationComponent
      ),
  };
}

/** The view Team: the tree of the team and who works, waits or rests, and on what. */
@panel({
  id: "agents.team-at-work",
  pluginId: "agents",
  slot: "orchestration.view",
  title: "agents.atWork.view",
  order: 30,
  component: "DcfHarnessAgentsTeamGraphComponent",
})
export class AgentsTeamAtWorkPanel {
  static readonly components = {
    DcfHarnessAgentsTeamGraphComponent: () =>
      import("./components/teams/graph.component").then(
        (m) => m.DcfHarnessAgentsTeamGraphComponent
      ),
  };
}
