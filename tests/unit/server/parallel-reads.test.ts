import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { RunnerService } from "../../../src/backend/server/services/RunnerService";
import { RemoteService } from "../../../plugins/remote/src/backend/services/RemoteService";
import { CliProfiles } from "../../../plugins/providers/src/cli/backend/services/CliProfiles";

/** Promise with an external resolver. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((onResolve) => {
    resolve = onResolve;
  });
  return { promise, resolve };
}

describe("parallel reads", () => {
  it("remote state, runner snapshot and cli profiles", async () => {
    // Remote state: after the settings, every read starts before any answer.
    const views = deferred<unknown[]>();
    const pinEnabled = deferred<boolean>();
    const tokenSaved = deferred<boolean>();
    const download = deferred<null>();
    const pinTurnedOff = deferred<boolean>();
    const install = deferred<null>();
    const sweepFor = vi.fn(async () => undefined);
    const devices = {
      views: vi.fn(() => views.promise),
      waitingViews: vi.fn(() => []),
      waitingCount: vi.fn(() => 0),
      waitingFull: vi.fn(() => false),
    };
    const codes = {
      pinEnabled: vi.fn(() => pinEnabled.promise),
      pinTurnedOff: vi.fn(() => pinTurnedOff.promise),
      qrExpiresAt: vi.fn(() => null),
    };
    const remote = Object.create(RemoteService.prototype) as Record<string, unknown>;
    Object.assign(remote, {
      status: "off",
      address: null,
      missing: null,
      reason: null,
      port: null,
      currentSettings: vi.fn(async () => ({ way: "tailscale", tunnel: "quick", access: "full", terminal: true })),
      devices: vi.fn(() => devices),
      codes: vi.fn(() => codes),
      tunnelTokenSaved: vi.fn(() => tokenSaved.promise),
      downloadView: vi.fn(() => download.promise),
      installViewNow: vi.fn(() => install.promise),
      sweepFor,
    });
    const state = (remote["state"] as (...args: unknown[]) => Promise<Record<string, unknown>>).call(remote);
    await vi.waitFor(() => expect(devices.views).toHaveBeenCalledTimes(1));
    expect(codes.pinEnabled).toHaveBeenCalledTimes(1);
    expect(remote["tunnelTokenSaved"]).toHaveBeenCalledTimes(1);
    expect(remote["downloadView"]).toHaveBeenCalledTimes(1);
    expect(codes.pinTurnedOff).toHaveBeenCalledTimes(1);
    expect(remote["installViewNow"]).toHaveBeenCalledTimes(1);
    expect(sweepFor).not.toHaveBeenCalled();
    views.resolve([]);
    pinEnabled.resolve(true);
    tokenSaved.resolve(true);
    download.resolve(null);
    pinTurnedOff.resolve(false);
    install.resolve(null);
    await expect(state).resolves.toMatchObject({
      way: "tailscale",
      tunnel: "quick",
      pin: true,
      pinTurnedOff: false,
      tokenSaved: true,
      download: null,
      install: null,
      devices: [],
      access: "full",
      terminal: true,
    });
    expect(sweepFor).toHaveBeenCalledTimes(1);

    // Runner snapshot: statuses, settings and the credential inventory start together.
    const statuses = deferred<unknown[]>();
    const settings = deferred<{ values: Record<string, unknown> }>();
    const inventory = deferred<unknown[]>();
    const runner = new RunnerService({
      contributions: {
        catalog: () => ({ catalogRevision: 7, byKind: { agentRunner: [] } }),
      } as never,
      plugins: { status: vi.fn(() => statuses.promise) } as never,
      settings: { get: vi.fn(() => settings.promise) } as never,
      credentials: { list: vi.fn(() => inventory.promise) } as never,
      env: {},
    });
    const snapshot = (
      runner as unknown as { snapshot: (options: unknown, context?: unknown) => Promise<Record<string, unknown>> }
    ).snapshot({}, undefined);
    await vi.waitFor(() =>
      expect((runner as unknown as { deps: { credentials: { list: ReturnType<typeof vi.fn> } } }).deps.credentials.list).toHaveBeenCalledTimes(1)
    );
    expect((runner as unknown as { deps: { plugins: { status: ReturnType<typeof vi.fn> } } }).deps.plugins.status).toHaveBeenCalledTimes(1);
    expect((runner as unknown as { deps: { settings: { get: ReturnType<typeof vi.fn> } } }).deps.settings.get).toHaveBeenCalledTimes(1);
    statuses.resolve([{ id: "runners", enabled: true }]);
    settings.resolve({ values: {} });
    inventory.resolve([{ key: "openai" }]);
    await expect(snapshot).resolves.toMatchObject({
      statuses: [{ id: "runners", enabled: true }],
      settingsValues: {},
      catalogRevision: 7,
    });

    // CLI profiles: the selected profile and the rows start together, then the logins are asked.
    const selected = deferred<{ profile: string }>();
    const rows = deferred<{ profile: string; name: string }[]>();
    const login = deferred<Record<string, unknown>>();
    const host = {
      known: vi.fn(),
      row: vi.fn(() => selected.promise),
      status: vi.fn(() => login.promise),
    };
    const profiles = Object.create(CliProfiles.prototype) as Record<string, unknown>;
    Object.assign(profiles, {
      host,
      rows: vi.fn(() => rows.promise),
    });
    const listing = (profiles["list"] as (cli: string) => Promise<Record<string, unknown>[]>).call(profiles, "claude");
    await vi.waitFor(() => expect(host.row).toHaveBeenCalledTimes(1));
    expect(profiles["rows"]).toHaveBeenCalledTimes(1);
    expect(host.status).not.toHaveBeenCalled();
    selected.resolve({ profile: "terminal" });
    rows.resolve([{ profile: "terminal", name: "Terminal" }]);
    await vi.waitFor(() => expect(host.status).toHaveBeenCalledTimes(1));
    login.resolve({ signedIn: true, account: "a@example.com", plan: "pro" });
    await expect(listing).resolves.toEqual([
      {
        id: "terminal",
        name: "Terminal",
        signedIn: true,
        isDefault: true,
        account: "a@example.com",
        plan: "pro",
      },
    ]);
  });
});
