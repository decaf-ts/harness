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
import { HARNESS_UI_API_BASE } from "../../api/harness-api.service";
import { harnessErrorMessage } from "../../api/errors";
import { harnessHomeRowTheme } from "./theme";
import type { HomeRowErrorText, IHarnessHomeRowTheme } from "./theme";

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
  ],
  templateUrl: "./home-row.component.html",
  styleUrl: "./home-row.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessHomeRowComponent {
  /** Theme slots of the row. */
  readonly theme: IHarnessHomeRowTheme = harnessHomeRowTheme;
  /**
   * Whether the row is the bordered box of the onboarding step. Without it the
   * row is one settings item of the card (Settings > General).
   */
  readonly bordered = input(false);
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(HARNESS_UI_API_BASE)}/harness-home`;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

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

  constructor() {
    void this.load();
  }

  /**
   * @description Open the edit of the folder path
   * @return {void}
   * @method
   */
  handleChange(): void {
    if (this.state()?.readOnly || this.open()) return;
    this.error.set(null);
    this.path.set(this.state()?.pending ?? this.state()?.home ?? "");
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
    this.busy.set(true);
    this.error.set(null);
    try {
      const stored = await firstValueFrom(
        this.http.put<HarnessHomeState>(this.base, { path: this.path() })
      );
      this.state.set(stored);
      this.open.set(false);
    } catch (cause: unknown) {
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

  private async load(): Promise<void> {
    this.loadError.set(null);
    try {
      const state = await firstValueFrom(this.http.get<HarnessHomeState>(this.base));
      this.state.set(state);
    } catch (cause: unknown) {
      this.loadError.set(harnessErrorMessage(cause));
    }
  }

  private focusInput(): void {
    this.host.nativeElement
      .querySelector<HTMLInputElement>('ngx-decaf-input[data-testid="home-path-input"] input')
      ?.focus();
  }
}
