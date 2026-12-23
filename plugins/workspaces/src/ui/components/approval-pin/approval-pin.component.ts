/**
 * @module harness-workspaces/ui/components/approval-pin
 * @description Settings rows of the optional PIN of approvals: on or off, length and the PIN itself.
 * @summary Off by default. Turning it on with no PIN saved opens the form that creates one; turning it
 * off, changing or removing a saved PIN ask the current one, which the server checks. The server keeps
 * only a hash, in its secret vault.
 */
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from "@angular/core";
import { FormControl, type FormGroup } from "@angular/forms";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfCrudFieldComponent,
  DcfCrudFormComponent,
  DcfPinComponent,
  DcfRendererComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import { DcfHarnessModalComponent, HARNESS_UI_API_BASE } from "@harness/ui";
import { firstValueFrom } from "rxjs";
import {
  ApprovalPinChangeForm,
  ApprovalPinConfirmForm,
  ApprovalPinCreateForm,
  sizePinField,
} from "../../../shared/models/ApprovalPinForm.js";
import { APPROVAL_PIN_LENGTHS, DEFAULT_WORKSPACE_SETTINGS } from "../../../shared/settings.js";
import { approvalPinTheme } from "./theme";

// The form and its fields are drawn by name: the references keep the components in the build.
void DcfCrudFormComponent;
void DcfPinComponent;

/** What the open form does. */
export type ApprovalPinAction = "create" | "change" | "remove" | "disable";

/** What the server says about the PIN. */
interface PinState {
  readonly enabled: boolean;
  readonly saved: boolean;
  readonly length: number;
}

/**
 * @description Approval PIN rows (`ngx-decaf-harness-workspaces-approval-pin`)
 * @class DcfHarnessWorkspacesApprovalPinComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-approval-pin",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfCrudFieldComponent,
    DcfHarnessModalComponent,
    DcfHarnessSettingsItemComponent,
    DcfRendererComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./approval-pin.component.html",
  styleUrl: "./approval-pin.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesApprovalPinComponent {
  protected readonly theme = approvalPinTheme;
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(HARNESS_UI_API_BASE)}/workspace-settings`;
  private readonly renderer = viewChild(DcfRendererComponent);

  /** `undefined` while it is not known. */
  protected readonly state = signal<PinState | undefined>(undefined);
  /** Digits of the next PIN, as the settings row says. */
  protected readonly digits = signal<number>(DEFAULT_WORKSPACE_SETTINGS.approvalPinLength);
  /** Open form, or `null`. */
  protected readonly action = signal<ApprovalPinAction | null>(null);
  protected readonly busy = signal(false);
  /** Translation key of the last failure. */
  protected readonly error = signal<string | null>(null);
  /** Draws the switch again, so that a change that did not happen does not stay on it. */
  protected readonly switchDraw = signal(0);
  protected readonly lengthControl = new FormControl<string>(String(DEFAULT_WORKSPACE_SETTINGS.approvalPinLength));
  protected readonly lengthOptions = APPROVAL_PIN_LENGTHS.map((length) => ({ value: String(length), text: String(length) }));

  /** Model and globals of the open form. */
  protected readonly form = computed(() => {
    const action = this.action();
    if (!action) return null;
    const saved = this.state()?.length ?? 0;
    const Form =
      action === "create" ? ApprovalPinCreateForm : action === "change" ? ApprovalPinChangeForm : ApprovalPinConfirmForm;
    if (action !== "create") sizePinField(Form, "currentPin", "current", saved);
    if (action === "create" || action === "change") {
      sizePinField(Form, "pin", "next", this.digits());
      sizePinField(Form, "repeat", "repeat", this.digits());
    }
    return {
      model: new Form(),
      globals: {
        operation: "create",
        locale: "settings.workspace.approvalPin",
        buttons: {
          submit: { label: action === "remove" ? "remove" : action === "disable" ? "disable" : "save" },
          clear: false,
        },
      },
    };
  });

  protected readonly handlers = { [ComponentEventNames.Submit]: (): Promise<void> => this.save() };

  constructor() {
    void this.load();
    this.lengthControl.valueChanges.subscribe((value) => void this.saveLength(Number(value)));
  }

  protected open(action: ApprovalPinAction | null): void {
    this.action.set(action);
    this.error.set(null);
    if (!action) this.switchDraw.update((draw) => draw + 1);
  }

  protected toggle(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    const on = value === true || String(value) === "true";
    const state = this.state();
    if (!state || on === state.enabled) return;
    if (!on) this.open("disable");
    else if (!state.saved) this.open("create");
    else void this.send({ enabled: true });
  }

  protected async save(): Promise<void> {
    const action = this.action();
    if (!action) return;
    const typed = this.values();
    if (action === "disable") return this.send({ enabled: false, currentPin: typed.currentPin });
    if (action === "remove") return this.send({ pin: "", currentPin: typed.currentPin });
    if (typed.pin !== typed.repeat) return this.error.set("settings.workspace.approvalPin.mismatch");
    if (typed.pin.length !== this.digits()) return this.error.set("settings.workspace.approvalPin.short");
    return this.send({ pin: typed.pin, currentPin: typed.currentPin });
  }

  private async load(): Promise<void> {
    try {
      const [state, settings] = await Promise.all([
        firstValueFrom(this.http.get<PinState>(`${this.base}/pin`)),
        firstValueFrom(this.http.get<{ approvalPinLength?: number }>(this.base)),
      ]);
      const digits = settings.approvalPinLength ?? DEFAULT_WORKSPACE_SETTINGS.approvalPinLength;
      this.digits.set(digits);
      this.lengthControl.setValue(String(digits), { emitEvent: false });
      this.state.set(state);
    } catch {
      this.error.set("settings.workspace.approvalPin.failed");
    }
  }

  private async saveLength(length: number): Promise<void> {
    if (length === this.digits()) return;
    this.error.set(null);
    try {
      await firstValueFrom(this.http.put(this.base, { approvalPinLength: length }));
      this.digits.set(length);
    } catch {
      this.lengthControl.setValue(String(this.digits()), { emitEvent: false });
      this.error.set("settings.workspace.approvalPin.failed");
    }
  }

  private async send(body: { enabled?: boolean; pin?: string; currentPin?: string }): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.state.set(await firstValueFrom(this.http.put<PinState>(`${this.base}/pin`, body)));
      this.open(null);
    } catch (error) {
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      const reason = status === 400 ? "short" : status === 401 ? "wrong" : status === 429 ? "paused" : "failed";
      this.error.set(`settings.workspace.approvalPin.${reason}`);
      this.switchDraw.update((draw) => draw + 1);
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
