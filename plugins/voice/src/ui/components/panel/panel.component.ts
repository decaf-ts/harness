/**
 * @module harness-voice/ui/components/panel
 * @description The desktop panel opened from the tray: the voice row and the settings row.
 * @summary Reads and saves `VoiceSettings` (PUT /voice/settings), turns the plugin on and
 * off (`POST /plugins/voice/enable|disable`), shows the engine or why it cannot be used,
 * and talks to the shell through `panel_ready`, `panel_close`, `orb_show` and `voice_state`.
 * It is also the page of `/desktop/panel`, with no menu and no header.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfTranslatePipe,
  Dynamic,
  DcfTooltipDirective,
} from "@decaf-ts/for-angular";
import { HARNESS_UI_API_BASE } from "@decaf-ts/harness-core/ui/common";
import { FormControl } from "@angular/forms";
import { TranslateService } from "@ngx-translate/core";
import {
  DEFAULT_VOICE_SETTINGS,
  voiceBackendOptions,
  type VoiceStatusView,
} from "../../../shared/models/VoiceSettings";
import { reasonOf, type VoiceSettingsValues } from "../../services/settings.service";
import { textOf } from "../../helpers/format";
import { voicePanelTheme } from "./theme";

/** The row the tray asked to open. */
export type VoicePanelRow = "voice" | "settings" | "";

/** What the shell answers about the microphone and the key. */
export interface VoicePanelShellState {
  readonly enabled?: boolean;
  readonly shortcut?: string;
  readonly shortcutMode?: string;
  readonly display?: string;
  readonly opacity?: number;
  readonly alwaysOnTop?: boolean;
  readonly orbHidden?: boolean;
  readonly keyTaken?: boolean;
  readonly keyError?: string | null;
}

interface TauriBridge {
  core?: { invoke?: (command: string, args?: Record<string, unknown>) => Promise<unknown> };
  event?: { listen?: (name: string, handler: (event: { payload?: unknown }) => void) => Promise<() => void> };
}

interface VoicePluginStatus {
  readonly id?: string;
  readonly name?: string;
  readonly enabled?: boolean;
}

interface VoiceApiError {
  readonly message?: string;
  readonly error?: string;
}

const VOICE_PLUGIN = "voice";
const PACKAGE_NAME = "@decaf-ts/harness-voice";

/**
 * @description The desktop panel of the microphone
 * @class DcfHarnessVoicePanelComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-voice-panel",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfTranslatePipe,
    DcfTooltipDirective,
  ],
  templateUrl: "./panel.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: "block h-full w-full",
    "(document:keydown.escape)": "closePanel()",
  },
})
export class DcfHarnessVoicePanelComponent {
  protected readonly theme = voicePanelTheme;
  private readonly base = inject(HARNESS_UI_API_BASE);
  private readonly translate = inject(TranslateService);

  protected readonly loading = signal(true);
  protected readonly error = signal("");
  protected readonly pluginOn = signal(false);
  protected readonly openRow = signal<VoicePanelRow>("");
  protected readonly settings = signal<VoiceSettingsValues | null>(null);
  protected readonly status = signal<VoiceStatusView | null>(null);
  protected readonly shell = signal<VoicePanelShellState | null>(null);
  protected readonly shortcutControl = new FormControl("", { nonNullable: true });
  protected readonly opacityControl = new FormControl("", { nonNullable: true });
  protected readonly micsOpen = signal(false);
  protected readonly mics = signal<readonly { value: string; label: string }[]>([
    { value: "", label: "" },
  ]);

  /** The stored row, under what the panel currently shows. */
  private stored: VoiceSettingsValues | null = null;

  protected readonly micLabel = computed(() => {
    const device = this.settings()?.device ?? "";
    if (!device) return this.translate.instant("voice.microphone.system") as string;
    return device;
  });

  /** The engine in use, or why the chosen one cannot be used. */
  protected readonly engineText = computed(() => {
    const status = this.status();
    if (!status) return "";
    if (status.fallback) return this.translate.instant(status.fallback) as string;
    const option = voiceBackendOptions().find((entry) => entry.value === status.resolved);
    return option ? (this.translate.instant(option.text) as string) : status.resolved;
  });

  protected readonly keyTaken = computed(() => this.shell()?.keyTaken === true);
  protected readonly orbHidden = computed(() => this.shell()?.orbHidden === true);
  protected readonly micOptions = computed(() => this.mics().filter((option) => option.label));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.unlisten?.());
    void this.init();
  }

  private unlisten?: () => void;
  private hasTauri(): boolean {
    const tauri = (globalThis as { __TAURI__?: TauriBridge }).__TAURI__;
    return typeof tauri?.core?.invoke === "function";
  }

  private async invokeShell<T = unknown>(command: string, args?: Record<string, unknown>): Promise<T | undefined> {
    const tauri = (globalThis as { __TAURI__?: TauriBridge }).__TAURI__;
    if (typeof tauri?.core?.invoke !== "function") return undefined;
    return (await tauri.core.invoke(command, args)) as T;
  }

  private async request<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.base}${path}`, {
        method,
        headers: {
          accept: "application/json",
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (error: unknown) {
      throw new Error(`The voice server did not answer: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
    const answer: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const reason =
        typeof answer === "object" && answer !== null
          ? ((answer as VoiceApiError).message ?? (answer as VoiceApiError).error)
          : undefined;
      throw new Error(typeof reason === "string" && reason ? reason : `HTTP ${response.status}`);
    }
    return answer as T;
  }

  private async init(): Promise<void> {
    this.listenPanel();
    this.loading.set(true);
    this.error.set("");
    try {
      const [row, plugins] = await Promise.all([
        this.request<VoiceSettingsValues>("GET", "/voice/settings"),
        this.request<VoicePluginStatus[]>("GET", "/plugins"),
      ]);
      this.applyStored(row);
      const voice = Array.isArray(plugins)
        ? plugins.find((entry) => entry.id === VOICE_PLUGIN || entry.name === PACKAGE_NAME)
        : undefined;
      this.pluginOn.set(voice?.enabled === true);
    } catch (error: unknown) {
      this.error.set(reasonOf(error));
    } finally {
      this.loading.set(false);
    }
    await this.refreshShell();
    if (this.pluginOn()) {
      await Promise.all([this.loadStatus(), this.loadMicrophones()]);
    } else {
      this.status.set(null);
      this.resetMicOptions();
    }
    await this.openRequestedRow();
  }

  private listenPanel(): void {
    const event = (globalThis as { __TAURI__?: TauriBridge }).__TAURI__?.event;
    if (typeof event?.listen !== "function") return;
    void event
      .listen("panel-open", ({ payload }) => {
        const row = (payload as { row?: string } | undefined)?.row;
        if (row === "voice" || row === "settings") {
          this.openRow.set(row);
        }
      })
      .then((dispose) => {
        this.unlisten = typeof dispose === "function" ? dispose : undefined;
      })
      .catch(() => undefined);
  }

  private async openRequestedRow(): Promise<void> {
    const query = typeof location !== "undefined"
      ? new URLSearchParams(location.search).get("open")
      : null;
    let row: string | null | undefined = query;
    try {
      const ready = await this.invokeShell<string | null>("panel_ready");
      if (ready === "voice" || ready === "settings") row = ready;
      else if (row !== "voice" && row !== "settings") row = ready;
    } catch {
      // No shell bridge (browser capture): keep the query row, if any.
    }
    if (row === "voice" || row === "settings") this.openRow.set(row);
  }

  private applyStored(row: VoiceSettingsValues): void {
    this.stored = row;
    this.settings.set(row);
    this.syncDrafts(row);
  }

  private syncDrafts(row: VoiceSettingsValues | null = this.settings()): void {
    if (!row) return;
    this.shortcutControl.setValue(row.shortcut ?? DEFAULT_VOICE_SETTINGS.shortcut, { emitEvent: false });
    this.opacityControl.setValue(String(row.desktopOpacity ?? DEFAULT_VOICE_SETTINGS.desktopOpacity), {
      emitEvent: false,
    });
  }

  private resetMicOptions(): void {
    this.mics.set([{ value: "", label: this.translate.instant("voice.microphone.system") as string }]);
  }

  private async loadStatus(): Promise<void> {
    try {
      const lang = this.translate.currentLang;
      const query = lang ? `?locale=${encodeURIComponent(lang)}` : "";
      this.status.set(await this.request<VoiceStatusView>("GET", `/voice/status${query}`));
    } catch {
      this.status.set(null);
    }
  }

  private async loadMicrophones(): Promise<void> {
    if (!this.pluginOn()) return;
    const selected = this.settings()?.device ?? "";
    const names: string[] = [];
    try {
      const devices = navigator.mediaDevices;
      if (devices) {
        if (typeof devices.getUserMedia === "function") {
          try {
            const stream = await devices.getUserMedia({ audio: true, video: false });
            stream.getTracks().forEach((track) => track.stop());
          } catch {
            // Labels may stay empty; enumeration still lists devices.
          }
        }
        if (typeof devices.enumerateDevices === "function") {
          const list = await devices.enumerateDevices();
          for (const device of list) {
            if (device.kind === "audioinput" && device.label && !names.includes(device.label)) {
              names.push(device.label);
            }
          }
        }
      }
    } catch {
      // Fall back to the system default alone.
    }
    const options: { value: string; label: string }[] = [
      { value: "", label: this.translate.instant("voice.microphone.system") as string },
      ...names.map((name) => ({ value: name, label: name })),
    ];
    if (selected && !names.includes(selected)) {
      options.push({
        value: selected,
        label: `${selected} — ${this.translate.instant("voice.microphone.missing") as string}`,
      });
    }
    this.mics.set(options);
  }

  private async refreshShell(): Promise<void> {
    try {
      const state = await this.invokeShell<VoicePanelShellState>("voice_state");
      if (state && typeof state === "object") {
        this.shell.set(state);
      } else if (!this.hasTauri()) {
        this.shell.set({ orbHidden: false, keyTaken: false });
      }
    } catch {
      // The shell answers nothing outside the app.
    }
  }

  protected toggleRow(row: VoicePanelRow): void {
    this.openRow.update((current) => (current === row ? "" : row));
  }

  protected async togglePlugin(event: unknown): Promise<void> {
    const wanted = textOf(event) === "true";
    this.error.set("");
    try {
      const answer = await this.request<VoicePluginStatus>(
        "POST",
        `/plugins/${VOICE_PLUGIN}/${wanted ? "enable" : "disable"}`
      );
      const enabled = typeof answer?.enabled === "boolean" ? answer.enabled : wanted;
      this.pluginOn.set(enabled);
      if (enabled) {
        await Promise.all([this.loadStatus(), this.loadMicrophones()]);
      } else {
        this.status.set(null);
        this.micsOpen.set(false);
        this.resetMicOptions();
      }
      void this.refreshShell();
    } catch (error: unknown) {
      this.error.set(reasonOf(error));
      this.pluginOn.set(this.pluginOn());
    }
  }

  protected async savePatch(patch: Partial<VoiceSettingsValues>): Promise<void> {
    const previous = this.settings();
    if (!previous) return;
    this.error.set("");
    this.settings.set({ ...previous, ...patch });
    try {
      const saved = await this.request<VoiceSettingsValues>("PUT", "/voice/settings", patch);
      this.applyStored(saved);
      if (this.pluginOn()) void this.loadStatus();
      void this.refreshShell();
    } catch (error: unknown) {
      this.error.set(reasonOf(error));
      const stored = this.stored ?? previous;
      const reverted = { ...previous } as Record<string, unknown>;
      for (const key of Object.keys(patch)) {
        reverted[key] = stored[key as keyof VoiceSettingsValues];
      }
      this.settings.set(reverted as unknown as VoiceSettingsValues);
      this.syncDrafts(reverted as unknown as VoiceSettingsValues);
    }
  }

  protected setOrbVisible(visible: boolean): void {
    this.error.set("");
    const tauri = (globalThis as { __TAURI__?: TauriBridge }).__TAURI__;
    const run = async (): Promise<void> => {
      if (typeof tauri?.core?.invoke === "function") {
        await tauri.core.invoke("orb_show", { visible });
      }
      this.shell.update((state) => ({ ...(state ?? {}), orbHidden: !visible }));
    };
    void run().catch((error: unknown) => this.error.set(reasonOf(error)));
  }

  protected toggleMics(): void {
    this.micsOpen.update((open) => !open);
  }

  protected chooseMic(value: string): void {
    this.micsOpen.set(false);
    if (value !== (this.settings()?.device ?? "")) void this.savePatch({ device: value });
  }

  protected onShortcutChange(event: unknown): void {
    this.shortcutControl.setValue(textOf(event), { emitEvent: false });
  }

  protected saveShortcut(): void {
    const shortcut = this.shortcutControl.value.trim();
    if (!shortcut) {
      this.syncDrafts();
      return;
    }
    void this.savePatch({ shortcut });
  }

  protected setDisplay(display: "floating" | "docked"): void {
    if (display !== this.settings()?.desktopDisplay) void this.savePatch({ desktopDisplay: display });
  }

  protected onOpacityChange(event: unknown): void {
    const raw = textOf(event);
    this.opacityControl.setValue(raw, { emitEvent: false });
    const number = raw.trim() === "" ? Number.NaN : Number(raw);
    void this.savePatch({ desktopOpacity: number });
  }

  protected setAlwaysOnTop(event: unknown): void {
    const on = textOf(event) === "true";
    if (on !== (this.settings()?.desktopAlwaysOnTop ?? false)) {
      void this.savePatch({ desktopAlwaysOnTop: on });
    }
  }

  protected closePanel(): void {
    const tauri = (globalThis as { __TAURI__?: TauriBridge }).__TAURI__;
    if (typeof tauri?.core?.invoke === "function") {
      void tauri.core.invoke("panel_close").catch(() => undefined);
    }
  }
}
