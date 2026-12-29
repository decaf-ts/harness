/**
 * @module harness-remote/ui/components/section.spec
 * @summary The page draws the state, the notice, the settings, the devices, the requests and the empty state.
 */
import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { DcfSelectComponent, I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { Router } from "@angular/router";
import { Subject } from "rxjs";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_WORKSPACE_API } from "@decaf-ts/harness-core/ui/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import pt from "../../i18n/pt.json";
import { DcfHarnessRemoteAboutComponent } from "../about/about.component";
import { DcfHarnessRemoteStatusComponent } from "../status/status.component";
import { DcfHarnessRemoteSectionComponent } from "./section.component";
import { REMOTE_TRANSPORT } from "../../transport/remote.transport";
import { REMOTE_CONFIRM } from "../../services/confirm";
import { DcfHarnessRemotePageService } from "../../services/page.service";
import { rightPanelRequest } from "@decaf-ts/harness-side-panel/ui/shell";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

/** The three parts the layout places. */
@Component({
  standalone: true,
  imports: [DcfHarnessRemoteStatusComponent, DcfHarnessRemoteSectionComponent, DcfHarnessRemoteAboutComponent],
  template: "<ngx-decaf-harness-remote-status /><ngx-decaf-harness-remote-section /><ngx-decaf-harness-remote-about />",
})
class PageHost {}

function build(
  devices: unknown[] = [],
  requests: unknown[] = [],
  options: {
    updates?: unknown;
    settings?: unknown;
    state?: Record<string, unknown>;
    stateError?: unknown;
    settingsError?: unknown;
    workspaces?: unknown[];
    language?: "en" | "pt";
  } = {}
) {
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
    pin: false,
    pinTurnedOff: false,
    qrExpiresAt: null,
    tokenSaved: false,
    download: null,
    install: null,
    access: "limited",
    device: false,
    devices,
    requests,
    ...(options.state ?? {}),
  };
  const settings = options.settings ?? {
    way: "tailscale",
    tunnel: "quick",
    hostname: "",
    port: 3085,
    restore: true,
    terminal: false,
    access: "limited",
  };
  const transport = {
    state: options.stateError !== undefined ? vi.fn().mockRejectedValue(options.stateError) : vi.fn().mockResolvedValue(state),
    settings: options.settingsError !== undefined ? vi.fn().mockRejectedValue(options.settingsError) : vi.fn().mockResolvedValue(settings),
    saveSettings: vi.fn().mockImplementation((patch: unknown) => Promise.resolve({ ...settings, ...(patch as object) })),
    start: vi.fn().mockResolvedValue({ ...state, status: "on", devices: [], requests: [] }),
    stop: vi.fn().mockResolvedValue({ ...state, status: "off", address: null, devices: [], requests: [] }),
    decide: vi.fn().mockResolvedValue({ ...state, requests: [] }),
    setTunnelToken: vi.fn().mockResolvedValue({ saved: true }),
    startCloudflared: vi.fn().mockResolvedValue({ ...state, download: null }),
    cancelCloudflared: vi.fn().mockResolvedValue({ ...state, download: { state: "absent", code: "cancelled" } }),
    startInstall: vi.fn().mockResolvedValue({ ...state, install: { kind: "tailscale", state: "authorizing", progress: 0 } }),
    cancelInstall: vi.fn().mockResolvedValue({ ...state, install: null }),
    signIn: vi.fn().mockResolvedValue({ link: "https://login.tailscale.com/a/opened" }),
    revokeDevice: vi.fn().mockResolvedValue({ ...state, devices: [] }),
    revokeAll: vi.fn().mockResolvedValue({ ...state, devices: [] }),
    showQr: vi.fn().mockResolvedValue({ link: "https://box.tail1234.ts.net/sign-in#code=abc", expiresAt: now + 120000 }),
    cancelQr: vi.fn().mockResolvedValue({ ...state, qrExpiresAt: null }),
    setPin: vi.fn().mockResolvedValue({}),
    leave: vi.fn().mockResolvedValue(undefined),
  };
  const confirm = vi.fn().mockResolvedValue(true);
  const router = {
    navigate: vi.fn().mockResolvedValue(true),
    routerState: { root: {} },
    url: "/settings/remote",
    events: new Subject(),
  };
  const workspaceApi = {
    listWorkspaces: vi.fn().mockResolvedValue(
      options.workspaces ?? [{ workspaceId: "w1", title: "Work", path: "/tmp/work" }]
    ),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [PageHost],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: REMOTE_TRANSPORT, useValue: transport },
      { provide: REMOTE_CONFIRM, useValue: confirm },
      { provide: Router, useValue: router },
      { provide: HARNESS_WORKSPACE_API, useValue: workspaceApi },
      { provide: HARNESS_UPDATES, useValue: options.updates ?? { observe: vi.fn(() => () => undefined) } },
    ],
  });
  TestBed.inject(TranslateService).setTranslation("en", {
    ...en,
    harness: { approval: { pin: "Confirmation PIN" } },
  });
  TestBed.inject(TranslateService).setTranslation("pt", {
    ...pt,
    harness: { approval: { pin: "PIN de confirmação" } },
  });
  TestBed.inject(TranslateService).use(options.language ?? "en");
  const fixture = TestBed.createComponent(PageHost);
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  const page = TestBed.inject(DcfHarnessRemotePageService);
  return { fixture, root, transport, until, now, confirm, router, workspaceApi, state, page };
}

describe("DcfHarnessRemoteSectionComponent", () => {
  it("draws the state, the notice, the devices and the requests, and its buttons work", async () => {
    const now = Date.now();
    const { root, transport, until } = build(
      [{ id: "d1", label: "Phone", way: "tailscale", host: "box.tail1234.ts.net", enteredBy: "owner", createdAt: now, lastSeenAt: now, expiresAt: now + 1000 }],
      [{ id: "r1", label: "Tablet", address: null, identity: "maria@example.test", code: "ABCDEF", createdAt: now, expiresAt: now + 60000, timeLeftMs: 42000 }]
    );
    await until(() => expect(root.querySelector('[data-testid="remote-state"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-notice"]')!.textContent).toContain("An admitted device is a key");
    expect(root.querySelector('[data-testid="remote-show-qr"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="remote-entry-pin"]')).not.toBeNull();
    expect(root.querySelectorAll('[data-testid="remote-device"]')).toHaveLength(1);
    expect(root.querySelectorAll('[data-testid="remote-request"]')).toHaveLength(1);
    expect(root.querySelector('[data-testid="remote-request-address"]')!.textContent).toContain("address not known");
    (root.querySelector<HTMLElement>('[data-testid="remote-admit"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-admit"]'))!.click();
    await until(() => expect(transport.decide).toHaveBeenCalledWith("r1", true));
    (root.querySelector<HTMLElement>('[data-testid="remote-deny"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-deny"]'))!.click();
    await until(() => expect(transport.decide).toHaveBeenCalledWith("r1", false));
    (root.querySelector<HTMLElement>('[data-testid="remote-put-out"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-put-out"]'))!.click();
    await until(() => expect(transport.revokeDevice).toHaveBeenCalledWith("d1"));
    (root.querySelector<HTMLElement>('[data-testid="remote-put-out-all"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-put-out-all"]'))!.click();
    await until(() => expect(transport.revokeAll).toHaveBeenCalled());
    (root.querySelector<HTMLElement>('[data-testid="remote-stop"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-stop"]'))!.click();
    await until(() => expect(transport.stop).toHaveBeenCalled());
    await until(() => expect(root.querySelector('[data-testid="remote-start"]')).not.toBeNull());
    (root.querySelector<HTMLElement>('[data-testid="remote-start"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-start"]'))!.click();
    await until(() => expect(transport.start).toHaveBeenCalled());
    expect(root.querySelector('[data-testid="remote-leave"]')).toBeNull();
  });

  it("shows the access choice and its sentence, and hides the terminal switch under full", async () => {
    const { root, until } = build([], [], {
      state: { access: "full", device: true },
      settings: {
        way: "tailscale",
        tunnel: "quick",
        hostname: "",
        port: 3085,
        restore: true,
        terminal: false,
        access: "full",
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-settings"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-setting-access"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="remote-access-help"]')!.textContent).toContain("controls this computer until");
    expect(root.querySelector('[data-testid="remote-setting-terminal"]')).toBeNull();
    // The phone still has the devices list and Leave under full access.
    expect(root.querySelector('[data-testid="remote-leave"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="remote-devices"]')).not.toBeNull();
  });

  it("shows the limited sentence and the terminal switch under limited", async () => {
    const { root, until } = build();
    await until(() => expect(root.querySelector('[data-testid="remote-settings"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-access-help"]')!.textContent).toContain("restricted list");
    expect(root.querySelector('[data-testid="remote-setting-terminal"]')).not.toBeNull();
  });

  it("draws Leave on a device even when the remote state is refused", async () => {
    const denied = { status: 403, message: "This action is not open to a remote device" };
    const { root, transport, until } = build([], [], { stateError: denied, settingsError: denied });
    await until(() => expect(root.querySelector('[data-testid="remote-leave"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-state"]')).toBeNull();
    expect(root.querySelector('[data-testid="remote-error"]')).toBeNull();
    (root.querySelector<HTMLElement>('[data-testid="remote-leave"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-leave"]'))!.click();
    await until(() => expect(transport.leave).toHaveBeenCalled());
  });

  it("asks for the PIN when a control answers 401 and sends it with the retry", async () => {
    const now = Date.now();
    const { fixture, root, transport, until } = build(
      [],
      [{ id: "r1", label: "Tablet", address: null, code: "ABCDEF", createdAt: now, expiresAt: now + 60000, timeLeftMs: 42000 }]
    );
    transport.decide.mockRejectedValueOnce({ status: 401, message: "PIN required" });
    await until(() => expect(root.querySelector('[data-testid="remote-request"]')).not.toBeNull());
    (root.querySelector<HTMLElement>('[data-testid="remote-admit"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-admit"]'))!.click();
    await until(() => expect(root.querySelector('[data-testid="remote-pin-dialog"]')).not.toBeNull());
    expect(root.querySelector('[role="dialog"] h2')!.textContent).toContain("This action needs the confirmation PIN.");
    expect(root.querySelector('[data-testid="remote-pin-pin"]')!.textContent).toContain("Confirmation PIN");
    const input = root.querySelector<HTMLInputElement>('[data-testid="remote-pin-pin"] input')!;
    input.value = "2468";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    (root.querySelector<HTMLElement>('[data-testid="remote-pin-submit"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-pin-submit"]'))!.click();
    await until(() => expect(transport.decide).toHaveBeenLastCalledWith("r1", true, "2468"));
    await until(() => expect(root.querySelector('[data-testid="remote-pin-dialog"]')).toBeNull());
  });

  it("asks the entry PIN for the QR code when the server answers 401 and shows it after the PIN", async () => {
    const { fixture, root, transport, until } = build();
    await until(() => expect(root.querySelector('[data-testid="remote-show-qr"]')).not.toBeNull());
    transport.showQr.mockRejectedValueOnce({
      status: 401,
      message: "The entry PIN is required",
      errorName: "RemoteEntryPinRequiredError",
    });
    (root.querySelector<HTMLElement>('[data-testid="remote-show-qr"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-show-qr"]'))!.click();
    await until(() => expect(root.querySelector('[data-testid="remote-pin-dialog"]')).not.toBeNull());
    expect(root.querySelector('[role="dialog"] h2')!.textContent).toContain("Enter the PIN used to enter from another device");
    expect(root.querySelector('[data-testid="remote-pin-pin"]')!.textContent).toContain("Entry PIN");
    expect(root.querySelector('[data-testid="remote-pin-pin"]')!.textContent).not.toContain("Confirmation PIN");
    const input = root.querySelector<HTMLInputElement>('[data-testid="remote-pin-pin"] input')!;
    input.value = "4821";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    (root.querySelector<HTMLElement>('[data-testid="remote-pin-submit"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-pin-submit"]'))!.click();
    await until(() => expect(transport.showQr).toHaveBeenLastCalledWith("4821"));
    await until(() => {
      fixture.detectChanges();
      expect(root.querySelector('[data-testid="remote-qr-drawing"]')).not.toBeNull();
    });
    await until(() => expect(root.querySelector('[data-testid="remote-pin-dialog"]')).toBeNull());
  });

  it("names the entry PIN in Portuguese and uses the confirmation PIN when the 401 reason is the confirmation PIN", async () => {
    const entry = build([], [], { language: "pt" });
    await entry.until(() => expect(entry.root.querySelector('[data-testid="remote-show-qr"]')).not.toBeNull());
    entry.transport.showQr.mockRejectedValueOnce({
      status: 401,
      errorName: "RemoteEntryPinRequiredError",
      message: "The entry PIN is required",
    });
    (entry.root.querySelector<HTMLElement>('[data-testid="remote-show-qr"] button') ?? entry.root.querySelector<HTMLElement>('[data-testid="remote-show-qr"]'))!.click();
    await entry.until(() => expect(entry.root.querySelector('[data-testid="remote-pin-dialog"]')).not.toBeNull());
    expect(entry.root.querySelector('[role="dialog"] h2')!.textContent).toContain("Digite o PIN de entrada de outro aparelho");
    expect(entry.root.querySelector('[data-testid="remote-pin-pin"]')!.textContent).toContain("PIN de entrada");
    expect(entry.root.querySelector('[data-testid="remote-pin-pin"]')!.textContent).not.toContain("PIN de confirmação");

    const confirmation = build([], [], { state: { pin: true } });
    await confirmation.until(() => expect(confirmation.root.querySelector('[data-testid="remote-show-qr"]')).not.toBeNull());
    confirmation.transport.showQr.mockRejectedValueOnce({
      status: 401,
      errorName: "ApprovalPinRequiredError",
      message: "Approving requires the confirmation PIN",
    });
    (confirmation.root.querySelector<HTMLElement>('[data-testid="remote-show-qr"] button') ?? confirmation.root.querySelector<HTMLElement>('[data-testid="remote-show-qr"]'))!.click();
    await confirmation.until(() => expect(confirmation.root.querySelector('[data-testid="remote-pin-dialog"]')).not.toBeNull());
    expect(confirmation.root.querySelector('[role="dialog"] h2')!.textContent).toContain("This action needs the confirmation PIN.");
    expect(confirmation.root.querySelector('[data-testid="remote-pin-pin"]')!.textContent).toContain("Confirmation PIN");
  });

  it("shows our own sentence for a wrong PIN, never the server's error name", async () => {
    const { fixture, root, transport, until } = build();
    await until(() => expect(root.querySelector('[data-testid="remote-show-qr"]')).not.toBeNull());
    transport.showQr.mockRejectedValueOnce({
      status: 401,
      errorName: "RemoteEntryPinRequiredError",
      message: "The entry PIN is required",
    });
    (root.querySelector<HTMLElement>('[data-testid="remote-show-qr"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-show-qr"]'))!.click();
    await until(() => expect(root.querySelector('[data-testid="remote-pin-dialog"]')).not.toBeNull());
    transport.showQr.mockRejectedValueOnce({
      status: 401,
      errorName: "RemoteUnauthorizedError",
      message: "[RemoteUnauthorizedError][401]",
    });
    const input = root.querySelector<HTMLInputElement>('[data-testid="remote-pin-pin"] input')!;
    input.value = "0000";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    (root.querySelector<HTMLElement>('[data-testid="remote-pin-submit"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-pin-submit"]'))!.click();
    await until(() => expect(root.querySelector('[data-testid="remote-pin-error"]')).not.toBeNull());
    const error = root.querySelector('[data-testid="remote-pin-error"]')!.textContent!.trim();
    expect(error).toBe("The entry PIN is not valid.");
    expect(error).not.toContain("RemoteUnauthorizedError");
    expect(root.querySelector('[data-testid="remote-pin-dialog"]')).not.toBeNull();
  });

  it("closes the question when the entry PIN turns itself off, shows the notice, and ignores a further submit", async () => {
    const { fixture, root, transport, until, state, page } = build([], [], { state: { pin: true } });
    await until(() => expect(root.querySelector('[data-testid="remote-show-qr"]')).not.toBeNull());
    transport.showQr.mockRejectedValueOnce({
      status: 401,
      errorName: "RemoteEntryPinRequiredError",
      message: "The entry PIN is required",
    });
    (root.querySelector<HTMLElement>('[data-testid="remote-show-qr"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-show-qr"]'))!.click();
    await until(() => expect(root.querySelector('[data-testid="remote-pin-dialog"]')).not.toBeNull());
    state.pin = false;
    state.pinTurnedOff = true;
    transport.state.mockImplementation(async () => ({ ...state }));
    transport.showQr.mockRejectedValueOnce({
      status: 401,
      errorName: "RemoteUnauthorizedError",
      message: "[RemoteUnauthorizedError][401]",
    });
    const input = root.querySelector<HTMLInputElement>('[data-testid="remote-pin-pin"] input')!;
    input.value = "0000";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    (root.querySelector<HTMLElement>('[data-testid="remote-pin-submit"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-pin-submit"]'))!.click();
    await until(() => expect(root.querySelector('[data-testid="remote-pin-dialog"]')).toBeNull());
    await until(() => expect(root.querySelector('[data-testid="remote-entry-pin-off-alert"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-entry-pin-off-alert"]')!.textContent).toContain(
      "The entry PIN was turned off after 10 wrong tries. Turn it on again to use it."
    );
    const calls = transport.showQr.mock.calls.length;
    page.submitPin("4821");
    await Promise.resolve();
    fixture.detectChanges();
    expect(transport.showQr.mock.calls.length).toBe(calls);
    expect(root.querySelector('[data-testid="remote-qr-drawing"]')).toBeNull();
  });

  it("refreshes when the Remote update source changes and saves every setting control on change", async () => {
    let changed: (() => void) | undefined;
    const updates = {
      observe: vi.fn((_type: string, _id: string, callback: () => void) => {
        changed = callback;
        return () => undefined;
      }),
    };
    const { fixture, root, transport, until } = build([], [], {
      updates,
      settings: {
        way: "cloudflare",
        tunnel: "named",
        hostname: "box.example.com",
        port: 3085,
        restore: true,
        terminal: false,
        access: "limited",
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-settings"]')).not.toBeNull());
    expect(updates.observe).toHaveBeenCalledWith("Remote", "all", expect.any(Function));
    expect(root.querySelector('[data-testid="remote-setting-way"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="remote-setting-tunnel"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="remote-setting-hostname"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="remote-cloudflare"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="remote-setting-port"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="remote-setting-restore"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="remote-setting-terminal"]')).not.toBeNull();
    const before = transport.state.mock.calls.length;
    changed?.();
    await until(() => expect(transport.state.mock.calls.length).toBe(before + 1));
    const terminalBox = root.querySelector<HTMLInputElement>('[data-testid="remote-setting-terminal"] input')!;
    expect(terminalBox).not.toBeNull();
    terminalBox.click();
    fixture.detectChanges();
    await until(() => expect(transport.saveSettings).toHaveBeenCalledWith({ terminal: true }));
    const hostname = root.querySelector<HTMLInputElement>('input[name="remote-hostname"]')!;
    hostname.value = "box.example.test";
    hostname.dispatchEvent(new Event("input", { bubbles: true }));
    hostname.dispatchEvent(new Event("change", { bubbles: true }));
    fixture.detectChanges();
    await until(() => expect(transport.saveSettings).toHaveBeenCalledWith({ hostname: "box.example.test" }));
    const port = root.querySelector<HTMLInputElement>('input[name="remote-port"]')!;
    port.value = "8443";
    port.dispatchEvent(new Event("input", { bubbles: true }));
    port.dispatchEvent(new Event("change", { bubbles: true }));
    fixture.detectChanges();
    await until(() => expect(transport.saveSettings).toHaveBeenCalledWith({ port: 8443 }));
    expect(root.querySelector('[data-testid="remote-save-settings"]')).toBeNull();
  });


  it("puts the restore and terminal switches back to the server value after a refused save or a cancelled PIN", async () => {
    const settings = {
      way: "tailscale",
      tunnel: "quick",
      hostname: "",
      port: 3085,
      restore: true,
      terminal: false,
      access: "limited",
    };
    const { root, transport, until } = build([], [], { settings });
    await until(() => expect(root.querySelector('[data-testid="remote-settings"]')).not.toBeNull());
    const restore = (): HTMLInputElement => root.querySelector<HTMLInputElement>('[data-testid="remote-setting-restore"] input')!;
    const terminal = (): HTMLInputElement => root.querySelector<HTMLInputElement>('[data-testid="remote-setting-terminal"] input')!;
    expect(restore().checked).toBe(true);
    expect(terminal().checked).toBe(false);

    transport.saveSettings.mockRejectedValueOnce({ status: 500, message: "refused" });
    restore().click();
    await until(() => expect(transport.saveSettings).toHaveBeenCalledWith({ restore: false }));
    await until(() => expect(root.querySelector('[data-testid="remote-error"]')).not.toBeNull());
    await until(() => expect(restore().checked).toBe(true));

    transport.saveSettings.mockRejectedValueOnce({ status: 401, message: "PIN required" });
    terminal().click();
    await until(() => expect(root.querySelector('[data-testid="remote-pin-dialog"]')).not.toBeNull());
    (root.querySelector<HTMLElement>('[data-testid="remote-pin-cancel"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-pin-cancel"]'))!.click();
    await until(() => expect(root.querySelector('[data-testid="remote-pin-dialog"]')).toBeNull());
    await until(() => expect(terminal().checked).toBe(false));

    restore().click();
    await until(() => expect(transport.saveSettings).toHaveBeenLastCalledWith({ restore: false }));
    await until(() => expect(restore().checked).toBe(false));
  });

  it("asks the public notice before starting Cloudflare and only accepts after yes", async () => {
    const { root, transport, until, confirm } = build([], [], {
      state: { status: "off", way: "cloudflare", tunnel: "named", address: null },
      settings: {
        way: "cloudflare",
        tunnel: "named",
        hostname: "box.example.com",
        port: 3085,
        restore: true,
        terminal: false,
        access: "limited",
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-start"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-setting-tunnel"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="remote-setting-hostname"]')).not.toBeNull();
    confirm.mockResolvedValueOnce(false);
    (root.querySelector<HTMLElement>('[data-testid="remote-start"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-start"]'))!.click();
    await until(() => expect(confirm).toHaveBeenCalled());
    expect(String(confirm.mock.calls[0][1])).toContain("public");
    expect(String(confirm.mock.calls[0][1])).toContain("Cloudflare");
    expect(transport.start).not.toHaveBeenCalled();
    (root.querySelector<HTMLElement>('[data-testid="remote-start"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-start"]'))!.click();
    await until(() => expect(transport.start).toHaveBeenCalledWith(true, undefined));
  });

  it("hides Tailscale domain and tunnel, and under Cloudflare asks the phone code instead of showing it", async () => {
    const now = Date.now();
    const tailscale = build();
    await tailscale.until(() => expect(tailscale.root.querySelector('[data-testid="remote-settings"]')).not.toBeNull());
    expect(tailscale.root.querySelector('[data-testid="remote-setting-tunnel"]')).toBeNull();
    expect(tailscale.root.querySelector('[data-testid="remote-setting-hostname"]')).toBeNull();
    expect(tailscale.root.querySelector('[data-testid="remote-cloudflare"]')).toBeNull();

    const { fixture, root, transport, until } = build(
      [],
      [{ id: "r1", label: "Phone", address: null, code: "ABCDEF", createdAt: now, expiresAt: now + 60000, timeLeftMs: 42000 }],
      {
        state: { way: "cloudflare", tunnel: "named", address: "https://box.example.com" },
        settings: {
          way: "cloudflare",
          tunnel: "named",
          hostname: "box.example.com",
          port: 3085,
          restore: true,
          terminal: false,
          access: "limited",
        },
      }
    );
    await until(() => expect(root.querySelector('[data-testid="remote-request"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-request-code"]')).toBeNull();
    expect(root.querySelectorAll('input[name="remote-request-code"]')).toHaveLength(1);
    expect(root.querySelector('[data-testid="remote-request-count"]')!.textContent).toContain("1 waiting");
    const input = root.querySelector<HTMLInputElement>('input[name="remote-request-code"]')!;
    expect(input).not.toBeNull();
    input.value = "ABCDEF";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="remote-admit"]')).toBeNull();
    (root.querySelector<HTMLElement>('[data-testid="remote-admit-code"] button') ?? root.querySelector<HTMLElement>('[data-testid="remote-admit-code"]'))!.click();
    await until(() => expect(transport.decide).toHaveBeenCalledWith("r1", true, undefined, "ABCDEF"));
  });

  it("C48 a full waiting list points the owner to the QR code", async () => {
    const { root, until } = build([], [], { state: { requestsFull: true, waitingCount: 10000, requests: [] } });
    await until(() => expect(root.querySelector('[data-testid="remote-request-full"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-request-full"]')!.textContent).toContain("QR code");
  });
  it("S4 temporary address: no hostname or restore, one more notice, address copy and QR when on", async () => {
    const quickSettings = {
      way: "cloudflare",
      tunnel: "quick",
      hostname: "",
      port: 3085,
      restore: true,
      terminal: false,
      access: "limited",
    };
    const off = build([], [], {
      state: { status: "off", way: "cloudflare", tunnel: "quick", address: null },
      settings: quickSettings,
    });
    await off.until(() => expect(off.root.querySelector('[data-testid="remote-settings"]')).not.toBeNull());
    expect(off.root.querySelector('[data-testid="remote-setting-tunnel"]')).not.toBeNull();
    expect(off.root.querySelector('[data-testid="remote-setting-hostname"]')).toBeNull();
    expect(off.root.querySelector('[data-testid="remote-setting-restore"]')).toBeNull();
    expect(off.root.querySelector('[data-testid="remote-tunnel-help"]')!.textContent).toContain("changes each time");
    expect(off.root.querySelector('[data-testid="remote-token"]')).toBeNull();
    expect(off.root.querySelector('[data-testid="remote-cloudflare"]')).not.toBeNull();
    (off.root.querySelector<HTMLElement>('[data-testid="remote-start"] button') ?? off.root.querySelector<HTMLElement>('[data-testid="remote-start"]'))!.click();
    await off.until(() => expect(off.confirm).toHaveBeenCalled());
    expect(String(off.confirm.mock.calls[0][1])).toContain("Cloudflare");
    expect(String(off.confirm.mock.calls[0][1])).toContain("changes each time");

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const on = build([], [], {
      state: { status: "on", way: "cloudflare", tunnel: "quick", address: "https://quiet-words.trycloudflare.com" },
      settings: quickSettings,
    });
    await on.until(() => expect(on.root.querySelector('[data-testid="remote-address"]')).not.toBeNull());
    expect(on.root.querySelector('[data-testid="remote-address"]')!.className).toContain("break-words");
    expect(on.root.querySelector('[data-testid="remote-address"]')!.className).not.toContain("break-all");
    expect(on.root.querySelector('[data-testid="remote-show-qr"]')).not.toBeNull();
    const copy = on.root.querySelector<HTMLElement>('[data-testid="remote-copy-address"] button') ?? on.root.querySelector<HTMLElement>('[data-testid="remote-copy-address"]');
    copy!.click();
    await on.until(() => expect(writeText).toHaveBeenCalledWith("https://quiet-words.trycloudflare.com"));
  });

  it("asks before changing way, tunnel or domain while remote control is on; Cancel puts the old value back and sends nothing", async () => {
    const { fixture, root, transport, until, confirm } = build([], [], {
      state: { status: "on", way: "cloudflare", tunnel: "named", address: "https://box.example.test" },
      settings: {
        way: "cloudflare",
        tunnel: "named",
        hostname: "box.example.test",
        port: 3085,
        restore: true,
        terminal: false,
        access: "limited",
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-setting-hostname"]')).not.toBeNull());
    const hostname = (): HTMLInputElement => root.querySelector<HTMLInputElement>('input[name="remote-hostname"]')!;
    confirm.mockResolvedValueOnce(false);
    hostname().value = "other.example.test";
    hostname().dispatchEvent(new Event("input", { bubbles: true }));
    hostname().dispatchEvent(new Event("change", { bubbles: true }));
    fixture.detectChanges();
    await until(() => expect(confirm).toHaveBeenCalled());
    expect(confirm.mock.calls[0][1]).toContain("Remote control is on. Changing this closes it and puts every device out.");
    expect(transport.saveSettings).not.toHaveBeenCalled();
    await until(() => expect(hostname().value).toBe("box.example.test"));

    confirm.mockResolvedValueOnce(true);
    hostname().value = "other.example.test";
    hostname().dispatchEvent(new Event("input", { bubbles: true }));
    hostname().dispatchEvent(new Event("change", { bubbles: true }));
    fixture.detectChanges();
    await until(() => expect(transport.saveSettings).toHaveBeenCalledWith({ hostname: "other.example.test" }));

    const selectOf = (testId: string): any =>
      fixture.debugElement
        .queryAll(By.directive(DcfSelectComponent))
        .find((debug) => (debug.nativeElement as HTMLElement).getAttribute("data-testid") === testId)!
        .componentInstance;
    const asked = confirm.mock.calls.length;
    confirm.mockResolvedValueOnce(false);
    selectOf("remote-setting-way").handleSelect("tailscale");
    fixture.detectChanges();
    await until(() => expect(confirm).toHaveBeenCalledTimes(asked + 1));
    expect(transport.saveSettings).not.toHaveBeenCalledWith({ way: "tailscale" });
    await until(() => expect(selectOf("remote-setting-way").value()).toBe("cloudflare"));

    confirm.mockResolvedValueOnce(false);
    selectOf("remote-setting-tunnel").handleSelect("quick");
    fixture.detectChanges();
    await until(() => expect(confirm).toHaveBeenCalledTimes(asked + 2));
    expect(transport.saveSettings).not.toHaveBeenCalledWith({ tunnel: "quick" });
    await until(() => expect(selectOf("remote-setting-tunnel").value()).toBe("named"));
  });

  it("asks once when Enter in the domain commits the same change as leaving the field", async () => {
    const { fixture, root, transport, until, confirm } = build([], [], {
      state: { status: "on", way: "cloudflare", tunnel: "named", address: "https://box.example.test" },
      settings: {
        way: "cloudflare",
        tunnel: "named",
        hostname: "box.example.test",
        port: 3085,
        restore: true,
        terminal: false,
        access: "limited",
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-setting-hostname"]')).not.toBeNull());
    const hostname = root.querySelector<HTMLInputElement>('input[name="remote-hostname"]')!;
    confirm.mockResolvedValue(false);
    hostname.value = "other.example.test";
    hostname.dispatchEvent(new Event("input", { bubbles: true }));
    hostname.dispatchEvent(new Event("change", { bubbles: true }));
    hostname.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    fixture.detectChanges();
    await until(() => expect(confirm).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(transport.saveSettings).not.toHaveBeenCalled();
  });

  it("asks before a closing change while remote control is starting", async () => {
    const { fixture, root, transport, until, confirm } = build([], [], {
      state: { status: "starting", way: "cloudflare", tunnel: "named", address: null },
      settings: {
        way: "cloudflare",
        tunnel: "named",
        hostname: "box.example.test",
        port: 3085,
        restore: true,
        terminal: false,
        access: "limited",
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-setting-tunnel"]')).not.toBeNull());
    const tunnel = fixture.debugElement
      .queryAll(By.directive(DcfSelectComponent))
      .find((debug) => (debug.nativeElement as HTMLElement).getAttribute("data-testid") === "remote-setting-tunnel")!
      .componentInstance as any;
    confirm.mockResolvedValue(false);
    tunnel.handleSelect("quick");
    fixture.detectChanges();
    await until(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(transport.saveSettings).not.toHaveBeenCalled();
  });

  it("shows Install, the command with Copy, the terminal and the link last, copies the command and opens the terminal", async () => {
    const command = "curl -fsSL https://tailscale.com/install.sh | sh";
    const { root, transport, until, router } = build([], [], {
      state: {
        status: "off",
        address: null,
        missing: {
          code: "command",
          message: "Tailscale is not installed.",
          instruction: "Install Tailscale from https://tailscale.com/download",
          command,
          link: "https://tailscale.com/download",
          install: "tailscale",
        },
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-missing"]')).not.toBeNull());
    const install = root.querySelector('[data-testid="remote-install"]')!;
    const commandBox = root.querySelector('[data-testid="remote-command"]')!;
    const terminal = root.querySelector('[data-testid="remote-open-terminal"]')!;
    const link = root.querySelector('[data-testid="remote-link"]')!;
    expect(install).not.toBeNull();
    expect(commandBox).not.toBeNull();
    expect(terminal).not.toBeNull();
    expect(link).not.toBeNull();
    const order = [install, commandBox, terminal, link];
    for (let index = 0; index < order.length - 1; index += 1) {
      expect(order[index].compareDocumentPosition(order[index + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(commandBox.textContent).toContain(command);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    (root.querySelector<HTMLElement>('[data-testid="remote-copy-command"]')!.querySelector("button") ?? root.querySelector<HTMLElement>('[data-testid="remote-copy-command"]')!).click();
    await until(() => expect(writeText).toHaveBeenCalledWith(command));
    const before = rightPanelRequest()?.token ?? 0;
    (root.querySelector<HTMLElement>('[data-testid="remote-open-terminal"]')!.querySelector("button") ?? root.querySelector<HTMLElement>('[data-testid="remote-open-terminal"]')!).click();
    await until(() => expect(router.navigate).toHaveBeenCalledWith(["/workspace", "w1"]));
    await until(() => expect((rightPanelRequest()?.token ?? 0) > before));
    expect(rightPanelRequest()?.id).toBe("terminal.panel");
    expect(rightPanelRequest()?.data).toEqual({ typed: command });
    expect(rightPanelRequest()?.instance?.key).toBeTruthy();
    (root.querySelector<HTMLElement>('[data-testid="remote-install"]')!.querySelector("button") ?? root.querySelector<HTMLElement>('[data-testid="remote-install"]')!).click();
    await until(() => expect(transport.startInstall).toHaveBeenCalledWith(true));
  });

  it("offers neither Install nor the terminal on a remote device", async () => {
    const { root, until } = build([], [], {
      state: {
        status: "off",
        address: null,
        device: true,
        missing: {
          code: "command",
          message: "Tailscale is not installed.",
          instruction: "Install Tailscale from https://tailscale.com/download",
          command: "curl -fsSL https://tailscale.com/install.sh | sh",
          install: "tailscale",
        },
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-missing"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-install"]')).toBeNull();
    expect(root.querySelector('[data-testid="remote-open-terminal"]')).toBeNull();
    expect(root.querySelector('[data-testid="remote-command"]')).not.toBeNull();
  });

  it("shows the install steps, a refused authorization lets try again, and Cancel stops it", async () => {
    const { root, transport, until } = build([], [], {
      state: {
        status: "off",
        address: null,
        missing: {
          code: "command",
          message: "Tailscale is not installed.",
          instruction: "Install Tailscale from https://tailscale.com/download",
          command: "curl -fsSL https://tailscale.com/install.sh | sh",
          install: "tailscale",
        },
        install: { kind: "tailscale", state: "failed", progress: 0, code: "declined" },
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-install-error"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-install-error"]')!.textContent).toContain("declined");
    const installButton = root.querySelector<HTMLButtonElement>('[data-testid="remote-install"] button');
    expect(installButton?.disabled ?? false).toBe(false);
    (root.querySelector<HTMLElement>('[data-testid="remote-install"]')!.querySelector("button") ?? root.querySelector<HTMLElement>('[data-testid="remote-install"]')!).click();
    await until(() => expect(transport.startInstall).toHaveBeenCalledWith(true));
  });

  it("shows the progress of a running install and cancels it", async () => {
    const { root, transport, until } = build([], [], {
      state: {
        status: "off",
        address: null,
        missing: {
          code: "command",
          message: "Tailscale is not installed.",
          instruction: "Install Tailscale from https://tailscale.com/download",
          command: "curl -fsSL https://tailscale.com/install.sh | sh",
          install: "tailscale",
        },
        install: { kind: "tailscale", state: "authorizing", progress: 0 },
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-install-progress"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-install-status"]')!.textContent).toContain("system permission");
    (root.querySelector<HTMLElement>('[data-testid="remote-install-cancel"]')!.querySelector("button") ?? root.querySelector<HTMLElement>('[data-testid="remote-install-cancel"]')!).click();
    await until(() => expect(transport.cancelInstall).toHaveBeenCalled());
  });

  it("M4 draws an instruction as plain text: no code box, Copy or terminal; only a real command has them", async () => {
    const { fixture, root, until } = build([], [], {
      state: {
        status: "off",
        address: null,
        missing: {
          code: "https",
          message: "Tailscale needs permission to enable HTTPS.",
          instruction: "Open the link to allow HTTPS, then start remote control again.",
          link: "https://login.tailscale.com/a/consent",
        },
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-instruction"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-instruction"]')!.textContent).toContain(
      "Open the link to allow HTTPS"
    );
    expect(root.querySelector('[data-testid="remote-command"]')).toBeNull();
    expect(root.querySelector('[data-testid="remote-copy-command"]')).toBeNull();
    expect(root.querySelector('[data-testid="remote-open-terminal"]')).toBeNull();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("pt", pt);
    translate.use("pt");
    fixture.detectChanges();
    await until(() =>
      expect(root.querySelector('[data-testid="remote-instruction"]')!.textContent).toContain(
        "Abra a ligação para permitir HTTPS"
      )
    );
    expect(root.querySelector('[data-testid="remote-instruction"]')!.textContent).not.toContain("Open the link");
    expect(root.textContent).not.toContain("Definições");
    expect(root.textContent).toContain("Configurações");
  });

  it("M1 offers Cancel only while the password dialog waits and says the install goes on after it", async () => {
    const missing = {
      code: "command",
      message: "Tailscale is not installed.",
      instruction: "Install Tailscale from https://tailscale.com/download",
      command: "if command -v curl >/dev/null 2>&1; then curl -fsSL https://tailscale.com/install.sh; else wget -qO- https://tailscale.com/install.sh; fi | sh",
      install: "tailscale",
    };
    const waiting = build([], [], {
      state: { status: "off", address: null, missing, install: { kind: "tailscale", state: "authorizing", progress: 0 } },
    });
    await waiting.until(() =>
      expect(waiting.root.querySelector('[data-testid="remote-install-cancel"]')).not.toBeNull()
    );

    const running = build([], [], {
      state: { status: "off", address: null, missing, install: { kind: "tailscale", state: "installing", progress: 0 } },
    });
    await running.until(() =>
      expect(running.root.querySelector('[data-testid="remote-install-status"]')).not.toBeNull()
    );
    expect(running.root.querySelector('[data-testid="remote-install-cancel"]')).toBeNull();
    expect(running.root.querySelector('[data-testid="remote-install-status"]')!.textContent).toContain(
      "installation is going on"
    );
  });

  it("M1 names a missing downloader and shows the curl command; fixes the failed-install text", async () => {
    const missing = {
      code: "command",
      message: "Tailscale is not installed.",
      instruction: "Install Tailscale from https://tailscale.com/download",
      install: "tailscale",
    };
    const { root, until } = build([], [], {
      state: {
        status: "off",
        address: null,
        missing,
        install: {
          kind: "tailscale",
          state: "failed",
          progress: 0,
          code: "no-curl",
          manualCommand: "sudo apt-get install -y curl",
        },
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-install-error"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-install-error"]')!.textContent).toContain("Install curl first.");
    expect(root.querySelector('[data-testid="remote-install-command"]')!.textContent).toContain(
      "sudo apt-get install -y curl"
    );
  });

  it("R5 the secret vault that did not answer has its own code and Try again text", async () => {
    const settings = {
      way: "cloudflare",
      tunnel: "named",
      hostname: "box.example.com",
      port: 3085,
      restore: true,
      terminal: false,
      access: "limited",
    };
    const { root, until } = build([], [], {
      state: {
        status: "missing",
        way: "cloudflare",
        tunnel: "named",
        address: null,
        missing: {
          code: "vault",
          message: "The Cloudflare tunnel token could not be read from the vault.",
          instruction: "Try again; the vault did not answer.",
        },
      },
      settings,
    });
    await until(() => expect(root.querySelector('[data-testid="remote-missing"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-missing"]')!.textContent).toContain(
      "The secret vault did not answer."
    );
    expect(root.querySelector('[data-testid="remote-instruction"]')!.textContent).toContain(
      "Try again; the vault did not answer."
    );
    expect(root.querySelector('[data-testid="remote-missing"]')!.textContent).not.toContain(
      "Save the tunnel token"
    );
  });

  it("R7 the Portuguese texts say configurações, never definições", () => {
    expect(JSON.stringify(pt)).not.toContain("definições");
  });

  it("R1 says when no sign-in link came", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { root, transport, until } = build([], [], {
      state: {
        status: "off",
        address: null,
        missing: { code: "login", message: "Tailscale needs sign-in.", command: "sudo tailscale up" },
      },
    });
    transport.signIn.mockResolvedValueOnce({});
    await until(() => expect(root.querySelector('[data-testid="remote-sign-in"]')).not.toBeNull());
    (root.querySelector<HTMLElement>('[data-testid="remote-sign-in"]')!.querySelector("button") ?? root.querySelector<HTMLElement>('[data-testid="remote-sign-in"]')!).click();
    await until(() => expect(root.querySelector('[data-testid="remote-error"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-error"]')!.textContent).toContain("No sign-in link came. Try again.");
    expect(open).not.toHaveBeenCalled();
  });

  it("R1 the permission step offers Give permission and no sign-in button", async () => {
    const { fixture, root, until } = build([], [], {
      state: {
        status: "missing",
        address: null,
        missing: {
          code: "permission",
          message: "Tailscale needs permission to serve from this user.",
          command: "sudo tailscale set --operator=$USER",
          install: "tailscale",
        },
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-install"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-install"]')!.textContent).toContain("Give permission");
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="remote-sign-in"]')).toBeNull();
  });

  it("M2 Sign in to Tailscale starts the login and opens the link the server printed", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { root, transport, until } = build([], [], {
      state: {
        status: "off",
        address: null,
        missing: { code: "login", message: "Tailscale needs sign-in.", command: "sudo tailscale up" },
      },
    });
    await until(() => expect(root.querySelector('[data-testid="remote-sign-in"]')).not.toBeNull());
    (root.querySelector<HTMLElement>('[data-testid="remote-sign-in"]')!.querySelector("button") ?? root.querySelector<HTMLElement>('[data-testid="remote-sign-in"]')!).click();
    await until(() => expect(transport.signIn).toHaveBeenCalled());
    await until(() => expect(open).toHaveBeenCalledWith("https://login.tailscale.com/a/opened", "_blank", "noopener,noreferrer"));
  });

  it("B2 hides the terminal with no workspace and drops the request when the navigation does not arrive", async () => {
    const command = "sudo tailscale up";
    const missing = {
      code: "command",
      message: "Tailscale is not installed.",
      instruction: "Install Tailscale from https://tailscale.com/download",
      command,
      install: "tailscale",
    };
    const none = build([], [], { state: { status: "off", address: null, missing }, workspaces: [] });
    await none.until(() => expect(none.root.querySelector('[data-testid="remote-missing"]')).not.toBeNull());
    await none.until(() => expect(none.workspaceApi.listWorkspaces).toHaveBeenCalled());
    none.fixture.detectChanges();
    expect(none.root.querySelector('[data-testid="remote-open-terminal"]')).toBeNull();
    expect(none.root.querySelector('[data-testid="remote-command"]')).not.toBeNull();

    const before = rightPanelRequest()?.token ?? 0;
    const failed = build([], [], { state: { status: "off", address: null, missing } });
    failed.router.navigate.mockResolvedValueOnce(false);
    await failed.until(() => expect(failed.root.querySelector('[data-testid="remote-open-terminal"]')).not.toBeNull());
    (failed.root.querySelector<HTMLElement>('[data-testid="remote-open-terminal"]')!.querySelector("button") ?? failed.root.querySelector<HTMLElement>('[data-testid="remote-open-terminal"]')!).click();
    await failed.until(() => expect(failed.router.navigate).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(rightPanelRequest()?.token ?? 0).toBe(before);
  });

  it("draws the empty state when no device has entered", async () => {
    const { root, until } = build();
    await until(() => expect(root.querySelector('[data-testid="remote-empty"]')).not.toBeNull());
    expect(root.querySelector('[data-testid="remote-empty"]')!.textContent).toContain("No device has entered yet.");
    expect(root.querySelector('[data-testid="remote-no-requests"]')).not.toBeNull();
  });
});
