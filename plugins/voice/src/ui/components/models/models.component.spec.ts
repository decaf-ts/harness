/**
 * @module harness-voice/ui/components/models/models.component.spec
 * @summary Download, activation, replacement and removal of the models of the chosen engine.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawCard } from "../../helpers/draw-card";
import { model, server } from "../../helpers/fakes";
import { DcfHarnessVoiceModelsComponent } from "./models.component";

const PARAKEET = "parakeet-tdt-0.6b-v3";

afterEach(() => vi.unstubAllGlobals());

async function draw(items: ReturnType<typeof model>[], settings: object = { backend: "whisper" }) {
  const api = server();
  api.items = items;
  api.set(settings);
  const card = await drawCard(DcfHarnessVoiceModelsComponent, { api });
  return { ...card, shown: () => [...card.host.querySelectorAll("li")].map((item) => item.dataset["testid"]!.replace("voice-model-", "")) };
}

describe("DcfHarnessVoiceModelsComponent", () => {
  it("lists only the models of the chosen engine, with size, parameters and licence", async () => {
    const { id, text, shown, store, button, until } = await draw([model("small", "absent", { recommended: true }), model(PARAKEET, "ready")]);
    expect(shown()).toEqual(["small"]);
    expect(text(id("voice-model-small"))).toContain("488 MB · 244M parameters");
    expect(text(id("voice-model-small"))).toContain("MIT");
    expect(text(id("voice-model-small"))).toContain("Recommended");
    await store.save({ backend: "parakeet" });
    await until(() => expect(shown()).toEqual([PARAKEET]));
    // Active while its engine is chosen: there is nothing to press.
    expect(text(id(`voice-model-${PARAKEET}`))).toContain("Active");
    expect(button("voice-model-activate")).toBeNull();
  });

  it("downloads at once when no other Whisper model is on the disk, then activates it", async () => {
    const { api, id, text, button, until, settle } = await draw([model("small"), model(PARAKEET, "ready")]);
    api.installModel.mockImplementationOnce(async () => {
      api.items = [model("small", "downloading", { state: { id: "small", state: "downloading", progress: 0.4 } })];
      return {};
    });
    button("voice-model-download")!.click();
    await until(() => expect(text(id("voice-model-small"))).toContain("Installing… 40%"));
    expect(api.installModel.mock.calls).toEqual([["small"]]);
    api.cancelModel.mockImplementationOnce(async () => {
      api.items = [model("small", "ready")];
      return {};
    });
    button("voice-model-cancel")!.click();
    await until(() => expect(button("voice-model-activate")).not.toBeNull());
    expect(api.cancelModel.mock.calls).toEqual([["small"]]);
    button("voice-model-activate")!.click();
    await settle();
    expect(api.save.mock.calls).toEqual([[{ whisperModel: "small", backend: "whisper" }]]);
    expect(button("voice-model-activate")).toBeNull();
    expect(text(id("voice-model-small"))).toContain("Active");
  });

  it("puts the focus on Keep when the replacement question opens", async () => {
    const { fixture, host, button, until } = await draw([model("tiny", "ready"), model("small", "ready"), model("turbo")]);
    document.body.appendChild(host);
    try {
      button("voice-model-download", "voice-model-turbo")!.click();
      await until(() => expect(document.querySelector('[role="dialog"]')).not.toBeNull());
      const keep = document.querySelector<HTMLButtonElement>('[data-testid="voice-replace-keep"] button');
      await until(() => expect(document.activeElement).toBe(keep));
    } finally {
      fixture.destroy();
      host.remove();
    }
  });

  it("asks about the Whisper models already there, and sends the answer", async () => {
    const { api, fixture, button, text, until, settle } = await draw([model("tiny", "ready"), model("small", "ready"), model("turbo")]);
    const dialog = (): Element | null => document.querySelector('[role="dialog"]');
    /** The modal may be drawn outside the card. */
    const answer = (testid: string): HTMLButtonElement => document.querySelector<HTMLButtonElement>(`[data-testid="${testid}"] button`)!;
    for (const [testid, replace] of [["voice-replace-keep", undefined], ["voice-replace-remove", ["tiny", "small"]]] as const) {
      button("voice-model-download", "voice-model-turbo")!.click();
      await until(() => expect(text(dialog())).toContain("Whisper Tiny, Whisper Small"));
      expect(text(answer("voice-replace-remove"))).toBe("Download and remove (975 MB)");
      const calls = api.installModel.mock.calls.length;
      answer(testid).click();
      fixture.detectChanges();
      await settle();
      expect(api.installModel.mock.calls.slice(calls)).toEqual([["turbo", replace]]);
      expect(dialog()).toBeNull();
    }
  });

  it("removes a model only after a confirmation", async () => {
    const { api, button, confirm, settle, until } = await draw([model("small", "ready")]);
    confirm.mockResolvedValueOnce(false);
    button("voice-model-remove")!.click();
    await settle();
    expect(confirm).toHaveBeenCalledWith("Remove", expect.stringContaining("Whisper Small (488 MB)"));
    expect(api.removeModel).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(true);
    button("voice-model-remove")!.click();
    await until(() => expect(api.removeModel.mock.calls).toEqual([["small"]]));
  });

  it("says why a download failed or was refused", async () => {
    const { api, alerts, button, until } = await draw([
      model("small", "failed", { state: { id: "small", state: "failed", code: "network" } }),
    ]);
    expect(alerts()).toEqual(["Network failure. Check the connection and try again."]);
    api.items = [model("small")];
    api.installModel.mockRejectedValueOnce(new Error("[VoiceClientError][409] another install runs"));
    button("voice-model-download")!.click();
    await until(() => expect(alerts()).toEqual(["another install runs"]));
  });
});
