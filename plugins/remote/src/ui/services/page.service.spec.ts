/**
 * @module harness-remote/ui/services/page.service.spec
 * @summary The remote control page service: the question before a closing change and the saves that follow.
 */
import { Component, DestroyRef, inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { TranslateService, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../i18n/en.json";
import type { RemoteState } from "../../shared/contracts";
import type { RemoteSettings } from "../../shared/models/RemoteSettings";
import { REMOTE_CONFIRM } from "./confirm";
import { DcfHarnessRemotePageService } from "./page.service";
import { REMOTE_TRANSPORT } from "../transport/remote.transport";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

@Component({ standalone: true, template: "" })
class HostComponent {
  readonly service = inject(DcfHarnessRemotePageService);
  constructor() {
    this.service.attach(inject(DestroyRef));
  }
}

const settings = {
  id: "remote",
  way: "tailscale",
  tunnel: "named",
  hostname: "a.example",
  port: 3085,
  restore: true,
  open: false,
  terminal: false,
  access: "limited",
  pinOff: false,
  pinWrongs: 0,
  acceptedWay: "tailscale",
  acceptedTunnel: "named",
  acceptedHostname: "a.example",
} as unknown as RemoteSettings;

const state = {
  status: "on",
  way: "tailscale",
  tunnel: "named",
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
  devices: [],
  requests: [],
} as unknown as RemoteState;

describe("DcfHarnessRemotePageService", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const mountService = async (transport: Record<string, unknown>): Promise<DcfHarnessRemotePageService> => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideTranslateService(),
        { provide: REMOTE_TRANSPORT, useValue: transport },
        { provide: REMOTE_CONFIRM, useValue: vi.fn().mockResolvedValue(true) },
      ],
    });
    TestBed.inject(TranslateService).setTranslation("en", en);
    TestBed.inject(TranslateService).use("en");
    const fixture = TestBed.createComponent(HostComponent);
    const service = fixture.componentInstance.service;
    await vi.waitFor(() => expect(service.settings()).toBeDefined());
    await vi.waitFor(() => expect(service.state()?.status).toBe("on"));
    return service;
  };

  it("R1 says when no sign-in link came", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const service = await mountService({
      state: vi.fn().mockResolvedValue(state),
      settings: vi.fn().mockResolvedValue(settings),
      signIn: vi.fn().mockResolvedValue({}),
    });
    await service.signIn();
    expect(open).not.toHaveBeenCalled();
    expect(service.error()).toBe("No sign-in link came. Try again.");
  });

  it("R1 a refused sign-in opens nothing and sets no error", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const service = await mountService({
      state: vi.fn().mockResolvedValue(state),
      settings: vi.fn().mockResolvedValue(settings),
      signIn: vi.fn().mockResolvedValue({ refused: true }),
    });
    await service.signIn();
    expect(open).not.toHaveBeenCalled();
    expect(service.error()).toBeUndefined();
  });

  it("clears the question when it is answered so a second change asks and saves again in order", async () => {
    const firstSave = deferred<RemoteSettings>();
    const patches: Array<Partial<RemoteSettings>> = [];
    const transport = {
      state: vi.fn().mockResolvedValue(state),
      settings: vi.fn().mockResolvedValue(settings),
      saveSettings: vi.fn((patch: Partial<RemoteSettings>) => {
        patches.push(patch);
        return patches.length === 1 ? firstSave.promise : Promise.resolve({ ...settings, ...patch });
      }),
    };
    const firstQuestion = deferred<boolean>();
    const secondQuestion = deferred<boolean>();
    const confirm = vi
      .fn()
      .mockImplementationOnce(() => firstQuestion.promise)
      .mockImplementationOnce(() => secondQuestion.promise);
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideTranslateService(),
        { provide: REMOTE_TRANSPORT, useValue: transport },
        { provide: REMOTE_CONFIRM, useValue: confirm },
      ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    const service = fixture.componentInstance.service;
    await vi.waitFor(() => expect(service.settings()).toBeDefined());
    await vi.waitFor(() => expect(service.state()?.status).toBe("on"));

    const first = service.save("hostname", "b.example");
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    firstQuestion.resolve(true);
    await vi.waitFor(() => expect(transport.saveSettings).toHaveBeenCalledTimes(1));

    const second = service.save("hostname", "c.example");
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(2));
    secondQuestion.resolve(true);
    await Promise.resolve();
    expect(transport.saveSettings).toHaveBeenCalledTimes(1);

    firstSave.resolve({ ...settings, hostname: "b.example" } as unknown as RemoteSettings);
    await Promise.all([first, second]);
    expect(patches).toEqual([{ hostname: "b.example" }, { hostname: "c.example" }]);
    expect(service.settings()?.hostname).toBe("c.example");
  });
});
