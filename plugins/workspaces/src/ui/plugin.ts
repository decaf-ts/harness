/**
 * @module harness-workspaces/ui/plugin
 * @description The workspaces plugin in the browser.
 */
import { DestroyRef, Injector, inject, untracked } from "@angular/core";
import { HarnessPlugin, OnboardingStepScope, registerPanelSlots } from "@decaf-ts/harness-core/ui/shell";
import { registerRightPanelPage } from "@decaf-ts/harness-side-panel/ui/shell";
import { WorkspaceService } from "./services/workspace.service";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { ConnectorsPanel, ConversationPanel, EnvironmentPanel, TasksPanel, WorkspacesOnboardingPanel, WorkspacesOnboardingSettingsPanel } from "./panels";
import { WORKSPACE_SLOTS } from "./slots";

/**
 * @description Owner of the slots of the Workspace page
 * @summary It gives its own groups to the session info box, its first-workspace step to the onboarding window and the Workspace as the page the side panel follows. It has no settings section of its own: the workspace settings are a group of the general ones.
 * @class WorkspacesPlugin
 * @extends HarnessPlugin
 */
export class WorkspacesPlugin extends HarnessPlugin {
  readonly id = "workspaces";
  override readonly panels = [
    EnvironmentPanel,
    ConnectorsPanel,
    TasksPanel,
    ConversationPanel,
    WorkspacesOnboardingPanel,
    WorkspacesOnboardingSettingsPanel,
  ];
  override readonly providers = [OnboardingStepScope];
  override readonly texts = { en, pt };

  override start(): void {
    const destroyRef = inject(DestroyRef);
    const injector = inject(Injector);
    destroyRef.onDestroy(registerPanelSlots(WORKSPACE_SLOTS));
    // Built by the first reading, as before; untracked, as the service creates effects and a `computed` may be who reads.
    const workspaces = (): WorkspaceService => untracked(() => injector.get(WorkspaceService));
    destroyRef.onDestroy(
      registerRightPanelPage({
        sessionId: () => workspaces().activeSessionId(),
        draftSessionId: () => workspaces().draftSessionId(),
        workspaceId: () => workspaces().activeWorkspaceId(),
        workspacePath: () => workspaces().activeWorkspace()?.path,
        hasSession: (id) => workspaces().sessions().some((session) => session.sessionId === id),
      })
    );
  }
}
