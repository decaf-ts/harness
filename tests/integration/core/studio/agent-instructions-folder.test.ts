/**
 * @module harness/tests/integration/core/studio/agent-instructions-folder.test
 * @summary An agent may read its instructions from a folder of the computer: the run start refuses a folder it cannot read, a turn goes on with the persona of the form, a file change holds from the next turn, an agent without a folder keeps its hash and a limited device cannot set the folder.
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withRemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AgentsController } from "../../../../plugins/agents/src/backend/agents.controller";
import {
  AgentProfileError,
  StudioError,
} from "../../../../src/backend/core/studio/errors";
import {
  bootStudioWorkflowUnit,
  type StudioWorkflowUnit,
} from "../workflow/support";
import { removeDir } from "../../../unit/core/tools/support";

describe("the instructions folder of an agent", () => {
  let unit: StudioWorkflowUnit;
  let root: string;
  let folder: string;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("agent-instructions-folder");
    root = await mkdtemp(join(tmpdir(), "harness-agent-instructions-"));
    folder = join(root, "rules");
    await mkdir(folder, { recursive: true });
  });

  afterEach(async () => {
    await unit.dispose();
    await removeDir(root);
  });

  async function rejection(promise: Promise<unknown>): Promise<unknown> {
    try {
      await promise;
    } catch (error: unknown) {
      return error;
    }
    throw new Error("expected the promise to reject, but it resolved");
  }

  it("a start with no file is refused, and a turn that goes on uses the text of the form", async () => {
    const created = await unit.agents.create({
      name: "Worker",
      persona: "Form text",
      instructionsFolder: folder,
    });
    expect(created.instructionsFolder).toBe(folder);
    const start = await rejection(unit.agents.runtimeForRun(created.id));
    expect(start).toBeInstanceOf(AgentProfileError);
    expect((start as Error).message).toContain(
      'The instructions folder of "Worker" has neither SOUL.md nor AGENTS.md'
    );
    expect((start as Error).message).not.toContain(folder);

    const runtime = await unit.agents.runtimeOfSession({
      agentProfileId: created.id,
      agentRevision: 0,
      sessionId: "s-empty",
    });
    expect(runtime.persona).toBe("Form text");
    expect(runtime.systemPrompt).toBe("Form text");
  });

  it("a change in the file is in the next turn", async () => {
    await writeFile(join(folder, "SOUL.md"), "Soul v1", "utf8");
    await writeFile(join(folder, "AGENTS.md"), "Entry v1", "utf8");
    const created = await unit.agents.create({
      name: "Worker",
      persona: "Form text",
      instructionsFolder: folder,
    });
    const first = await unit.agents.runtimeOfSession({
      agentProfileId: created.id,
      agentRevision: 0,
      sessionId: "s-folder",
    });
    expect(first.persona).toBe("Soul v1\n\nForm text\n\nEntry v1");
    expect(first.systemPrompt).toBe("Soul v1\n\nForm text\n\nEntry v1");

    const stored = await unit.agents.runtimeOf(created.id, 0);
    expect(stored.persona).toBe("Form text");
    expect(stored.systemPrompt).toBe("Form text");

    await writeFile(join(folder, "SOUL.md"), "Soul v2", "utf8");
    const second = await unit.agents.runtimeOfSession({
      agentProfileId: created.id,
      agentRevision: 0,
      sessionId: "s-folder",
    });
    expect(second.persona).toBe("Soul v2\n\nForm text\n\nEntry v1");

    const version = await unit.agents.publish(created.id);
    expect(version.snapshot.instructionsFolder).toBe(folder);
    expect(version.snapshot.instructionsFile).toBeUndefined();
    await writeFile(join(folder, "AGENTS.md"), "Entry v2", "utf8");
    const published = await unit.agents.runtimeOfSession({
      agentProfileId: created.id,
      agentRevision: version.revision,
      sessionId: "s-folder-2",
    });
    expect(published.persona).toBe("Soul v2\n\nForm text\n\nEntry v2");
  });

  it("a folder without a persona can be published, and a custom file is read", async () => {
    await writeFile(join(folder, "RULES.md"), "Rules only", "utf8");
    const created = await unit.agents.create({
      name: "Rules",
      persona: "",
      instructionsFolder: folder,
      instructionsFile: "RULES.md",
    });
    expect(created.persona).toBe("");
    const version = await unit.agents.publish(created.id);
    expect(version.revision).toBe(1);
    expect(version.snapshot.persona).toBe("");
    expect(version.snapshot.instructionsFile).toBe("RULES.md");
    const runtime = await unit.agents.runtimeForRun(created.id);
    expect(runtime.persona).toBe("Rules only");
  });

  it("an agent with no folder keeps its hash", async () => {
    const plain = await unit.agents.create({ name: "Plain", persona: "Only form" });
    const version = await unit.agents.publish(plain.id);
    const snapshot = version.snapshot as unknown as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(snapshot, "instructionsFolder")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(snapshot, "instructionsFile")).toBe(false);
    const expected = createHash("sha256")
      .update(JSON.stringify(version.snapshot))
      .digest("hex");
    expect(version.contentHash).toBe(expected);

    const other = await unit.agents.create({ name: "Other", persona: "Only form" });
    await unit.agents.update(other.id, {
      instructionsFolder: folder,
      instructionsFile: "RULES.md",
    });
    const cleared = await unit.agents.update(other.id, {
      instructionsFolder: null,
      instructionsFile: null,
    });
    expect(cleared.instructionsFolder).toBeUndefined();
    expect(cleared.instructionsFile).toBeUndefined();
    const otherVersion = await unit.agents.publish(other.id);
    const otherSnapshot = JSON.parse(
      JSON.stringify(otherVersion.snapshot)
    ) as unknown as Record<string, unknown>;
    expect(
      Object.prototype.hasOwnProperty.call(otherSnapshot, "instructionsFolder")
    ).toBe(false);
    // Same content with a different name: the hash covers the whole content, never keys left empty.
    const named = await unit.agents.create({ name: "Plain", persona: "Only form" });
    await unit.agents.update(named.id, { instructionsFolder: folder });
    await unit.agents.update(named.id, { instructionsFolder: null });
    const namedVersion = await unit.agents.publish(named.id);
    expect(namedVersion.contentHash).toBe(version.contentHash);
  });

  it("refuses an unsafe folder or file with 400 and the field", async () => {
    const relative = await rejection(
      unit.agents.create({
        name: "Relative",
        persona: "p",
        instructionsFolder: "rules",
      })
    );
    expect(relative).toBeInstanceOf(StudioError);
    expect((relative as StudioError).code).toBe(400);
    expect((relative as Error).message).toContain("instructionsFolder");

    const forbidden = await rejection(
      unit.agents.create({
        name: "Forbidden",
        persona: "p",
        instructionsFolder: "/etc",
      })
    );
    expect(forbidden).toBeInstanceOf(StudioError);
    expect((forbidden as StudioError).code).toBe(400);
    expect((forbidden as Error).message).toContain("instructionsFolder");

    const created = await unit.agents.create({ name: "Safe", persona: "p" });
    const escaping = await rejection(
      unit.agents.update(created.id, {
        instructionsFolder: folder,
        instructionsFile: "../x",
      })
    );
    expect(escaping).toBeInstanceOf(StudioError);
    expect((escaping as StudioError).code).toBe(400);
    expect((escaping as Error).message).toContain("instructionsFile");

    const absolute = await rejection(
      unit.agents.update(created.id, {
        instructionsFolder: folder,
        instructionsFile: join(root, "x.md"),
      })
    );
    expect(absolute).toBeInstanceOf(StudioError);
    expect((absolute as StudioError).code).toBe(400);
    expect((absolute as Error).message).toContain("instructionsFile");

    const updated = await unit.agents.update(created.id, {
      instructionsFolder: folder,
      instructionsFile: "AGENTS.md",
    });
    expect(updated.instructionsFolder).toBe(folder);
    expect(updated.instructionsFile).toBe("AGENTS.md");
  });

  it("a limited device cannot set the folder", async () => {
    const controller = new AgentsController({} as never);
    const created = await unit.agents.create({ name: "Safe", persona: "p" });
    const limited = withRemoteVisitor({}, {
      id: "phone",
      label: "Phone",
      terminal: false,
      access: "limited",
    }) as unknown as Record<string, string>;
    for (const run of [
      () =>
        controller.create(
          { name: "Limited", persona: "p", instructionsFolder: folder },
          limited
        ),
      () =>
        controller.create(
          { name: "Limited", persona: "p", instructionsFile: "RULES.md" },
          limited
        ),
      () =>
        controller.update(
          created.id,
          { instructionsFolder: folder },
          limited
        ),
      () =>
        controller.update(
          created.id,
          { instructionsFile: "RULES.md" },
          limited
        ),
      () =>
        controller.update(
          created.id,
          { instructionsFolder: null },
          limited
        ),
    ]) {
      const error = await rejection(Promise.resolve().then(run));
      expect((error as { code?: number })?.code).toBe(403);
    }
  });
});
