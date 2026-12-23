/**
 * @module harness-genui/ui/plugin.spec
 * @description What the genui form sends.
 */
import "reflect-metadata";
import { GenuiPlugin } from "./plugin";

describe("genui settings section", () => {
  it("sends a cleared fence section as the default, and neither the id nor the switch", async () => {
    const send = vi.fn(async (_url: string, init?: RequestInit) => new Response(init?.body as string));
    vi.stubGlobal("fetch", send);
    await new GenuiPlugin().saveSettings({ baseUrl: "http://x" }, { id: "genui", enabled: true, fenceSection: null });
    expect(JSON.parse(send.mock.calls[0][1]!.body as string)).toEqual({ fenceSection: "full" });
    vi.unstubAllGlobals();
  });
});
