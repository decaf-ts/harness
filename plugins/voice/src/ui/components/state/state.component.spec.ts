/**
 * @module harness-voice/ui/components/state/state.component.spec
 * @summary Reading, failure and a new try of the settings.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawCard } from "../../helpers/draw-card";
import { server } from "../../helpers/fakes";
import { DcfHarnessVoiceStateComponent } from "./state.component";

afterEach(() => vi.unstubAllGlobals());

describe("DcfHarnessVoiceStateComponent", () => {
  it("reads the settings by itself, says so, and then draws nothing", async () => {
    const api = server();
    let give: () => void = () => undefined;
    api.settings.mockImplementationOnce(() => new Promise((resolve) => (give = () => resolve(api.stored()))));
    const { host, id, text, until } = await drawCard(DcfHarnessVoiceStateComponent, { api, load: false });
    expect(id("voice-loading")!.getAttribute("role")).toBe("status");
    expect(text(id("voice-loading"))).toContain("Reading the settings…");
    give();
    await until(() => expect(text(host)).toBe(""));
    expect(id("voice-loading")).toBeNull();
    expect(id("voice-load-error")).toBeNull();
  });

  it("says why the reading failed and reads again", async () => {
    const api = server();
    api.settings.mockRejectedValueOnce(new Error("[VoiceClientError][503] boom"));
    const { id, text, button, until, store } = await drawCard(DcfHarnessVoiceStateComponent, { api, load: false });
    await until(() => expect(text(id("voice-load-error"))).toContain("The settings could not be read: boom"));
    expect(id("voice-load-error")!.getAttribute("role")).toBe("alert");
    button("voice-retry")!.click();
    await until(() => expect(id("voice-load-error")).toBeNull());
    await until(() => expect(store.values()).not.toBeNull());
    expect(api.settings).toHaveBeenCalledTimes(2);
  });
});
