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

function build(devices: unknown[] = [], requests: unknown[] = []) {
  const now = Date.now();
  const state = {
    status: "on",
    way: "tailscale",
    tunnel: "quick",
    address: "https://box.tail1234.ts.net",
    missing: null,
    reason: null,
    port: 3085,
    terminal: false,
    devices,
    requests,
  };
  const transport = {
    state: vi.fn().mockResolvedValue(state),
    settings: vi.fn(),
    saveSettings: vi.fn(),
    start: vi.fn().mockResolvedValue({ ...state, status: "on", devices: [], requests: [] }),
    stop: vi.fn().mockResolvedValue({ ...state, status: "off", address: null, devices: [], requests: [] }),
    decide: vi.fn().mockResolvedValue({ ...state, requests: [] }),
    revokeDevice: vi.fn().mockResolvedValue({ ...state, devices: [] }),
    revokeAll: vi.fn().mockResolvedValue({ ...state, devices: [] }),
  };
  TestBed.configureTestingModule({
    imports: [DcfHarnessRemotePanelComponent],
    providers: [provideTranslateService(), { provide: REMOTE_TRANSPORT, useValue: transport }],
  });
  TestBed.inject(TranslateService).setTranslation("en", en);
  TestBed.inject(TranslateService).use("en");
  const fixture = TestBed.createComponent(DcfHarnessRemotePanelComponent);
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  return { fixture, root, transport, until, now };
}

describe("DcfHarnessRemotePanelComponent", () => {
  it("draws the state, the notice, the devices and the requests, and its buttons work", async () => {
    const now = Date.now();
    const { root, transport, until } = build(
      [{ id: "d1", label: "Phone", way: "tailscale", host: "box.tail1234.ts.net", enteredBy: "owner", createdAt: now, lastSeenAt: now, expiresAt: now + 1000 }],
      [{ id: "r1", label: "Tablet", address: "100.64.0.2", createdAt: now, expiresAt: now + 60000, timeLeftMs: 42000 }]
    );
    await until(() => expect(root.querySelector('[data-testid="remote-state"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-notice"]')!.textContent).toContain("An admitted device is a key");
    expect(root.querySelectorAll('[data-testid="remote-device"]')).toHaveLength(1);
    expect(root.querySelectorAll('[data-testid="remote-request"]')).toHaveLength(1);
    root.querySelector<HTMLButtonElement>('[data-testid="remote-admit"]')!.click();
    await until(() => expect(transport.decide).toHaveBeenCalledWith("r1", true));
    root.querySelector<HTMLButtonElement>('[data-testid="remote-deny"]')!.click();
    await until(() => expect(transport.decide).toHaveBeenCalledWith("r1", false));
    root.querySelector<HTMLButtonElement>('[data-testid="remote-put-out"]')!.click();
    await until(() => expect(transport.revokeDevice).toHaveBeenCalledWith("d1"));
    root.querySelector<HTMLButtonElement>('[data-testid="remote-put-out-all"]')!.click();
    await until(() => expect(transport.revokeAll).toHaveBeenCalled());
    root.querySelector<HTMLButtonElement>('[data-testid="remote-stop"]')!.click();
    await until(() => expect(transport.stop).toHaveBeenCalled());
    await until(() => expect(root.querySelector('[data-testid="remote-start"]')).not.toBeNull());
    root.querySelector<HTMLButtonElement>('[data-testid="remote-start"]')!.click();
    await until(() => expect(transport.start).toHaveBeenCalled());
  });

  it("draws the empty state when no device has entered", async () => {
    const { root, until } = build();
    await until(() => expect(root.querySelector('[data-testid="remote-empty"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-empty"]')!.textContent).toContain("No device has entered yet.");
    expect(root.querySelector('[data-testid="remote-no-requests"]')).not.toBeNull();
  });
});
