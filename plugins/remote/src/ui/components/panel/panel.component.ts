/**
 * @module harness-remote/ui/components/panel
 * @description Draws the state, the notice, the settings, the devices, the requests and their buttons.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal, viewChild } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessPinComponent } from "@decaf-ts/harness-core/ui";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import type { RemoteState } from "../../../shared/contracts";
import type { RemoteSettings } from "../../../shared/models/RemoteSettings";
import {
  REMOTE_TRANSPORT,
  type RemoteAction,
  type RemoteActionRunner,
  type RemoteTransport,
} from "../../transport/remote.transport";
import { DcfHarnessRemoteCloudflareComponent } from "../cloudflare/cloudflare.component";
import { DcfHarnessRemoteEntryPinComponent } from "../entry-pin/entry-pin.component";
import { DcfHarnessRemoteQrComponent } from "../qr/qr.component";
import { startRemoteControl } from "../../helpers/start";
import { switchPosition } from "../../helpers/switch";
import { REMOTE_CONFIRM } from "../../services/confirm";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-panel",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfInputFieldComponent,
    DcfSelectComponent,
    DcfHarnessPinComponent,
    DcfHarnessRemoteQrComponent,
    DcfHarnessRemoteEntryPinComponent,
    DcfHarnessRemoteCloudflareComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./panel.component.html",
  host: { class: "block w-full" },
})
export class DcfHarnessRemotePanelComponent implements OnInit {
  protected readonly transport = inject<RemoteTransport>(REMOTE_TRANSPORT);
  private readonly updates = (() => {
    try {
      return inject(HARNESS_UPDATES);
    } catch {
      return undefined;
    }
  })();
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly confirm = inject(REMOTE_CONFIRM);
  private readonly pinInput = viewChild<DcfHarnessPinComponent>("pinInput");
  private stopUpdates?: () => void;

  protected readonly state = signal<RemoteState | undefined>(undefined);
  protected readonly settings = signal<Partial<RemoteSettings> | undefined>(undefined);
  protected readonly onDevice = signal(false);
  protected readonly error = signal<string | undefined>(undefined);
  protected readonly pinOpen = signal(false);
  protected readonly pinError = signal<string | undefined>(undefined);
  protected readonly busy = signal(false);
  protected readonly requestCode = signal("");
  protected readonly copiedAddress = signal<string | undefined>(undefined);
  /** Position of the restore switch: clicked while the save runs, then the saved value. */
  protected readonly restoreShown = switchPosition(() => ({
    value: this.settings()?.restore ?? true,
    busy: this.busy(),
  }));
  /** Position of the terminal switch: clicked while the save runs, then the saved value. */
  protected readonly terminalShown = switchPosition(() => ({
    value: this.settings()?.terminal ?? false,
    busy: this.busy(),
  }));
  private pending?: RemoteAction;

  /** Passed to the QR and entry-PIN children so their requests use this panel's run(...). */
  protected readonly runAction: RemoteActionRunner = (action, pin) => this.run(action, pin);

  protected readonly wayOptions = [
    { value: "tailscale", text: "Tailscale" },
    { value: "cloudflare", text: "Cloudflare" },
  ];
  protected readonly accessOptions = [
    { value: "full", text: "remote.panel.accesses.full" },
    { value: "limited", text: "remote.panel.accesses.limited" },
  ];
  protected readonly tunnelOptions = [
    { value: "quick", text: "remote.panel.tunnels.quick" },
    { value: "named", text: "remote.panel.tunnels.named" },
  ];

  ngOnInit(): void {
    void this.load();
    this.stopUpdates = this.updates?.observe("Remote", "all", () => void this.reloadState());
    this.destroyRef.onDestroy(() => this.stopUpdates?.());
  }

  protected async load(): Promise<void> {
    const [stateResult, settingsResult] = await Promise.allSettled([
      this.transport.state(),
      this.transport.settings(),
    ]);
    this.applyState(stateResult);
    if (settingsResult.status === "fulfilled" && settingsResult.value) {
      this.settings.set(settingsResult.value);
    }
  }

  /** Refresh the owner state without replacing settings the person may be typing. */
  protected async reloadState(): Promise<void> {
    this.applyState(await Promise.allSettled([this.transport.state()]).then(([result]) => result));
  }

  private applyState(result: PromiseSettledResult<RemoteState>): void {
    if (result.status === "fulfilled" && result.value) {
      this.state.set(result.value);
      this.onDevice.set(result.value.device === true);
      this.error.set(undefined);
      return;
    }
    if (result.status === "rejected") {
      const status = (result.reason as { status?: number })?.status;
      if (status === 403) {
        this.state.set(undefined);
        this.onDevice.set(true);
        this.error.set(undefined);
        return;
      }
      this.error.set((result.reason as Error)?.message ?? String(result.reason));
    }
  }

  protected async run(action: RemoteAction, pin?: string): Promise<void> {
    this.busy.set(true);
    try {
      await action(pin);
      this.error.set(undefined);
      this.pinOpen.set(false);
      this.pinError.set(undefined);
      this.pending = undefined;
    } catch (error: unknown) {
      const status = (error as { status?: number })?.status;
      if (status === 401) {
        this.pending = action;
        this.pinError.set(pin ? ((error as Error)?.message ?? "wrong PIN") : undefined);
        this.pinOpen.set(true);
      } else {
        this.error.set((error as Error)?.message ?? String(error));
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected submitPin(): void {
    const pin = this.pinInput()?.value() ?? "";
    if (!pin || !this.pending) return;
    const action = this.pending;
    void this.run(action, pin);
  }

  protected cancelPin(): void {
    this.pinOpen.set(false);
    this.pinError.set(undefined);
    this.pending = undefined;
  }

  protected refresh(next: RemoteState): void {
    this.state.set(next);
  }

  protected start(): Promise<void> {
    return startRemoteControl({
      way: this.settings()?.way ?? this.state()?.way ?? "tailscale",
      confirm: this.confirm,
      title: this.text("remote.panel.publicTitle"),
      message:
        (this.settings()?.way ?? this.state()?.way) === "cloudflare" &&
        (this.settings()?.tunnel ?? this.state()?.tunnel) === "quick"
          ? `${this.text("remote.panel.publicNotice")} ${this.text("remote.panel.tempNotice")}`
          : this.text("remote.panel.publicNotice"),
      run: this.runAction,
      start: (accepted, pin) => this.transport.start(accepted, pin),
      onState: (next) => this.refresh(next),
    });
  }

  protected stop(): Promise<void> {
    return this.run(async () => this.refresh(await this.transport.stop()));
  }

  protected admit(id: string): Promise<void> {
    const code = this.isCloudflare() ? this.requestCode().trim() : undefined;
    return this.run(async (pin) => {
      const next = code !== undefined
        ? pin
          ? await this.transport.decide(id, true, pin, code)
          : await this.transport.decide(id, true, undefined, code)
        : pin
          ? await this.transport.decide(id, true, pin)
          : await this.transport.decide(id, true);
      this.refresh(next);
      if (code !== undefined) this.requestCode.set("");
    });
  }

  /** Admits the request whose phone code the owner typed; the field has its own button. */
  protected admitCode(): Promise<void> {
    const id = this.state()?.requests[0]?.id;
    if (!id) return Promise.resolve();
    return this.admit(id);
  }

  protected deny(id: string): Promise<void> {
    return this.run(async () => this.refresh(await this.transport.decide(id, false)));
  }

  protected putOut(id: string): Promise<void> {
    return this.run(async () => this.refresh(await this.transport.revokeDevice(id)));
  }

  protected putOutAll(): Promise<void> {
    return this.run(async () => this.refresh(await this.transport.revokeAll()));
  }

  protected leave(): Promise<void> {
    return this.run(async () => {
      await this.transport.leave();
      this.state.set(undefined);
      this.onDevice.set(false);
    });
  }

  protected updateSetting(field: keyof RemoteSettings, value: unknown): void {
    const current = this.settings();
    if (!current) return;
    this.settings.set({ ...current, [field]: value });
  }

  protected saveSettings(): Promise<void> {
    const settings = this.settings();
    if (!settings) return Promise.resolve();
    const patch: Partial<RemoteSettings> = {
      way: settings.way ?? "tailscale",
      tunnel: settings.tunnel ?? "quick",
      hostname: settings.tunnel === "quick" ? "" : settings.hostname ?? "",
      port: Number(settings.port ?? 3085),
      restore: settings.restore ?? true,
      terminal: settings.terminal ?? false,
      access: settings.access ?? "full",
    };
    return this.run(async (pin) => {
      this.settings.set(
        pin ? await this.transport.saveSettings(patch, pin) : await this.transport.saveSettings(patch)
      );
      await this.reloadState();
    });
  }

  protected toggleSetting(field: "restore" | "terminal", event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    const on = value === true || String(value) === "true";
    if (!this.settings()) return;
    void this.run(async (pin) => {
      const patch = { [field]: on };
      this.settings.set(pin ? await this.transport.saveSettings(patch, pin) : await this.transport.saveSettings(patch));
    });
  }

  protected isQuick(): boolean {
    const form = this.settings();
    const state = this.state();
    const way = form?.way ?? state?.way;
    const tunnel = form?.tunnel ?? state?.tunnel;
    return way === "cloudflare" && tunnel === "quick";
  }

  protected async copyAddress(address: string): Promise<void> {
    try {
      await globalThis.navigator?.clipboard?.writeText(address);
      this.copiedAddress.set(address);
    } catch {
      this.copiedAddress.set(undefined);
    }
  }

  protected addressCopied(address: string): boolean {
    return this.copiedAddress() === address;
  }

  protected numberValue(event: unknown): number {
    return Number(this.inputValue(event));
  }

  protected inputValue(event: unknown): string {
    if (typeof event === "string" || typeof event === "number") return String(event);
    const value = (event as { value?: unknown } | null)?.value;
    return value === undefined || value === null ? "" : String(value);
  }

  /** Whether the running way is the public Cloudflare one. */
  protected isCloudflare(): boolean {
    return this.state()?.way === "cloudflare";
  }

  protected setRequestCode(event: unknown): void {
    this.requestCode.set(this.inputValue(event));
  }

  private text(key: string): string {
    if (!this.translate) return key;
    return this.translate.instant(key) as string;
  }

  /** Whether the terminal switch applies: it is a field only of the limited choice. */
  protected limited(): boolean {
    return (this.settings()?.access ?? "full") === "limited";
  }

  protected secondsLeft(ms: number): number {
    return Math.max(0, Math.ceil(ms / 1000));
  }

  protected when(ms: number): string {
    try {
      return new Date(ms).toLocaleString();
    } catch {
      return String(ms);
    }
  }
}
