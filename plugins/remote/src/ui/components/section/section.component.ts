/**
 * @module harness-remote/ui/components/section
 * @description The alerts and cards of the remote control settings, in one column.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from "@angular/core";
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
  isPluginActive,
  type HarnessApprovalPrompt,
} from "@decaf-ts/harness-core/ui/common";
import { requestRightPanelEntry } from "@decaf-ts/harness-side-panel/ui/shell";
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
  /** The confirmation PIN, of unknown length. */
  protected readonly pinPrompt: HarnessApprovalPrompt = { secret: "pin", pinLength: 0 };
  /** Whether the terminal plugin is on, so "Open in the terminal" may be offered. */
  protected readonly terminalOn = computed(() => isPluginActive("terminal"));
  /** Command copied last, while its confirmation shows. */
  protected readonly copied = signal<string | null>(null);
  /** Whether the install of what is missing is running. */
  protected readonly installing = computed(() => {
    const state = this.page.state()?.install?.state;
    return state === "authorizing" || state === "downloading" || state === "verifying" || state === "extracting";
  });
  protected readonly installPercent = computed(() => {
    const view = this.page.state()?.install;
    return Math.max(0, Math.min(100, Math.round((view?.progress ?? 0) * 100)));
  });
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.page.attach(inject(DestroyRef));
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copiedTimer));
  }

  /** The command to show, copy and type: the system command, else the instruction in the page language. */
  protected commandOf(missing: { code: string; command?: string; instruction?: string }): string | undefined {
    if (missing.command) return missing.command;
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

  /** Opens a terminal of ours in the right panel with the command typed and not run. */
  protected openTerminal(command: string): void {
    const title = this.translate ? (this.translate.instant("remote.panel.terminalTitle") as string) : "Terminal";
    requestRightPanelEntry(
      TERMINAL_PANEL_ID,
      { typed: command },
      { key: `remote-install-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title }
    );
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
      "failed",
    ];
    return known.includes(code) ? `remote.install.errors.${code}` : "remote.install.errors.failed";
  }
}
