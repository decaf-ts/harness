/**
 * @module harness-voice/ui/components/health/health.component.spec
 * @summary The rows of the chosen engine and their repairs.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VoiceHealthRow } from "../../../shared/health";
import { drawCard } from "../../helpers/draw-card";
import { server } from "../../helpers/fakes";
import { DcfHarnessVoiceHealthComponent } from "./health.component";

afterEach(() => vi.unstubAllGlobals());

const row = (id: string, more: Partial<VoiceHealthRow> = {}): VoiceHealthRow => ({ id, ok: true, level: "error", detail: "d", ...more });
const missing = (more: Partial<VoiceHealthRow> = {}): VoiceHealthRow => row("ffmpeg", { ok: false, ...more });

async function draw(rows: VoiceHealthRow[], settings: object = {}) {
  const api = server();
  api.rows = rows;
  api.set(settings);
  const card = await drawCard(DcfHarnessVoiceHealthComponent, { api });
  const shown = (): string[] => [...card.host.querySelectorAll("li")].map((item) => item.dataset["testid"]!.replace("voice-health-", ""));
  return { ...card, shown };
}

describe("DcfHarnessVoiceHealthComponent", () => {
  it("shows only what the chosen engine needs, and reads again when the engine changes", async () => {
    const { api, host, text, shown, store, until } = await draw(["ffmpeg", "for-os", "whisper-engine", "model"].map((id) => row(id)));
    expect(shown()).toEqual(["ffmpeg", "for-os"]);
    expect(text(host)).toContain("Everything the voice plugin needs is in place.");
    const reads = api.health.mock.calls.length;
    await store.save({ backend: "whisper" });
    await until(() => expect(shown()).toEqual(["whisper-engine", "model"]));
    await until(() => expect(api.health.mock.calls.length).toBeGreaterThan(reads));
    await store.save({ backend: "browser" });
    await until(() => expect(shown()).toEqual([]));
    expect(text(host)).toContain("Nothing has to be installed for this engine.");
    expect(text(host)).not.toContain("is in place");
  });

  it("keeps the row of the graphics card only while it is used or broken", async () => {
    const { api, shown, store, until } = await draw([row("gpu")], { backend: "whisper" });
    expect(shown()).toEqual([]);
    await store.save({ gpuEnabled: true });
    await until(() => expect(shown()).toEqual(["gpu"]));
    await store.save({ gpuEnabled: false });
    await until(() => expect(shown()).toEqual([]));
    api.rows = [row("gpu", { ok: false })];
    store.installs.update((count) => count + 1);
    await until(() => expect(shown()).toEqual(["gpu"]));
  });

  it("installs, shows the progress, cancels and keeps the keyboard in the row", async () => {
    const { api, id, text, button, until } = await draw([missing({ fix: { kind: "install" } })]);
    expect(text(id("voice-health-state"))).toBe("Missing");
    expect(button("voice-health-fix")!.getAttribute("aria-label")).toBe("Install: FFmpeg");
    api.fix.mockImplementationOnce(async () => {
      api.rows = [missing({ install: { id: "ffmpeg", state: "downloading", progress: 0.25 } })];
      return {};
    });
    button("voice-health-fix")!.focus();
    button("voice-health-fix")!.click();
    await until(() => expect(text(id("voice-health-ffmpeg"))).toContain("Installing… 25%"));
    expect(api.fix.mock.calls).toEqual([["ffmpeg"]]);
    await until(() => expect(document.activeElement).toBe(button("voice-health-cancel")));
    api.cancelFix.mockImplementationOnce(async () => {
      api.rows = [missing({ fix: { kind: "install" }, install: { id: "ffmpeg", state: "failed", code: "cancelled" } })];
      return {};
    });
    button("voice-health-cancel")!.click();
    await until(() => expect(text(id("voice-health-ffmpeg"))).toContain("Install cancelled."));
    expect(api.cancelFix.mock.calls).toEqual([["ffmpeg"]]);
    expect(button("voice-health-fix")).not.toBeNull();
  });

  it("copies the command of a repair by hand, which has no install button", async () => {
    const { id, text, button, until } = await draw([missing({ fix: { kind: "manual", command: "apt install ffmpeg" } })]);
    expect(button("voice-health-fix")).toBeNull();
    expect(text(id("voice-health-ffmpeg")!.querySelector("code"))).toBe("apt install ffmpeg");
    expect(text(button("voice-health-copy"))).toBe("Copy command");
    button("voice-health-copy")!.click();
    await until(() => expect(text(button("voice-health-copy"))).toBe("Copied"));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("apt install ffmpeg");
  });

  it("says why a repair was refused, and shows the command after one that could not run", async () => {
    const { api, alerts, id, text, button, until } = await draw([missing({ fix: { kind: "admin", command: "pkexec apt" } })]);
    expect(text(button("voice-health-fix"))).toBe("Run with administrator rights");
    api.fix.mockRejectedValueOnce(new Error("[VoiceClientError][403] only this machine may install"));
    button("voice-health-fix")!.click();
    await until(() => expect(alerts()).toEqual(["only this machine may install"]));
    api.fix.mockImplementationOnce(async () => {
      api.rows = [missing({ fix: { kind: "admin" }, install: { id: "ffmpeg", state: "failed", code: "declined", manualCommand: "sudo apt" } })];
      return {};
    });
    button("voice-health-fix")!.click();
    await until(() => expect(alerts()).toEqual(["The administrator password was not given."]));
    expect(text(id("voice-health-ffmpeg"))).toContain("run the command yourself:");
    expect(text(id("voice-health-ffmpeg")!.querySelector("code"))).toBe("sudo apt");
  });
});
