/**
 * @module harness-workspaces/ui/panels
 * @description The groups the workspaces plugin gives to its own session info box and its step of the
 * onboarding window, declared with `@panel`.
 * @summary Nothing here may import a component.
 */
import { inject } from "@angular/core";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { ONBOARDING_STEP_SLOT } from "@decaf-ts/harness-core/ui/shell";
import type { OnboardingStepHooks } from "@decaf-ts/harness-core/ui/shell";
import { DcfHarnessWorkspacesOnboardingService } from "./services/onboarding.service";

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

/** Connectors of the setting. */
@panel({
  id: "workspaces.info.connectors",
  pluginId: "workspaces",
  slot: "workspace.info.group",
  title: "harness.workspace.info.connectors.title",
  order: 20,
  component: "ConnectorsComponent",
  props: { hostInputs: ["sessionId", "provider", "apiBaseUrl", "apiToken"] },
})
export class ConnectorsPanel {
  static readonly components = {
    ConnectorsComponent: () =>
      import("./components/connectors/connectors.component").then((m) => m.DcfHarnessWorkspacesConnectorsComponent),
  };
}

/** What runs in the background. */
@panel({
  id: "workspaces.info.tasks",
  pluginId: "workspaces",
  slot: "workspace.info.group",
  title: "harness.workspace.info.tasks.title",
  order: 40,
  component: "TasksComponent",
  props: { hostInputs: ["sessionId", "apiBaseUrl", "apiToken"] },
})
export class TasksPanel {
  static readonly components = {
    TasksComponent: () => import("./components/tasks/tasks.component").then((m) => m.DcfHarnessWorkspacesTasksComponent),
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

/** Step of the onboarding window that creates the first workspace; it may be skipped. */
@panel({
  id: "workspaces.onboarding",
  pluginId: "workspaces",
  slot: ONBOARDING_STEP_SLOT,
  title: "onboarding.workspace.title",
  description: "onboarding.workspace.description",
  order: 30,
  component: "OnboardingComponent",
  props: { skippable: true },
})
export class WorkspacesOnboardingPanel {
  static readonly components = {
    OnboardingComponent: () =>
      import("./components/onboarding/onboarding.component").then((m) => m.DcfHarnessWorkspacesOnboardingComponent),
  };
  static readonly hooks: OnboardingStepHooks = {
    complete: () => inject(DcfHarnessWorkspacesOnboardingService).complete(),
    status: () => inject(DcfHarnessWorkspacesOnboardingService).status,
    leave: () => inject(DcfHarnessWorkspacesOnboardingService).leave(),
  };
}
