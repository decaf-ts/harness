/**
 * @module harness-workspaces/ui/components/approval-pin
 * @description Settings row of the optional PIN of approvals.
 * @summary Off by default. Creating, changing and removing it happen in a small form of the row,
 * never by autosave; changing or removing asks the current PIN. The server keeps only a hash and
 * answers only whether one is set.
 */
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { ChangeDetectionStrategy, Component, inject, signal } from "@angular/core";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { HARNESS_UI_API_BASE } from "@harness/ui";
import { firstValueFrom } from "rxjs";
import { approvalPinTheme } from "./theme";

/** What the open form does. */
export type ApprovalPinAction = "create" | "change" | "remove";

/**
 * @description Approval PIN row (`ngx-decaf-harness-workspaces-approval-pin`)
 * @class DcfHarnessWorkspacesApprovalPinComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-approval-pin",
  standalone: true,
  imports: [DcfButtonComponent, DcfHarnessSettingsItemComponent, DcfInputFieldComponent, DcfTranslatePipe],
  templateUrl: "./approval-pin.component.html",
  styleUrl: "./approval-pin.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesApprovalPinComponent {
  protected readonly theme = approvalPinTheme;
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(HARNESS_UI_API_BASE)}/workspace-settings/pin`;

  /** Whether a PIN is set; `undefined` while it is not known. */
  protected readonly enabled = signal<boolean | undefined>(undefined);
  /** Open form, or `null`. */
  protected readonly action = signal<ApprovalPinAction | null>(null);
  protected readonly current = signal("");
  protected readonly next = signal("");
  protected readonly repeat = signal("");
  protected readonly busy = signal(false);
  /** Translation key of the last failure. */
  protected readonly error = signal<string | null>(null);

  constructor() {
    void firstValueFrom(this.http.get<{ enabled: boolean }>(this.url)).then(
      ({ enabled }) => this.enabled.set(enabled),
      () => this.error.set("settings.workspace.approvalPin.failed")
    );
  }

  protected open(action: ApprovalPinAction | null): void {
    this.action.set(action);
    this.current.set("");
    this.next.set("");
    this.repeat.set("");
    this.error.set(null);
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const action = this.action();
    if (!action || this.busy()) return;
    const pin = action === "remove" ? "" : this.next();
    if (action !== "remove" && pin !== this.repeat()) {
      this.error.set("settings.workspace.approvalPin.mismatch");
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const { enabled } = await firstValueFrom(
        this.http.put<{ enabled: boolean }>(this.url, { pin, currentPin: this.current() })
      );
      this.open(null);
      this.enabled.set(enabled);
    } catch (error) {
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      const reason = status === 400 ? "short" : status === 401 ? "wrong" : status === 429 ? "paused" : "failed";
      this.error.set(`settings.workspace.approvalPin.${reason}`);
    } finally {
      this.busy.set(false);
    }
  }
}
