/**
 * @module harness-workspaces/ui/services/onboarding.service
 * @description Rules of the first-workspace step of the onboarding window.
 * @summary Owns the folder and name typed in the step, creates the workspace and tells the address
 * the window leaves for when the step finishes. The step component only draws it; the window calls
 * its hooks (`complete`, `status`, `leave`, `closed`) in the injector of the workspaces plugin. The
 * instance is held by `OnboardingStepScope` of that injector and dies with the plugin.
 */
import { Injectable, computed, inject, signal } from "@angular/core";
import type { Signal } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import { HARNESS_WORKSPACE_PAGE, HarnessUiApi } from "@decaf-ts/harness-core/ui/common";
import type { WorkspaceView } from "@decaf-ts/harness-core/ui/common";
import type { OnboardingStepStatus } from "@decaf-ts/harness-core/ui/shell";
import { OnboardingStepState, onboardingFailedError } from "./onboarding-shared";
import type { OnboardingWorkspaceError } from "./onboarding-shared";

export {
  ONBOARDING_APPROVAL_MODES,
  ONBOARDING_DEFAULT_APPROVAL_MODE,
} from "./onboarding-shared";
export type { OnboardingApprovalMode, OnboardingWorkspaceError } from "./onboarding-shared";

/** Translation keys of the status line while the step creates the workspace. */
export const ONBOARDING_WORKSPACE_CREATING_KEY = "onboarding.workspace.status.creating";

/**
 * @description Last part of a folder path, used as the suggested workspace name
 * @summary Trailing slashes are ignored; the filesystem root and an empty path give `""`.
 * @param {string} path - folder path typed or chosen.
 * @return {string} the last segment of the path, or `""`.
 * @function onboardingFolderName
 */
export function onboardingFolderName(path: string): string {
  const trimmed = path.trim().replace(/[\\/]+$/, "");
  if (!trimmed || /^[A-Za-z]:$/.test(trimmed)) return "";
  const parts = trimmed.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

/**
 * @description Rules and state of the first-workspace onboarding step
 * @summary Held by `OnboardingStepScope` of the workspaces plugin injector, so it lives and dies with
 * the plugin. "Create and start" creates the workspace (or takes the one an already-registered
 * folder gives back), refreshes the workspace list of the page and leaves for `/workspace/<id>`.
 * The folder is required: an empty one marks the field and creates nothing. A refused folder keeps
 * the typed values and says why under the field. Skip is handled by the window: it creates nothing
 * and opens Home.
 * @class DcfHarnessWorkspacesOnboardingService
 * @category Harness UI
 */
@Injectable()
export class DcfHarnessWorkspacesOnboardingService extends OnboardingStepState {
  private readonly api = inject(HarnessUiApi);
  private readonly page = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });

  /** Folder typed or chosen in the folder field. */
  readonly folder = signal("");
  /** Workspace name; follows the folder until the person types another. */
  readonly name = signal("");
  /** Error under the folder field, or `null`. */
  readonly error = signal<OnboardingWorkspaceError | null>(null);
  /** Workspace created or found by the last successful run of {@link complete}, or `null`. */
  readonly created = signal<WorkspaceView | null>(null);
  /** Status line of the step while it creates the workspace, or `null` when idle. */
  readonly status: Signal<OnboardingStepStatus | null> = computed<OnboardingStepStatus | null>(() => {
    if (!this.busy()) return null;
    return {
      kind: "busy",
      text: this.translate?.instant(ONBOARDING_WORKSPACE_CREATING_KEY) ?? ONBOARDING_WORKSPACE_CREATING_KEY,
    };
  });

  /** Whether the person typed a name of their own; until then the name follows the folder. */
  private nameTyped = false;

  /** Forgets the typed and derived state of the step. */
  protected clear(): void {
    this.folder.set("");
    this.name.set("");
    this.nameTyped = false;
    this.error.set(null);
    this.created.set(null);
    this.busy.set(false);
  }

  /** Asks the window to move the focus to the folder field. */
  private focusFolder(): void {
    this.requestFocus('ngx-decaf-input[data-testid="onboarding-workspace-folder"] input');
  }

  /**
   * @description Store the folder typed or chosen and follow it with the name until one is typed
   * @param {string} value - folder path.
   * @returns {void}
   * @method
   */
  setFolder(value: string): void {
    this.folder.set(value ?? "");
    if (this.error()) this.error.set(null);
    if (!this.nameTyped) this.name.set(onboardingFolderName(value ?? ""));
  }

  /**
   * @description Store the workspace name; from here on the name no longer follows the folder
   * @param {string} value - typed name.
   * @returns {void}
   * @method
   */
  setName(value: string): void {
    this.nameTyped = true;
    this.name.set(value ?? "");
  }

  /**
   * @description Create and start: create the workspace and remember it
   * @summary A missing folder calls nothing and marks the folder field. A refused folder keeps
   * what was typed and sets {@link error}: 403 protected, 400 not found or not a folder, anything
   * else the reason of the server. A folder that already is a workspace gives that one.
   * @return {Promise<boolean>} `true` when the page may move; `false` to stay with the reason.
   * @method
   */
  async complete(): Promise<boolean> {
    if (this.busy()) return false;
    const session = this.session;
    const path = this.folder().trim();
    if (!path) {
      this.error.set({ key: "onboarding.workspace.folder.empty" });
      this.focusFolder();
      return false;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      let created: WorkspaceView;
      try {
        const title = this.name().trim();
        const result = await firstValueFrom(this.api.createWorkspace({ path, ...(title ? { title } : {}) }));
        created = result.workspace;
      } catch (cause: unknown) {
        if (session !== this.session) return false;
        this.error.set(createError(cause));
        this.focusFolder();
        return false;
      }
      if (session !== this.session) return false;
      this.created.set(created);
      await this.page?.refresh().catch(() => undefined);
      return session === this.session;
    } finally {
      if (session === this.session) this.busy.set(false);
    }
  }

  /**
   * @description Address the window opens after finishing the last step
   * @summary The created workspace when {@link complete} succeeded; otherwise the workspace in use,
   * or Home when there is none.
   * @return {Promise<string>} route path to open.
   * @method
   */
  async leave(): Promise<string> {
    const created = this.created();
    if (created) return `/workspace/${encodeURIComponent(created.workspaceId)}`;
    const active = this.page?.activeWorkspaceId?.() ?? null;
    return active ? `/workspace/${encodeURIComponent(active)}` : "/home";
  }
}

/** Error text under the folder field for a folder the server refused. */
function createError(error: unknown): OnboardingWorkspaceError {
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 403) return { key: "onboarding.workspace.folder.protected" };
  if (status === 400) return { key: "onboarding.workspace.folder.notFound" };
  return onboardingFailedError(error);
}
