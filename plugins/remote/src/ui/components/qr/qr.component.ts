/**
 * @module harness-remote/ui/components/qr
 * @description The connection card: the address, and the one-use entry QR code and its link, while remote control is on.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from "@angular/core";
import { DcfButtonComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { BarcodeTypes, DcfBarcodeComponent } from "@decaf-ts/for-angular/barcode";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { remoteQrTheme } from "./theme";
import type { RemoteQrView, RemoteState } from "../../../shared/contracts";
import {
  REMOTE_TRANSPORT,
  type RemoteActionRunner,
  type RemoteTransport,
} from "../../transport/remote.transport";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-qr",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfTranslatePipe,
    DcfBarcodeComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
  ],
  templateUrl: "./qr.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "contents" },
})
export class DcfHarnessRemoteQrComponent {
  protected readonly transport = inject<RemoteTransport>(REMOTE_TRANSPORT);
  private readonly destroyRef = inject(DestroyRef);

  /** Current remote state; the button exists only while remote control is on. */
  readonly state = input<RemoteState | undefined>(undefined);
  /** Whether the address is the temporary one, which can be copied. */
  readonly quick = input(false);
  /** The page's action runner, which owns the confirmation PIN question. */
  readonly run = input.required<RemoteActionRunner>();
  /** Tells the page to reload its state after a code change. */
  readonly changed = output<void>();

  protected readonly theme = remoteQrTheme;
  protected readonly copiedAddress = signal<string | undefined>(undefined);
  protected readonly qrType = BarcodeTypes.qrcode;
  protected readonly qrOptions = { scale: 4, barcolor: "000000", backgroundcolor: "ffffff" };
  protected readonly shown = signal<RemoteQrView | undefined>(undefined);
  protected readonly copied = signal(false);
  private readonly now = signal(Date.now());
  private timer?: ReturnType<typeof setInterval>;
  private lastExpires: number | null | undefined;

  protected readonly remaining = computed(() => {
    const view = this.shown();
    if (!view) return 0;
    return Math.max(0, Math.ceil((view.expiresAt - this.now()) / 1000));
  });

  constructor() {
    effect(() => {
      const expires = this.state()?.qrExpiresAt ?? null;
      if (this.lastExpires !== undefined && this.lastExpires !== null && expires === null) {
        untracked(() => this.drop());
      }
      this.lastExpires = expires;
    });
    this.destroyRef.onDestroy(() => this.stopTimer());
  }

  protected show(): void {
    void this.run()(async (pin) => {
      const view = pin ? await this.transport.showQr(pin) : await this.transport.showQr();
      this.now.set(Date.now());
      this.copied.set(false);
      this.shown.set(view);
      this.startTimer();
      this.changed.emit();
    });
  }

  protected cancel(): void {
    void this.run()(async () => {
      await this.transport.cancelQr();
      this.drop();
      this.changed.emit();
    });
  }

  protected async copy(): Promise<void> {
    const view = this.shown();
    if (!view) return;
    try {
      const clipboard = globalThis.navigator?.clipboard;
      if (!clipboard?.writeText) return;
      await clipboard.writeText(view.link);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }

  protected async copyAddress(address: string): Promise<void> {
    try {
      await globalThis.navigator?.clipboard?.writeText(address);
      this.copiedAddress.set(address);
    } catch {
      this.copiedAddress.set(undefined);
    }
  }

  private tick(): void {
    this.now.set(Date.now());
    const view = this.shown();
    if (!view || view.expiresAt <= this.now()) this.drop();
  }

  private drop(): void {
    this.stopTimer();
    this.shown.set(undefined);
    this.copied.set(false);
  }

  private startTimer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 1000);
  }

  private stopTimer(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = undefined;
  }
}
