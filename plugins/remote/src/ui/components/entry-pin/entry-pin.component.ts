/**
 * @module harness-remote/ui/components/entry-pin
 * @description Turns the entry PIN on or off and shows a new PIN once.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { DcfButtonComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import type { RemoteState } from "../../../shared/contracts";
import { remoteEntryPinTheme } from "./theme";
import {
  REMOTE_TRANSPORT,
  type RemoteActionRunner,
  type RemoteTransport,
} from "../../transport/remote.transport";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-entry-pin",
  standalone: true,
  imports: [DcfButtonComponent, DcfTranslatePipe, DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent],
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
  protected readonly shownPin = signal<string | undefined>(undefined);
  protected readonly on = computed(() => this.state()?.pin === true);

  protected enable(): void {
    void this.run()(async (pin) => {
      const answer = pin ? await this.transport.setPin(true, pin) : await this.transport.setPin(true);
      this.shownPin.set(answer.pin);
      this.changed.emit();
    });
  }

  protected disable(): void {
    void this.run()(async () => {
      await this.transport.setPin(false);
      this.shownPin.set(undefined);
      this.changed.emit();
    });
  }

  protected wrote(): void {
    this.shownPin.set(undefined);
    this.changed.emit();
  }
}
