/**
 * @module harness-voice/ui/components/microphone/microphone.component.spec
 * @summary The microphone of the card: opened while it is looked at, released when it is not.
 */
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawCard } from "../../helpers/draw-card";
import { fakeBrowser, server } from "../../helpers/fakes";
import { DcfHarnessVoiceMicrophoneComponent } from "./microphone.component";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function draw(settings: object = {}, browser = fakeBrowser()) {
  const api = server();
  api.set(settings);
  const card = await drawCard(DcfHarnessVoiceMicrophoneComponent, { api, browser });
  const options = async (): Promise<string[]> => {
    card.host.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await card.until(() => expect(document.querySelectorAll('[role="option"]').length).toBeGreaterThan(0));
    return [...document.querySelectorAll('[role="option"]')].map(card.text);
  };
  return { ...card, options, lit: () => card.host.querySelectorAll('[data-active="true"]').length };
}

describe("DcfHarnessVoiceMicrophoneComponent", () => {
  it("opens the microphone without recording, and lights the bars with the voice", async () => {
    const { browser, lit, until } = await draw();
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
    expect(browser.recorders).toBe(0);
    browser.level = 0.05;
    await until(() => expect(lit()).toBe(2));
    browser.level = 1;
    await until(() => expect(lit()).toBe(8));
  });

  it("lists the microphones by name, and the saved one that is gone as unavailable", async () => {
    const { options } = await draw({ device: "Old mic" });
    expect(await options()).toEqual(["System default", "USB mic", "Webcam mic", "Old mic — unavailable"]);
  });

  it("releases the microphone while the tab is hidden, on another route and when the card goes", async () => {
    const { browser, fixture, settle, until } = await draw();
    const open = (): number => browser.tracks.filter((track) => !track.stop.mock.calls.length).length;
    await until(() => expect(open()).toBe(1));
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(open()).toBe(0);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    await until(() => expect(open()).toBe(1));
    const router = TestBed.inject(Router);
    await router.navigateByUrl("/elsewhere");
    await settle();
    expect(open()).toBe(0);
    await router.navigateByUrl("/");
    await until(() => expect(open()).toBe(1));
    fixture.destroy();
    // One that was still opening is released as soon as it opens.
    await vi.waitFor(() => expect(open()).toBe(0));
  });

  it("says why the microphone could not be opened", async () => {
    const browser = fakeBrowser();
    browser.getUserMedia.mockRejectedValue(new DOMException("no", "NotAllowedError"));
    const { id, text, until } = await draw({}, browser);
    await until(() => expect(text(id("voice-device-error"))).toContain("Access to the microphone was denied."));
    expect(id("voice-device-error")!.getAttribute("role")).toBe("alert");
  });

  it("saves a filter without opening the microphone again", async () => {
    const { api, browser, id, until } = await draw();
    id("voice-echoCancellation")!.querySelector<HTMLInputElement>("input")!.click();
    await until(() => expect(api.save.mock.calls).toEqual([[{ echoCancellation: true }]]));
    expect(browser.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("shows the volume, and the note only while the browser recognises", async () => {
    const { api, host, text, store, until } = await draw({ gain: 1.5 });
    expect(text(host)).toContain("Microphone volume · 150%");
    expect(text(host)).not.toContain("do not change the recognition of the browser");
    api.resolved = "browser";
    await store.save({ backend: "browser" });
    await until(() => expect(text(host)).toContain("do not change the recognition of the browser"));
  });
});
