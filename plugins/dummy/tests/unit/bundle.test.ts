import { beforeAll, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { RamAdapter } from "@decaf-ts/core/ram";
import { getPluginContributions } from "@decaf-ts/ui-decorators/plugin";
import manifest from "../../package.json";
import {
  DUMMY_PING_REPLY,
  DummyController,
  DummyNote,
  DummyNotesController,
  DummySettings,
  DummySettingsController,
  DummySettingsService,
  dummyBundle,
} from "../../src/index";

describe("dummy bundle", () => {
  it("registers the models, the routes and the command, each with its disposer", () => {
    const registered: unknown[] = [];
    const given: unknown[] = [];
    const kept: unknown[] = [];
    const register = (value: unknown) => {
      registered.push(value);
      const dispose = () => undefined;
      given.push(dispose);
      return dispose;
    };
    dummyBundle.register!({
      registerModel: register,
      registerController: register,
      registerContribution: register,
      registerCommand: register,
      effect: (dispose: unknown) => kept.push(dispose),
    } as never);
    expect(registered).toEqual([
      DummySettings,
      DummyNote,
      DummyController,
      DummySettingsController,
      DummyNotesController,
      expect.objectContaining({ kind: "command", id: "dummy.echo" }),
      expect.objectContaining({ id: "dummy.echo" }),
    ]);
    expect(given.filter((dispose) => !kept.includes(dispose))).toEqual([]);
    const { run } = registered.at(-1) as { run: (call: { args: string }) => unknown };
    expect(run({ args: "hi" })).toEqual({ echo: "hi", plugin: "dummy" });
  });

  it("keeps the settings model and its routes registered while the plugin is off", () => {
    const registered: Array<{ value: unknown; options?: unknown }> = [];
    const kept: unknown[] = [];
    const register = (value: unknown, options?: unknown) => {
      registered.push({ value, options });
      const dispose = () => undefined;
      kept.push(dispose);
      return dispose;
    };
    dummyBundle.registerAlways!({
      registerModel: register,
      registerController: register,
      effect: (dispose: unknown) => kept.push(dispose),
    } as never);
    expect(registered).toEqual([
      { value: DummySettings, options: { always: true } },
      { value: DummySettingsController, options: { always: true } },
    ]);
  });

  it("repeats the settings panel in the manifest", () => {
    const [{ id, title, description, order }] = getPluginContributions(DummySettings, "panel") as never as Record<string, unknown>[];
    expect(manifest.decaf.plugin.settings).toEqual({ id, title, description, order });
  });
});

describe("dummy settings", () => {
  const settings = new DummySettingsService();

  /** What `GET /dummy/ping` answers. */
  async function ping(): Promise<unknown[]> {
    const answer: unknown[] = [];
    const response = {
      setHeader: (...header: string[]) => answer.push(header),
      status: (code: number) => (answer.push(code), response),
      send: (body: string) => answer.push(body),
    };
    await new DummyController({} as never).ping(response as never);
    return answer;
  }

  beforeAll(() => new RamAdapter({}, "dummy-settings"));

  it("are created once by the first reads, however many arrive together", async () => {
    const answers = await Promise.all([settings.get(), settings.get(), settings.update({}), settings.get()]);
    for (const answer of answers) expect(answer).toMatchObject({ reply: DUMMY_PING_REPLY });
  });

  it("start with the defaults, are kept and change the answer of the ping", async () => {
    const plain = ["content-type", "text/plain; charset=utf-8"];
    expect({ ...(await settings.get()) }).toEqual({ id: "dummy", reply: DUMMY_PING_REPLY, repeat: 1, letters: "asTyped", lines: false });
    expect(await ping()).toEqual([plain, 200, DUMMY_PING_REPLY]);
    await settings.update({ repeat: 2 });
    await settings.update({ reply: "hi" });
    expect({ ...(await settings.get()) }).toMatchObject({ reply: "hi", repeat: 2 });
    expect(await ping()).toEqual([plain, 200, "hi hi"]);
    await settings.update({ letters: "upper", lines: true });
    expect(await ping()).toEqual([plain, 200, "HI\nHI"]);
  });

  it("fill the fields an older row does not have, and save them", async () => {
    const { repo } = settings as unknown as { repo(): { read(id: string): Promise<unknown> } };
    const read = vi.spyOn(repo.call(settings), "read").mockResolvedValue({ id: "dummy", reply: "old", repeat: 2 });
    expect(await settings.get()).toMatchObject({ reply: "old", letters: "asTyped", lines: false });
    await settings.update({ repeat: 1 });
    read.mockRestore();
    expect({ ...(await settings.get()) }).toEqual({ id: "dummy", reply: "old", repeat: 1, letters: "asTyped", lines: false });
  });

  it("keep both of two saves sent at once, as two cards of the page do", async () => {
    await Promise.all([settings.update({ reply: "both" }), settings.update({ repeat: 3 })]);
    expect(await settings.get()).toMatchObject({ reply: "both", repeat: 3 });
    await expect(settings.update({ repeat: 0 })).rejects.toMatchObject({ code: 400 });
    await expect(settings.update({ repeat: 1 })).resolves.toMatchObject({ repeat: 1 });
  });

  it.each([[{ repeat: "3" }], [{ repeat: 0 }], [{ repeat: 11 }], [{ repeat: 1.5 }], [{ reply: " " }], [{ letters: "small" }], [{ lines: "yes" }], [{ id: "x" }], [null], [[]]])(
    "refuse %j",
    async (patch) => {
      const before = { ...(await settings.get()) };
      await expect(settings.update(patch)).rejects.toMatchObject({ code: 400 });
      expect({ ...(await settings.get()) }).toEqual(before);
    }
  );
});
