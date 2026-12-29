/**
 * @module harness-voice/ui/components/panel/panel.component.spec
 * @summary The desktop panel: each control saves at once, a refused save goes back, the
 * engine or why not is named, and the plugin-off panel shows only the switch.
 */
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HARNESS_UI_API_BASE } from "@decaf-ts/harness-core/ui/common";
import { DEFAULT_VOICE_SETTINGS, type VoiceStatusView } from "../../../shared/models/VoiceSettings";
import type { VoiceSettingsValues } from "../../services/settings.service";
import { DcfHarnessVoicePanelComponent } from "./panel.component";

interface FakeApi {
  settings: VoiceSettingsValues;
  plugins: { id: string; name: string; enabled: boolean }[];
  status: VoiceStatusView;
  puts: Partial<VoiceSettingsValues>[];
  posts: string[];
  rejectPut: string;
  invokes: { command: string; args?: Record<string, unknown> }[];
  shell: Record<string, unknown>;
  statusPolls: number;
  microphoneAsks: number;
}

function makeApi(): FakeApi {
  return {
    settings: { ...DEFAULT_VOICE_SETTINGS, device: "" } as VoiceSettingsValues,
    plugins: [{ id: "voice", name: "@decaf-ts/harness-voice", enabled: true }],
    status: {
      enabled: true,
      backend: "native",
      resolved: "native",
      engines: [{ id: "native", usable: true }],
      limits: { silenceSeconds: 1.5, noiseGate: 0.01 },
      shortcut: "F8",
      shortcutMode: "toggle",
    },
    puts: [],
    posts: [],
    rejectPut: "",
    invokes: [],
    shell: { orbHidden: false, keyTaken: false, keyError: null },
    statusPolls: 0,
    microphoneAsks: 0,
  };
}

function response(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

let api: FakeApi;
let fixture: ComponentFixture<DcfHarnessVoicePanelComponent>;

function installFetch(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      if (url.endsWith("/voice/settings")) {
        if (method === "PUT") {
          const patch = JSON.parse(String(init?.body ?? "{}")) as Partial<VoiceSettingsValues>;
          api.puts.push(patch);
          if (api.rejectPut) return response(400, { message: api.rejectPut });
          api.settings = { ...api.settings, ...patch };
          return response(200, api.settings);
        }
        return response(200, api.settings);
      }
      if (url.endsWith("/plugins")) {
        return response(200, api.plugins);
      }
      if (/\/plugins\/voice\/(enable|disable)$/.test(url) && method === "POST") {
        api.posts.push(url);
        const enabled = url.endsWith("/enable");
        api.plugins = api.plugins.map((plugin) => ({ ...plugin, enabled }));
        return response(200, { id: "voice", name: "@decaf-ts/harness-voice", enabled });
      }
      if (url.includes("/voice/status")) {
        api.statusPolls += 1;
        return response(200, api.status);
      }
      return response(404, { message: "not found" });
    })
  );
}

function installShell(): void {
  vi.stubGlobal("__TAURI__", {
    core: {
      invoke: vi.fn(async (command: string, args?: Record<string, unknown>) => {
        api.invokes.push({ command, args });
        if (command === "panel_ready") return null;
        if (command === "voice_state") return api.shell;
        return null;
      }),
    },
    event: {
      listen: vi.fn(async () => () => undefined),
    },
  });
}

function installMicrophones(): void {
  const stop = vi.fn();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => {
        api.microphoneAsks += 1;
        return { getTracks: () => [{ stop }] };
      }),
      enumerateDevices: vi.fn(async () => [
        { kind: "audioinput", deviceId: "usb", label: "USB Mic" },
        { kind: "audioinput", deviceId: "web", label: "Webcam Mic" },
        { kind: "videoinput", deviceId: "cam", label: "Camera" },
      ]),
    },
  });
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((done) => setTimeout(done, 0));
    fixture.detectChanges();
  }
};

const byId = <T extends Element = HTMLElement>(id: string): T | null =>
  fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as T | null;

const rows = (): HTMLElement[] => [...fixture.nativeElement.querySelectorAll("button")] as HTMLElement[];

async function mount(openRow?: "voice" | "settings"): Promise<void> {
  fixture = TestBed.createComponent(DcfHarnessVoicePanelComponent);
  fixture.detectChanges();
  await settle();
  if (openRow === "voice") {
    byId("panel-row-voice")!.click();
    fixture.detectChanges();
  } else if (openRow === "settings") {
    byId("panel-row-settings")!.click();
    fixture.detectChanges();
  }
}

async function input(host: HTMLElement, value: string): Promise<void> {
  const field = host.querySelector<HTMLInputElement>("input")!;
  field.value = value;
  field.dispatchEvent(new Event("change", { bubbles: true }));
  await settle();
}

describe("DcfHarnessVoicePanelComponent", () => {
  beforeEach(() => {
    api = makeApi();
    installFetch();
    installShell();
    installMicrophones();
    TestBed.configureTestingModule({
      imports: [DcfHarnessVoicePanelComponent],
      providers: [
        provideTranslateService(),
        { provide: HARNESS_UI_API_BASE, useValue: "http://voice.test/api" },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", {
      voice: {
        panel: { keyTaken: "The key {{key}} is already used by another program." },
        settings: { backendNative: "Light model" },
        engine: { noForOs: "The recording package is not installed." },
      },
    });
    translate.use("en");
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("saves each control of the voice row", async () => {
    await mount("voice");
    // The switch turns the plugin on and off.
    byId("panel-plugin-toggle")!.querySelector<HTMLInputElement>("input")!.click();
    await vi.waitFor(() => expect(api.posts.at(-1)).toBe("http://voice.test/api/plugins/voice/disable"));
    await settle();
    expect(byId("panel-mic-button")).toBeNull();
    byId("panel-plugin-toggle")!.querySelector<HTMLInputElement>("input")!.click();
    await vi.waitFor(() => expect(api.posts.at(-1)).toBe("http://voice.test/api/plugins/voice/enable"));
    await settle();
    expect(byId("panel-mic-button")).not.toBeNull();

    // Microphone.
    byId("panel-mic-button")!.click();
    fixture.detectChanges();
    const options = [...fixture.nativeElement.querySelectorAll('[role="option"]')] as HTMLElement[];
    expect(options.map((option) => option.textContent?.trim())).toContain("USB Mic");
    options.find((option) => option.textContent?.trim() === "USB Mic")!.click();
    await vi.waitFor(() => expect(api.puts.at(-1)).toEqual({ device: "USB Mic" }));
    await settle();
    expect(byId("panel-mic-button")!.textContent).toContain("USB Mic");

    // Shortcut.
    const shortcutHost = byId("panel-shortcut-input")!;
    await input(shortcutHost, "F9");
    byId("panel-shortcut-save")!.querySelector<HTMLButtonElement>("button")!.click();
    await vi.waitFor(() => expect(api.puts.at(-1)).toEqual({ shortcut: "F9" }));
    await settle();
    expect(api.settings.shortcut).toBe("F9");

    // Show/Hide of the orb.
    byId("panel-orb-hide")!.click();
    await vi.waitFor(() =>
      expect(api.invokes.find((call) => call.command === "orb_show")?.args).toEqual({ visible: false })
    );
    byId("panel-orb-show")!.click();
    await vi.waitFor(() =>
      expect(api.invokes.filter((call) => call.command === "orb_show").at(-1)?.args).toEqual({ visible: true })
    );
  });

  it("saves each control of the settings row", async () => {
    await mount("settings");
    byId("panel-display-docked")!.click();
    await vi.waitFor(() => expect(api.puts.at(-1)).toEqual({ desktopDisplay: "docked" }));
    await settle();
    expect(byId("panel-display-docked")!.getAttribute("aria-pressed")).toBe("true");

    await input(byId("panel-opacity")!, "0.5");
    await vi.waitFor(() => expect(api.puts.at(-1)).toEqual({ desktopOpacity: 0.5 }));
    await settle();

    byId("panel-always-on-top")!.querySelector<HTMLInputElement>("input")!.click();
    await vi.waitFor(() => expect(api.puts.at(-1)).toEqual({ desktopAlwaysOnTop: false }));
    await settle();
    expect(api.settings).toMatchObject({
      desktopDisplay: "docked",
      desktopOpacity: 0.5,
      desktopAlwaysOnTop: false,
    });
  });

  it("says the engine or why not", async () => {
    await mount("voice");
    expect(byId("panel-engine")!.textContent).toContain("Light model");
    api.status = {
      ...api.status,
      resolved: "browser",
      fallback: "voice.engine.noForOs",
      engines: [{ id: "native", usable: false, reason: "voice.engine.noForOs" }],
    };
    api.settings = { ...api.settings, shortcut: "F9" };
    api.shell = { orbHidden: false, keyTaken: true, keyError: "Failed to register hotkey 'F9': taken" };
    fixture.destroy();
    await mount("voice");
    expect(byId("panel-engine")!.textContent).toContain("The recording package is not installed.");
    expect(byId("panel-key-taken")!.textContent).toContain("F9");
  });

  it("a refused save goes back", async () => {
    api.rejectPut = "desktopOpacity must be a number from 0.2 to 1";
    await mount("settings");
    await input(byId("panel-opacity")!, "0.1");
    await vi.waitFor(() => expect(byId("panel-error")?.textContent).toContain(api.rejectPut));
    await settle();
    expect(byId("panel-opacity")!.querySelector<HTMLInputElement>("input")!.value).toBe("0.9");
    expect(api.settings.desktopOpacity).toBe(0.9);
  });

  it("opens with the plugin off", async () => {
    api.plugins = [{ id: "voice", name: "@decaf-ts/harness-voice", enabled: false }];
    await mount("voice");
    expect(byId("panel-plugin-toggle")).not.toBeNull();
    expect(byId("panel-mic-button")).toBeNull();
    expect(byId("panel-engine")).toBeNull();
    expect(byId("panel-shortcut-input")).toBeNull();
    expect(byId("panel-orb-show")).toBeNull();
    expect(api.microphoneAsks).toBe(0);
    expect(api.statusPolls).toBe(0);
  });
});
