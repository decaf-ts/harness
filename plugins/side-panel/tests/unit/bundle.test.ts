import "reflect-metadata";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { RamAdapter } from "@decaf-ts/core/ram";
import { getPluginContributions } from "@decaf-ts/ui-decorators/plugin";
import manifest from "../../package.json";
import {
  DEFAULT_SIDE_PANEL_SETTINGS,
  SidePanelSettings,
  SidePanelSettingsController,
  SidePanelSettingsService,
  sidePanelBundle,
} from "../../src/index";

describe("side panel bundle", () => {
  it("registers the model and the routes, each with its disposer", () => {
    const registered: unknown[] = [];
    const given: unknown[] = [];
    const kept: unknown[] = [];
    const register = (value: unknown) => {
      registered.push(value);
      const dispose = () => undefined;
      given.push(dispose);
      return dispose;
    };
    sidePanelBundle.register!({
      registerModel: register,
      registerController: register,
      effect: (dispose: unknown) => kept.push(dispose),
    } as never);
    expect(registered).toEqual([SidePanelSettings, SidePanelSettingsController]);
    expect(given).toHaveLength(2);
    expect(given.filter((dispose) => !kept.includes(dispose))).toEqual([]);
  });

  it("repeats the settings panel in the manifest", () => {
    const [{ id, title, description, order }] = getPluginContributions(
      SidePanelSettings,
      "panel"
    ) as never as Record<string, unknown>[];
    expect(manifest.decaf.plugin.settings).toEqual({ id, title, description, order });
  });
});

describe("side panel settings", () => {
  const settings = new SidePanelSettingsService();

  beforeAll(() => new RamAdapter({}, "side-panel-settings"));

  it("start with what the panel does today", async () => {
    const { repo } = settings as unknown as { repo(): { create: (...args: unknown[]) => Promise<unknown> } };
    const create = vi.spyOn(repo.call(settings), "create");
    const answers = await Promise.all([settings.get(), settings.get(), settings.update({}), settings.get()]);
    for (const answer of answers) expect({ ...answer }).toEqual(DEFAULT_SIDE_PANEL_SETTINGS);
    expect(create).toHaveBeenCalledTimes(1);
    create.mockRestore();
  });

  it("saves a value and keeps it", async () => {
    expect({ ...(await settings.update({ closedTabs: 3, openInNewConversation: true })) }).toMatchObject({
      closedTabs: 3,
      openInNewConversation: true,
      closeWithLastTab: true,
    });
    expect({ ...(await settings.get()) }).toEqual({
      id: "side-panel",
      closedTabs: 3,
      openInNewConversation: true,
      closeWithLastTab: true,
    });
    await settings.update({ closedTabs: 8, openInNewConversation: false });
  });

  it.each([
    [{ closedTabs: -1 }],
    [{ closedTabs: 51 }],
    [{ closedTabs: 1.5 }],
    [{ closedTabs: "3" }],
    [{ closedTabs: null }],
    [{ openInNewConversation: "yes" }],
    [{ closeWithLastTab: "yes" }],
    [{ unknown: 1 }],
    [{ id: "other" }],
    [null],
    [[]],
  ])("refuse %j", async (patch) => {
    const before = { ...(await settings.get()) };
    await expect(settings.update(patch)).rejects.toMatchObject({ code: 400 });
    expect({ ...(await settings.get()) }).toEqual(before);
  });
});
