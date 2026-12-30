import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  ModlensProviderOptions,
  ModlensProviderParsedOutput,
  ModlensVisionProvider,
  VisionResult,
} from "../../../../plugins/modlens/src/contracts";
import { ModlensProviderError } from "../../../../plugins/modlens/src/errors";
import { ApiKeyFailureError } from "../../../../plugins/modlens/src/providers/api-keys";
import {
  anthropicApiProvider,
  geminiApiProvider,
} from "../../../../plugins/modlens/src/providers/index";
import { ModlensVisionService } from "../../../../plugins/modlens/src/services/ModlensVisionService";
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll, vi, type Mock } from "vitest";

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("payload"),
]);

const ENV_KEYS = [
  "MODLENS__ENABLED",
  "MODLENS__DEFAULTS__PROVIDER",
  "MODLENS__DEFAULTS__MODEL",
  "MODLENS__PROVIDERS__ORDER",
  "MODLENS__PROVIDERS__GEMINI_API__API_KEY",
  "MODLENS__PROVIDERS__ANTHROPIC__API_KEY",
  "MODLENS__PROVIDERS__OPENAI__API_KEY",
  "MODLENS__PROVIDERS__OPENAI__BASE_URL",
  "MODLENS__PROVIDERS__OPENAI__MODEL",
  "MODLENS__PROVIDERS__ANTIGRAVITY__ENABLED",
  "MODLENS__PROVIDERS__ANTIGRAVITY__COMMAND",
  "MODLENS__PROVIDERS__CLAUDE_CLI__ENABLED",
  "MODLENS__PROVIDERS__CLAUDE_CLI__COMMAND",
] as const;

type Execute = (
  options: ModlensProviderOptions
) => Promise<ModlensProviderParsedOutput>;

function visionResult(overrides: Partial<VisionResult> = {}): VisionResult {
  return {
    summary: "A revenue chart.",
    ocr: { full_text: "Revenue", lines: [{ text: "Revenue" }] },
    layout: {
      regions: [{ type: "chart", reading_order: 1, text: "revenue bars" }],
    },
    semantics: { scene: "chart", entities: [] },
    visual: {},
    uncertainty: [],
    ...overrides,
  };
}

function okOutput(result: VisionResult = visionResult()): ModlensProviderParsedOutput {
  return {
    result,
    meta: { conversationId: null, durationSeconds: 0.25, usage: null },
  };
}

describe("modlens vision provider failover", () => {
  const saved = new Map<string, string | undefined>();
  const restores: Array<() => void> = [];
  let root = "";
  let imagePath = "";

  function service(): ModlensVisionService {
    return new ModlensVisionService();
  }

  function stubExecute(
    provider: ModlensVisionProvider,
    impl: Execute
  ): Mock<(options: ModlensProviderOptions) => Promise<ModlensProviderParsedOutput>> {
    const original = provider.execute;
    const mock = vi.fn(impl);
    (provider as { execute?: Execute }).execute = mock;
    restores.push(() => {
      (provider as { execute?: Execute }).execute = original;
    });
    return mock;
  }

  function removeExecute(provider: ModlensVisionProvider): void {
    const original = provider.execute;
    delete (provider as { execute?: Execute }).execute;
    restores.push(() => {
      (provider as { execute?: Execute }).execute = original;
    });
  }

  function attemptPairs(attempts: Array<Record<string, any>>): unknown[] {
    return attempts.map((attempt) => [
      attempt.provider,
      attempt.ok,
      attempt.keyIndex,
    ]);
  }

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "harness-modlens-failover-"));
    imagePath = join(root, "shot.png");
    await writeFile(imagePath, PNG);
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  beforeEach(() => {
    saved.clear();
    for (const key of ENV_KEYS) saved.set(key, process.env[key]);
    process.env.MODLENS__ENABLED = "true";
    process.env.MODLENS__DEFAULTS__PROVIDER = "";
    process.env.MODLENS__DEFAULTS__MODEL = "";
    process.env.MODLENS__PROVIDERS__ORDER =
      "gemini-api,anthropic,openai,antigravity-cli,claude-cli";
    process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY = "";
    process.env.MODLENS__PROVIDERS__ANTHROPIC__API_KEY = "";
    process.env.MODLENS__PROVIDERS__OPENAI__API_KEY = "";
    process.env.MODLENS__PROVIDERS__OPENAI__BASE_URL = "";
    process.env.MODLENS__PROVIDERS__OPENAI__MODEL = "";
    process.env.MODLENS__PROVIDERS__ANTIGRAVITY__ENABLED = "false";
    process.env.MODLENS__PROVIDERS__ANTIGRAVITY__COMMAND =
      "/nonexistent/modlens-antigravity";
    process.env.MODLENS__PROVIDERS__CLAUDE_CLI__ENABLED = "false";
    process.env.MODLENS__PROVIDERS__CLAUDE_CLI__COMMAND =
      "/nonexistent/modlens-claude";
  });

  afterEach(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    while (restores.length > 0) restores.pop()?.();
  });

  describe("provider failover", () => {
    it("fails over to the next provider and records a redacted failed attempt", async () => {
      const secret = "gemini-secret-key-abcdef";
      process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY = secret;
      process.env.MODLENS__PROVIDERS__ANTHROPIC__API_KEY =
        "anthropic-key-abcdef";
      const gemini = stubExecute(geminiApiProvider, async () => {
        throw new Error(`gemini upstream failure for ${secret} ${"x".repeat(400)}`);
      });
      const anthropic = stubExecute(anthropicApiProvider, async () => okOutput());

      const analysis = await service().analyze({ input: imagePath });

      expect(gemini).toHaveBeenCalledTimes(1);
      expect(anthropic).toHaveBeenCalledTimes(1);
      expect(analysis.provider).toBe("anthropic");
      expect(analysis.image).toBe(imagePath);
      expect(attemptPairs(analysis.meta.attempts)).toEqual([
        ["gemini-api", false, undefined],
        ["anthropic", true, undefined],
      ]);

      for (const attempt of analysis.meta.attempts) {
        expect(Number.isFinite(attempt.durationSeconds)).toBe(true);
        expect(attempt.durationSeconds).toBeGreaterThanOrEqual(0);
      }

      const failed = analysis.meta.attempts[0];
      expect(failed.error).toBeDefined();
      expect(failed.error).not.toContain(secret);
      expect(failed.error).toContain("[redacted]");
      expect((failed.error as string).length).toBeLessThanOrEqual(300);

      expect(analysis.meta.warnings).toHaveLength(1);
      expect(analysis.meta.warnings[0]).toMatch(
        /^Failed over to anthropic after: gemini-api: /
      );
      expect(analysis.meta.warnings[0]).not.toContain(secret);
      expect(analysis.meta.warnings[0]).toContain("[redacted]");
    });

    it("rotates comma-separated API keys inside one provider on a key-level failure", async () => {
      const keyOne = "gemini-key-one-111111";
      const keyTwo = "gemini-key-two-222222";
      process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY = `${keyOne},${keyTwo}`;
      process.env.MODLENS__PROVIDERS__ORDER = "gemini-api";
      const gemini = stubExecute(geminiApiProvider, async (options) => {
        if (options.settings?.apiKey === keyOne) {
          throw new ApiKeyFailureError("quota exhausted for this key");
        }
        return okOutput();
      });

      const analysis = await service().analyze({ input: imagePath });

      expect(gemini).toHaveBeenCalledTimes(2);
      expect(gemini.mock.calls[0][0].settings?.apiKey).toBe(keyOne);
      expect(gemini.mock.calls[1][0].settings?.apiKey).toBe(keyTwo);
      expect(analysis.provider).toBe("gemini-api");
      expect(attemptPairs(analysis.meta.attempts)).toEqual([
        ["gemini-api", false, 0],
        ["gemini-api", true, 1],
      ]);
      expect(analysis.meta.attempts[0].error).toContain("quota exhausted");

      expect(analysis.meta.warnings).toHaveLength(1);
      expect(analysis.meta.warnings[0]).toContain(
        "Failed over to gemini-api after"
      );
      expect(analysis.meta.warnings[0]).toContain("gemini-api (API key 1)");
      expect(analysis.meta.warnings[0]).not.toContain("API key 2");
      expect((analysis.meta.attempts[1].keyIndex as number) + 1).toBe(2);
    });

    it("does not rotate keys on a non-key failure and moves to the next provider", async () => {
      const keyOne = "gemini-key-one-111111";
      const keyTwo = "gemini-key-two-222222";
      process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY = `${keyOne},${keyTwo}`;
      process.env.MODLENS__PROVIDERS__ANTHROPIC__API_KEY =
        "anthropic-key-abcdef";
      process.env.MODLENS__PROVIDERS__ORDER = "gemini-api,anthropic";
      const gemini = stubExecute(geminiApiProvider, async () => {
        throw new ModlensProviderError("gateway returned 502");
      });
      const anthropic = stubExecute(anthropicApiProvider, async () => okOutput());

      const analysis = await service().analyze({ input: imagePath });

      expect(gemini).toHaveBeenCalledTimes(1);
      expect(gemini.mock.calls[0][0].settings?.apiKey).toBe(keyOne);
      expect(anthropic).toHaveBeenCalledTimes(1);
      expect(analysis.provider).toBe("anthropic");
      expect(attemptPairs(analysis.meta.attempts)).toEqual([
        ["gemini-api", false, 0],
        ["anthropic", true, undefined],
      ]);
      expect(analysis.meta.warnings[0]).toContain("gemini-api (API key 1)");
      expect(analysis.meta.warnings[0]).not.toContain("API key 2");
    });
  });

  describe("all providers failing", () => {
    it("rethrows a redacted provider error when the chain has one provider", async () => {
      const secret = "sk-single-gemini-key-abcdef123456";
      process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY = secret;
      process.env.MODLENS__PROVIDERS__ORDER = "gemini-api";
      stubExecute(geminiApiProvider, async () => {
        throw new Error(`auth failed for ${secret}`);
      });

      let error: unknown;
      try {
        await service().analyze({ input: imagePath });
      } catch (caught) {
        error = caught;
      }

      expect(error).toBeInstanceOf(ModlensProviderError);
      expect((error as Error).message).toContain("[redacted]");
      expect((error as Error).message).not.toContain(secret);
    });

    it("throws an aggregated ModlensProviderError naming every failed provider", async () => {
      process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY =
        "gemini-key-abcdef";
      process.env.MODLENS__PROVIDERS__ANTHROPIC__API_KEY =
        "anthropic-key-abcdef";
      process.env.MODLENS__PROVIDERS__ORDER = "gemini-api,anthropic";
      stubExecute(geminiApiProvider, async () => {
        throw new Error("gemini went down");
      });
      stubExecute(anthropicApiProvider, async () => {
        throw new Error("anthropic went down");
      });

      let error: unknown;
      try {
        await service().analyze({ input: imagePath });
      } catch (caught) {
        error = caught;
      }

      expect(error).toBeInstanceOf(ModlensProviderError);
      const message = (error as Error).message;
      expect(message).toContain("Every configured vision provider failed");
      expect(message).toContain("gemini-api: gemini went down");
      expect(message).toContain("anthropic: anthropic went down");
    });
  });

  describe("provider skipping", () => {
    it("skips a disabled provider without aborting the chain", async () => {
      process.env.MODLENS__PROVIDERS__ORDER =
        "antigravity-cli,gemini-api,anthropic,openai,claude-cli";
      process.env.MODLENS__PROVIDERS__ANTIGRAVITY__ENABLED = "false";
      process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY =
        "gemini-key-abcdef";
      const gemini = stubExecute(geminiApiProvider, async () => okOutput());

      const analysis = await service().analyze({ input: imagePath });

      expect(analysis.provider).toBe("gemini-api");
      expect(gemini).toHaveBeenCalledTimes(1);
      expect(analysis.meta.attempts).toHaveLength(1);
      expect(analysis.meta.attempts[0].provider).toBe("gemini-api");
      expect(
        analysis.meta.attempts.some((entry) => entry.provider === "antigravity-cli")
      ).toBe(false);

      const described = await service().describe();
      const antigravity = described.find(
        (entry) => entry.name === "antigravity-cli"
      );
      expect(antigravity?.enabled).toBe(false);
      expect(antigravity?.available).toBe(false);
      expect(antigravity?.reason).toBe("disabled by configuration");
    });

    it("skips an unavailable CLI provider without aborting the chain", async () => {
      process.env.MODLENS__PROVIDERS__ORDER =
        "claude-cli,gemini-api,anthropic,openai,antigravity-cli";
      process.env.MODLENS__PROVIDERS__CLAUDE_CLI__ENABLED = "true";
      process.env.MODLENS__PROVIDERS__CLAUDE_CLI__COMMAND =
        "/nonexistent/modlens-claude";
      process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY =
        "gemini-key-abcdef";
      const gemini = stubExecute(geminiApiProvider, async () => okOutput());

      const analysis = await service().analyze({ input: imagePath });

      expect(analysis.provider).toBe("gemini-api");
      expect(gemini).toHaveBeenCalledTimes(1);
      expect(analysis.meta.attempts).toHaveLength(1);
      expect(
        analysis.meta.attempts.some((entry) => entry.provider === "claude-cli")
      ).toBe(false);

      const described = await service().describe();
      const claude = described.find((entry) => entry.name === "claude-cli");
      expect(claude?.enabled).toBe(true);
      expect(claude?.available).toBe(false);
      expect(claude?.reason).toContain("not installed");
    });

    it("records a failed attempt and warning when a provider has no execution path", async () => {
      process.env.MODLENS__PROVIDERS__ORDER = "anthropic,gemini-api";
      process.env.MODLENS__PROVIDERS__ANTHROPIC__API_KEY =
        "anthropic-key-abcdef";
      process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY =
        "gemini-key-abcdef";
      removeExecute(anthropicApiProvider);
      stubExecute(geminiApiProvider, async () => okOutput());

      const analysis = await service().analyze({ input: imagePath });

      expect(analysis.provider).toBe("gemini-api");
      expect(attemptPairs(analysis.meta.attempts)).toEqual([
        ["anthropic", false, undefined],
        ["gemini-api", true, undefined],
      ]);
      expect(analysis.meta.attempts[0].error).toContain(
        "Provider anthropic has no execution path."
      );
      expect(analysis.meta.warnings[0]).toContain(
        "Failed over to gemini-api after: anthropic: "
      );
      expect(analysis.meta.warnings[0]).toContain(
        "Provider anthropic has no execution path."
      );
    });
  });

  describe("explicit request.provider", () => {
    it("runs only the requested provider on success", async () => {
      process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY =
        "gemini-key-abcdef";
      process.env.MODLENS__PROVIDERS__ANTHROPIC__API_KEY =
        "anthropic-key-abcdef";
      const gemini = stubExecute(geminiApiProvider, async () => okOutput());
      const anthropic = stubExecute(anthropicApiProvider, async () => okOutput());

      const analysis = await service().analyze({
        input: imagePath,
        provider: "gemini-api",
      });

      expect(analysis.provider).toBe("gemini-api");
      expect(gemini).toHaveBeenCalledTimes(1);
      expect(anthropic).not.toHaveBeenCalled();
      expect(analysis.meta.attempts).toHaveLength(1);
      expect(analysis.meta.warnings).toEqual([]);
    });

    it("does not fail over when the requested provider fails", async () => {
      process.env.MODLENS__PROVIDERS__GEMINI_API__API_KEY =
        "gemini-key-abcdef";
      process.env.MODLENS__PROVIDERS__ANTHROPIC__API_KEY =
        "anthropic-key-abcdef";
      stubExecute(geminiApiProvider, async () => {
        throw new Error("explicit gemini failure");
      });
      const anthropic = stubExecute(anthropicApiProvider, async () => okOutput());

      await expect(
        service().analyze({ input: imagePath, provider: "gemini-api" })
      ).rejects.toBeInstanceOf(ModlensProviderError);
      expect(anthropic).not.toHaveBeenCalled();
    });
  });
});
