/**
 * @module harness-voice/ui/components/acceleration/acceleration.component.spec
 * @summary The card of the graphics card, its switch, an install and a failure.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawCard } from "../../helpers/draw-card";
import { server } from "../../helpers/fakes";
import { DcfHarnessVoiceAccelerationComponent } from "./acceleration.component";

afterEach(() => vi.unstubAllGlobals());

async function draw(view: object = {}) {
  const api = server();
  api.card = { vendor: "nvidia", name: "RTX", computeCapability: 8 };
  api.gpuView = { ...api.gpuView, ...view };
  const card = await drawCard(DcfHarnessVoiceAccelerationComponent, { api });
  return {
    ...card,
    toggle: () => card.id<HTMLInputElement>("voice-gpu-switch")!.querySelector<HTMLInputElement>('input[role="switch"]')!,
    remove: () => card.button("voice-gpu-remove"),
  };
}

describe("DcfHarnessVoiceAccelerationComponent", () => {
  it("draws nothing and takes no space without a graphics card", async () => {
    const { host, id } = await drawCard(DcfHarnessVoiceAccelerationComponent);
    expect(id("voice-gpu")).toBeNull();
    expect(host.classList).toContain("hidden");
  });

  it("names the card with the size of the download", async () => {
    const { host, id, text, toggle } = await draw({ sizeBytes: 1_500_000_000 });
    expect(host.classList).not.toContain("hidden");
    expect(text(id("voice-gpu"))).toContain("RTX · 1.5 GB");
    expect(toggle().getAttribute("role")).toBe("switch");
  });

  it("is on only with an installed driver, and turning off keeps the pack", async () => {
    const { api, toggle, remove, confirm, until } = await draw({ enabled: true, variant: "cuda", state: "ready" });
    expect(toggle().checked).toBe(true);
    api.setGpu.mockImplementationOnce(async () => (api.gpuView = { variants: ["cuda", "vulkan"], enabled: false, variant: "", state: "ready", failures: [] }));
    toggle().click();
    await until(() => expect(toggle().checked).toBe(false));
    expect(api.setGpu.mock.calls).toEqual([[false]]);
    await until(() => expect(toggle().disabled).toBe(false));
    // The driver stays installed: Remove is offered and asks first.
    expect(remove()).not.toBeNull();
    api.removeGpu.mockImplementationOnce(async () => (api.gpuView = { variants: ["cuda", "vulkan"], enabled: false, variant: "", state: "absent", failures: [] }));
    confirm.mockResolvedValueOnce(false);
    remove()!.click();
    await until(() => expect(remove()).not.toBeNull());
    expect(api.removeGpu).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(true);
    remove()!.click();
    await until(() => expect(api.removeGpu).toHaveBeenCalled());
    await until(() => expect(remove()).toBeNull());
  });

  it("follows the install with the switch off and disabled, then tells the other cards", async () => {
    const { api, id, text, toggle, store, until } = await draw({ enabled: true, state: "downloading", progress: 0.4 });
    expect(toggle().checked).toBe(false);
    expect(toggle().disabled).toBe(true);
    expect(text(id("voice-gpu")!.querySelector('[role="status"]'))).toBe("Installing… 40%");
    const before = store.installs();
    api.gpuView = { enabled: true, variant: "vulkan", state: "ready", failures: [{ variant: "cuda", reason: "no libcudart" }] };
    await until(() => expect(toggle().checked).toBe(true));
    expect(store.installs()).toBe(before + 1);
    expect(text(id("voice-gpu"))).toContain("NVIDIA CUDA failed: no libcudart");
    expect(text(id("voice-gpu"))).toContain("In use: Vulkan");
  });

  it("says why the change was refused and can be tried again", async () => {
    const { api, alerts, toggle, until } = await draw();
    api.setGpu.mockRejectedValueOnce(new Error("[VoiceClientError][403] only this machine may install"));
    toggle().click();
    await until(() => expect(alerts()).toEqual(["only this machine may install"]));
    expect(toggle().disabled).toBe(false);
    toggle().click();
    await until(() => expect(alerts()).toEqual([]));
    expect(api.setGpu.mock.calls).toEqual([[true], [true]]);
  });
});
