/**
 * @module harness-workspaces/ui/services/onboarding.service
 * @description Rules of the first-workspace step of the onboarding window.
 * @summary Owns the folder, name and approval mode typed in the step, stores the mode, creates the
 * workspace and tells the address the window leaves for. The step component only draws it; the
 * window calls its hooks (`complete`, `status`, `leave`) in the injector of the workspaces plugin.
 */
import { Injectable, computed, inject, signal } from "@angular/core";
import type { Signal } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import { SESSION_PERMISSION_MODES } from "@decaf-ts/harness-core/shared";
import type { SessionPermissionMode } from "@decaf-ts/harness-core/shared";
import {
  HARNESS_WORKSPACE_PAGE,
  HarnessPreferencesService,
  HarnessUiApi,
  harnessErrorMessage,
} from "@decaf-ts/harness-core/ui/common";
import type { WorkspaceView } from "@decaf-ts/harness-core/ui/common";
import type { OnboardingStepStatus } from "@decaf-ts/harness-core/ui/shell";
import { DEFAULT_WORKSPACE_SETTINGS } from "../../shared/settings";

/** Approval mode of the step: the stored modes without the empty "server default" value. */
export type OnboardingApprovalMode = Exclude<SessionPermissionMode, "">;

/** Approval modes offered by the step, in the order the chat names them. */
export const ONBOARDING_APPROVAL_MODES: readonly OnboardingApprovalMode[] = SESSION_PERMISSION_MODES.filter(
  (mode): mode is OnboardingApprovalMode => mode !== ""
);

/** Mode a fresh install starts at: file edits apply without asking. */
export const ONBOARDING_DEFAULT_APPROVAL_MODE: OnboardingApprovalMode = "edits";

/** Translation key and parameters of an error shown under the folder field. */
export interface OnboardingWorkspaceError {
  /** Translation key of the message. */
  readonly key: string;
  /** Interpolation parameters of the message, when it has any. */
  readonly params?: Readonly<Record<string, unknown>>;
}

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
  const trimmed = path.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  const parts = trimmed.split("/");
  return parts[parts.length - 1] ?? "";
}

/**
 * @description Rules and state of the first-workspace onboarding step
 * @summary Lives in the injector of the workspaces plugin. "Create and start" stores the work
 * folder in the workspace settings, stores the approval mode in `sessionPermission` of the
 * general settings, creates the workspace (or takes the one an already-registered folder gives
 * back), refreshes the workspace list of the page and leaves for `/workspace/<id>`. Skipping stores and creates nothing and leaves for the workspace in use, or
 * Home when there is none. A refused folder keeps the typed values and says why under the field.
 * @class DcfHarnessWorkspacesOnboardingService
 * @category Harness UI
 */
@Injectable()
export class DcfHarnessWorkspacesOnboardingService {
  private readonly api = inject(HarnessUiApi);
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly page = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });

  /** Folder typed or chosen in the folder field. */
  readonly folder = signal("");
  /** Workspace name; follows the folder until the person types another. */
  readonly name = signal("");
  /** Work folder of the AI inside the workspace, e.g. `workdocs/ai`. */
  readonly workFolder = signal<string>(DEFAULT_WORKSPACE_SETTINGS.workFolder);
  /** Approval mode of the step; starts at the stored one, or `edits`. */
  readonly mode = signal<OnboardingApprovalMode>(ONBOARDING_DEFAULT_APPROVAL_MODE);
  /** Error under the folder field, or `null`. */
  readonly error = signal<OnboardingWorkspaceError | null>(null);
  /** Error under the work folder field, or `null`. */
  readonly workFolderError = signal<OnboardingWorkspaceError | null>(null);
  /** `true` while "Create and start" is running. */
  readonly busy = signal(false);
  /** Workspace created or found by the last successful run of {@link complete}, or `null`. */
  readonly created = signal<WorkspaceView | null>(null);
  /** The four approval modes offered, in the order of the chat. */
  readonly modes: readonly OnboardingApprovalMode[] = ONBOARDING_APPROVAL_MODES;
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
  /** Whether the person chose a mode; a late settings load no longer moves it. */
  private modeChosen = false;
  /** Whether the person typed a work folder; a late settings load no longer moves it. */
  private workFolderTyped = false;

  constructor() {
    this.mode.set(this.storedMode());
    this.workFolder.set(this.storedWorkFolder());
    void this.preferences.loaded.then(() => {
      if (!this.modeChosen) this.mode.set(this.storedMode());
      if (!this.workFolderTyped) this.workFolder.set(this.storedWorkFolder());
    });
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
   * @description Store the work folder typed in the step
   * @param {string} value - relative folder inside the workspace.
   * @returns {void}
   * @method
   */
  setWorkFolder(value: string): void {
    this.workFolderTyped = true;
    this.workFolder.set(value ?? "");
    if (this.workFolderError()) this.workFolderError.set(null);
  }

  /**
   * @description Choose the approval mode of the new sessions
   * @param {OnboardingApprovalMode} mode - one of {@link modes}.
   * @returns {void}
   * @method
   */
  setMode(mode: OnboardingApprovalMode): void {
    if (!ONBOARDING_APPROVAL_MODES.includes(mode)) return;
    this.modeChosen = true;
    this.mode.set(mode);
  }

  /**
   * @description Create and start: store the approval mode, create the workspace and remember it
   * @summary A missing folder calls nothing and marks the folder field. A refused folder keeps
   * what was typed and sets {@link error}: 403 protected, 400 not found or not a folder, anything
   * else the reason of the server. A folder that already is a workspace gives that one.
   * @return {Promise<boolean>} `true` when the page may move; `false` to stay with the reason.
   * @method
   */
  async complete(): Promise<boolean> {
    if (this.busy()) return false;
    const path = this.folder().trim();
    if (!path) {
      this.error.set({ key: "onboarding.workspace.folder.empty" });
      return false;
    }
    this.busy.set(true);
    this.error.set(null);
    this.workFolderError.set(null);
    try {
      const workFolder = this.workFolder().trim() || DEFAULT_WORKSPACE_SETTINGS.workFolder;
      try {
        await this.preferences.saveWorkspace({ workFolder });
      } catch (cause: unknown) {
        this.workFolderError.set(workFolderError(cause));
        return false;
      }
      try {
        await this.preferences.saveGeneral({ sessionPermission: this.mode() });
      } catch (cause: unknown) {
        this.error.set(failedError(cause));
        return false;
      }
      let created: WorkspaceView;
      try {
        const title = this.name().trim();
        const result = await firstValueFrom(this.api.createWorkspace({ path, ...(title ? { title } : {}) }));
        created = result.workspace;
      } catch (cause: unknown) {
        this.error.set(createError(cause));
        return false;
      }
      this.created.set(created);
      await this.page?.refresh().catch(() => undefined);
      return true;
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * @description Address the window opens after finishing or skipping the step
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

  /** Mode stored in the general settings, or the default for an empty one. */
  private storedMode(): OnboardingApprovalMode {
    const stored = this.preferences.general().sessionPermission;
    return ONBOARDING_APPROVAL_MODES.includes(stored as OnboardingApprovalMode)
      ? (stored as OnboardingApprovalMode)
      : ONBOARDING_DEFAULT_APPROVAL_MODE;
  }

  /** Work folder stored in the workspace settings, or the default for an empty one. */
  private storedWorkFolder(): string {
    const stored = this.preferences.workspace().workFolder;
    return typeof stored === "string" && stored.trim() ? stored : DEFAULT_WORKSPACE_SETTINGS.workFolder;
  }
}

/** Error text under the folder field for a folder the server refused. */
function createError(error: unknown): OnboardingWorkspaceError {
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 403) return { key: "onboarding.workspace.folder.protected" };
  if (status === 400) return { key: "onboarding.workspace.folder.notFound" };
  return failedError(error);
}

/** Error text under the work folder field for a folder settings save that failed. */
function workFolderError(error: unknown): OnboardingWorkspaceError {
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 400) return { key: "onboarding.workspace.workFolder.invalid" };
  return failedError(error);
}

/** Error text under the folder field for any other failure. */
function failedError(error: unknown): OnboardingWorkspaceError {
  return { key: "onboarding.workspace.error.failed", params: { reason: harnessErrorMessage(error) } };
}
