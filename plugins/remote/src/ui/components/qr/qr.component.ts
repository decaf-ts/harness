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

/** Options of the QR drawing: dark modules on their white ground, a scale of 4 and the quiet zone of 4 modules, no text line. */
export const REMOTE_QR_OPTIONS = {
  scale: 4,
  barcolor: "000000",
  backgroundcolor: "ffffff",
  includeBarcodeText: false,
} as const;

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
  /** The page's action runner, which owns the PIN question (confirmation PIN or entry PIN). */
  readonly run = input.required<RemoteActionRunner>();
  /** Tells the page to reload its state after a code change. */
  readonly changed = output<void>();

  protected readonly theme = remoteQrTheme;
  protected readonly copiedAddress = signal<string | undefined>(undefined);
  protected readonly qrType = BarcodeTypes.qrcode;
  protected readonly qrOptions = REMOTE_QR_OPTIONS;
  protected readonly shown = signal<RemoteQrView | undefined>(undefined);
  protected readonly copied = signal(false);
  /** True while a request for a code is in flight, so only one runs at a time. */
  protected readonly showing = signal(false);
  private readonly now = signal(Date.now());
  private timer?: ReturnType<typeof setInterval>;
  private lastExpires: number | null | undefined;
  /** Bumped when a code is ended or the card leaves, so a late answer is dropped. */
  private epoch = 0;
  /** The request for a code in flight, so leaving the page cancels the code it makes. */
  private inFlight?: Promise<unknown>;

  protected readonly remaining = computed(() => {
    const view = this.shown();
    if (!view) return 0;
    return Math.max(0, Math.ceil((view.expiresAt - this.now()) / 1000));
  });

  constructor() {
    effect(() => {
      const status = this.state()?.status;
      const expires = this.state()?.qrExpiresAt ?? null;
      if (status !== "on") {
        untracked(() => this.drop());
      } else if (this.lastExpires !== undefined && this.lastExpires !== null && expires === null) {
        untracked(() => this.drop());
      }
      this.lastExpires = expires;
    });
    this.destroyRef.onDestroy(() => {
      this.epoch += 1;
      this.stopTimer();
      const cancel = (): void => {
        if (this.state()?.status === "on") void this.transport.cancelQr().catch(() => undefined);
      };
      const pending = this.inFlight;
      if (pending) void pending.then(cancel, cancel);
      else if (this.shown()) cancel();
    });
  }

  protected show(): void {
    if (this.showing()) return;
    this.showing.set(true);
    const epoch = ++this.epoch;
    const run = this.run()(async (pin) => {
      try {
        const view = pin ? await this.transport.showQr(pin) : await this.transport.showQr();
        if (epoch !== this.epoch || this.state()?.status !== "on") return;
        this.now.set(Date.now());
        this.copied.set(false);
        this.shown.set(view);
        this.startTimer();
        this.changed.emit();
      } finally {
        if (epoch === this.epoch) this.showing.set(false);
      }
    });
    const tracked = run.then(
      () => undefined,
      () => undefined
    );
    this.inFlight = tracked;
    void tracked.finally(() => {
      if (this.inFlight === tracked) this.inFlight = undefined;
    });
  }

  protected hide(): void {
    this.epoch += 1;
    this.showing.set(false);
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
