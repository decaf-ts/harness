/**
 * @module harness-remote/ui/components/section
 * @description The alerts and cards of the remote control settings, in one column.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from "@angular/core";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfProgressComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessApprovalQuestionComponent, DcfHarnessSettingsCardComponent } from "@decaf-ts/harness-core/ui";
import {
  DcfHarnessModalComponent,
  HARNESS_WORKSPACE_API,
  HARNESS_WORKSPACE_PAGE,
  isPluginActive,
  type HarnessApprovalPrompt,
} from "@decaf-ts/harness-core/ui/common";
import {
  acknowledgeRightPanelRequest,
  pendingRightPanelRequest,
  requestRightPanelEntry,
} from "@decaf-ts/harness-side-panel/ui/shell";
import { DcfHarnessRemotePageService } from "../../services/page.service";
import { DcfHarnessRemoteCloudflareComponent } from "../cloudflare/cloudflare.component";
import { DcfHarnessRemoteDevicesComponent } from "../devices/devices.component";
import { DcfHarnessRemoteEntryPinComponent } from "../entry-pin/entry-pin.component";
import { DcfHarnessRemoteQrComponent } from "../qr/qr.component";
import { DcfHarnessRemoteRequestsComponent } from "../requests/requests.component";
import { DcfHarnessRemoteSettingsComponent } from "../settings/settings.component";
import { remoteSectionTheme } from "./theme";

/** Entry id of the terminal tab in the right panel (`plugins/terminal/src/ui/panels.ts`). */
const TERMINAL_PANEL_ID = "terminal.panel";
/** Time the copy confirmation stays, in ms. */
const COPIED_MS = 2_000;
/** Time a terminal request waits for the Workspace panel that navigation opens before it is dropped. */
const DROP_REQUEST_MS = 1_500;

/** Draws the groups in order; a group with nothing to show leaves no space. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-section",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfProgressComponent,
    DcfTranslatePipe,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessModalComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessRemoteCloudflareComponent,
    DcfHarnessRemoteDevicesComponent,
    DcfHarnessRemoteEntryPinComponent,
    DcfHarnessRemoteQrComponent,
    DcfHarnessRemoteRequestsComponent,
    DcfHarnessRemoteSettingsComponent,
  ],
  templateUrl: "./section.component.html",
  host: { "[class]": "theme.cards" },
})
export class DcfHarnessRemoteSectionComponent {
  protected readonly page = inject(DcfHarnessRemotePageService);
  protected readonly theme = remoteSectionTheme;
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly workspaceApi = inject(HARNESS_WORKSPACE_API, { optional: true });
  private readonly workspacePage = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  /** The PIN asked, of unknown length; which PIN it is comes from the 401 reason. */
  protected readonly pinPrompt: HarnessApprovalPrompt = { secret: "pin", pinLength: 0 };
  /** Whether the terminal plugin is on, so "Open in the terminal" may be offered. */
  protected readonly terminalOn = computed(() => isPluginActive("terminal"));
  /** Workspaces loaded for the terminal navigation. */
  private readonly workspaceIds = signal<readonly string[]>([]);
  /** Whether a workspace is registered, so the terminal navigation has somewhere to go. */
  protected readonly hasWorkspace = computed(
    () =>
      this.workspaceIds().length > 0 ||
      (this.workspacePage?.workspaces() ?? []).length > 0 ||
      !!this.workspacePage?.activeWorkspaceId()
  );
  /** Command copied last, while its confirmation shows. */
  protected readonly copied = signal<string | null>(null);
  /** Whether the install of what is missing is running. */
  protected readonly installing = computed(() => {
    const state = this.page.state()?.install?.state;
    return (
      state === "authorizing" ||
      state === "installing" ||
      state === "downloading" ||
      state === "verifying" ||
      state === "extracting"
    );
  });
  /** Cancel is offered only while the permission dialog still waits for the password. */
  protected readonly canCancel = computed(() => {
    const state = this.page.state()?.install?.state;
    return (
      state === "authorizing" ||
      state === "downloading" ||
      state === "verifying" ||
      state === "extracting"
    );
  });
  protected readonly installPercent = computed(() => {
    const view = this.page.state()?.install;
    return Math.max(0, Math.min(100, Math.round((view?.progress ?? 0) * 100)));
  });
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.page.attach(inject(DestroyRef));
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copiedTimer));
    void this.loadWorkspaces();
  }

  private async loadWorkspaces(): Promise<void> {
    const list = this.workspaceApi
      ? await this.workspaceApi.listWorkspaces().catch(() => [])
      : (this.workspacePage?.workspaces() ?? []);
    const ids = (Array.isArray(list) ? list : [])
      .map((workspace) => workspace?.workspaceId)
      .filter((id): id is string => typeof id === "string" && id.length > 0);
    this.workspaceIds.set(ids);
  }

  /** The command to show, copy and type: only a real command has one. */
  protected commandOf(missing: { command?: string }): string | undefined {
    return missing.command || undefined;
  }

  /** The phrase of what is missing, in the page language; never a command. */
  protected instructionOf(missing: { code: string; instruction?: string }): string | undefined {
    if (!missing.instruction) return undefined;
    const key = `remote.panel.missingInstructions.${missing.code}`;
    const translated = this.translate ? (this.translate.instant(key) as string) : key;
    return translated && translated !== key ? translated : missing.instruction;
  }

  /** Starts the one-click install of what is missing. */
  protected install(): void {
    void this.page.install();
  }

  /** Cancels the running install. */
  protected cancelInstall(): void {
    void this.page.cancelInstall();
  }

  /** Starts the Tailscale login and opens the link it prints. */
  protected signIn(): void {
    void this.page.signIn();
  }

  /** Copies the command; the confirmation shows only when the copy worked. */
  protected async copy(command: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(command);
    } catch {
      // Without clipboard access the text can still be selected.
      return;
    }
    clearTimeout(this.copiedTimer);
    this.copied.set(command);
    this.copiedTimer = setTimeout(() => this.copied.set(null), COPIED_MS);
  }

  /**
   * @description Goes to the Workspace of the last workspace opened, then opens a terminal of ours
   * in its right panel with the command typed and not run
   * @summary The request is issued only after that navigation arrived; a request the navigation
   * does not serve is dropped, so it never opens later in another conversation.
   * @param {string} command - real command to type, never run.
   * @return {Promise<void>} resolves once the navigation and request were issued or dropped.
   * @method
   */
  protected async openTerminal(command: string): Promise<void> {
    const workspaceId = this.workspacePage?.activeWorkspaceId() ?? this.workspaceIds()[0];
    if (!workspaceId || !this.router) return;
    let arrived: boolean;
    try {
      arrived = await this.router.navigate(["/workspace", workspaceId]);
    } catch {
      arrived = false;
    }
    if (!arrived) return;
    const title = this.translate ? (this.translate.instant("remote.panel.terminalTitle") as string) : "Terminal";
    requestRightPanelEntry(
      TERMINAL_PANEL_ID,
      { typed: command },
      { key: `remote-install-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title }
    );
    const token = pendingRightPanelRequest()?.token;
    if (token !== undefined) {
      setTimeout(() => acknowledgeRightPanelRequest(token), DROP_REQUEST_MS);
    }
  }

  /** Translation key of why the install failed. */
  protected installErrorKey(code: string): string {
    const known = [
      "network",
      "integrity",
      "too-large",
      "extract",
      "verify",
      "unsupported",
      "declined",
      "unavailable",
      "cancelled",
      "no-curl",
      "temp-folder",
      "download-key",
      "download-list",
      "install-key",
      "install-list",
      "apt-update",
      "package-install",
      "service-enable",
      "operator-set",
      "failed",
    ];
    return known.includes(code) ? `remote.install.errors.${code}` : "remote.install.errors.failed";
  }
}
