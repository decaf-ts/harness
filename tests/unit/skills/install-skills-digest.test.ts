import "reflect-metadata";
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tempDir, removeDir } from "../core/tools/support";
import { describe, it, expect, vi } from "vitest";

const nodeRequire = createRequire(join(process.cwd(), "package.json"));
const modulePath = join(
  process.cwd(),
  "plugins/creator/tools/install-skills.cjs"
);
const materializePath = join(
  process.cwd(),
  "plugins/creator/scripts/materialize-decaf-skills.mjs"
);
const artifactPath = "plugins/creator/tools/decaf-ts-with-ai-2.11.0.tgz";
const packageRoot = resolve(process.cwd(), "plugins/creator");

interface InstallSkillsModule {
  PINNED_ARTIFACT_SHA256: string;
  sha256(file: string): string;
  verifyArtifactDigest(file: string, expected?: string): string;
  ARTIFACT: string;
  VENDOR_DIR: string;
  TARGET_DIR: string;
  PASSWORD_FILE: string;
}

function loadModule(): InstallSkillsModule {
  delete nodeRequire.cache[modulePath];
  return nodeRequire(modulePath) as InstallSkillsModule;
}

describe("install-skills: pinned artifact digest (F6)", () => {
  it("exports a 64-character lowercase hexadecimal pin", () => {
    const { PINNED_ARTIFACT_SHA256 } = loadModule();
    expect(PINNED_ARTIFACT_SHA256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns the pinned digest when the vendored artifact matches", () => {
    const { PINNED_ARTIFACT_SHA256, verifyArtifactDigest, sha256 } =
      loadModule();
    expect(existsSync(join(process.cwd(), artifactPath))).toBe(true);
    const verified = verifyArtifactDigest(artifactPath);
    expect(verified).toBe(PINNED_ARTIFACT_SHA256);
    expect(sha256(artifactPath)).toBe(PINNED_ARTIFACT_SHA256);
  });

  it("throws for a tampered artifact", async () => {
    const { verifyArtifactDigest } = loadModule();
    const directory = await tempDir("install-skills-tamper-");
    const tampered = join(directory, "decaf-ts-with-ai-2.11.0.tgz");
    try {
      writeFileSync(tampered, "tampered bytes", "utf8");
      expect(() => verifyArtifactDigest(tampered)).toThrow(
        /artifact integrity check failed/
      );
    } finally {
      await removeDir(directory);
    }
  });

  it("does not run the installer when merely required", () => {
    const exitSpy = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as never);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const loaded = loadModule();
      expect(exitSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
      expect(loaded.PINNED_ARTIFACT_SHA256).toMatch(/^[0-9a-f]{64}$/);
    } finally {
      exitSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});

describe("install-skills: package-local paths (I1)", () => {
  it("resolves vendor, target, password, and artifact under plugins/creator", () => {
    const mod = loadModule();

    expect(resolve(mod.VENDOR_DIR)).toBe(join(packageRoot, "tools", ".vendor"));
    expect(resolve(mod.TARGET_DIR)).toBe(join(packageRoot, "skills"));
    expect(resolve(mod.PASSWORD_FILE)).toBe(join(packageRoot, ".with-ai"));
    expect(resolve(mod.ARTIFACT)).toBe(
      join(packageRoot, "tools", "decaf-ts-with-ai-2.11.0.tgz")
    );
  });

  it("does not place any path under a creator-full directory", () => {
    const mod = loadModule();
    const pluginsRoot = join(process.cwd(), "plugins");

    for (const actual of [
      mod.VENDOR_DIR,
      mod.TARGET_DIR,
      mod.PASSWORD_FILE,
      mod.ARTIFACT,
    ]) {
      const resolved = resolve(actual);
      expect(resolved.startsWith(`${pluginsRoot}/creator/`)).toBe(true);
      expect(resolved.startsWith(`${pluginsRoot}/creator-full/`)).toBe(false);
    }
  });

  it("points at an artifact that exists on disk", () => {
    const mod = loadModule();

    expect(existsSync(mod.ARTIFACT)).toBe(true);
    expect(
      existsSync(
        join(packageRoot, "tools", "decaf-ts-with-ai-2.11.0.tgz")
      )
    ).toBe(true);
  });
});

describe("install-skills: vendored tarball wording (I3)", () => {
  it("describes an npm package tarball whose payload is .enc, not an encrypted archive", () => {
    const installSource = readFileSync(modulePath, "utf8");
    expect(installSource).toMatch(/npm package tarball/i);
    expect(installSource).toMatch(/\.enc/);
    expect(installSource).not.toMatch(/encrypted (?:npm )?(?:archive|tarball)/i);

    const materializeSource = readFileSync(materializePath, "utf8");
    expect(materializeSource).toMatch(/npm package/i);
    expect(materializeSource).toMatch(/build input/i);
    expect(materializeSource).toMatch(/\.enc/);
    expect(materializeSource).not.toMatch(
      /encrypted (?:npm )?(?:archive|tarball)/i
    );
  });
});
