import "reflect-metadata";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ExternalInstallerService } from "../../../../src/backend/core/externals";
import { parseLspci, parseNvidiaSmi } from "../../../../src/backend/core/gpu/detect";
import { GpuDriverService } from "../../../../src/backend/core/gpu/GpuDriverService";
import type { GpuChoice, GpuConsumer } from "../../../../src/backend/core/gpu/types";
import { describe, it, expect, beforeEach, beforeAll, afterAll } from "vitest";

const home = mkdtempSync(join(tmpdir(), "harness-gpu-"));
const installer = new ExternalInstallerService();
const gpu = new GpuDriverService();

/** A consumer with one file per driver; `broken` names why a driver does not load. */
function consumer(id: string, broken: Partial<Record<"cuda" | "vulkan", string>> = {}) {
  let choice: GpuChoice = { enabled: false, variant: "" };
  const plan = (variant: "cuda" | "vulkan") => ({
    id: `${id}.gpu.${variant}`,
    destination: `${id}/gpu/${variant}`,
    downloads: [
      {
        url: `https://example.invalid/${variant}.bin`,
        hash: { sha256: createHash("sha256").update("pack").digest("hex") },
        maxBytes: 100,
      },
    ],
    verify: async () => {
      const reason = broken[variant];
      if (reason) throw new Error(reason);
    },
  });
  const declared: GpuConsumer = {
    id,
    plans: { cuda: plan("cuda"), vulkan: plan("vulkan") },
    read: async () => ({ ...choice }),
    write: async (next) => void (choice = { ...next }),
  };
  return { declared, choice: () => choice };
}

async function until(check: () => unknown): Promise<void> {
  for (let tick = 0; tick < 500; tick += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("The condition never held");
}

describe("core graphics drivers", () => {
  const previousHome = process.env["HARNESS__HOME"];

  beforeAll(() => {
    process.env["HARNESS__HOME"] = home;
  });

  beforeEach(() => {
    installer.configure({ fetch: (async () => new Response("pack")) as unknown as typeof fetch });
    gpu.configure({ installer, pollMs: 5, run: async () => "NVIDIA, 8.9\n" });
  });

  afterAll(() => {
    if (previousHome === undefined) delete process.env["HARNESS__HOME"];
    else process.env["HARNESS__HOME"] = previousHome;
    rmSync(home, { recursive: true, force: true });
  });

  it("reads the weakest NVIDIA card and an AMD card", () => {
    expect(parseNvidiaSmi("A, 8.9\nB, 5.2\n")).toEqual({ vendor: "nvidia", name: "B", computeCapability: 5.2 });
    expect(
      parseLspci('00:02.0 "VGA compatible controller" "Advanced Micro Devices, Inc. [AMD/ATI]" "Navi" -r00')
    ).toEqual({ vendor: "amd", name: "Navi" });
  });

  it("falls back to the next driver, names the missing library and removes the packs", async () => {
    const one = consumer("one", { cuda: "libcuda.so.1: cannot open shared object file" });
    const acceleration = gpu.attach(one.declared);
    await acceleration.enable();
    await until(() => one.choice().variant === "vulkan");
    expect((await acceleration.view()).state).toBe("ready");
    expect(await acceleration.active()).toEqual({ variant: "vulkan", root: installer.path("one/gpu/vulkan") });
    expect(acceleration.missingLibrary()).toEqual({
      plan: "one.libs.cuda",
      command: "sudo apt-get install -y nvidia-cuda-toolkit",
    });

    // Turning it off disables only: the driver pack stays on the disk until it is removed.
    await acceleration.disable();
    expect(one.choice()).toEqual({ enabled: false, variant: "" });
    expect(existsSync(installer.path("one/gpu/vulkan"))).toBe(true);
    await acceleration.remove();
    expect(existsSync(installer.path("one/gpu/vulkan"))).toBe(false);
    acceleration.dispose();
  });

  it("keeps the consumers apart and frees their plans", async () => {
    const one = consumer("one");
    const two = consumer("two", { cuda: "no", vulkan: "no" });
    const first = gpu.attach(one.declared);
    const second = gpu.attach(two.declared);
    await first.enable();
    await second.enable();
    await until(() => one.choice().variant === "cuda" && !two.choice().enabled);
    await until(async () => (await second.view()).state === "failed");
    expect((await first.view()).failures).toEqual([]);
    first.dispose();
    second.dispose();
    gpu.attach(one.declared).dispose();
  });

  it("starts nothing when disposed while the card is detected", async () => {
    let answer!: (output: string) => void;
    gpu.configure({ installer, run: () => new Promise((resolve) => (answer = resolve)) });
    const one = consumer("one");
    const writes: GpuChoice[] = [];
    const acceleration = gpu.attach({ ...one.declared, write: async (next) => void writes.push(next) });
    const enabling = acceleration.enable();
    await until(() => answer);
    acceleration.dispose();
    answer("NVIDIA, 8.9\n");
    expect(await enabling).toBeUndefined();
    expect(writes).toEqual([]);
  });

  it("has nothing to turn on without a card or an installer", async () => {
    gpu.configure({ run: async () => "NVIDIA, 8.9\n" });
    expect(await gpu.attach(consumer("one").declared).enable()).toBeUndefined();
    gpu.configure({ installer, run: async () => Promise.reject(new Error("absent")) });
    const none = gpu.attach(consumer("one").declared);
    expect(await none.enable()).toBeUndefined();
    expect((await none.view()).card).toBeNull();
    none.dispose();
  });
});
