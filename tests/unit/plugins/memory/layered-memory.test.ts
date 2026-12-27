import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service, service } from "@decaf-ts/core";
import {
  MemoryNotFoundError,
  MemoryValidationError,
} from "../../../../plugins/memory/src/errors";
import { LayeredMemoryService } from "../../../../plugins/memory/src/services/LayeredMemoryService";
import { removeDir } from "../../core/tools/support";
import { bootMemoryUnit, type MemoryUnit } from "./support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("LayeredMemoryService over a real RAM adapter", () => {
  let unit: MemoryUnit;
  let memory: LayeredMemoryService;

  beforeEach(async () => {
    unit = await bootMemoryUnit("layered-memory");
    memory = unit.memory;
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("keeps working memory in-process and scoped to one session", async () => {
    const first = "session-working-first";
    const second = "session-working-second";

    await memory.remember(
      { action: "add", layer: "working", target: "user", content: "prefers dark mode" },
      first
    );
    await memory.remember(
      { action: "add", layer: "working", target: "memory", content: "task is porting memory" },
      first
    );

    const firstRecords = await memory.records("working", first);
    expect(firstRecords).toHaveLength(2);
    expect(firstRecords.map((record) => record.content).sort()).toEqual([
      "prefers dark mode",
      "task is porting memory",
    ]);

    await expect(memory.records("working", second)).resolves.toEqual([]);

    const firstSnapshot = await memory.snapshot(first);
    const secondSnapshot = await memory.snapshot(second);
    expect(firstSnapshot.working.user).toHaveLength(1);
    expect(firstSnapshot.working.memory).toHaveLength(1);
    expect(firstSnapshot.working.userText).toBe("prefers dark mode");
    expect(firstSnapshot.working.memoryText).toBe("task is porting memory");
    expect(secondSnapshot.working.user).toHaveLength(0);
    expect(secondSnapshot.working.memory).toHaveLength(0);
  });

  it("shows a conversation only the stored skills its agent has", async () => {
    let answer: () => readonly string[] | undefined = () => undefined;
    @service("harness-agent-profiles")
    class Profiles extends Service {
      async skillsForSession(): Promise<readonly string[] | undefined> {
        return answer();
      }
    }
    new Profiles();
    await memory.saveSkill("skill-keep", "BODY keep", "project");
    await memory.saveSkill("skill-other", "BODY other", "project");
    await memory.remember(
      { action: "add", layer: "project", content: "a fact" },
      "agent-session"
    );
    const seen = async (): Promise<string[]> => {
      const records = await memory.records("project", "agent-session");
      const { project } = await memory.snapshot("agent-session");
      expect(project.entries.map((entry) => entry.content).sort()).toEqual(
        records.map((entry) => entry.content).sort()
      );
      return records.map((entry) => entry.content).sort();
    };

    expect(await seen()).toEqual(["BODY keep", "BODY other", "a fact"]);
    answer = () => ["skill-keep"];
    expect(await seen()).toEqual(["BODY keep", "a fact"]);
    answer = () => {
      throw new MemoryNotFoundError("the agent is gone");
    };
    expect(await seen()).toEqual(["a fact"]);
    // The registry of skills, which is no conversation, still has them all.
    expect(await memory.skillEntries("project")).toHaveLength(2);
  });

  it("persists project and cross-session rows and reloads them through a new service instance", async () => {
    await memory.remember({
      action: "add",
      layer: "project",
      content: "project decision: memory lives in harness/plugins/memory",
      importance: "critical",
    });
    await memory.remember({
      action: "add",
      layer: "cross-session",
      target: "user",
      content: "user convention: use kebab-case ids",
      importance: "normal",
    });

    const reloaded = new LayeredMemoryService();
    const project = await reloaded.records("project");
    const crossSession = await reloaded.records("cross-session");

    expect(project.map((record) => record.content)).toEqual([
      "project decision: memory lives in harness/plugins/memory",
    ]);
    expect(project[0].layer).toBe("project");
    expect(project[0].importance).toBe("critical");
    expect(crossSession.map((record) => record.content)).toEqual([
      "user convention: use kebab-case ids",
    ]);
    expect(crossSession[0].target).toBe("user");
    expect(crossSession[0].kind).toBe("fact");
  });

  it("adds, replaces, and removes only with a matching unique oldText", async () => {
    await memory.remember({
      action: "add",
      layer: "project",
      content: "alpha shared phrase",
    });
    await memory.remember({
      action: "add",
      layer: "project",
      content: "beta shared phrase",
    });

    await expect(
      memory.remember({
        action: "replace",
        layer: "project",
        oldText: "shared phrase",
        content: "ambiguous replacement",
      })
    ).rejects.toBeInstanceOf(MemoryValidationError);

    await expect(
      memory.remember({
        action: "replace",
        layer: "project",
        content: "missing oldText",
      })
    ).rejects.toBeInstanceOf(MemoryValidationError);

    await expect(
      memory.remember({
        action: "remove",
        layer: "project",
      })
    ).rejects.toBeInstanceOf(MemoryValidationError);

    await expect(
      memory.remember({
        action: "remove",
        layer: "project",
        oldText: "nothing matches this",
      })
    ).rejects.toBeInstanceOf(MemoryNotFoundError);

    const replaced = await memory.remember({
      action: "replace",
      layer: "project",
      oldText: "alpha shared phrase",
      content: "alpha unique replacement",
      importance: "low",
    });
    expect(replaced.content).toBe("alpha unique replacement");
    expect(replaced.importance).toBe("low");
    expect(replaced.revision).toBe(2);

    await memory.remember({
      action: "remove",
      layer: "project",
      oldText: "beta shared phrase",
    });

    const remaining = await memory.records("project");
    expect(remaining.map((record) => record.content)).toEqual([
      "alpha unique replacement",
    ]);
  });

  it("orders recall results by importance rank, then recency", async () => {
    const sessionId = "importance-order";
    for (const [content, importance] of [
      ["low importance", "low"],
      ["critical importance", "critical"],
      ["normal importance", "normal"],
    ] as const) {
      await memory.remember(
        { action: "add", layer: "working", content, importance },
        sessionId
      );
    }

    const recalled = await memory.recall({}, sessionId);
    expect(recalled.map((record) => record.importance)).toEqual([
      "critical",
      "normal",
      "low",
    ]);

    const limited = await memory.recall({ limit: 2 }, sessionId);
    expect(limited.map((record) => record.content)).toEqual([
      "critical importance",
      "normal importance",
    ]);
  });

  it("builds USER.md/MEMORY.md working projections plus project and cross-session projections", async () => {
    const sessionId = "snapshot-session";
    await memory.remember(
      { action: "add", layer: "working", target: "user", content: "user-pref" },
      sessionId
    );
    await memory.remember(
      { action: "add", layer: "working", target: "memory", content: "working-fact" },
      sessionId
    );
    await memory.remember({
      action: "add",
      layer: "project",
      content: "project-fact",
    });
    await memory.remember({
      action: "add",
      layer: "cross-session",
      content: "cross-fact",
    });

    const snapshot = await memory.snapshot(sessionId);
    expect(snapshot.working.userText).toBe("user-pref");
    expect(snapshot.working.memoryText).toBe("working-fact");
    expect(snapshot.project.text).toBe("project-fact");
    expect(snapshot.crossSession.text).toBe("cross-fact");
    expect(snapshot.project.entries).toHaveLength(1);
    expect(snapshot.crossSession.entries).toHaveLength(1);
    expect(snapshot.sessionId).toBe(sessionId);
    expect(snapshot.revision).toMatch(/^[a-f0-9]{64}$/u);
  });
});

describe("LayeredMemoryService over a real filesystem adapter", () => {
  it("reloads project and cross-session rows from disk after the adapter is rebuilt", async () => {
    const root = await mkdtemp(join(tmpdir(), "harness-memory-fs-roundtrip-"));
    const alias = `harness-memory-fs-${randomUUID()}`;

    const first = await bootMemoryUnit("fs-roundtrip", {
      kind: "fs",
      root,
      alias,
    });
    await first.memory.remember({
      action: "add",
      layer: "project",
      content: "durable project fact",
      importance: "critical",
    });
    await first.memory.remember({
      action: "add",
      layer: "cross-session",
      content: "durable cross-session fact",
    });
    await first.dispose();

    const second = await bootMemoryUnit("fs-roundtrip", {
      kind: "fs",
      root,
      alias,
    });
    try {
      const project = await second.memory.records("project");
      const crossSession = await second.memory.records("cross-session");
      expect(project.map((record) => record.content)).toEqual([
        "durable project fact",
      ]);
      expect(crossSession.map((record) => record.content)).toEqual([
        "durable cross-session fact",
      ]);
    } finally {
      await second.dispose();
      await removeDir(root);
    }
  });
});
