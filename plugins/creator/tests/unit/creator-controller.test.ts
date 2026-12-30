/**
 * @module harness-creator/tests/unit/creator-controller.test
 * @summary Verifies the SAA-2463 Phase 0.4 `CreatorController` HTTP contract by
 * calling the handler methods directly with a fake `{status,json,setHeader}`
 * response. Nest decorators are inert here; only the method bodies and their
 * key-free response bodies are under test.
 */

import { beforeEach, describe, expect, vi } from "vitest";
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
import { Service } from "@decaf-ts/core";
import { CreatorController } from "../../src/backend/http/CreatorController.js";
import {
  CREATOR_UNLOCK_RATE_LIMIT,
  CREATOR_UNLOCK_SERVICE_KEY,
  CREATOR_UNLOCK_RATE_WINDOW_MS,
  CreatorUnlockService,
} from "../../src/backend/unlock/CreatorUnlockService.js";
import {
  CREATOR_RATE_LIMITED_CODE,
  CREATOR_WRONG_KEY_CODE,
} from "../../src/backend/unlock/errors.js";
import type { DecryptedTree } from "../../src/backend/unlock/crypto.js";
import type { WithAiSkillProvider } from "../../src/backend/unlock/WithAiSkillProvider.js";

const CONTENT_ROOT = "/synthetic/content/decaf";
const GOOD_KEY = "controller-good-key";
const DECAF_SKILL_COUNT = 118;

interface FakeResponse {
  statusCode?: number;
  body?: unknown;
  headers: Record<string, string>;
}

function fakeResponse(): {
  response: {
    status(code: number): unknown;
    json(body: unknown): void;
    setHeader(name: string, value: string): void;
  };
  state: FakeResponse;
} {
  const state: FakeResponse = { headers: {} };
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

function makeTree(): DecryptedTree {
  const tree: DecryptedTree = new Map();
  for (let index = 0; index < DECAF_SKILL_COUNT; index += 1) {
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

function configureSingleton(options: { now?: () => number } = {}): {
  service: CreatorUnlockService;
  providers: Map<string, WithAiSkillProvider>;
  disposed: string[];
  revision(): number;
} {
  const service = Service.get<CreatorUnlockService>(CREATOR_UNLOCK_SERVICE_KEY);
  service.lock();
  const providers = new Map<string, WithAiSkillProvider>();
  const disposed: string[] = [];
  let revision = 0;
  service.configure({
    contentRoot: CONTENT_ROOT,
    registerProvider: (provider) => {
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
    registryRevision: () => revision,
    decryptTree: async (_root, key) => {
      if (key !== GOOD_KEY) throw new Error("cannot decrypt");
      return makeTree();
    },
    now: options.now,
    environment: {},
  });
  return {
    service,
    providers,
    disposed,
    revision: () => revision,
  };
}

describe("CreatorController contract", () => {
  let controller: CreatorController;

  beforeEach(() => {
    controller = new CreatorController();
  });

  it("GET /creator/status returns the key-free locked status", () => {
    configureSingleton();

    const status = controller.status();

    expect(status).toEqual({
      unlocked: false,
      provider: null,
      skills: 0,
      revision: 0,
      source: null,
    });
    expect(Object.keys(status)).not.toContain("key");
  });

  it("POST /creator/unlock with the right key writes 200 and the status body", async () => {
    const { providers } = configureSingleton();
    const { response, state } = fakeResponse();

    await controller.unlock({ key: GOOD_KEY }, response);

    expect(state.statusCode).toBe(200);
    expect(state.body).toMatchObject({
      unlocked: true,
      provider: "harness-creator-decaf",
      skills: DECAF_SKILL_COUNT,
      source: "ui",
    });
    expect(JSON.stringify(state.body)).not.toContain(GOOD_KEY);
    expect(providers.has("harness-creator-decaf")).toBe(true);
  });

  it("POST /creator/unlock with a wrong key writes exact 400 {code:WRONG_KEY}", async () => {
    const sentinel = `SENTINEL_${crypto.randomBytes(12).toString("hex")}`;
    const { providers } = configureSingleton();
    const { response, state } = fakeResponse();

    await controller.unlock({ key: sentinel }, response);

    expect(state.statusCode).toBe(400);
    expect(state.body).toEqual({ code: CREATOR_WRONG_KEY_CODE });
    expect(JSON.stringify(state.body)).not.toContain(sentinel);
    expect(providers.size).toBe(0);
  });

  it("POST /creator/unlock without a key writes exact 400 {code:WRONG_KEY}", async () => {
    configureSingleton();
    const { response, state } = fakeResponse();

    await controller.unlock(undefined as never, response);
    expect(state.statusCode).toBe(400);
    expect(state.body).toEqual({ code: CREATOR_WRONG_KEY_CODE });

    await controller.unlock({}, response);
    expect(state.statusCode).toBe(400);
    expect(state.body).toEqual({ code: CREATOR_WRONG_KEY_CODE });
  });

  it("POST /creator/unlock writes 429 RATE_LIMITED with retryAfterMs and Retry-After", async () => {
    const sentinel = `SENTINEL_${crypto.randomBytes(12).toString("hex")}`;
    const clock = 2_000_000;
    configureSingleton({ now: () => clock });
    const { response, state } = fakeResponse();

    for (let attempt = 0; attempt < CREATOR_UNLOCK_RATE_LIMIT; attempt += 1) {
      await controller.unlock({ key: sentinel }, response);
      expect(state.statusCode).toBe(400);
    }

    await controller.unlock({ key: sentinel }, response);

    expect(state.statusCode).toBe(429);
    expect(state.body).toEqual({
      code: CREATOR_RATE_LIMITED_CODE,
      retryAfterMs: CREATOR_UNLOCK_RATE_WINDOW_MS,
    });
    expect(state.headers["Retry-After"]).toBe(
      String(Math.ceil(CREATOR_UNLOCK_RATE_WINDOW_MS / 1000))
    );
    expect(JSON.stringify(state.body)).not.toContain(sentinel);
  });

  it("POST /creator/lock returns the locked status and disposes the provider", async () => {
    const { providers, disposed } = configureSingleton();
    const unlockRes = fakeResponse();
    await controller.unlock({ key: GOOD_KEY }, unlockRes.response);
    expect(providers.size).toBe(1);

    const locked = controller.lock();

    expect(locked).toMatchObject({
      unlocked: false,
      provider: null,
      skills: 0,
      source: null,
    });
    expect(providers.size).toBe(0);
    expect(disposed).toContain("harness-creator-decaf");

    const sentinel = `SENTINEL_${crypto.randomBytes(12).toString("hex")}`;
    const afterLock = fakeResponse();
    await controller.unlock({ key: sentinel }, afterLock.response);
    expect(afterLock.state.statusCode).toBe(400);
    expect(afterLock.state.body).toEqual({ code: CREATOR_WRONG_KEY_CODE });
    expect(JSON.stringify(locked)).not.toContain(sentinel);
  });
});
