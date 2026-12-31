import { afterEach, beforeAll, describe, expect } from "vitest";
import "reflect-metadata";
import { RamAdapter } from "@decaf-ts/core/ram";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { VoiceModel } from "../../src/shared/catalog.js";
import {
  findOpenWhisprModel,
  importOpenWhisprModel,
  OPENWHISPR_GPU,
  openWhisprCacheFolder,
} from "../../src/backend/import/openwhispr.js";
import { voiceStack } from "./support.js";

const content = Buffer.from("model-bytes");
const sha256 = createHash("sha256").update(content).digest("hex");
const model: VoiceModel = {
  id: "turbo",
  engine: "whisper",
  folder: "models/whisper/turbo",
  url: "https://example.invalid/",
  files: [{ name: "ggml-large-v3-turbo.bin", bytes: content.length, sha256 }],
  bytes: content.length,
  params: 809_000_000,
  license: "MIT",
};

describe("voice import from OpenWhispr", () => {
  beforeAll(async () => {
    await new RamAdapter({}, "voice-import");
  });

  let cache = "";
  const clean: string[] = [];
  const makeCache = (): string => {
    const root = mkdtempSync(join(tmpdir(), "voice-openwhispr-"));
    cache = join(root, "openwhispr");
    mkdirSync(join(cache, "whisper-models"), { recursive: true });
    clean.push(root);
    return cache;
  };

  afterEach(() => {
    for (const path of clean.splice(0)) rmSync(path, { recursive: true, force: true });
  });

  it("finds a file by name and size only when it is there", async () => {
    makeCache();
    expect(await findOpenWhisprModel(model, cache)).toBeNull();
    writeFileSync(join(cache, "whisper-models", model.files[0]!.name), content);
    const found = await findOpenWhisprModel(model, cache);
    expect(found?.get(model.files[0]!.name)).toBe(join(cache, "whisper-models", model.files[0]!.name));
    expect(await findOpenWhisprModel({ ...model, engine: "parakeet" }, cache)).toBeNull();
  });

  it("links a verified file and never removes the OpenWhispr original", async () => {
    makeCache();
    const source = join(cache, "whisper-models", model.files[0]!.name);
    writeFileSync(source, content);
    const destination = join(cache, "our", "turbo");
    await importOpenWhisprModel(model, destination, cache);
    expect(lstatSync(join(destination, model.files[0]!.name)).isSymbolicLink()).toBe(true);
    expect(JSON.parse(readFileSync(join(destination, "INSTALLED.json"), "utf8"))).toEqual({
      id: "voice.model.turbo",
    });
    rmSync(destination, { recursive: true, force: true });
    expect(existsSync(source)).toBe(true);
  });

  it("refuses a file whose SHA-256 is not the one of the catalogue", async () => {
    makeCache();
    writeFileSync(join(cache, "whisper-models", model.files[0]!.name), content);
    await expect(
      importOpenWhisprModel({ ...model, files: [{ ...model.files[0]!, sha256: "0".repeat(64) }] }, join(cache, "our"), cache)
    ).rejects.toMatchObject({ code: 422 });
  });

  it("the models service refuses an import with no matching file and keeps the selection", async () => {
    makeCache();
    const stack = await voiceStack({ models: { openWhisprCache: cache } });
    try {
      stack.installer.ready("voice.engine.whisper", "voice.model.base");
      await stack.settings.update({ backend: "whisper", whisperModel: "base" });
      const items = await stack.models.list();
      expect(items.find((item) => item.id === "turbo")?.importable).toBeUndefined();
      await expect(stack.models.import("turbo")).rejects.toMatchObject({ code: 422 });
      expect((await stack.settings.get()).whisperModel).toBe("base");
      expect(OPENWHISPR_GPU.compatible).toBe(false);
      expect(openWhisprCacheFolder({ XDG_CACHE_HOME: "/c", HOME: "/h" })).toBe("/c/openwhispr");
    } finally {
      await stack.close();
    }
  });
});
