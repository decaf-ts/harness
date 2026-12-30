/**
 * @module harness-voice/ui/components/capture-test/capture-test.component.spec
 * @summary A sample recorded with each kind of engine, its text, and what stops it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawCard } from "../../helpers/draw-card";
import { fakeBrowser, server } from "../../helpers/fakes";
import { DcfHarnessVoiceCaptureTestComponent } from "./capture-test.component";

afterEach(() => vi.unstubAllGlobals());

async function draw(settings: object = { backend: "whisper" }, browser = fakeBrowser()) {
  const api = server();
  api.resolved = "";
  api.set(settings);
  const card = await drawCard(DcfHarnessVoiceCaptureTestComponent, { api, browser });
  const start = async (): Promise<void> => {
    card.button("voice-test-start")!.click();
    await card.until(() => expect(card.button("voice-test-stop")).not.toBeNull());
  };
  return { ...card, start };
}

describe("DcfHarnessVoiceCaptureTestComponent", () => {
  it("names the engine, records, and shows the text of the server", async () => {
    const { api, browser, id, text, button, start, until } = await draw();
    expect(text(id("voice-test-status"))).toBe("Engine: Local Whisper");
    await start();
    expect(text(id("voice-test-status"))).toBe("Recording · Local Whisper");
    expect(id("voice-test-level")).not.toBeNull();
    expect(id("voice-test-live")).toBeNull();
    button("voice-test-stop")!.click();
    await until(() => expect(id<HTMLTextAreaElement>("voice-test-result")!.value).toBe("olá mundo"));
    expect(api.transcribe).toHaveBeenCalledTimes(1);
    expect(browser.tracks.every((track) => track.stop.mock.calls.length > 0)).toBe(true);
    expect(button("voice-test-start")).not.toBeNull();
  });

  it("shows what the browser hears, and sends nothing to the server", async () => {
    const { api, browser, id, text, start, until } = await draw({ backend: "browser" });
    await start();
    expect(id("voice-test-level")).toBeNull();
    browser.speeches[0]!.say("good morning");
    await until(() => expect(text(id("voice-test-live"))).toBe("Hearing now: good morning"));
    expect(api.transcribe).not.toHaveBeenCalled();
  });

  it("ends without a text on Escape, and releases the microphone", async () => {
    const { api, browser, id, button, start, settle } = await draw();
    await start();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await settle();
    expect(button("voice-test-start")).not.toBeNull();
    expect(browser.tracks.every((track) => track.stop.mock.calls.length > 0)).toBe(true);
    expect(api.transcribe).not.toHaveBeenCalled();
    expect(id("voice-test-result")).toBeNull();
    expect(id("voice-test-error")).toBeNull();
  });

  it("drops the test when another engine is chosen", async () => {
    const { browser, button, id, start, store, until } = await draw();
    await start();
    await store.save({ backend: "browser" });
    await until(() => expect(button("voice-test-start")).not.toBeNull());
    expect(browser.tracks.every((track) => track.stop.mock.calls.length > 0)).toBe(true);
    expect(id("voice-test-result")).toBeNull();
  });

  it("does not record while a choice was refused", async () => {
    const { api, browser, id, text, button, store, until } = await draw();
    api.save.mockRejectedValueOnce(new Error("[VoiceClientError][400] keywords are too long"));
    await store.save({ keywords: "x" });
    button("voice-test-start")!.click();
    await until(() => expect(text(id("voice-test-error"))).toContain("a choice was refused: keywords are too long"));
    expect(browser.getUserMedia).not.toHaveBeenCalled();
  });

  it("says why the microphone or the engine failed", async () => {
    const browser = fakeBrowser();
    browser.getUserMedia.mockRejectedValueOnce(new DOMException("no", "NotAllowedError"));
    const { api, id, text, button, start, until } = await draw(undefined, browser);
    button("voice-test-start")!.click();
    await until(() => expect(text(id("voice-test-error"))).toContain("Access to the microphone was denied."));
    await start();
    expect(id("voice-test-error")).toBeNull();
    // A recording is sent twice before it fails.
    api.transcribe.mockRejectedValue(new Error("voice.engine.failed:whisper:out of memory"));
    button("voice-test-stop")!.click();
    await until(() => expect(text(id("voice-test-error"))).toContain("Whisper failed: out of memory."));
    expect(api.transcribe).toHaveBeenCalledTimes(2);
  });
});
