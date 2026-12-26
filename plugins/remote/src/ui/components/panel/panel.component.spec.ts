/**
 * @module harness-remote/ui/components/panel.spec
 * @summary The panel draws the state, the notice, the devices, the requests and the empty state.
 */
import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import { DcfHarnessRemotePanelComponent } from "./panel.component";
import { REMOTE_TRANSPORT } from "../../transport/remote.transport";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DcfHarnessRemotePanelComponent", () => {
  it("draws the state, the notice, the devices, the requests and the empty state", async () => {
    const now = Date.now();
    const transport = {
      state: vi.fn().mockResolvedValue({
        status: "on",
        way: "tailscale",
        tunnel: "quick",
        address: "https://box.tail1234.ts.net",
        missing: null,
        reason: null,
        port: 3085,
        terminal: false,
        devices: [
          { id: "d1", label: "Phone", way: "tailscale", host: "box.tail1234.ts.net", enteredBy: "owner", createdAt: now, lastSeenAt: now, expiresAt: now + 1000 },
        ],
        requests: [
          { id: "r1", label: "Tablet", address: "100.64.0.2", createdAt: now, expiresAt: now + 60000, timeLeftMs: 42000 },
        ],
      }),
      settings: vi.fn(),
      saveSettings: vi.fn(),
      start: vi.fn().mockResolvedValue({ status: "on", way: "tailscale", tunnel: "quick", address: null, missing: null, reason: null, port: 3085, terminal: false, devices: [], requests: [] }),
      stop: vi.fn().mockResolvedValue({ status: "off", way: "tailscale", tunnel: "quick", address: null, missing: null, reason: null, port: null, terminal: false, devices: [], requests: [] }),
      decide: vi.fn().mockResolvedValue({ status: "on", way: "tailscale", tunnel: "quick", address: null, missing: null, reason: null, port: 3085, terminal: false, devices: [], requests: [] }),
      revokeDevice: vi.fn().mockResolvedValue({ status: "on", way: "tailscale", tunnel: "quick", address: null, missing: null, reason: null, port: 3085, terminal: false, devices: [], requests: [] }),
      revokeAll: vi.fn().mockResolvedValue({ status: "on", way: "tailscale", tunnel: "quick", address: null, missing: null, reason: null, port: 3085, terminal: false, devices: [], requests: [] }),
    };
    TestBed.configureTestingModule({
      imports: [DcfHarnessRemotePanelComponent],
      providers: [provideTranslateService(), { provide: REMOTE_TRANSPORT, useValue: transport }],
    });
    TestBed.inject(TranslateService).setTranslation("en", en);
    TestBed.inject(TranslateService).use("en");
    const fixture = TestBed.createComponent(DcfHarnessRemotePanelComponent);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-testid="remote-state"]')).not.toBeNull();
    });
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[data-testid="remote-notice"]')!.textContent).toContain("An admitted device is a key");
    expect(root.querySelectorAll('[data-testid="remote-device"]')).toHaveLength(1);
    expect(root.querySelectorAll('[data-testid="remote-request"]')).toHaveLength(1);
    root.querySelector<HTMLButtonElement>('[data-testid="remote-admit"]')!.click();
    await vi.waitFor(() => expect(transport.decide).toHaveBeenCalledWith("r1", true));
    root.querySelector<HTMLButtonElement>('[data-testid="remote-put-out"]')!.click();
    await vi.waitFor(() => expect(transport.revokeDevice).toHaveBeenCalledWith("d1"));
    fixture.componentInstance["state"].set({
      ...(fixture.componentInstance["state"]() as any),
      devices: [],
      requests: [],
      status: "off",
    });
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="remote-empty"]')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('[data-testid="remote-start"]')!.click();
    await vi.waitFor(() => expect(transport.start).toHaveBeenCalled());
    transport.start.mockResolvedValueOnce({ ...(fixture.componentInstance["state"]() as any), status: "on" });
    fixture.detectChanges();
    fixture.componentInstance["stop"]();
  });
});
