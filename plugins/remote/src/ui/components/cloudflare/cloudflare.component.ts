/**
 * @module harness-remote/ui/components/cloudflare
 * @description Setup of the Cloudflare named tunnel: token, dashboard steps and the cloudflared download.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from "@angular/core";
import { DcfButtonComponent, DcfInputFieldComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import type { RemoteState } from "../../../shared/contracts";
import { remoteCloudflareTheme } from "./theme";
import type { RemoteSettings } from "../../../shared/models/RemoteSettings";
import {
  REMOTE_TRANSPORT,
  type RemoteActionRunner,
  type RemoteTransport,
} from "../../transport/remote.transport";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-cloudflare",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfInputFieldComponent,
    DcfTranslatePipe,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./cloudflare.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "contents" },
})
export class DcfHarnessRemoteCloudflareComponent {
  protected readonly transport = inject<RemoteTransport>(REMOTE_TRANSPORT);

  /** Current state; brings `tokenSaved` and the download box. */
  readonly state = input<RemoteState | undefined>(undefined);
  /** Saved settings, for the port of the service URL. */
  readonly settings = input<Partial<RemoteSettings> | undefined>(undefined);
  /** The page's action runner, which owns the confirmation PIN question. */
  readonly run = input.required<RemoteActionRunner>();
  /** Tells the page to reload the state after a token or download change. */
  readonly changed = output<void>();

  protected readonly theme = remoteCloudflareTheme;
  protected readonly token = signal("");
  protected readonly copied = signal(false);
  protected readonly justSaved = signal(false);

  protected readonly port = computed(
    () => this.state()?.port ?? this.settings()?.port ?? 3085
  );
  protected readonly serviceUrl = computed(() => `http://127.0.0.1:${this.port()}`);
  protected readonly download = computed(() => this.state()?.download ?? null);
  protected readonly busy = computed(() => {
    const state = this.download()?.state;
    return state === "downloading" || state === "verifying" || state === "extracting" || state === "authorizing";
  });
  protected readonly percent = computed(() => {
    const view = this.download();
    if (!view) return 0;
    return Math.max(0, Math.min(100, Math.round((view.progress ?? 0) * 100)));
  });
  protected readonly saved = computed(() => this.state()?.tokenSaved === true || this.justSaved());
  protected readonly quick = computed(() => this.settings()?.tunnel === "quick");

  protected inputValue(event: unknown): string {
    if (typeof event === "string" || typeof event === "number") return String(event);
    const value = (event as { value?: unknown } | null)?.value;
    return value === undefined || value === null ? "" : String(value);
  }

  protected setToken(event: unknown): void {
    this.token.set(this.inputValue(event));
    this.justSaved.set(false);
  }

  protected saveToken(): void {
    const token = this.token();
    if (!token.length) return;
    void this.run()(async (pin) => {
      const answer = pin
        ? await this.transport.setTunnelToken(token, pin)
        : await this.transport.setTunnelToken(token);
      this.token.set("");
      this.justSaved.set(answer.saved);
      this.changed.emit();
    });
  }

  protected downloadProgram(): void {
    void this.run()(async (pin) => {
      if (pin) await this.transport.startCloudflared(true, pin);
      else await this.transport.startCloudflared(true);
      this.changed.emit();
    });
  }

  protected cancelDownload(): void {
    void this.run()(async () => {
      await this.transport.cancelCloudflared();
      this.changed.emit();
    });
  }

  protected async copy(): Promise<void> {
    try {
      const clipboard = globalThis.navigator?.clipboard;
      if (!clipboard?.writeText) return;
      await clipboard.writeText(this.serviceUrl());
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }

  protected sizeLabel(bytes: number): string {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} kB`;
    return `${bytes} B`;
  }

  protected errorKey(code: string): string {
    const known = [
      "network",
      "integrity",
      "too-large",
      "extract",
      "verify",
      "unsupported",
      "declined",
      "unavailable",
      "cancelled",
      "failed",
    ];
    return known.includes(code)
      ? `remote.cloudflare.download.errors.${code}`
      : "remote.cloudflare.download.failed";
  }
}
