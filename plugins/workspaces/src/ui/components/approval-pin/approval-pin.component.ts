/**
 * @module harness-workspaces/ui/components/approval-pin
 * @description Settings row of the optional PIN of approvals.
 * @summary Off by default. Creating, changing and removing it happen in a settings form under the row,
 * never by autosave; changing or removing asks the current PIN. The server keeps only a hash and
 * answers only whether one is set.
 */
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from "@angular/core";
import type { FormGroup } from "@angular/forms";
import {
  DcfButtonComponent,
  DcfPinComponent,
  DcfRendererComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsFormComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import { HARNESS_UI_API_BASE } from "@harness/ui";
import { firstValueFrom } from "rxjs";
import {
  ApprovalPinChangeForm,
  ApprovalPinCreateForm,
  ApprovalPinRemoveForm,
} from "../../../shared/models/ApprovalPinForm.js";
import { approvalPinTheme } from "./theme";

// The form and its fields are drawn by name: the references keep the components in the build.
void DcfHarnessSettingsFormComponent;
void DcfPinComponent;

const FORMS = { create: ApprovalPinCreateForm, change: ApprovalPinChangeForm, remove: ApprovalPinRemoveForm };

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
  imports: [DcfButtonComponent, DcfHarnessSettingsItemComponent, DcfRendererComponent, DcfTranslatePipe],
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
  protected readonly busy = signal(false);
  /** Translation key of the last failure. */
  protected readonly error = signal<string | null>(null);

  private readonly renderer = viewChild(DcfRendererComponent);

  /** Model and globals of the open form. */
  protected readonly form = computed(() => {
    const action = this.action();
    if (!action) return null;
    return {
      model: new FORMS[action](),
      globals: {
        operation: "create",
        locale: "settings.workspace.approvalPin",
        buttons: { submit: { label: action === "remove" ? "remove" : "save" }, clear: false },
      },
    };
  });

  protected readonly handlers = { [ComponentEventNames.Submit]: (): Promise<void> => this.save() };

  constructor() {
    void firstValueFrom(this.http.get<{ enabled: boolean }>(this.url)).then(
      ({ enabled }) => this.enabled.set(enabled),
      () => this.error.set("settings.workspace.approvalPin.failed")
    );
  }

  protected open(action: ApprovalPinAction | null): void {
    this.action.set(action);
    this.error.set(null);
  }

  protected async save(): Promise<void> {
    const action = this.action();
    if (!action || this.busy()) return;
    const typed = this.values();
    const pin = action === "remove" ? "" : typed.pin;
    if (action !== "remove" && pin !== typed.repeat) {
      this.error.set("settings.workspace.approvalPin.mismatch");
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const { enabled } = await firstValueFrom(
        this.http.put<{ enabled: boolean }>(this.url, { pin, currentPin: typed.currentPin })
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

  private values(): { currentPin: string; pin: string; repeat: string } {
    const group = (this.renderer() as unknown as { ownedSession?: { formGroup?: FormGroup } } | undefined)
      ?.ownedSession?.formGroup;
    const value = (name: string): string => String(group?.get(name)?.value ?? "");
    return { currentPin: value("currentPin"), pin: value("pin"), repeat: value("repeat") };
  }
}
