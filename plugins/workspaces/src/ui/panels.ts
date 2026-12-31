/**
 * @module harness-workspaces/ui/panels
 * @description The groups the workspaces plugin gives to its own session info box, its step of the
 * onboarding window and the Checks tab of the right panel, declared with `@panel`.
 * @summary Nothing here may import a component.
 */
import { Injector, computed, inject, signal } from "@angular/core";
import type { Signal } from "@angular/core";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { ONBOARDING_STEP_SLOT, OnboardingStepScope } from "@decaf-ts/harness-core/ui/shell";
import type { OnboardingScopedService, OnboardingStepHooks, OnboardingStepStatus } from "@decaf-ts/harness-core/ui/shell";
import type { DcfHarnessWorkspacesOnboardingService } from "./services/onboarding.service";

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

/** The checks of the folder of the conversation. */
@panel({
  id: "workspaces.checks",
  pluginId: "workspaces",
  slot: "sidebar.right.pane.tab",
  title: "settings.menu.checks",
  description: "harness.workspaces.checks.panel",
  order: 120,
  component: "ChecksComponent",
  props: { icon: "checklist", hostInputs: ["workspaceId"] },
})
export class ChecksPanel {
  static readonly components = {
    ChecksComponent: () => import("./components/checks/checks.component").then((m) => m.DcfHarnessWorkspacesChecksComponent),
  };
}

/** Service of an onboarding step loaded for one plugin injector, with its component. */
interface StepHolder<T> {
  readonly loaded: ReturnType<typeof signal<T | null>>;
  loading: Promise<T> | null;
}

const workspacesStepHolders = new WeakMap<Injector, StepHolder<DcfHarnessWorkspacesOnboardingService>>();

function stepHolder<T>(holders: WeakMap<Injector, StepHolder<T>>, injector: Injector): StepHolder<T> {
  let holder = holders.get(injector);
  if (!holder) {
    holder = { loaded: signal<T | null>(null), loading: null };
    holders.set(injector, holder);
  }
  return holder;
}

function loadStep<T extends OnboardingScopedService>(
  holder: StepHolder<T>,
  importer: () => Promise<new () => T>
): Promise<T> {
  const scope = inject(OnboardingStepScope);
  const current = holder.loaded();
  if (current) return Promise.resolve(current);
  holder.loading ??= importer().then((type) => {
    const service = scope.get(type);
    holder.loaded.set(service);
    return service;
  });
  return holder.loading;
}

function workspacesStepHolder(injector: Injector): StepHolder<DcfHarnessWorkspacesOnboardingService> {
  return stepHolder(workspacesStepHolders, injector);
}

function loadWorkspacesStep(): Promise<DcfHarnessWorkspacesOnboardingService> {
  const holder = workspacesStepHolder(inject(Injector));
  return loadStep(holder, () =>
    import("./services/onboarding.service").then((module) => module.DcfHarnessWorkspacesOnboardingService)
  );
}

function lazyStatus(): Signal<OnboardingStepStatus | null> {
  const injector = inject(Injector);
  const holder = workspacesStepHolder(injector);
  void loadWorkspacesStep().catch(() => undefined);
  return computed(() => holder.loaded()?.status() ?? null);
}

function closeWorkspacesStep(): void {
  const holder = workspacesStepHolder(inject(Injector));
  holder.loaded()?.closed();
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
    complete: () => loadWorkspacesStep().then((service) => service.complete()),
    status: () => lazyStatus(),
    leave: () => loadWorkspacesStep().then((service) => service.leave()),
    closed: () => closeWorkspacesStep(),
  };
}
