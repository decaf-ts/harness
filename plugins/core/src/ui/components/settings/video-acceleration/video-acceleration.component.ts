/**
 * @module harness-core/ui/components/settings/video-acceleration
 * @description Row of the desktop "Video acceleration" setting.
 * @summary The switch asks before changing: the shell applies the choice only at its next start, so
 * confirming saves the field, asks the desktop shell to restart at the page it is on now, and the
 * app comes back on this page. Cancel, the close button, Escape or the mask puts the switch back
 * and saves nothing. The row only knows the field and the restart command, never how the shell
 * carries the choice to WebKit.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import { FormControl } from "@angular/forms";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { formatValidationError } from "@decaf-ts/harness/shared";
import { HarnessPreferencesService } from "../../../preferences/harness-preferences.service";
import { DcfHarnessModalComponent } from "../../harness-modal/harness-modal.component";
import { DcfHarnessModalSectionComponent } from "../../harness-modal-section/harness-modal-section.component";
import type { IHarnessSettingsVideoAccelerationTheme } from "./theme";
import { harnessSettingsVideoAccelerationTheme } from "./theme";

/** Signature of the desktop shell command bridge injected by the app. */
type TauriInvoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;

/** The Tauri invoke function of the desktop page, or `undefined` outside the app. */
function tauriInvoke(): TauriInvoke | undefined {
  const scope = globalThis as {
    __TAURI__?: { core?: { invoke?: TauriInvoke }; invoke?: TauriInvoke };
  };
  return scope.__TAURI__?.core?.invoke ?? scope.__TAURI__?.invoke;
}

/**
 * @description Video acceleration row of the desktop app (`ngx-decaf-harness-settings-video-acceleration`)
 * @summary The settings item draws its label and description. Toggling opens the harness confirmation:
 * confirming saves `videoAcceleration` through the preferences store and invokes the desktop command
 * that restarts the app at the current path and query; every other way of closing reverts the switch.
 * @class DcfHarnessSettingsVideoAccelerationComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-settings-video-acceleration",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./video-acceleration.component.html",
  styleUrl: "./video-acceleration.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessSettingsVideoAccelerationComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly preferences = inject(HarnessPreferencesService);

  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessSettingsVideoAccelerationTheme>>();
  /** Effective theme slots. */
  protected readonly resolvedTheme = computed<IHarnessSettingsVideoAccelerationTheme>(() =>
    mergeTheme<IHarnessSettingsVideoAccelerationTheme>(
      harnessSettingsVideoAccelerationTheme,
      this.theme()
    )
  );
  /** Form control of the field, delivered by the renderer; its value is what the server stored. */
  readonly formControl = input<FormControl | undefined>();
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Position the server holds. */
  private readonly stored = signal(false);
  /** Whether the confirmation is open. */
  protected readonly asking = signal(false);
  /** Position chosen in the confirmation, `null` when there is none. */
  protected readonly pending = signal<boolean | null>(null);
  /** Whether the save or the restart command is running. */
  protected readonly busy = signal(false);
  /** Failure shown under the switch, as a translation key or the server text. */
  protected readonly error = signal<string | null>(null);
  /** Position the switch draws; the checkbox updates it through its two-way binding. */
  protected readonly shown = signal(false);

  constructor() {
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
    effect((onCleanup) => {
      const control = this.formControl();
      if (!control) return;
      const sync = (value: unknown): void => {
        const next = value === true;
        this.stored.set(next);
        if (!this.asking() && !this.busy()) this.shown.set(next);
      };
      untracked(() => sync(control.value));
      const changes = control.valueChanges.subscribe(sync);
      onCleanup(() => changes.unsubscribe());
    });
  }

  /** Opens the confirmation with the position the switch moved to. */
  protected handleToggle(event: unknown): void {
    if (this.busy() || this.asking()) return;
    const value = (event as { value?: unknown } | null)?.value;
    const next = value === true || String(value) === "true";
    this.error.set(null);
    this.pending.set(next);
    this.asking.set(true);
  }

  /**
   * A close of the modal from the user puts the switch back and saves nothing; while the save or
   * the restart command runs the close is ignored and the modal stays open.
   */
  protected handleOpenChange(open: boolean): void {
    if (!open && this.busy()) return;
    this.asking.set(open);
    if (!open) this.revert();
  }

  /** Cancel button of the confirmation. */
  protected handleCancel(): void {
    if (this.busy()) return;
    this.asking.set(false);
    this.revert();
  }

  /**
   * Saves the chosen position and asks the desktop shell to restart at this page.
   * A failed save puts the switch back and shows why; a failed restart keeps the saved value
   * and says so, so the person can restart the app themselves.
   */
  protected async handleConfirm(): Promise<void> {
    if (this.busy()) return;
    const next = this.pending();
    if (next === null) return;
    this.busy.set(true);
    this.error.set(null);
    let saved = false;
    try {
      const values = await this.preferences.saveGeneral({ videoAcceleration: next });
      saved = true;
      const value = values?.videoAcceleration === true;
      this.stored.set(value);
      this.shown.set(value);
      this.formControl()?.setValue(value, { emitEvent: false });
      this.pending.set(null);
      this.asking.set(false);
      const invoke = tauriInvoke();
      if (!invoke) throw new Error("The desktop restart command is unavailable");
      await invoke("restart_app_at", { path: this.currentPage() });
    } catch (cause: unknown) {
      if (saved) {
        this.error.set("settings.desktop.videoAcceleration.restartFailed");
      } else {
        this.revert();
        this.asking.set(false);
        this.error.set(formatValidationError(cause));
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** Puts the switch back to the stored position. */
  private revert(): void {
    this.pending.set(null);
    this.shown.set(this.stored());
  }

  /** Path and query of the page the app must come back on; the port can differ after a restart. */
  private currentPage(): string {
    const location = (
      globalThis as { location?: { pathname?: string; search?: string } }
    ).location;
    return `${location?.pathname || "/"}${location?.search || ""}`;
  }
}
