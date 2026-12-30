import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HarnessPlugin, type HarnessPluginApi, type HarnessPluginSettings } from "./plugin";

@model()
class NotesSettings extends Model {
  @prop() folder!: string;
  @prop() limit!: number;
  constructor(data?: ModelArg<NotesSettings>) {
    super(data);
  }
}

class NotesPlugin extends HarnessPlugin {
  readonly id = "notes";
  override readonly settings = NotesSettings;
}

class CountedPlugin extends NotesPlugin {
  override saveSettings(api: HarnessPluginApi, values: HarnessPluginSettings) {
    return super.saveSettings(api, { ...values, limit: Number(values["limit"]) });
  }
}

const api = { baseUrl: "http://x", token: "t" };

describe("HarnessPlugin", () => {
  afterEach(() => vi.unstubAllGlobals());

  function answer(body: string, status = 200) {
    const send = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(body, { status }));
    vi.stubGlobal("fetch", send);
    return send;
  }

  it("needs only its id", () => {
    class Bare extends HarnessPlugin {
      readonly id = "bare";
    }
    expect(new Bare().warm()).toEqual([]);
    expect(new Bare()).toMatchObject({ id: "bare", panels: [], providers: [], texts: {} });
    expect(new Bare().connection).toEqual({ own: false });
    expect(new Bare().settings).toBeUndefined();
    expect(new Bare().layout).toBeUndefined();
  });

  it("keeps the connection its constructor gives", () => {
    class Heavy extends HarnessPlugin {
      readonly id = "heavy";
      constructor() {
        super({ connection: { type: "websocket", own: true } });
      }
    }
    expect(new Heavy().connection).toEqual({ type: "websocket", own: true });
  });

  it("keeps the loader of its layout for when the section opens", async () => {
    const load = vi.fn(async () => NotesSettings);
    class Laid extends HarnessPlugin {
      readonly id = "laid";
      override readonly layout = load;
    }
    const plugin = new Laid();
    expect(load).not.toHaveBeenCalled();
    expect(await plugin.layout!()).toBe(NotesSettings);
  });

  it("reads its settings from its own route", async () => {
    const send = answer('{"folder":"a"}');
    expect(await new NotesPlugin().loadSettings(api)).toEqual({ folder: "a" });
    expect(send).toHaveBeenCalledExactlyOnceWith(
      "http://x/notes/settings",
      expect.objectContaining({ method: "GET", headers: { accept: "application/json", Authorization: "Bearer t" } })
    );
  });

  it("saves the fields of its model and nothing else, and gives the answer of the server", async () => {
    const send = answer('{"folder":"b","limit":0}');
    const saved = await new NotesPlugin().saveSettings(api, { folder: "b", limit: 0, other: 1 });
    expect(saved).toEqual({ folder: "b", limit: 0 });
    expect(send.mock.calls[0]).toMatchObject(["http://x/notes/settings", { method: "PUT" }]);
    expect(JSON.parse(send.mock.calls[0][1].body as string)).toEqual({ folder: "b", limit: 0 });
  });

  it("lets a plugin override one of them", async () => {
    const send = answer("{}");
    await new CountedPlugin().saveSettings(api, { limit: "12" });
    expect(JSON.parse(send.mock.calls[0][1].body as string)).toEqual({ limit: 12 });
  });

  it("says why the server refused, with its status", async () => {
    answer('{"message":"folder refused"}', 400);
    await expect(new NotesPlugin().saveSettings(api, {})).rejects.toMatchObject({ code: 400, message: expect.stringContaining("folder refused") });
    // The plugin routes give the reason as `error`; a plugin that is off has no route.
    answer('{"error":"no route"}', 404);
    await expect(new NotesPlugin().loadSettings(api)).rejects.toMatchObject({ code: 404, message: expect.stringContaining("no route") });
    answer("<html>", 200);
    await expect(new NotesPlugin().loadSettings(api)).rejects.toMatchObject({ code: 500 });
  });
});
