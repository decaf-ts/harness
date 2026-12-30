/**
 * @module harness/tests/integration/core/board/board-sync
 * @summary Settings of the board sources on the real scoping engine: save in the
 * vault, forget keeping the cards, a failed save keeping `enabled`, and the
 * full GitHub external id of an old card.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import { Service } from "@decaf-ts/core";
import "../../../../src/backend/core/board/BoardSyncService";
import "../../../../src/backend/core/credentials/secretStore";
import { BoardSyncService } from "../../../../src/backend/core/board/BoardSyncService";
import type { BoardIntakeScope } from "../../../../src/backend/core/board/types";
import { HarnessSecretStore } from "../../../../src/backend/core/credentials/secretStore";
import { BoardSourceError } from "../../../../src/backend/core/task/errors";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

const MASTER_KEY_ENV = "HARNESS__SECRETS__KEY_SECRET";
const KEY = "jira-board-test-key-12345";

function nameOf(source: string, bindingId: string): string {
  const digest = createHash("sha256")
    .update(bindingId)
    .digest("hex")
    .slice(0, 8)
    .toUpperCase();
  return `${source.toUpperCase()}_BOARD_${digest}`;
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

describe("BoardSyncService over a RAM adapter (integration)", () => {
  let unit: ScopingUnit;
  let sync: BoardSyncService;
  let vault: HarnessSecretStore;
  const stops: Array<() => void> = [];

  beforeAll(() => {
    process.env[MASTER_KEY_ENV] = "test-only-board-sync-master-key";
  });

  afterAll(() => {
    delete process.env[MASTER_KEY_ENV];
  });

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-board-sync");
    sync = Service.get<BoardSyncService>("harness-board-sync");
    vault = Service.get<HarnessSecretStore>("harness-secret-store");
  });

  afterEach(async () => {
    for (const stop of stops.splice(0).reverse()) stop();
    await unit.dispose();
  });

  function registerJira(
    check?: (scope?: BoardIntakeScope) => Promise<void>
  ): { checks: Array<BoardIntakeScope | undefined> } {
    const checks: Array<BoardIntakeScope | undefined> = [];
    const dispose = unit.sources.register({
      id: "jira",
      title: "Jira",
      provider: "jira",
      source: "jira",
      async intake() {
        return [];
      },
      async check(scope?: BoardIntakeScope) {
        checks.push(scope);
        if (check) await check(scope);
      },
    });
    stops.push(dispose);
    return { checks };
  }

  it("the test of a source creates nothing", async () => {
    const { checks } = registerJira();

    expect(await sync.test("jira", {})).toEqual({
      ok: false,
      why: "Give the address and the key first",
    });
    expect(checks).toHaveLength(0);

    const saved = await sync.save("jira", {
      enabled: true,
      config: {
        baseUrl: "https://jira.example",
        username: "bot",
        projectKeys: ["ABC"],
      },
      key: KEY,
    });
    expect(saved.binding).toBeDefined();
    const bindingId = saved.binding!.id;
    expect(saved.binding).toMatchObject({
      enabled: true,
      keySaved: true,
      config: {
        baseUrl: "https://jira.example",
        username: "bot",
        projectKeys: ["ABC"],
        everyMinutes: 0,
        direction: "pull",
        createTasks: true,
        state: "all",
        statusMap: [],
        fieldMap: {},
        writeStatus: false,
        statusBack: [],
        writeEvidence: false,
      },
    });
    const name = nameOf("jira", bindingId);
    expect(await vault.exists(name)).toBe(true);
    expect(await vault.retrieve(name)).toBe(KEY);
    expect(JSON.stringify(saved)).not.toContain(KEY);

    const integrationsBefore = (await unit.integrations.list("organization", undefined)).length;
    const credentialsBefore = (await unit.credentials.list("organization", undefined)).length;
    const tasksBefore = (await unit.tasks.list({})).length;

    expect(await sync.test("jira", {})).toEqual({ ok: true });
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({
      integration: { binding: { id: bindingId }, effectiveScope: "organization" },
      credential: { binding: { secretRef: `secretRef:${name}` } },
      config: { baseUrl: "https://jira.example" },
    });
    expect(JSON.stringify(checks[0])).not.toContain(KEY);

    expect((await unit.integrations.list("organization", undefined)).length).toBe(integrationsBefore);
    expect((await unit.credentials.list("organization", undefined)).length).toBe(credentialsBefore);
    expect((await unit.tasks.list({})).length).toBe(tasksBefore);
  });

  it("forgetting a source keeps the cards", async () => {
    registerJira();
    const card = await unit.tasks.create({
      title: "Imported card",
      source: "jira",
      externalId: "ABC-1",
    });
    const saved = await sync.save("jira", {
      enabled: true,
      config: { baseUrl: "https://jira.example", projectKeys: ["ABC"] },
      key: KEY,
    });
    const name = nameOf("jira", saved.binding!.id);

    expect(await sync.forget("jira", {})).toEqual({ removed: true });
    expect(await vault.exists(name)).toBe(false);
    expect(await unit.integrations.list("organization", undefined)).toEqual([]);
    expect(await unit.credentials.list("organization", undefined)).toEqual([]);

    const cards = await unit.tasks.list({ source: "jira" });
    expect(cards.map((task) => task.id)).toEqual([card.id]);
    expect(cards[0].title).toBe("Imported card");
    expect(await sync.forget("jira", {})).toEqual({ removed: false });
  });

  it("a failure in the middle of a save leaves it as it was", async () => {
    registerJira();
    const saved = await sync.save("jira", {
      enabled: false,
      config: { baseUrl: "https://jira.example", projectKeys: ["ABC"] },
      key: KEY,
    });
    const name = nameOf("jira", saved.binding!.id);
    const before = await sync.settings({});

    const error = await rejection(
      sync.save("jira", {
        enabled: true,
        config: { jql: "Bearer not-allowed-here" },
      })
    );
    expect(error).toBeInstanceOf(BoardSourceError);
    expect((error as BoardSourceError).code).toBe(400);

    const after = await sync.settings({});
    expect(after).toEqual(before);
    expect(after.find((line) => line.sourceId === "jira")?.binding).toMatchObject({
      enabled: false,
      keySaved: true,
      config: { baseUrl: "https://jira.example", projectKeys: ["ABC"] },
    });
    expect(await vault.retrieve(name)).toBe(KEY);
  });

  it("an old card of GitHub gets its full id and stays one", async () => {
    const dispose = unit.sources.register({
      id: "github",
      title: "GitHub",
      provider: "github",
      source: "github",
      async intake() {
        return [
          {
            externalId: "acme/widgets#7",
            title: "Issue 7",
            externalUrl: "https://github.com/acme/widgets/issues/7",
          },
        ];
      },
    });
    stops.push(dispose);
    const old = await unit.tasks.create({
      title: "Old title",
      source: "github",
      externalId: "7",
      externalUrl: "https://github.com/acme/widgets/issues/7",
    });

    const first = await unit.board.intake("github");
    expect(first.imported).toHaveLength(1);
    const cards = await unit.tasks.list({ source: "github" });
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      id: old.id,
      externalId: "acme/widgets#7",
      title: "Issue 7",
    });

    const second = await unit.board.intake("github");
    expect(second.imported).toHaveLength(1);
    const again = await unit.tasks.list({ source: "github" });
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({
      id: old.id,
      externalId: "acme/widgets#7",
    });
  });

  it("answers a source that is off separately from one that cannot be tested", async () => {
    await sync.save("jira", {
      enabled: true,
      config: { baseUrl: "https://jira.example" },
      key: KEY,
    });
    expect(await sync.test("jira", {})).toEqual({
      ok: false,
      why: "The source plugin is off",
    });
    const dispose = unit.sources.register({
      id: "jira",
      title: "Jira",
      provider: "jira",
      source: "jira",
      async intake() {
        return [];
      },
    });
    stops.push(dispose);
    expect(await sync.test("jira", {})).toEqual({
      ok: false,
      why: "This source cannot be tested",
    });
  });
});
