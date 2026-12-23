import "reflect-metadata";
import { RamAdapter } from "@decaf-ts/core/ram";
import { getPluginContributions } from "@decaf-ts/ui-decorators/plugin";
import manifest from "../../package.json";
import {
  DUMMY_PING_REPLY,
  DummyController,
  DummySettings,
  DummySettingsController,
  DummySettingsService,
  dummyBundle,
} from "../../src/index";

describe("dummy bundle", () => {
  it("registers the model, the routes and the command, each with its disposer", () => {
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
      DummyController,
      DummySettingsController,
      expect.objectContaining({ kind: "command", id: "dummy.echo" }),
      expect.objectContaining({ id: "dummy.echo" }),
    ]);
    expect(given.filter((dispose) => !kept.includes(dispose))).toEqual([]);
    const { run } = registered[4] as { run: (call: { args: string }) => unknown };
    expect(run({ args: "hi" })).toEqual({ echo: "hi", plugin: "dummy" });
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

  it("start with the defaults, are kept and change the answer of the ping", async () => {
    const plain = ["content-type", "text/plain; charset=utf-8"];
    expect({ ...(await settings.get()) }).toEqual({ id: "dummy", reply: DUMMY_PING_REPLY, repeat: 1 });
    expect(await ping()).toEqual([plain, 200, DUMMY_PING_REPLY]);
    await settings.update({ repeat: 2 });
    await settings.update({ reply: "hi" });
    expect({ ...(await settings.get()) }).toEqual({ id: "dummy", reply: "hi", repeat: 2 });
    expect(await ping()).toEqual([plain, 200, "hi hi"]);
  });

  it.each([[{ repeat: "3" }], [{ repeat: 0 }], [{ repeat: 11 }], [{ repeat: 1.5 }], [{ reply: " " }], [{ id: "x" }], [null], [[]]])(
    "refuse %j",
    async (patch) => {
      const before = { ...(await settings.get()) };
      await expect(settings.update(patch)).rejects.toMatchObject({ code: 400 });
      expect({ ...(await settings.get()) }).toEqual(before);
    }
  );
});
