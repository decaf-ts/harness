/**
 * @module harness-remote/ui/services/info.service
 * @description The state and start flow of the remote control line of the session info box.
 * @summary Lives in the injector of the plugin: the box closes and destroys the line when a
 * question takes the focus, and the start and its notice go on in this service.
 */
import { DestroyRef, Injectable, computed, inject, signal } from "@angular/core";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { TranslateService } from "@ngx-translate/core";
import type { RemoteState } from "../../shared/contracts";
import { startRemoteControl } from "../helpers/start";
import { REMOTE_CONFIRM } from "./confirm";
import { REMOTE_TRANSPORT, type RemoteTransport } from "../transport/remote.transport";

/**
 * @description State, switch and start question of the remote control line
 * @summary Nothing is visible until the first answer; a 403 hides the line; a 401
 * of the start route marks that the settings page owns the confirmation PIN.
 * @class DcfHarnessRemoteInfoService
 * @category Plugins
 */
@Injectable()
export class DcfHarnessRemoteInfoService {
  private readonly transport = inject<RemoteTransport>(REMOTE_TRANSPORT);
  private readonly confirm = inject(REMOTE_CONFIRM);
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly updates = (() => {
    try {
      return inject(HARNESS_UPDATES);
    } catch {
      return undefined;
    }
  })();
  private readonly destroyRef = inject(DestroyRef);

  private readonly current = signal<RemoteState | null>(null);
  private readonly hiddenState = signal(false);
  private readonly failedState = signal(false);
  private readonly pinState = signal(false);
  private readonly busyState = signal(false);
  private stopUpdates?: () => void;
  private reading = 0;

  /** The last state read, or null before the first answer. */
  readonly state = this.current.asReadonly();
  /** True when the state route answered 403 (a limited device). */
  readonly hidden = this.hiddenState.asReadonly();
  /** True when the last read failed for another reason. */
  readonly failed = this.failedState.asReadonly();
  /** True when the start route answered 401: the settings page asks the confirmation PIN. */
  readonly pinRequired = this.pinState.asReadonly();
  /** True while a start or stop request is in flight. */
  readonly busy = this.busyState.asReadonly();
  /** Whether the line has something to draw. */
  readonly visible = computed(() => !this.hidden() && (this.state() !== null || this.failed()));

  constructor() {
    this.stopUpdates = this.updates?.observe("Remote", "all", () => void this.reload());
    this.destroyRef.onDestroy(() => this.stopUpdates?.());
    void this.reload();
  }

  /** Reads the state again; a late answer for an older read is dropped. A success drops the PIN line. */
  async reload(): Promise<void> {
    const reading = ++this.reading;
    try {
      const next = await this.transport.state();
      if (reading !== this.reading) return;
      this.current.set(next);
      this.hiddenState.set(false);
      this.failedState.set(false);
      this.pinState.set(false);
    } catch (error: unknown) {
      if (reading !== this.reading) return;
      const status = (error as { status?: number })?.status;
      if (status === 403) {
        this.current.set(null);
        this.hiddenState.set(true);
        this.failedState.set(false);
        this.pinState.set(false);
        return;
      }
      this.failedState.set(true);
    }
  }

  /**
   * @description Turn remote control on or off from the line
   * @summary On asks the public notice through `startRemoteControl` for Cloudflare;
   * off asks first on a device, which loses its connection at once. A 401 of start
   * leaves the PIN to the settings page and shows the link instead.
   * @param {boolean} on - desired state.
   * @return {Promise<void>} resolves when the attempt finished.
   * @method
   */
  async toggle(on: boolean): Promise<void> {
    if (this.busy() || this.pinRequired() || this.hidden()) return;
    this.busyState.set(true);
    try {
      if (on) await this.turnOn();
      else await this.turnOff();
    } catch (error: unknown) {
      const status = (error as { status?: number })?.status;
      if (status === 401) {
        this.pinState.set(true);
      } else {
        await this.reload();
      }
    } finally {
      this.busyState.set(false);
    }
  }

  private async turnOn(): Promise<void> {
    const way = this.state()?.way ?? "tailscale";
    await startRemoteControl({
      way,
      confirm: this.confirm,
      title: this.text("remote.panel.publicTitle"),
      message: this.text("remote.panel.publicNotice"),
      run: async (action, pin) => {
        await action(pin);
      },
      start: (accepted, pin) => this.transport.start(accepted, pin),
      onState: (next) => {
        this.current.set(next);
        this.hiddenState.set(false);
        this.failedState.set(false);
        this.pinState.set(false);
      },
    });
  }

  private async turnOff(): Promise<void> {
    const current = this.state();
    if (!current) return;
    if (current.device === true) {
      const yes = await this.confirm(
        this.text("remote.info.deviceOffTitle"),
        this.text("remote.info.deviceOffNotice")
      );
      if (!yes) return;
    }
    const next = await this.transport.stop();
    this.current.set(next);
    this.failedState.set(false);
    this.pinState.set(false);
  }

  private text(key: string): string {
    if (!this.translate) return key;
    return this.translate.instant(key) as string;
  }
}
