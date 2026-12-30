import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Adapter, Repository, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  AGENT_ASK_USER_RULE_ID,
  AGENT_ASK_USER_RULE_NAME,
  AGENT_ASK_USER_RULE_TEXT,
  AGENT_RULES_LIMITS,
  AgentRule,
  AgentsRulesService,
  builtinAgentRule,
} from "../../src/index";

const alias = `agents-rules-${randomUUID()}`;
const previousEnv = process.env.HARNESS_TEST;
beforeAll(async () => {
  const adapter = new RamAdapter({ user: "harness" }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
});
function resetRuleRepositories(): void {
  const cache = (Repository as unknown as { _cache: Record<string, unknown> })._cache;
  for (const key of Object.keys(cache ?? {})) {
    if (key.startsWith("harness_agent_rules")) delete cache[key];
  }
}

async function wipe(service: AgentsRulesService): Promise<void> {
  const { repo } = service as unknown as { repo(): any };
  const rows = (await repo.call(service).select().execute()) as AgentRule[];
  for (const row of rows) await repo.call(service).delete(row.id);
}

afterEach(async () => {
  vi.restoreAllMocks();
  await wipe(new AgentsRulesService()).catch(() => undefined);
});
afterAll(() => {
  Adapter.unregister(alias);
  if (previousEnv === undefined) delete process.env.HARNESS_TEST;
  else process.env.HARNESS_TEST = previousEnv;
});

function fresh(): AgentsRulesService {
  return new AgentsRulesService();
}

describe("AgentsRulesService", () => {
  it("answers the built-in rule first from code, without storing a row", async () => {
    const service = fresh();
    const rules = await service.list();
    expect(rules).toEqual([builtinAgentRule()]);
    expect(rules[0]).toEqual({
      id: AGENT_ASK_USER_RULE_ID,
      name: AGENT_ASK_USER_RULE_NAME,
      text: AGENT_ASK_USER_RULE_TEXT,
      on: true,
      global: true,
      builtin: true,
    });
    const { repo } = service as unknown as { repo(): any };
    expect(await repo.call(service).select().execute()).toEqual([]);
  });

  it("creates a rule on and not Global, lists it after the built-in one and changes it", async () => {
    const service = fresh();
    const created = await service.create({ name: "Answer briefly", text: "Keep answers short." });
    expect(created).toMatchObject({ name: "Answer briefly", text: "Keep answers short.", on: true, global: false, builtin: false });
    expect((await service.list()).map((rule) => rule.id)).toEqual([AGENT_ASK_USER_RULE_ID, created.id]);
    const updated = await service.update(created.id, { name: "Short", on: false, global: true, text: "Be brief." });
    expect(updated).toMatchObject({ name: "Short", text: "Be brief.", on: false, global: true });
    await service.remove(created.id);
    expect((await service.list()).map((rule) => rule.id)).toEqual([AGENT_ASK_USER_RULE_ID]);
  });

  it("edits the built-in rule into a stored row, restores its default text and removes the row when it is default again", async () => {
    const service = fresh();
    const edited = await service.update(AGENT_ASK_USER_RULE_ID, { text: "Ask the person with the card." });
    expect(edited).toMatchObject({ builtin: true, on: true, global: true, text: "Ask the person with the card." });
    const { repo } = service as unknown as { repo(): any };
    expect(((await repo.call(service).select().execute()) as AgentRule[]).map((row) => row.id)).toEqual([
      AGENT_ASK_USER_RULE_ID,
    ]);
    const restored = await service.restore(AGENT_ASK_USER_RULE_ID);
    expect(restored.text).toBe(AGENT_ASK_USER_RULE_TEXT);
    expect(await repo.call(service).select().execute()).toEqual([]);
    // It can be turned off or made not Global, and restored text is kept.
    const off = await service.update(AGENT_ASK_USER_RULE_ID, { on: false, global: false });
    expect(off).toMatchObject({ on: false, global: false, text: AGENT_ASK_USER_RULE_TEXT });
    const global = await service.update(AGENT_ASK_USER_RULE_ID, { on: true, global: true });
    expect(global).toMatchObject({ on: true, global: true });
    expect(await repo.call(service).select().execute()).toEqual([]);
  });

  it("refuses to delete the built-in rule and to restore any other rule", async () => {
    const service = fresh();
    await expect(service.remove(AGENT_ASK_USER_RULE_ID)).rejects.toMatchObject({ code: 400 });
    const created = await service.create({ name: "Mine", text: "Do this." });
    await expect(service.restore(created.id)).rejects.toMatchObject({ code: 400 });
    expect((await service.list()).some((rule) => rule.id === created.id)).toBe(true);
  });

  it.each([
    ["name is empty", { name: "  ", text: "ok" }],
    ["name has two lines", { name: "a\nb", text: "ok" }],
    ["name is too long", { name: "a".repeat(AGENT_RULES_LIMITS.name.max + 1), text: "ok" }],
    ["text is empty", { name: "ok", text: "  " }],
    ["text is too long", { name: "ok", text: "a".repeat(AGENT_RULES_LIMITS.text.max + 1) }],
    ["text is not text", { name: "ok", text: 4 }],
    ["field is unknown", { name: "ok", text: "ok", on: false }],
    ["global is not accepted when creating", { name: "ok", text: "ok", global: "yes" }],
  ])("refuses a rule when %s", async (_name, body) => {
    const service = fresh();
    const before = await service.list();
    await expect(service.create(body)).rejects.toMatchObject({ code: 400 });
    expect(await service.list()).toEqual(before);
  });

  it("refuses refused patches and an unknown rule", async () => {
    const service = fresh();
    const created = await service.create({ name: "Mine", text: "Do this." });
    for (const patch of [
      { on: "yes" },
      { global: 1 },
      { text: "" },
      { name: "" },
      { builtin: true, name: "x" },
      null,
      [],
    ]) {
      await expect(service.update(created.id, patch)).rejects.toMatchObject({ code: 400 });
    }
    await expect(service.update("missing", { on: false })).rejects.toMatchObject({ code: 404 });
    await expect(service.remove("missing")).rejects.toMatchObject({ code: 404 });
    expect((await service.list()).find((rule) => rule.id === created.id)).toMatchObject({ on: true, name: "Mine" });
  });

  it("refuses a rule past the stored count", async () => {
    const service = fresh();
    const { repo } = service as unknown as { repo(): any };
    const now = Date.now();
    // One less than the limit: the built-in one, answered from code, counts as the last place.
    for (let index = 0; index < AGENT_RULES_LIMITS.count - 1; index += 1) {
      await repo.call(service).create(
        new AgentRule({ id: `r${index}`, name: `Rule ${index}`, text: "Text.", on: true, global: false, createdAt: now + index })
      );
    }
    expect(await service.list()).toHaveLength(AGENT_RULES_LIMITS.count);
    await expect(service.create({ name: "One more", text: "Text." })).rejects.toMatchObject({ code: 400 });
  });

  it("hands the ordered snapshot to the core rule owner at the start and after every change", async () => {
    const service = fresh();
    const configure = vi.fn();
    vi.spyOn(Service, "get").mockImplementation(((key: string) => {
      if (key === "harness-agent-rules") return { configure };
      throw new Error(`unexpected service ${key}`);
    }) as any);
    await service.applyStored();
    expect(configure).toHaveBeenLastCalledWith([
      {
        id: AGENT_ASK_USER_RULE_ID,
        name: AGENT_ASK_USER_RULE_NAME,
        text: AGENT_ASK_USER_RULE_TEXT,
        on: true,
        global: true,
        builtin: true,
      },
    ]);
    const created = await service.create({ name: "Mine", text: "Do this." });
    expect(configure).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: AGENT_ASK_USER_RULE_ID }),
      expect.objectContaining({ id: created.id, name: "Mine", text: "Do this.", on: true, global: false }),
    ]);
    await service.update(created.id, { on: false });
    expect(configure.mock.calls.at(-1)![0][1]).toMatchObject({ id: created.id, on: false });
    await service.remove(created.id);
    expect(configure.mock.calls.at(-1)![0]).toHaveLength(1);
  });
});

describe("AgentsRulesService on the file adapter", () => {
  it("keeps the rules and the edited built-in rule after a new start", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-agent-rules-fs-"));
    const fileAlias = `agent-rules-fs-${randomUUID()}`;
    const boot = async () => {
      resetRuleRepositories();
      const adapter = new HarnessFilesystemAdapter(
        { user: "harness", rootDir: root, watch: false },
        fileAlias
      );
      await adapter.initialize();
      Adapter.setCurrent(fileAlias);
      return adapter;
    };
    let first = await boot();
    try {
      const service = new AgentsRulesService();
      const created = await service.create({ name: "Round Trip", text: "Stay on topic." });
      await service.update(created.id, { global: true, on: false });
      await service.update(AGENT_ASK_USER_RULE_ID, { text: "Ask with the card." });
      await first.shutdown();
      Adapter.unregister(fileAlias);
      first = await boot();
      const again = new AgentsRulesService();
      const rules = await again.list();
      expect(rules.map((rule) => rule.id)).toEqual([AGENT_ASK_USER_RULE_ID, created.id]);
      expect(rules[0]).toMatchObject({ text: "Ask with the card.", builtin: true });
      expect(rules[1]).toMatchObject({ name: "Round Trip", text: "Stay on topic.", global: true, on: false });
    } finally {
      await first.shutdown();
      Adapter.unregister(fileAlias);
    }
  });
});
