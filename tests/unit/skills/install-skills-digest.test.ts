import "reflect-metadata";
import { createRequire } from "node:module";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempDir, removeDir } from "../core/tools/support";

const nodeRequire = createRequire(join(process.cwd(), "package.json"));
const modulePath = join(
  process.cwd(),
  "plugins/creator-full/tools/install-skills.cjs"
);
const artifactPath = "plugins/creator-full/tools/decaf-ts-with-ai-2.11.0.tgz";

interface InstallSkillsModule {
  PINNED_ARTIFACT_SHA256: string;
  sha256(file: string): string;
  verifyArtifactDigest(file: string, expected?: string): string;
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
    const exitSpy = jest
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as never);
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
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
