/**
 * @module harness-remote/ui/components/line.spec
 * @summary The remote line of the session info box: each state, the public notice, 401/403, a device turn-off, updates and the switch after an attempt.
 */
import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import type { RemoteState } from "../../../shared/contracts";
import { DcfHarnessRemoteInfoService } from "../../services/info.service";
import { REMOTE_CONFIRM } from "../../services/confirm";
import { REMOTE_TRANSPORT, type RemoteTransport } from "../../transport/remote.transport";
import { DcfHarnessRemoteInfoLineComponent } from "./line.component";

const BASE: RemoteState = {
  status: "off",
  way: "tailscale",
  tunnel: "quick",
  address: null,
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
  access: "full",
  device: false,
  devices: [],
  requests: [],
};

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function setup(initial: Partial<RemoteState> | { error: unknown }) {
  let answer: RemoteState | { error: unknown } = "error" in initial ? initial : { ...BASE, ...initial };
  let changed: (() => void) | undefined;
  const state = vi.fn(async () => {
    if ("error" in answer) throw answer.error;
    return answer;
  });
  const start = vi.fn(async () => {
    const way = "error" in answer ? "tailscale" : answer.way;
    const next: RemoteState = {
      ...BASE,
      status: "on",
      way,
      tunnel: way === "cloudflare" ? "named" : "quick",
      address: way === "cloudflare" ? "https://box.example.com" : "https://box.tail1234.ts.net",
      device: false,
    };
    answer = next;
    return next;
  });
  const stop = vi.fn(async () => {
    const next: RemoteState = { ...BASE, status: "off" };
    answer = next;
    return next;
  });
  const transport = { state, start, stop } as unknown as RemoteTransport;
  const confirm = vi.fn<(title: string, message: string) => Promise<boolean>>().mockResolvedValue(true);
  const updates = {
    observe: vi.fn((_name: string, _id: string, callback: () => void) => {
      changed = callback;
      return () => undefined;
    }),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessRemoteInfoLineComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      { provide: REMOTE_TRANSPORT, useValue: transport },
      { provide: REMOTE_CONFIRM, useValue: confirm },
      { provide: HARNESS_UPDATES, useValue: updates },
      DcfHarnessRemoteInfoService,
    ],
  });
  TestBed.inject(TranslateService).setTranslation("en", en);
  TestBed.inject(TranslateService).use("en");
  const fixture = TestBed.createComponent(DcfHarnessRemoteInfoLineComponent);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const service = TestBed.inject(DcfHarnessRemoteInfoService);
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  const control = (): HTMLInputElement =>
    root.querySelector<HTMLInputElement>('[data-testid="remote-info-switch"] input')!;
  /** A click of a person on the drawn switch. */
  const toggle = (): void => {
    control().click();
    fixture.detectChanges();
  };
  const text = (): string => root.textContent?.replace(/\s+/g, " ").trim() ?? "";
  return {
    fixture,
    root,
    service,
    transport,
    state,
    start,
    stop,
    confirm,
    updates,
    until,
    toggle,
    control,
    text,
    set(next: Partial<RemoteState> | { error: unknown }) {
      answer = "error" in next ? next : { ...BASE, ...next };
    },
    change() {
      changed?.();
    },
    remount() {
      fixture.destroy();
      const again = TestBed.createComponent(DcfHarnessRemoteInfoLineComponent);
      again.detectChanges();
      return again;
    },
  };
}

describe("DcfHarnessRemoteInfoLineComponent", () => {
  it("draws nothing before the first answer", () => {
    const transport = { state: vi.fn(() => new Promise<RemoteState>(() => undefined)) } as unknown as RemoteTransport;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessRemoteInfoLineComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: REMOTE_TRANSPORT, useValue: transport },
        { provide: REMOTE_CONFIRM, useValue: vi.fn() },
        { provide: HARNESS_UPDATES, useValue: { observe: vi.fn(() => () => undefined) } },
        DcfHarnessRemoteInfoService,
      ],
    });
    const fixture = TestBed.createComponent(DcfHarnessRemoteInfoLineComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="remote-info-line"]')).toBeNull();
  });

  it("draws every state in words and links on address, missing and failed", async () => {
    const expected: Array<[Partial<RemoteState>, string]> = [
      [{ status: "off" }, "Off"],
      [{ status: "missing" }, "Something is missing"],
      [{ status: "starting" }, "Starting…"],
      [{ status: "consent" }, "Waiting for HTTPS consent"],
      [{ status: "on", address: "https://box.tail1234.ts.net" }, "On at https://box.tail1234.ts.net"],
      [{ status: "failed" }, "Failed"],
    ];
    for (const [state, label] of expected) {
      const view = setup(state);
      await view.until(() => expect(view.text()).toContain(label));
      expect(view.root.querySelector('[data-testid="remote-info-switch"]')).not.toBeNull();
      expect(view.control().getAttribute("aria-label")).toBe("Turn remote control on or off");
      const link = view.root.querySelector<HTMLAnchorElement>('a[data-testid="remote-info-state"]');
      if (state.status === "on" || state.status === "missing" || state.status === "failed") {
        expect(link).not.toBeNull();
        expect(link!.getAttribute("href")).toBe("/settings/remote");
      } else {
        expect(link).toBeNull();
      }
      view.fixture.destroy();
    }
  });

  it("turns on by Tailscale with no question", async () => {
    const view = setup({ status: "off", way: "tailscale" });
    await view.until(() => expect(view.root.querySelector('[data-testid="remote-info-line"]')).not.toBeNull());
    view.toggle();
    await view.until(() => expect(view.start).toHaveBeenCalledWith(undefined, undefined));
    expect(view.confirm).not.toHaveBeenCalled();
    await view.until(() => expect(view.text()).toContain("On at https://box.tail1234.ts.net"));
  });

  it("asks the public notice for Cloudflare: a no starts nothing, a yes after the line was destroyed still starts", async () => {
    const view = setup({ status: "off", way: "cloudflare", tunnel: "named" });
    await view.until(() => expect(view.root.querySelector('[data-testid="remote-info-line"]')).not.toBeNull());
    let decide: ((value: boolean) => void) | undefined;
    view.confirm.mockImplementationOnce(() => new Promise<boolean>((resolve) => (decide = resolve)));
    view.toggle();
    await vi.waitFor(() => expect(view.confirm).toHaveBeenCalled());
    expect(view.confirm.mock.calls[0][0]).toBe("Open a public address?");
    expect(view.confirm.mock.calls[0][1]).toContain("public");
    expect(view.confirm.mock.calls[0][1]).toContain("Cloudflare");
    decide!(false);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(view.start).not.toHaveBeenCalled();

    view.confirm.mockImplementationOnce(() => new Promise<boolean>((resolve) => (decide = resolve)));
    view.toggle();
    await vi.waitFor(() => expect(view.confirm).toHaveBeenCalledTimes(2));
    const first = view.fixture;
    first.destroy();
    decide!(true);
    await vi.waitFor(() => expect(view.start).toHaveBeenCalledWith(true, undefined));
    const again = TestBed.createComponent(DcfHarnessRemoteInfoLineComponent);
    again.detectChanges();
    await vi.waitFor(() => {
      again.detectChanges();
      expect((again.nativeElement as HTMLElement).textContent).toContain("On at https://box.example.com");
    });
    again.destroy();
  });

  it("says the confirmation PIN is on after 401 and leads to the settings with no second dialog", async () => {
    const view = setup({ status: "off", way: "tailscale" });
    view.start.mockRejectedValueOnce({ status: 401, message: "PIN required" });
    await view.until(() => expect(view.root.querySelector('[data-testid="remote-info-line"]')).not.toBeNull());
    view.toggle();
    await view.until(() => expect(view.text()).toContain("Confirmation PIN is on: open the settings"));
    const link = view.root.querySelector<HTMLAnchorElement>('[data-testid="remote-info-state"]')!;
    expect(link.getAttribute("href")).toBe("/settings/remote");
    expect(view.root.querySelector('[data-testid="remote-info-switch"]')).toBeNull();
    expect(view.confirm).not.toHaveBeenCalled();
  });

  it("draws nothing after a 403", async () => {
    const view = setup({ error: { status: 403, message: "not allowed" } });
    await view.service.reload();
    view.fixture.detectChanges();
    expect(view.root.querySelector('[data-testid="remote-info-line"]')).toBeNull();
    expect(view.text()).toBe("");
  });

  it("asks first when a device turns it off, and turns it off with no question on the computer", async () => {
    const device = setup({ status: "on", address: "https://box.tail1234.ts.net", device: true });
    await device.until(() => expect(device.text()).toContain("On at"));
    device.confirm.mockResolvedValueOnce(false);
    device.toggle();
    await vi.waitFor(() => expect(device.confirm).toHaveBeenCalled());
    expect(device.confirm.mock.calls[0][0]).toBe("Turn remote control off?");
    expect(device.confirm.mock.calls[0][1]).toContain("loses its connection at once");
    expect(device.stop).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(device.service.busy()).toBe(false));
    device.toggle();
    await device.until(() => expect(device.stop).toHaveBeenCalled());
    await device.until(() => expect(device.text()).toContain("Off"));
    device.fixture.destroy();

    const computer = setup({ status: "on", address: "https://box.tail1234.ts.net", device: false });
    await computer.until(() => expect(computer.text()).toContain("On at"));
    computer.toggle();
    await computer.until(() => expect(computer.stop).toHaveBeenCalled());
    expect(computer.confirm).not.toHaveBeenCalled();
  });

  it("puts the switch back to the state after an attempt that changed nothing", async () => {
    const view = setup({ status: "off", way: "cloudflare", tunnel: "named" });
    await view.until(() => expect(view.control()).not.toBeNull());
    let decide!: (value: boolean) => void;
    view.confirm.mockImplementationOnce(() => new Promise<boolean>((resolve) => (decide = resolve)));
    view.toggle();
    decide(false);
    await view.until(() => expect(view.service.busy()).toBe(false));
    await view.until(() => expect(view.control().checked).toBe(false));
    expect(view.start).not.toHaveBeenCalled();

    let answer!: (state: RemoteState) => void;
    view.start.mockImplementationOnce(() => new Promise<RemoteState>((resolve) => (answer = resolve)));
    view.toggle();
    await vi.waitFor(() => expect(view.start).toHaveBeenCalled());
    answer({ ...BASE, status: "missing" });
    await view.until(() => expect(view.text()).toContain("Something is missing"));
    await view.until(() => expect(view.control().checked).toBe(false));

    const device = setup({ status: "on", address: "https://box.tail1234.ts.net", device: true });
    await device.until(() => expect(device.control().checked).toBe(true));
    let keep!: (value: boolean) => void;
    device.confirm.mockImplementationOnce(() => new Promise<boolean>((resolve) => (keep = resolve)));
    device.toggle();
    keep(false);
    await device.until(() => expect(device.service.busy()).toBe(false));
    await device.until(() => expect(device.control().checked).toBe(true));
  });

  it("drops the PIN line once a later read succeeds", async () => {
    const view = setup({ status: "off", way: "tailscale" });
    view.start.mockRejectedValueOnce({ status: 401, message: "PIN required" });
    await view.until(() => expect(view.control()).not.toBeNull());
    view.toggle();
    await view.until(() => expect(view.text()).toContain("Confirmation PIN is on"));
    view.set({ status: "on", address: "https://box.tail1234.ts.net" });
    view.change();
    await view.until(() => expect(view.text()).toContain("On at https://box.tail1234.ts.net"));
    expect(view.control().checked).toBe(true);
  });

  it("follows a change that arrives by itself", async () => {
    const view = setup({ status: "off" });
    await view.until(() => expect(view.text()).toContain("Off"));
    view.set({ status: "on", address: "https://box.tail1234.ts.net" });
    view.change();
    await view.until(() => expect(view.text()).toContain("On at https://box.tail1234.ts.net"));
  });
});
