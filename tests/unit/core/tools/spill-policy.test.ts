import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import {
  defaultToolRegistryConfig,
  ToolRegistry,
} from "../../../../src/backend/core/tools/ToolRegistry";
import { TOOL_POST_EXECUTE_EVENT } from "../../../../src/backend/core/tools/pipeline";
import {
  DEFAULT_SPILL_POLICY_CONFIG,
  SPILL_GAP,
  SpillPolicy,
  resolveSpillPolicyConfig,
} from "../../../../src/backend/core/tools/SpillPolicy";
import { SpillStore } from "../../../../src/backend/core/tools/SpillStore";
import type { ToolResult } from "../../../../src/backend/core/tools/Tool";
import { ProbeTool, removeDir, tempDir, toolCall } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const BIG = "abcdefghij".repeat(400);

interface SpillHarness {
  root: string;
  alias: string;
  bus: EventBus;
  sessions: SessionLogService;
  registry: ToolRegistry;
  sessionId: string;
  store: SpillStore;
  policy: SpillPolicy;
  cleanups: Array<() => void>;
}

async function createPolicyHarness(): Promise<SpillHarness> {
  const root = await tempDir("harness-spill-policy-");
  const bus = new EventBus();
  bus.clear();
  const sessions = new SessionLogService();
  const alias = `harness-spill-policy-${randomUUID()}`;
  await sessions.initialize({ adapter: "ram", alias });
  const registry = new ToolRegistry();
  registry.configure({ ...defaultToolRegistryConfig(), maxConcurrent: 1 });
  const sessionId = (await sessions.createSession({ title: "spill" })).sessionId;

  const store = new SpillStore();
  store.initialize({ startupCleanup: false }, { root, retentionDays: 30 });

  const policy = new SpillPolicy();
  const disposers: Array<() => void> = [];
  disposers.push(
    policy.initialize({ bus, store }, { maxInlineTokens: 200 })
  );
  disposers.push(
    bus.register(
      TOOL_POST_EXECUTE_EVENT,
      "serial",
      (payload: any) => policy.spillOnPostExecute(payload)
    )
  );

  return {
    root,
    alias,
    bus,
    sessions,
    registry,
    sessionId,
    store,
    policy,
    cleanups: disposers,
  };
}

async function teardown(harness: SpillHarness | undefined): Promise<void> {
  if (!harness) return;
  while (harness.cleanups.length) {
    const dispose = harness.cleanups.pop();
    try {
      dispose?.();
    } catch {
      // disposal is best-effort during teardown
    }
  }
  harness.bus.clear();
  try {
    Adapter.unregister(harness.alias);
  } catch {
    // adapter may already be released
  }
  await removeDir(harness.root);
}

function toolResult(content: string, meta?: Record<string, any>): ToolResult {
  return {
    callId: "call-result",
    name: "probe",
    content,
    isError: false,
    meta,
    durationMs: 1,
  };
}

describe("spill policy configuration", () => {
  it("resolves defaults and rejects invalid budgets", () => {
    expect(resolveSpillPolicyConfig()).toEqual(DEFAULT_SPILL_POLICY_CONFIG);
    expect(resolveSpillPolicyConfig({ enabled: false })).toEqual({
      enabled: false,
      maxInlineTokens: DEFAULT_SPILL_POLICY_CONFIG.maxInlineTokens,
    });
    expect(() => resolveSpillPolicyConfig({ maxInlineTokens: -1 })).toThrow(
      /maxInlineTokens .* non-negative integer/
    );
    expect(() => resolveSpillPolicyConfig({ maxInlineTokens: 1.5 })).toThrow(
      /maxInlineTokens .* non-negative integer/
    );
    expect(() =>
      resolveSpillPolicyConfig({ budget: 10 } as Record<string, any>)
    ).toThrow(/unknown key "budget"/);
  });
});

describe("spill policy decision", () => {
  let harness: SpillHarness | undefined;

  beforeEach(async () => {
    harness = await createPolicyHarness();
  });

  afterEach(async () => {
    await teardown(harness);
    harness = undefined;
  });

  it("leaves a within-budget result unchanged", async () => {
    const spilled = await harness!.policy.spillResult(
      toolResult("short content"),
      harness!.sessionId
    );
    expect(spilled).toBeNull();
  });

  it("spills an oversized text result and keeps the full content retrievable", async () => {
    const spilled = await harness!.policy.spillResult(
      toolResult(BIG),
      harness!.sessionId
    );
    expect(spilled).not.toBeNull();
    expect(spilled!.content).toContain(SPILL_GAP);
    expect(spilled!.content).toContain("Omitted");
    expect(spilled!.content).toContain("stored at:");
    expect(spilled!.content.startsWith("abcdefghij")).toBe(true);
    expect(spilled!.content.length).toBeLessThan(BIG.length);

    const record = spilled!.meta!.spilled;
    expect(record.spiller).toBe("harness-spill-policy");
    expect(record.version).toBe(1);
    expect(record.kind).toBe("text");
    expect(record.bytes).toBe(Buffer.byteLength(BIG, "utf8"));
    expect(record.locator).toContain(join(harness!.root, "session-"));
    expect(spilled!.content).toContain(record.locator);

    const read = await harness!.store.read(record.locator);
    expect(read.content).toBe(BIG);

    const again = await harness!.policy.spillResult(
      spilled!,
      harness!.sessionId
    );
    expect(again).toBeNull();
  });

  it("spills an oversized image result as recoverable binary", async () => {
    const bytes = Buffer.from("image-payload-".repeat(200), "utf8");
    const dataUrl = `data:image/png;base64,${bytes.toString("base64")}`;
    const spilled = await harness!.policy.spillResult(
      toolResult(dataUrl, { kind: "image", mimeType: "image/png" }),
      harness!.sessionId
    );
    expect(spilled).not.toBeNull();
    expect(spilled!.content).toContain("Image omitted");
    const record = spilled!.meta!.spilled;
    expect(record.kind).toBe("image");
    const read = await harness!.store.read(record.locator);
    expect(read.mimeType).toBe("image/png");
    expect(Buffer.from(read.content, "base64").equals(bytes)).toBe(true);
  });

  it("keeps the result inline when the store fails", async () => {
    const failing = {
      save: async () => {
        throw new Error("disk full");
      },
    } as unknown as SpillStore;
    harness!.policy.initialize(
      { store: failing },
      { maxInlineTokens: 20 }
    );
    const output = await harness!.policy.spillOnPostExecute({
      call: toolCall("call-fail", "probe"),
      tool: { name: "probe", description: "", parameters: {} },
      result: toolResult(BIG),
    });
    expect(output.result.content).toBe(BIG);
    expect(output.result.meta?.spilled).toBeUndefined();
  });
});

describe("spill policy post-execute integration", () => {
  let harness: SpillHarness | undefined;

  beforeEach(async () => {
    harness = await createPolicyHarness();
  });

  afterEach(async () => {
    await teardown(harness);
    harness = undefined;
  });

  it("spills oversized tool output before it is persisted and survives a restart", async () => {
    const content = "z".repeat(8_000);
    harness!.cleanups.push(
      harness!.registry.register(new ProbeTool("probe", () => ({ content })))
    );
    await harness!.sessions.append(harness!.sessionId, "tool/call", {
      call: toolCall("call-big", "probe"),
      sessionId: harness!.sessionId,
    });

    const [result] = await harness!.registry.execute(harness!.sessionId, [
      toolCall("call-big", "probe"),
    ]);
    const record = result.meta?.spilled;
    expect(record).toBeDefined();
    expect(result.content).toContain(record.locator);
    expect(result.content.length).toBeLessThan(content.length);

    const history = await harness!.sessions.history(harness!.sessionId);
    const persisted = history.find((event) => event.type === "tool/result")!;
    expect((persisted.payload as any).result.content).toContain(record.locator);
    expect((persisted.payload as any).result.meta.spilled.locator).toBe(
      record.locator
    );

    // Reopen the store on the same root; the locator alone must retrieve the
    // full pre-spill output.
    const reopened = new SpillStore();
    reopened.initialize(
      { startupCleanup: false },
      { root: harness!.root, retentionDays: 30 }
    );
    const read = await reopened.read(record.locator);
    expect(read.content).toBe(content);
    expect(read.bytes).toBe(Buffer.byteLength(content, "utf8"));
  });

  it("leaves within-budget tool output untouched through the pipeline", async () => {
    harness!.cleanups.push(
      harness!.registry.register(new ProbeTool("probe", () => "small"))
    );
    await harness!.sessions.append(harness!.sessionId, "tool/call", {
      call: toolCall("call-small", "probe"),
      sessionId: harness!.sessionId,
    });
    const [result] = await harness!.registry.execute(harness!.sessionId, [
      toolCall("call-small", "probe"),
    ]);
    expect(result.content).toBe("small");
    expect(result.meta?.spilled).toBeUndefined();
  });
});
