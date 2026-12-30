/**
 * @module harness/tests/unit/plugins/remote/settings.test
 * @summary Settings of remote control: the domain is one DNS name and a change of way,
 * tunnel or domain closes the stored open flag in the same save.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, ModelService } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RemoteSettings } from "../../../../plugins/remote/src/shared/models/RemoteSettings";
import { RemoteSettingsService } from "../../../../plugins/remote/src/backend/services/RemoteSettingsService";

const alias = `remote-settings-${randomUUID()}`;
let service: RemoteSettingsService;

beforeAll(() => {
  new RamAdapter({ user: "harness" }, alias);
  Adapter.setCurrent(alias);
});

beforeEach(async () => {
  const rows = ModelService.forModel(RemoteSettings);
  for (const row of (await rows.select().execute()) as RemoteSettings[]) {
    await rows.delete(row.id);
  }
  service = new RemoteSettingsService();
});

afterEach(() => {
  service = undefined as unknown as RemoteSettingsService;
});

describe("RemoteSettingsService", () => {
  it("C36 domain validation and the open flag closed by a changed way, tunnel or domain", async () => {
    const initial = await service.get();
    expect(initial).toMatchObject({ way: "tailscale", tunnel: "quick", hostname: "", open: false });
    for (const hostname of ["https://box.example.com", "box.example.com:443", "box.example.com/x", "Box.Example.com", "bad domain"]) {
      await expect(service.update({ hostname }), hostname).rejects.toMatchObject({ code: 400 });
    }
    await expect(service.update({ open: true })).rejects.toMatchObject({ code: 400 });

    await service.update({ way: "cloudflare", tunnel: "named", hostname: "box.example.com" });
    await service.setOpen(true);
    expect((await service.get()).open).toBe(true);
    // Saving the same way, tunnel and domain keeps it open.
    await service.update({ way: "cloudflare", tunnel: "named", hostname: "box.example.com", port: 3086 });
    expect((await service.get()).open).toBe(true);

    await service.update({ tunnel: "quick" });
    expect((await service.get()).open).toBe(false);
    await service.setOpen(true);
    await service.update({ hostname: "other.example.com" });
    expect((await service.get()).open).toBe(false);
    await service.setOpen(true);
    await service.update({ way: "tailscale" });
    expect((await service.get()).open).toBe(false);
  });

  it("A acceptOpen compares and writes together; a changed address cannot open", async () => {
    await service.update({ way: "cloudflare", tunnel: "named", hostname: "box.example.com" });
    const accepted = { way: "cloudflare" as const, tunnel: "named" as const, hostname: "box.example.com" };
    const saved = await service.acceptOpen(accepted);
    expect(saved).toMatchObject({
      open: true,
      acceptedWay: "cloudflare",
      acceptedTunnel: "named",
      acceptedHostname: "box.example.com",
    });
    expect(service.acceptedMatches(await service.get())).toBe(true);
    await service.update({ hostname: "other.example.com" });
    expect((await service.get()).open).toBe(false);
    expect(service.acceptedMatches(await service.get())).toBe(false);
    await service.update({ hostname: "box.example.com" });
    expect(await service.acceptOpen(accepted)).toBeDefined();
    await service.update({ hostname: "other.example.com" });
    expect(await service.acceptOpen(accepted)).toBeUndefined();
    expect((await service.get()).open).toBe(false);
  });

  it("the wrong-try count is stored, counts two at the same instant and survives a restart", async () => {
    expect(await service.pinWrongCount()).toBe(0);
    const counts = await Promise.all([service.addPinWrong(), service.addPinWrong()]);
    expect(counts.sort()).toEqual([1, 2]);
    expect(await service.pinWrongCount()).toBe(2);
    const restarted = new RemoteSettingsService();
    expect(await restarted.pinWrongCount()).toBe(2);
    await restarted.addPinWrong();
    expect(await restarted.pinWrongCount()).toBe(3);
    await restarted.resetPinWrongs();
    expect(await restarted.pinWrongCount()).toBe(0);
  });
});
