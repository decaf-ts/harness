/**
 * @module harness-creator/tests/integration/creator-unlock.test
 * @summary Integration coverage for SAA-2463 Phase 0.4 against a real
 * `SkillRegistryService` and `EventBus`: environment boot registers the 5
 * creator + 118 decaf skills (123 catalog entries) before the first turn, the
 * revision rises and `skills/change` fires, runtime unlock/lock work through
 * the controller, provider replacement does not duplicate-register, and no
 * event or status leaks the key.
 */

import { afterEach, describe, expect, vi } from "vitest";
vi.mock("@decaf-ts/for-nest", () => ({ expose: () => () => undefined }));
vi.mock("@nestjs/common", () => {
  const methodDecorator = () => (
    _target: unknown,
    _property: string,
    descriptor: PropertyDescriptor
  ) => descriptor;
  return {
    Controller: () => (target: unknown) => target,
    Get: () => methodDecorator(),
    Post: () => methodDecorator(),
    Body: () => () => undefined,
    Res: () => () => undefined,
  };
});

import crypto from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Service } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus.js";
import {
  SKILLS_CHANGE_EVENT,
  SkillRegistryService,
  type SkillSummary,
} from "../../../../src/backend/core/skills/SkillRegistryService.js";
import {
  createCreatorBundle,
  type CreatorBundleContext,
} from "../../src/backend/bundle.js";
import { CreatorController } from "../../src/backend/http/CreatorController.js";
import {
  CREATOR_UNLOCK_SERVICE_KEY,
  CreatorUnlockService,
} from "../../src/backend/unlock/CreatorUnlockService.js";
import { CREATOR_WRONG_KEY_CODE } from "../../src/backend/unlock/errors.js";
import type { DecryptedTree } from "../../src/backend/unlock/crypto.js";

const PACKAGE_ROOT = resolve(__dirname, "../..");
const CREATOR_SKILLS_ROOT = join(PACKAGE_ROOT, "skills", "creator");
const CONTENT_ROOT = join(PACKAGE_ROOT, "content", "decaf");
const CREATOR_SKILL_COUNT = 5;
const DECAF_SKILL_COUNT = 118;
const TOTAL_SKILL_COUNT = CREATOR_SKILL_COUNT + DECAF_SKILL_COUNT;

interface ChangeEvent {
  revision: number;
  providers?: string[];
  provider?: string;
  error?: string;
}

function resolveEncryptionKey(): string | undefined {
  const fromEnv =
    process.env.ENCRYPTION_KEY?.trim() ||
    process.env.CRYPTO__ENCRYPTION_KEY?.trim();
  if (fromEnv) return fromEnv;
  for (const candidate of [
    join(PACKAGE_ROOT, "..", "..", ".with-ai"),
    join(PACKAGE_ROOT, ".with-ai"),
    join(PACKAGE_ROOT, "tools", ".with-ai"),
  ]) {
    if (!existsSync(candidate)) continue;
    const value = readFileSync(candidate, "utf8").trim();
    if (value) return value;
  }
  return undefined;
}

function makeTree(count = DECAF_SKILL_COUNT): DecryptedTree {
  const tree: DecryptedTree = new Map();
  for (let index = 0; index < count; index += 1) {
    const name = `skill-${index}`;
    tree.set(
      `${name}/SKILL.md`,
      ["---", `name: ${name}`, `description: synthetic ${name}`, "---", "", `Body ${name}`, ""].join(
        "\n"
      )
    );
  }
  return tree;
}

async function flush(): Promise<void> {
  await new Promise((resolveTick) => setTimeout(resolveTick, 10));
}

function names(catalog: SkillSummary[]): string[] {
  return catalog.map((skill) => skill.name);
}

interface Harness {
  bus: EventBus;
  skills: SkillRegistryService;
  events: ChangeEvent[];
  context: CreatorBundleContext;
  effects: Array<() => void>;
  controllers: Array<new (...args: never[]) => unknown>;
  disposeEvent: () => void;
}

function createHarness(): Harness {
  const bus = new EventBus();
  const skills = new SkillRegistryService();
  (skills as unknown as { bus: EventBus }).bus = bus;
  const events: ChangeEvent[] = [];
  const disposeEvent = bus.register<ChangeEvent>(
    SKILLS_CHANGE_EVENT,
    "emit",
    (payload) => {
      events.push(payload);
    }
  );
  const effects: Array<() => void> = [];
  const controllers: Array<new (...args: never[]) => unknown> = [];
  const context = {
    plugin: { directory: PACKAGE_ROOT },
    context: undefined,
    effect<T extends () => void>(disposer: T): T {
      effects.push(disposer);
      return disposer;
    },
    registerController(controller: new (...args: never[]) => unknown): () => void {
      controllers.push(controller);
      return () => {
        const index = controllers.indexOf(controller);
        if (index >= 0) controllers.splice(index, 1);
      };
    },
    skills,
  } as unknown as CreatorBundleContext;
  return { bus, skills, events, context, effects, controllers, disposeEvent };
}

function tearDown(harness: Harness | undefined): void {
  if (!harness) return;
  while (harness.effects.length) {
    const dispose = harness.effects.pop();
    try {
      dispose?.();
    } catch {
      // unwind is best-effort in teardown
    }
  }
  harness.disposeEvent?.();
  harness.bus.clear();
  Service.get<CreatorUnlockService>(CREATOR_UNLOCK_SERVICE_KEY).lock();
}

function fakeResponse(): {
  response: {
    status(code: number): unknown;
    json(body: unknown): void;
    setHeader(name: string, value: string): void;
  };
  state: { statusCode?: number; body?: unknown; headers: Record<string, string> };
} {
  const state: {
    statusCode?: number;
    body?: unknown;
    headers: Record<string, string>;
  } = { headers: {} };
  const response = {
    status(code: number): unknown {
      state.statusCode = code;
      return response;
    },
    json(body: unknown): void {
      state.body = body;
    },
    setHeader(name: string, value: string): void {
      state.headers[name] = value;
    },
  };
  return { response, state };
}

const ENCRYPTION_KEY = resolveEncryptionKey();
const itWithKey = ENCRYPTION_KEY ? it : it.skip;

afterEach(() => {
  Service.get<CreatorUnlockService>(CREATOR_UNLOCK_SERVICE_KEY).lock();
});

describe("creator env boot against a real skill registry (key-gated)", () => {
  itWithKey(
    "registers 5 creator + 118 decaf skills (123) before the first turn and fires skills/change",
    async () => {
      const harness = createHarness();
      try {
        const bundle = createCreatorBundle({
          creatorSkillsRoot: CREATOR_SKILLS_ROOT,
          contentRoot: CONTENT_ROOT,
          environment: { CREATOR__WITH_AI__KEY: ENCRYPTION_KEY as string },
        });

        await bundle.register(harness.context);
        await flush();

        const catalog = await harness.skills.catalog();
        expect(catalog).toHaveLength(TOTAL_SKILL_COUNT);
        expect(names(catalog)).toEqual(
          expect.arrayContaining([
            "creator-mode",
            "harness-plugin-publish",
            "harness-provider",
            "harness-theme",
            "harness-ui-contrib",
          ])
        );

        const revision = harness.skills.revisionNumber();
        const status = Service.get<CreatorUnlockService>(
          CREATOR_UNLOCK_SERVICE_KEY
        ).status();
        expect(status).toMatchObject({
          unlocked: true,
          provider: "harness-creator-decaf",
          skills: DECAF_SKILL_COUNT,
          source: "env",
          revision,
        });

        expect(harness.events.length).toBeGreaterThanOrEqual(2);
        const revisions = harness.events.map((event) => event.revision);
        for (let index = 1; index < revisions.length; index += 1) {
          expect(revisions[index]).toBeGreaterThan(revisions[index - 1]);
        }
        for (const event of harness.events) {
          expect(Object.keys(event)).not.toContain("key");
          expect(JSON.stringify(event)).not.toMatch(/with-ai:\/\//);
        }
        expect(harness.events.at(-1)?.providers).toEqual(
          expect.arrayContaining(["harness-creator", "harness-creator-decaf"])
        );

        while (harness.effects.length) harness.effects.pop()!();
        expect(await harness.skills.catalog()).toHaveLength(0);
        expect(
          Service.get<CreatorUnlockService>(CREATOR_UNLOCK_SERVICE_KEY).status()
            .unlocked
        ).toBe(false);
      } finally {
        tearDown(harness);
      }
    }
  );
});

describe("creator runtime unlock against a real skill registry (key-gated)", () => {
  itWithKey(
    "POST /creator/unlock -> 200, wrong key -> 400, lock disposes live, no key leaks",
    async () => {
      const harness = createHarness();
      try {
        const bundle = createCreatorBundle({
          creatorSkillsRoot: CREATOR_SKILLS_ROOT,
          contentRoot: CONTENT_ROOT,
          environment: { CREATOR__WITH_AI__ENABLED: "false" },
        });
        await bundle.register(harness.context);
        await flush();

        const lockedCatalog = await harness.skills.catalog();
        expect(lockedCatalog).toHaveLength(CREATOR_SKILL_COUNT);
        const startingRevision = harness.skills.revisionNumber();
        expect(harness.controllers).toHaveLength(1);

        const controller = new CreatorController();
        const unlock = fakeResponse();
        await controller.unlock(
          { key: ENCRYPTION_KEY as string },
          unlock.response
        );
        await flush();

        expect(unlock.state.statusCode).toBe(200);
        expect(unlock.state.body).toMatchObject({
          unlocked: true,
          provider: "harness-creator-decaf",
          skills: DECAF_SKILL_COUNT,
          source: "ui",
        });
        expect(await harness.skills.catalog()).toHaveLength(TOTAL_SKILL_COUNT);
        expect(harness.skills.revisionNumber()).toBeGreaterThan(startingRevision);
        expect(
          Service.get<CreatorUnlockService>(CREATOR_UNLOCK_SERVICE_KEY).status()
            .revision
        ).toBe(harness.skills.revisionNumber());

        const sentinel = `SENTINEL_${crypto.randomBytes(18).toString("hex")}`;
        const wrong = fakeResponse();
        await controller.unlock({ key: sentinel }, wrong.response);
        expect(wrong.state.statusCode).toBe(400);
        expect(wrong.state.body).toEqual({ code: CREATOR_WRONG_KEY_CODE });
        expect(JSON.stringify(wrong.state.body)).not.toContain(sentinel);
        expect(await harness.skills.catalog()).toHaveLength(TOTAL_SKILL_COUNT);

        const second = fakeResponse();
        await controller.unlock(
          { key: ENCRYPTION_KEY as string },
          second.response
        );
        expect(second.state.statusCode).toBe(200);
        expect(await harness.skills.catalog()).toHaveLength(TOTAL_SKILL_COUNT);

        const locked = controller.lock();
        await flush();
        expect(locked).toMatchObject({
          unlocked: false,
          provider: null,
          skills: 0,
          source: null,
        });
        const afterLock = await harness.skills.catalog();
        expect(afterLock).toHaveLength(CREATOR_SKILL_COUNT);
        expect(names(afterLock)).not.toContain("harness-creator-decaf");

        const afterLockWrong = fakeResponse();
        await controller.unlock({ key: sentinel }, afterLockWrong.response);
        expect(afterLockWrong.state.statusCode).toBe(400);
        expect(afterLockWrong.state.body).toEqual({
          code: CREATOR_WRONG_KEY_CODE,
        });
        expect(JSON.stringify(harness.events)).not.toContain(sentinel);
        expect(JSON.stringify(locked)).not.toContain(sentinel);
      } finally {
        tearDown(harness);
      }
    }
  );
});

describe("creator provider replacement against a real skill registry", () => {
  it("re-registers a second valid key without duplicate-registration errors", async () => {
    const harness = createHarness();
    const key = "replacement-key-one";
    const altKey = "replacement-key-two";
    try {
      const service = Service.get<CreatorUnlockService>(
        CREATOR_UNLOCK_SERVICE_KEY
      );
      service.lock();
      service.configure({
        contentRoot: "/synthetic/content/decaf",
        registerProvider: (provider) => harness.skills.registerProvider(provider),
        registryRevision: () => harness.skills.revisionNumber(),
        decryptTree: async (_root, supplied) => {
          if (supplied === key || supplied === altKey) return makeTree();
          throw new Error("cannot decrypt");
        },
        environment: {},
      });

      await service.unlock(key, "ui");
      const firstCatalog = await harness.skills.catalog();
      expect(firstCatalog).toHaveLength(DECAF_SKILL_COUNT);
      const firstRevision = harness.skills.revisionNumber();

      const replaced = await service.unlock(altKey, "ui");

      expect(replaced.unlocked).toBe(true);
      expect(replaced.skills).toBe(DECAF_SKILL_COUNT);
      expect(await harness.skills.catalog()).toHaveLength(DECAF_SKILL_COUNT);
      expect(harness.skills.revisionNumber()).toBeGreaterThan(firstRevision);
    } finally {
      tearDown(harness);
    }
  });
});

describe("creator key handling without the live payload", () => {
  it("keeps a sentinel wrong key out of status, bodies, and change events", async () => {
    const harness = createHarness();
    const sentinel = `SENTINEL_${crypto.randomBytes(18).toString("hex")}`;
    try {
      const service = Service.get<CreatorUnlockService>(
        CREATOR_UNLOCK_SERVICE_KEY
      );
      service.lock();
      service.configure({
        contentRoot: "/synthetic/content/decaf",
        registerProvider: (provider) => harness.skills.registerProvider(provider),
        registryRevision: () => harness.skills.revisionNumber(),
        decryptTree: async (_root, supplied) => {
          if (supplied === "accepted-key") return makeTree();
          throw new Error(`failed for ${supplied}`);
        },
        environment: {},
      });

      await expect(service.unlock(sentinel, "ui")).rejects.toMatchObject({
        name: CREATOR_WRONG_KEY_CODE,
      });
      await flush();

      const status = service.status();
      expect(JSON.stringify(status)).not.toContain(sentinel);
      expect(JSON.stringify(harness.events)).not.toContain(sentinel);
      expect(harness.events.length).toBe(0);
    } finally {
      tearDown(harness);
    }
  });
});
