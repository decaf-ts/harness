/**
 * @module harness-remote/ui/layout/RemoteLayoutModel.spec
 * @summary The settings section draws the state, the notice, devices, requests and their buttons.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { DcfRendererComponent, I18nParser, NgxRenderingEngine } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../i18n/en.json";
import pt from "../i18n/pt.json";
import { RemoteLayoutModel } from "./RemoteLayoutModel";
import { REMOTE_TRANSPORT } from "../transport/remote.transport";

let fixture: ComponentFixture<DcfRendererComponent> | undefined;
const all = (selector: string, root: ParentNode = document): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(selector)];
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture!.detectChanges();
    check();
  }, 4000);

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function answer(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    status: "on",
    way: "tailscale",
    tunnel: "quick",
    address: "https://box.tail1234.ts.net",
    missing: null,
    reason: null,
    port: 3085,
    terminal: false,
    pin: false,
    pinTurnedOff: false,
    qrExpiresAt: null,
    tokenSaved: false,
    download: null,
    install: null,
    access: "limited",
    device: false,
    devices: [
      { id: "d1", label: "Phone", way: "tailscale", host: "box.tail1234.ts.net", enteredBy: "owner", createdAt: now, lastSeenAt: now, expiresAt: now + 1000 },
    ],
    requests: [
      { id: "r1", label: "Tablet", address: "100.64.0.2", createdAt: now, expiresAt: now + 60000, timeLeftMs: 42000 },
    ],
    ...overrides,
  };
}

function transport(initial: Record<string, unknown>): any {
  return {
    state: vi.fn().mockResolvedValue(initial),
    settings: vi.fn(),
    saveSettings: vi.fn(),
    start: vi.fn().mockResolvedValue(answer()),
    stop: vi.fn().mockResolvedValue(answer({ status: "off", address: null, devices: [], requests: [] })),
    decide: vi.fn().mockResolvedValue(answer({ requests: [] })),
    revokeDevice: vi.fn().mockResolvedValue(answer({ devices: [] })),
    revokeAll: vi.fn().mockResolvedValue(answer({ devices: [] })),
    showQr: vi.fn().mockResolvedValue({ link: "https://box.tail1234.ts.net/sign-in#code=abc", expiresAt: Date.now() + 120000 }),
    cancelQr: vi.fn().mockResolvedValue(answer({ qrExpiresAt: null })),
    setPin: vi.fn().mockResolvedValue({}),
    setTunnelToken: vi.fn().mockResolvedValue({ saved: true }),
    startCloudflared: vi.fn().mockResolvedValue(answer({ download: null })),
    cancelCloudflared: vi.fn().mockResolvedValue(answer()),
  };
}

async function draw(api: ReturnType<typeof transport>): Promise<void> {
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: REMOTE_TRANSPORT, useValue: api },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new RemoteLayoutModel());
  document.body.appendChild(fixture.nativeElement);
}

describe("Remote texts", () => {
  it("has the settings section and the notice shown while the plugin is off, in English and Portuguese", () => {
    expect((en as any).settings?.off?.about?.remote).toBeTruthy();
    expect((pt as any).settings?.off?.about?.remote).toBeTruthy();
    expect(JSON.stringify(pt)).toContain("à espera");
    expect(JSON.stringify(pt)).not.toContain("a espera.");
  });
});

describe("RemoteLayoutModel", () => {
  it("draws the state, the notice, the devices and the requests with their buttons", async () => {
    const api = transport(answer());
    await draw(api);
    await until(() => expect(all('[data-testid="remote-device"]')).toHaveLength(1));
    expect(all('[data-testid="remote-state"]')[0].textContent!.trim()).toBe("On");
    expect(all('[data-testid="remote-notice"]')[0].textContent).toContain("An admitted device is a key");
    expect(all('[data-testid="remote-request"]')).toHaveLength(1);
    expect(all('[data-testid="remote-request"]')[0].textContent).toContain("Tablet");
    expect(all('[data-testid="remote-device"]')[0].textContent).toContain("Phone");
    (all("[data-testid='remote-admit'] button")[0] ?? all("[data-testid='remote-admit']")[0]).click();
    await until(() => expect(api.decide).toHaveBeenCalledWith("r1", true));
    (all("[data-testid='remote-deny'] button")[0] ?? all("[data-testid='remote-deny']")[0]).click();
    await until(() => expect(api.decide).toHaveBeenCalledWith("r1", false));
    (all("[data-testid='remote-put-out'] button")[0] ?? all("[data-testid='remote-put-out']")[0]).click();
    await until(() => expect(api.revokeDevice).toHaveBeenCalledWith("d1"));
    (all("[data-testid='remote-put-out-all'] button")[0] ?? all("[data-testid='remote-put-out-all']")[0]).click();
    await until(() => expect(api.revokeAll).toHaveBeenCalled());
    (all("[data-testid='remote-stop'] button")[0] ?? all("[data-testid='remote-stop']")[0]).click();
    await until(() => expect(api.stop).toHaveBeenCalled());
  });

  it("draws the empty state and the start button", async () => {
    const api = transport(answer({ status: "off", address: null, devices: [], requests: [] }));
    await draw(api);
    await until(() => expect(all('[data-testid="remote-empty"]')).toHaveLength(1));
    expect(all('[data-testid="remote-empty"]')[0].textContent).toContain("No device has entered yet.");
    (all("[data-testid='remote-start'] button")[0] ?? all("[data-testid='remote-start']")[0]).click();
    await until(() => expect(api.start).toHaveBeenCalled());
  });

  it("says what is missing", async () => {
    const api = transport(
      answer({
        status: "missing",
        address: null,
        missing: { code: "client", message: "The built client page is missing.", command: "npm run build:client" },
        devices: [],
        requests: [],
      })
    );
    await draw(api);
    await until(() => expect(all('[data-testid="remote-missing"]').length).toBeGreaterThan(0));
    expect(all('[data-testid="remote-command"]')[0].textContent).toContain("npm run build:client");
  });
});
