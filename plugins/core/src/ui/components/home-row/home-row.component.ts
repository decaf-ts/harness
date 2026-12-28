/**
 * @module harness-core/ui/components/home-row
 * @description Row of the global folder of the harness, shared by the onboarding step and Settings > General.
 * @summary Reads `GET /harness-home` and saves a new folder with `PUT /harness-home`; the
 * server applies a saved choice at the next start (copy, verify, rename), so the row only
 * shows the folder in use, the read-only state set by `HARNESS__HOME`, the folder waiting
 * for the restart and why a refused path or a failed copy happened.
 */
import { HttpClient } from "@angular/common/http";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  inject,
  input,
  signal,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfFieldErrorComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { HarnessHomeState } from "@decaf-ts/harness/shared";
import { firstValueFrom } from "rxjs";
import { DcfHarnessSettingsItemComponent } from "../settings/item/item.component";
import { DcfHarnessApprovalQuestionComponent } from "../approval-question/approval-question.component";
import {
  HARNESS_UI_API_BASE,
  HarnessUiApi,
} from "../../api/harness-api.service";
import { harnessErrorMessage } from "../../api/errors";
import {
  DcfHarnessApprovalService,
  type HarnessApprovalOwner,
} from "../../services/approval.service";
import { harnessHomeRowTheme } from "./theme";
import type { HomeRowErrorText, IHarnessHomeRowTheme } from "./theme";
import { isDesktopApplication } from "../../helpers/desktop";

/** Reason codes of `PUT /harness-home` that have a text of their own under the field. */
const REASON_KEYS: Readonly<Record<string, string>> = {
  HARNESS_HOME_EMPTY: "home.errors.empty",
  HARNESS_HOME_RELATIVE: "home.errors.relative",
  HARNESS_HOME_NOT_EMPTY: "home.errors.notEmpty",
  HARNESS_HOME_NESTED: "home.errors.notEmpty",
  HARNESS_HOME_INSIDE_WORKSPACE: "home.errors.insideWorkspace",
  HARNESS_HOME_FORBIDDEN: "home.errors.protected",
  HARNESS_HOME_NOT_ALLOWED: "home.errors.protected",
  HARNESS_HOME_ENV_READ_ONLY: "home.readOnly",
  HARNESS_HOME_COPY_FAILED: "home.errors.copyFailed",
  HARNESS_HOME_RECORD_INVALID: "home.errors.recordInvalid",
  HARNESS_HOME_FOLDER_MISSING: "home.errors.folderMissing",
  HARNESS_HOME_IN_USE: "home.errors.inUse",
  HARNESS_HOME_LOCK_TIMEOUT: "home.errors.lockTimeout",
};

/**
 * @description Global folder row (`ngx-decaf-harness-home-row`)
 * @summary Closed by default: the current path and "Change" (except when
 * `HARNESS__HOME` makes it read only). "Change" opens the path field with
 * "Save" and "Cancel"; a save stores the folder for the next start and shows
 * the folder in use beside the folder after the restart. A refused path shows
 * its text under the field; a failed copy and a read failure show an alert.
 * With `bordered` (the onboarding step) it is a bordered box of its own; without
 * it (Settings > General) it is one more `ngx-decaf-harness-settings-item` row
 * of the card: same padding, label, helper and divider, and its control at the
 * right edge of the other controls.
 * @class DcfHarnessHomeRowComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-home-row",
  standalone: true,
  imports: [
    CommonModule,
    DcfAlertComponent,
    DcfButtonComponent,
    DcfFieldErrorComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTranslatePipe,
    DcfHarnessSettingsItemComponent,
    DcfHarnessApprovalQuestionComponent,
  ],
  templateUrl: "./home-row.component.html",
  styleUrl: "./home-row.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessHomeRowComponent implements OnDestroy {
  /** Theme slots of the row. */
  readonly theme: IHarnessHomeRowTheme = harnessHomeRowTheme;
  /** Whether the row runs in the desktop app, where a restart also copies the folder. */
  readonly desktop = isDesktopApplication();
  /** Whether the desktop restart command is being invoked. */
  readonly restarting = signal(false);
  /**
   * Whether the row is the bordered box of the onboarding step. Without it the
   * row is one settings item of the card (Settings > General).
   */
  readonly bordered = input(false);
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(HARNESS_UI_API_BASE)}/harness-home`;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly api = inject(HarnessUiApi);
  private readonly approvals = inject(DcfHarnessApprovalService);
  /** Approval flow of the save: asks the configured credential or PIN on a `401`. */
  protected readonly approval: HarnessApprovalOwner = this.approvals.owner();
  private readonly outsideClick = (event: MouseEvent): void => {
    if (!this.bordered() || !this.open() || !this.dirty()) return;
    const target = event.target as Node | null;
    if (target && this.host.nativeElement.contains(target)) return;
    event.preventDefault();
    event.stopPropagation();
    this.error.set({ key: "home.unsaved" });
    setTimeout(() => this.focusInput(), 0);
  };

  /** Id of the path input, shared with its label. */
  readonly inputId = `dcf-harness-home-row-path-${generateRandomValue()}`;
  /** Id of the error line under the path field. */
  readonly errorId = `dcf-harness-home-row-error-${generateRandomValue()}`;

  /** State answered by the server, or `undefined` while the read is in flight. */
  readonly state = signal<HarnessHomeState | undefined>(undefined);
  /** Whether the path field is open. */
  readonly open = signal(false);
  /** Path typed in the open field. */
  readonly path = signal("");
  /** `true` while the save is running. */
  readonly busy = signal(false);
  /** Error under the path field, or `null`. */
  readonly error = signal<HomeRowErrorText | null>(null);
  /** Reason of a failed read, or `null`. */
  readonly loadError = signal<string | null>(null);
  /** What the server asks the person to type for a refused save, when `401`. */
  protected readonly prompt = this.approval.prompt;

  constructor() {
    void this.load();
    this.host.nativeElement.ownerDocument?.addEventListener(
      "click",
      this.outsideClick,
      true
    );
  }

  /** Whether a path was typed and not saved. */
  protected dirty(): boolean {
    const value = this.path().trim();
    return this.open() && value.length > 0 && value !== this.savedPath();
  }

  private savedPath(): string {
    return this.state()?.pending ?? this.state()?.home ?? "";
  }

  /** Translation key of a state error code. */
  protected reasonKey(code: string | null): string {
    return (code && REASON_KEYS[code]) || "home.errors.generic";
  }

  /** Headers of the approval flow for the next save request. */
  private approvalHeaders(): Record<string, string> | undefined {
    const access = this.approval.headers();
    const headers: Record<string, string> = {};
    if (access.pin) headers["x-harness-approval-pin"] = access.pin;
    if (access.token) headers["x-harness-approval-token"] = access.token;
    return Object.keys(headers).length ? headers : undefined;
  }

  ngOnDestroy(): void {
    this.host.nativeElement.ownerDocument?.removeEventListener(
      "click",
      this.outsideClick,
      true
    );
    this.approval.release();
  }

  /**
   * @description Open the edit of the folder path
   * @return {void}
   * @method
   */
  handleChange(): void {
    if (!this.state() || this.state()?.readOnly || this.open()) return;
    this.error.set(null);
    this.path.set(this.savedPath());
    this.open.set(true);
    setTimeout(() => this.focusInput(), 0);
  }

  /**
   * @description Store the path typed in the open field
   * @param {unknown} value - raw value from the input `inputEvent`.
   * @return {void}
   * @method
   */
  handlePathInput(value: unknown): void {
    this.path.set((value ?? "").toString());
    if (this.error()) this.error.set(null);
  }

  /**
   * @description Close the open field without saving
   * @return {void}
   * @method
   */
  handleCancel(): void {
    if (this.busy()) return;
    this.error.set(null);
    this.open.set(false);
    setTimeout(() => this.focusChange(), 0);
  }

  /**
   * @description Save the typed path for the next start
   * @summary Sends `PUT /harness-home`; on success shows the folder in use and
   * the folder after the restart, closing the field. A refused path shows its
   * text under the field and keeps it open.
   * @return {Promise<void>} resolves when the save ended.
   * @method
   */
  async handleSave(): Promise<void> {
    if (this.busy()) return;
    const value = this.path().trim();
    if (!value) {
      this.error.set({ key: "home.errors.empty" });
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const headers = this.approvalHeaders();
      const stored = await firstValueFrom(
        this.http.put<HarnessHomeState>(
          this.base,
          { path: value },
          headers ? { headers } : undefined
        )
      );
      this.state.set(stored);
      this.open.set(false);
      setTimeout(() => this.focusChange(), 0);
    } catch (cause: unknown) {
      const status = (cause as { status?: unknown } | null)?.status;
      if (
        status === 401 &&
        (await this.approval.request(
          cause,
          () => firstValueFrom(this.api.approvalAccess()),
          () => void this.handleSave()
        ))
      ) {
        return;
      }
      this.error.set(this.refusal(cause));
    } finally {
      this.busy.set(false);
    }
  }

  /** Error text of a refused save: the mapped reason, or the generic failure with the server reason. */
  private refusal(cause: unknown): HomeRowErrorText {
    const body = (cause as { error?: unknown } | null)?.error;
    const reason =
      body && typeof body === "object"
        ? (body as { reason?: unknown }).reason
        : undefined;
    if (typeof reason === "string" && REASON_KEYS[reason]) {
      return { key: REASON_KEYS[reason] };
    }
    return { key: "home.failed", params: { reason: harnessErrorMessage(cause) } };
  }

  /**
   * @description Read the state again after a read failed
   * @return {Promise<void>} resolves when the read ended.
   * @method
   */
  async load(): Promise<void> {
    this.loadError.set(null);
    try {
      const state = await firstValueFrom(this.http.get<HarnessHomeState>(this.base));
      this.state.set(state);
    } catch (cause: unknown) {
      this.loadError.set(harnessErrorMessage(cause));
    }
  }

  /**
   * @description Restart the desktop server and reload the page
   * @summary Invokes the desktop shell command that stops the server, starts it
   * again so the pending global folder is copied and verified, and reloads the
   * page. Does nothing outside the desktop app.
   * @return {Promise<void>} resolves when the command was sent.
   * @method
   */
  async handleRestart(): Promise<void> {
    if (this.restarting()) return;
    const scope = globalThis as {
      __TAURI__?: {
        core?: { invoke?: (command: string) => Promise<unknown> };
        invoke?: (command: string) => Promise<unknown>;
      };
    };
    const invoke = scope.__TAURI__?.core?.invoke ?? scope.__TAURI__?.invoke;
    if (typeof invoke !== "function") return;
    this.restarting.set(true);
    try {
      await invoke("restart_app");
    } catch {
      this.restarting.set(false);
    }
  }

  private focusInput(): void {
    this.host.nativeElement
      .querySelector<HTMLInputElement>('ngx-decaf-input[data-testid="home-path-input"] input')
      ?.focus();
  }

  private focusChange(): void {
    const target =
      this.host.nativeElement.querySelector<HTMLElement>(
        '[data-testid="home-change"] button'
      ) ??
      this.host.nativeElement.querySelector<HTMLElement>(
        '[data-testid="home-change"]'
      );
    target?.focus();
  }
}
