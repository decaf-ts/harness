/**
 * @module harness-workspaces/ui/panels
 * @description The groups the workspaces plugin gives to its own session info box and its step of the
 * onboarding window, declared with `@panel`.
 * @summary Nothing here may import a component.
 */
import { Injector, computed, inject, signal } from "@angular/core";
import type { Signal } from "@angular/core";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { ONBOARDING_STEP_SLOT, OnboardingStepScope } from "@decaf-ts/harness-core/ui/shell";
import type { OnboardingStepHooks, OnboardingStepStatus } from "@decaf-ts/harness-core/ui/shell";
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

/** Service of the workspace step loaded for one plugin injector, with its component. */
interface WorkspacesStepHolder {
  readonly loaded: ReturnType<typeof signal<DcfHarnessWorkspacesOnboardingService | null>>;
  loading: Promise<DcfHarnessWorkspacesOnboardingService> | null;
}

const workspacesStepHolders = new WeakMap<Injector, WorkspacesStepHolder>();

function workspacesStepHolder(injector: Injector): WorkspacesStepHolder {
  let holder = workspacesStepHolders.get(injector);
  if (!holder) {
    holder = { loaded: signal<DcfHarnessWorkspacesOnboardingService | null>(null), loading: null };
    workspacesStepHolders.set(injector, holder);
  }
  return holder;
}

function loadWorkspacesStep(): Promise<DcfHarnessWorkspacesOnboardingService> {
  const scope = inject(OnboardingStepScope);
  const holder = workspacesStepHolder(inject(Injector));
  const current = holder.loaded();
  if (current) return Promise.resolve(current);
  holder.loading ??= import("./services/onboarding.service").then((module) => {
    const service = scope.get(module.DcfHarnessWorkspacesOnboardingService);
    holder.loaded.set(service);
    return service;
  });
  return holder.loading;
}

function lazyStatus(): Signal<OnboardingStepStatus | null> {
  const injector = inject(Injector);
  const holder = workspacesStepHolder(injector);
  void loadWorkspacesStep().catch(() => undefined);
  return computed(() => holder.loaded()?.status() ?? null);
}

function lazyLocale(): Signal<string> {
  const injector = inject(Injector);
  const holder = workspacesStepHolder(injector);
  void loadWorkspacesStep().catch(() => undefined);
  return computed(() => holder.loaded()?.wizardLocale() ?? "onboarding.wizard");
}

function closeWorkspacesStep(): void {
  const holder = workspacesStepHolder(inject(Injector));
  holder.loaded()?.closed();
}

/** Step of the onboarding window that creates the first workspace. */
@panel({
  id: "workspaces.onboarding",
  pluginId: "workspaces",
  slot: ONBOARDING_STEP_SLOT,
  title: "onboarding.workspace.title",
  description: "onboarding.workspace.description",
  order: 30,
  component: "OnboardingComponent",
})
export class WorkspacesOnboardingPanel {
  static readonly components = {
    OnboardingComponent: () =>
      import("./components/onboarding/onboarding.component").then((m) => m.DcfHarnessWorkspacesOnboardingComponent),
  };
  static readonly hooks: OnboardingStepHooks = {
    complete: () => loadWorkspacesStep().then((service) => service.complete()),
    status: () => lazyStatus(),
    locale: () => lazyLocale(),
    leave: () => loadWorkspacesStep().then((service) => service.leave()),
    closed: () => closeWorkspacesStep(),
  };
}
