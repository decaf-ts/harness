import { afterAll, afterEach, beforeAll, describe, expect } from "vitest";
import "reflect-metadata";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RamAdapter } from "@decaf-ts/core/ram";
import { piece, until, voiceStack } from "./support.js";

const programs = mkdtempSync(join(tmpdir(), "voice-load-check-"));

/** A "node" of the load check that fails for the packs named, with what the loader says. */
function loader(name: string, failures: Record<string, string>): string {
  const file = join(programs, name);
  const cases = Object.entries(failures)
    .map(([variant, reason]) => `*-${variant}/index.node) echo "${reason}" >&2; exit 1 ;;`)
    .join("\n");
  writeFileSync(file, `#!/bin/sh\ncase "$3" in\n${cases}\nesac\nexit 0\n`);
  chmodSync(file, 0o755);
  return file;
}

const card = async () => "NVIDIA, 8.9\n";

describe("voice graphics card", () => {
  let stack: Awaited<ReturnType<typeof voiceStack>>;

  beforeAll(async () => {
    await new RamAdapter({}, "voice-gpu");
  });

  afterAll(() => rmSync(programs, { recursive: true, force: true }));

  afterEach(async () => {
    await stack.close();
  });

  const settled = async () => {
    await until(async () => (await stack.gpu.view()).state !== "downloading");
    await until(async () => {
      const row = await stack.settings.get();
      return !row.gpuEnabled || row.gpuVariant !== "";
    });
    return stack.settings.get();
  };

  it("C13 the card decides the driver", async () => {
    const lspci = (maker: string) => `00:02.0 "VGA compatible controller" "${maker}" "Device X" -r00`;
    const cases: [Record<string, string>, string[]][] = [
      [{ "nvidia-smi": "A, 8.9\n" }, ["cuda", "vulkan"]],
      [{ "nvidia-smi": "A, 5.2\n" }, ["vulkan"]],
      [{ lspci: lspci("Advanced Micro Devices, Inc. [AMD/ATI]") }, ["vulkan"]],
      [{ lspci: lspci("Intel Corporation") }, ["vulkan"]],
      [{}, []],
    ];
    for (const [outputs, variants] of cases) {
      stack = await voiceStack({
        gpu: {
          run: async (program) => {
            const output = outputs[program];
            if (output === undefined) throw new Error("absent");
            return output;
          },
        },
      });
      expect((await stack.gpu.view()).variants).toEqual(variants);
      await stack.close();
    }
    stack = await voiceStack();
    await expect(stack.gpu.enable()).rejects.toMatchObject({ code: 409 });
  });

  it("C14 loads the pack before it is ready", async () => {
    stack = await voiceStack({ gpu: { run: card, node: loader("ok", {}) } });
    await stack.gpu.enable();
    expect((await settled()).gpuVariant).toBe("cuda");
    expect((await stack.gpu.view()).state).toBe("ready");
    await stack.close();

    stack = await voiceStack({ gpu: { run: card, node: loader("bad", { cuda: "no", vulkan: "no" }) } });
    await stack.gpu.enable();
    await settled();
    expect(await stack.gpu.active()).toBeUndefined();
  });

  it("C15 tries the next driver and ends in the processor", async () => {
    stack = await voiceStack({ gpu: { run: card, node: loader("cuda", { cuda: "cuda is broken" }) } });
    await stack.gpu.enable();
    expect((await settled()).gpuVariant).toBe("vulkan");
    expect((await stack.gpu.view()).failures).toEqual([{ variant: "cuda", reason: "cuda is broken\n" }]);
    await stack.close();

    stack = await voiceStack({ gpu: { run: card, node: loader("both", { cuda: "one", vulkan: "two" }) } });
    await stack.gpu.enable();
    expect((await settled()).gpuEnabled).toBe(false);
    expect((await stack.gpu.view()).failures.map((failure) => failure.reason.trim())).toEqual(["one", "two"]);
  });

  it("runs until the driver is saved, so a screen does not stop asking before", async () => {
    stack = await voiceStack({ gpu: { run: card, node: loader("late", {}), pollMs: 100 } });
    await stack.gpu.enable();
    const early: unknown[] = [];
    await until(async () => {
      const view = await stack.gpu.view();
      if (view.state === "ready" && !view.variant) early.push(view);
      return view.state === "ready" && view.variant === "cuda";
    });
    expect(early).toEqual([]);
  });

  it("C16 names the packages of a missing library", async () => {
    const libraries = [
      ["libvulkan.so.1", "libvulkan1"],
      ["libnccl.so.2", "libnccl2"],
      ["libcublas.so.12", "nvidia-cuda-toolkit"],
    ];
    for (const [library, name] of libraries) {
      const reason = `${library}: cannot open shared object file`;
      stack = await voiceStack({ gpu: { run: card, node: loader(name!, { cuda: reason, vulkan: reason }) } });
      await stack.gpu.enable();
      await settled();
      const fix = async () => (await stack.health.list()).items.find((row) => row.id === "gpu")?.fix;
      await until(fix);
      expect(await fix()).toEqual({ kind: "admin", command: `sudo apt-get install -y ${name}` });
      await stack.close();
    }
    stack = await voiceStack();
  });

  it("C18 turns the acceleration off", async () => {
    stack = await voiceStack({ gpu: { run: card, node: loader("off", {}) } });
    stack.installer.ready("voice.engine.whisper", "voice.model.base");
    await stack.settings.update({ backend: "whisper", whisperModel: "base" });
    await stack.gpu.enable();
    await settled();
    const signal = new AbortController().signal;
    expect((await stack.transcription.transcribe(piece(), signal)).device).toBe("cuda");
    const folder = stack.installer.path("voice/gpu/cuda");
    expect(existsSync(folder)).toBe(true);
    await stack.gpu.disable();
    expect(existsSync(folder)).toBe(true);
    expect((await stack.transcription.transcribe(piece(), signal)).device).toBe("cpu");
    // Turning it on again uses the installed pack: nothing is downloaded again.
    const started = stack.installer.started.filter((id) => id === "voice.gpu.cuda").length;
    await stack.gpu.enable();
    await settled();
    expect(stack.installer.started.filter((id) => id === "voice.gpu.cuda").length).toBe(started);
    expect((await stack.transcription.transcribe(piece(), signal)).device).toBe("cuda");
    await stack.gpu.remove();
    expect(existsSync(folder)).toBe(false);
    expect((await stack.transcription.transcribe(piece(), signal)).device).toBe("cpu");
  });
});
