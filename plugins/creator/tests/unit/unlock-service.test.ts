/**
 * @module harness-creator/tests/unit/unlock-service.test
 * @summary Verifies the `CreatorUnlockService` state machine for SAA-2463 Phase
 * 0.4 without touching the shipped payload: environment resolution, disabled
 * flag, env boot (success, absent, wrong key), runtime unlock, lock wipe,
 * provider replacement, rate limiting, and sentinel-key hygiene.
 */

import { afterEach, beforeEach, describe, expect } from "vitest";
import crypto from "node:crypto";
import {
  CREATOR_UNLOCK_RATE_LIMIT,
  CREATOR_UNLOCK_RATE_WINDOW_MS,
  CREATOR_WITH_AI_ENABLED_ENV,
  CREATOR_WITH_AI_KEY_ENV,
  CreatorUnlockService,
  type CreatorStatus,
} from "../../src/backend/unlock/CreatorUnlockService.js";
import {
  CREATOR_RATE_LIMITED_CODE,
  CREATOR_WRONG_KEY_CODE,
  CreatorRateLimitError,
  CreatorUnlockError,
} from "../../src/backend/unlock/errors.js";
import type { DecryptedTree } from "../../src/backend/unlock/crypto.js";
import type { WithAiSkillProvider } from "../../src/backend/unlock/WithAiSkillProvider.js";

const CONTENT_ROOT = "/synthetic/content/decaf";
const GOOD_KEY = "good-key-value";
const ALT_KEY = "alternative-good-key-value";
const DECAF_SKILL_COUNT = 118;

function makeTree(count = DECAF_SKILL_COUNT): DecryptedTree {
  const tree: DecryptedTree = new Map();
  for (let index = 0; index < count; index += 1) {
    const name = `skill-${index}`;
    tree.set(
      `${name}/SKILL.md`,
      ["---", `name: ${name}`, `description: synthetic ${name}`, "---", "", `Body of ${name}`, ""].join(
        "\n"
      )
    );
  }
  return tree;
}

function decryptAccepting(accepted: ReadonlyArray<string>) {
  return async (_root: string, key: string): Promise<DecryptedTree> => {
    if (!accepted.includes(key)) throw new Error("cannot decrypt");
    return makeTree();
  };
}

interface FakeRegistry {
  providers: Map<string, WithAiSkillProvider>;
  disposed: string[];
  readonly revision: number;
  registerProvider(provider: WithAiSkillProvider): () => void;
  revisionNumber(): number;
}

function createRegistry(): FakeRegistry {
  const providers = new Map<string, WithAiSkillProvider>();
  const disposed: string[] = [];
  let revision = 0;
  return {
    providers,
    disposed,
    get revision(): number {
      return revision;
    },
    registerProvider(provider: WithAiSkillProvider): () => void {
      if (providers.has(provider.name)) {
        throw new Error(`duplicate provider ${provider.name}`);
      }
      providers.set(provider.name, provider);
      revision += 1;
      return () => {
        if (providers.get(provider.name) !== provider) return;
        providers.delete(provider.name);
        disposed.push(provider.name);
        revision += 1;
      };
    },
    revisionNumber(): number {
      return revision;
    },
  };
}

function configure(
  service: CreatorUnlockService,
  registry: FakeRegistry,
  options: {
    environment?: NodeJS.ProcessEnv;
    accepted?: ReadonlyArray<string>;
    now?: () => number;
  } = {}
): void {
  service.configure({
    contentRoot: CONTENT_ROOT,
    registerProvider: (provider) => registry.registerProvider(provider),
    registryRevision: () => registry.revisionNumber(),
    decryptTree: decryptAccepting(options.accepted ?? [GOOD_KEY, ALT_KEY]),
    now: options.now,
    environment: options.environment ?? {},
  });
}

function expectStatus(status: CreatorStatus, expected: Partial<CreatorStatus>): void {
  for (const [key, value] of Object.entries(expected)) {
    expect(status[key as keyof CreatorStatus]).toBe(value);
  }
  expect(Object.keys(status).sort()).toEqual(
    ["provider", "revision", "skills", "source", "unlocked"].sort()
  );
}

describe("CreatorUnlockService environment boot", () => {
  let service: CreatorUnlockService;
  let registry: FakeRegistry;

  beforeEach(() => {
    service = new CreatorUnlockService();
    registry = createRegistry();
  });

  afterEach(() => {
    service.lock();
  });

  it("unlocks from CREATOR__WITH_AI__KEY and reports the env source", async () => {
    configure(service, registry, {
      environment: { [CREATOR_WITH_AI_KEY_ENV]: GOOD_KEY },
    });

    const status = await service.tryUnlockFromEnvironment();

    expectStatus(status, {
      unlocked: true,
      provider: "harness-creator-decaf",
      skills: DECAF_SKILL_COUNT,
      source: "env",
    });
    expect(registry.providers.has("harness-creator-decaf")).toBe(true);
    expect(registry.revision).toBeGreaterThanOrEqual(1);
    expect(status.revision).toBe(registry.revision);
  });

  it("uses the documented fallback key order when the primary var is absent", async () => {
    configure(service, registry, {
      environment: { ENCRYPTION_KEY: GOOD_KEY },
    });

    const status = await service.tryUnlockFromEnvironment();
    expect(status.unlocked).toBe(true);
    expect(status.source).toBe("env");
  });

  it("logs one info line, stays locked, and never calls registerProvider when no key is present", async () => {
    configure(service, registry, { environment: {} });
    const logged: string[] = [];
    const spy = vi
      .spyOn(console, "log")
      .mockImplementation((...args: unknown[]) => {
        logged.push(args.map((entry) => String(entry)).join(" "));
      });

    let status: CreatorStatus | undefined;
    try {
      status = await service.tryUnlockFromEnvironment();
    } finally {
      spy.mockRestore();
    }

    expect(status).toBeDefined();
    expectStatus(status!, {
      unlocked: false,
      provider: null,
      skills: 0,
      source: null,
    });
    expect(registry.providers.size).toBe(0);
    expect(registry.revision).toBe(0);
    expect(
      logged.filter((line) => line.includes("with-ai catalogue locked"))
    ).toHaveLength(1);
  });

  it("stays locked when CREATOR__WITH_AI__ENABLED is false even with a key", async () => {
    configure(service, registry, {
      environment: {
        [CREATOR_WITH_AI_ENABLED_ENV]: "false",
        [CREATOR_WITH_AI_KEY_ENV]: GOOD_KEY,
      },
    });

    const status = await service.tryUnlockFromEnvironment();

    expect(status.unlocked).toBe(false);
    expect(registry.providers.size).toBe(0);
  });

  it("does not throw out of boot for a wrong key and stays locked", async () => {
    const sentinel = `SENTINEL_${crypto.randomBytes(12).toString("hex")}`;
    configure(service, registry, {
      environment: { [CREATOR_WITH_AI_KEY_ENV]: sentinel },
      accepted: [GOOD_KEY],
    });

    const status = await service.tryUnlockFromEnvironment();

    expect(status.unlocked).toBe(false);
    expect(registry.providers.size).toBe(0);
    expect(JSON.stringify(status)).not.toContain(sentinel);
  });
});

describe("CreatorUnlockService runtime unlock and lock", () => {
  let service: CreatorUnlockService;
  let registry: FakeRegistry;

  beforeEach(() => {
    service = new CreatorUnlockService();
    registry = createRegistry();
    configure(service, registry);
  });

  afterEach(() => {
    service.lock();
  });

  it("unlocks with the right key and returns a key-free ui status", async () => {
    const status = await service.unlock(GOOD_KEY, "ui");

    expectStatus(status, {
      unlocked: true,
      provider: "harness-creator-decaf",
      skills: DECAF_SKILL_COUNT,
      source: "ui",
    });
    expect(JSON.stringify(status)).not.toContain(GOOD_KEY);
    expect(registry.providers.has("harness-creator-decaf")).toBe(true);
  });

  it("is idempotent for the same key and does not re-register", async () => {
    await service.unlock(GOOD_KEY, "ui");
    const afterFirst = registry.revision;

    const status = await service.unlock(GOOD_KEY, "env");

    expect(status.unlocked).toBe(true);
    expect(status.source).toBe("env");
    expect(registry.revision).toBe(afterFirst);
  });

  it("rejects a wrong key as WRONG_KEY / 400 without registering anything", async () => {
    const sentinel = `SENTINEL_${crypto.randomBytes(12).toString("hex")}`;
    let caught: unknown;
    try {
      await service.unlock(sentinel, "ui");
    } catch (error: unknown) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(CreatorUnlockError);
    const error = caught as CreatorUnlockError;
    expect(error.name).toBe(CREATOR_WRONG_KEY_CODE);
    expect((error as unknown as { code: number }).code).toBe(400);
    expect(error.message).not.toContain(sentinel);
    expect(String(error.stack)).not.toContain(sentinel);
    expect(registry.providers.size).toBe(0);
  });

  it("never writes a sentinel key to the log sink on a failed unlock", async () => {
    const sentinel = `SENTINEL_${crypto.randomBytes(18).toString("hex")}`;
    const captured: string[] = [];
    const logSpy = vi
      .spyOn(console, "log")
      .mockImplementation((...args: unknown[]) =>
        captured.push(args.map((entry) => String(entry)).join(" "))
      );
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation((...args: unknown[]) =>
        captured.push(args.map((entry) => String(entry)).join(" "))
      );

    try {
      await expect(service.unlock(sentinel, "ui")).rejects.toBeInstanceOf(
        CreatorUnlockError
      );
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
    }

    expect(captured.length).toBeGreaterThan(0);
    expect(captured.join("\n")).not.toContain(sentinel);
  });

  it("rejects an empty key as WRONG_KEY and never decrypts", async () => {
    let calls = 0;
    service.configure({
      contentRoot: CONTENT_ROOT,
      registerProvider: (provider) => registry.registerProvider(provider),
      registryRevision: () => registry.revisionNumber(),
      decryptTree: async () => {
        calls += 1;
        return makeTree();
      },
      environment: {},
    });

    await expect(service.unlock("   ", "ui")).rejects.toBeInstanceOf(
      CreatorUnlockError
    );
    await expect(service.unlock(undefined, "ui")).rejects.toBeInstanceOf(
      CreatorUnlockError
    );
    expect(calls).toBe(0);
  });

  it("replaces the provider on a second successful unlock without duplicate errors", async () => {
    await service.unlock(GOOD_KEY, "ui");
    const first = registry.providers.get("harness-creator-decaf");
    expect(first).toBeDefined();

    const status = await service.unlock(ALT_KEY, "ui");

    expect(status.unlocked).toBe(true);
    expect(registry.providers.size).toBe(1);
    expect(registry.providers.get("harness-creator-decaf")).not.toBe(first);
    expect(registry.disposed).toContain("harness-creator-decaf");
    expect(first?.isDisposed).toBe(true);
  });

  it("lock disposes the provider, wipes the key, and re-attempts a later unlock", async () => {
    await service.unlock(GOOD_KEY, "ui");
    const provider = registry.providers.get("harness-creator-decaf");
    expect(provider).toBeDefined();

    const locked = service.lock();

    expectStatus(locked, {
      unlocked: false,
      provider: null,
      skills: 0,
      source: null,
    });
    expect(registry.providers.size).toBe(0);
    expect(provider?.isDisposed).toBe(true);

    const sentinel = `SENTINEL_${crypto.randomBytes(12).toString("hex")}`;
    await expect(service.unlock(sentinel, "ui")).rejects.toBeInstanceOf(
      CreatorUnlockError
    );

    const unlockedAgain = await service.unlock(GOOD_KEY, "ui");
    expect(unlockedAgain.unlocked).toBe(true);
    expect(registry.providers.size).toBe(1);
  });
});

describe("CreatorUnlockService rate limiting", () => {
  let service: CreatorUnlockService;
  let registry: FakeRegistry;
  let clock: number;

  beforeEach(() => {
    service = new CreatorUnlockService();
    registry = createRegistry();
    clock = 1_000_000;
    configure(service, registry, {
      accepted: [GOOD_KEY],
      now: () => clock,
    });
  });

  afterEach(() => {
    service.lock();
  });

  it(`locks out after ${CREATOR_UNLOCK_RATE_LIMIT} failures and reports retryAfterMs`, async () => {
    const sentinel = `SENTINEL_${crypto.randomBytes(12).toString("hex")}`;
    for (let attempt = 0; attempt < CREATOR_UNLOCK_RATE_LIMIT; attempt += 1) {
      await expect(service.unlock(sentinel, "ui")).rejects.toBeInstanceOf(
        CreatorUnlockError
      );
    }

    let caught: unknown;
    try {
      await service.unlock(sentinel, "ui");
    } catch (error: unknown) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CreatorRateLimitError);
    const error = caught as CreatorRateLimitError;
    expect(error.name).toBe(CREATOR_RATE_LIMITED_CODE);
    expect((error as unknown as { code: number }).code).toBe(429);
    expect(error.retryAfterMs).toBe(CREATOR_UNLOCK_RATE_WINDOW_MS);

    clock += CREATOR_UNLOCK_RATE_WINDOW_MS + 1;
    await expect(service.unlock(sentinel, "ui")).rejects.toBeInstanceOf(
      CreatorUnlockError
    );
  });

  it("does not rate-limit a correct key after the window advances", async () => {
    const sentinel = `SENTINEL_${crypto.randomBytes(12).toString("hex")}`;
    for (let attempt = 0; attempt < CREATOR_UNLOCK_RATE_LIMIT; attempt += 1) {
      await expect(service.unlock(sentinel, "ui")).rejects.toBeInstanceOf(
        CreatorUnlockError
      );
    }
    await expect(service.unlock(sentinel, "ui")).rejects.toBeInstanceOf(
      CreatorRateLimitError
    );

    clock += CREATOR_UNLOCK_RATE_WINDOW_MS + 1;
    const status = await service.unlock(GOOD_KEY, "ui");
    expect(status.unlocked).toBe(true);
    expect(status.skills).toBe(DECAF_SKILL_COUNT);
  });
});
