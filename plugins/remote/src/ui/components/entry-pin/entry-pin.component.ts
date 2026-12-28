/**
 * @module harness-remote/ui/components/entry-pin
 * @description The entry PIN row of Settings, Remote control: switch and chosen PIN.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import {
  DcfHarnessPinComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsItemComponent,
} from "@decaf-ts/harness-core/ui";
import { DcfHarnessModalComponent, HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import type { RemoteState } from "../../../shared/contracts";
import { switchPosition } from "../../helpers/switch";
import { remoteEntryPinTheme } from "./theme";
import {
  REMOTE_TRANSPORT,
  type RemoteActionRunner,
  type RemoteTransport,
} from "../../transport/remote.transport";

/** Text the person chooses an entry PIN with: 4 to 12 digits. */
const PIN_PATTERN = /^\d{4,12}$/;

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-entry-pin",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfTranslatePipe,
    DcfHarnessModalComponent,
    DcfHarnessPinComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./entry-pin.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "contents" },
})
export class DcfHarnessRemoteEntryPinComponent {
  protected readonly transport = inject<RemoteTransport>(REMOTE_TRANSPORT);

  /** Current remote state; `pin` tells whether the entry PIN is on. */
  readonly state = input<RemoteState | undefined>(undefined);
  /** The panel's action runner, which owns the confirmation PIN dialog. */
  readonly run = input.required<RemoteActionRunner>();
  /** Tells the panel to reload its state after a PIN change. */
  readonly changed = output<void>();

  protected readonly theme = remoteEntryPinTheme;
  protected readonly on = computed(() => this.state()?.pin === true);
  protected readonly turnedOff = computed(() => this.state()?.pinTurnedOff === true);
  protected readonly switching = signal(false);
  protected readonly dialog = signal<"on" | "change" | undefined>(undefined);
  protected readonly error = signal<string | undefined>(undefined);
  /** Position of the switch: clicked while the request runs, then the saved value. */
  protected readonly shown = switchPosition(() => ({ value: this.on(), busy: this.switching() }));
  private readonly newPin = viewChild<DcfHarnessPinComponent>("newPin");
  private readonly againPin = viewChild<DcfHarnessPinComponent>("againPin");

  protected toggle(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    const next = value === true || String(value) === "true";
    if (next) this.open("on");
    else void this.disable();
  }

  protected open(mode: "on" | "change"): void {
    this.error.set(undefined);
    this.dialog.set(mode);
  }

  protected close(): void {
    this.dialog.set(undefined);
    this.error.set(undefined);
    this.shown.set(this.on());
  }

  /** Turns the entry PIN on only with two equal PINs of 4 to 12 digits. */
  protected submit(): void {
    const pin = this.newPin()?.value() ?? "";
    const again = this.againPin()?.value() ?? "";
    if (!PIN_PATTERN.test(pin)) {
      this.error.set("remote.entryPin.errorDigits");
      return;
    }
    if (pin !== again) {
      this.error.set("remote.entryPin.errorMismatch");
      return;
    }
    if (!this.dialog()) return;
    this.error.set(undefined);
    this.switching.set(true);
    void (async () => {
      try {
        await this.run()(async (approvalPin) => {
          try {
            await this.transport.setPin(true, pin, approvalPin);
            this.dialog.set(undefined);
            this.changed.emit();
          } catch (refusal: unknown) {
            if ((refusal as { status?: number })?.status === 401) throw refusal;
            this.error.set((refusal as Error)?.message ?? String(refusal));
          }
        });
      } finally {
        this.switching.set(false);
      }
    })();
  }

  private async disable(): Promise<void> {
    this.switching.set(true);
    try {
      await this.run()(async (approvalPin) => {
        await this.transport.setPin(false, undefined, approvalPin);
        this.changed.emit();
      });
    } finally {
      this.switching.set(false);
    }
  }
}
