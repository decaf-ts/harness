import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Context, Service } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import type { InteractionService } from "../../../src/backend/core/interaction/InteractionService";
import type { PermissionPresetService } from "../../../src/backend/core/interaction/PermissionPresetService";
import "../../../src/backend/core/interaction/InteractionService";
import "../../../src/backend/core/interaction/PermissionPresetService";
import { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { HarnessRegistry } from "../../../src/backend/core/registry/HarnessRegistry";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SkillRegistryService } from "../../../src/backend/core/skills/SkillRegistryService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import "../../../src/backend/core/workspace/WorkspaceFiles";
import "../../../src/backend/core/workspace/WorkspaceRegistry";
import { baseBundle } from "../../../src/backend/plugins/builtin/base.bundle";
import type { BundleContext } from "../../../src/backend/plugins/types";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  tempDir,
  toolCall,
  waitFor,
} from "../../unit/core/tools/support";
import { afterEach, beforeEach, describe } from "vitest";

describe("integration: tool writes invalidate the skill catalog through the base bundle observer", () => {
  const reporter = installReporter("integration-skills-tool-invalidation");
  const previousGuard = process.env.HARNESS__GUARD;
  const toolEnvKeys = [
    "HARNESS__SANDBOX__MODE",
    "HARNESS__TOOLS__MAX_CONCURRENT",
    "HARNESS__TOOLS__SHELL__ALLOWED_COMMANDS",
    "HARNESS__TOOLS__WEB_FETCH__ALLOWLIST",
  ] as const;
  let previousToolEnv: Record<string, string | undefined> = {};

  let workspaceRoot: string;
  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let prompts: SystemPromptService;
  let skills: SkillRegistryService;
  let registry: HarnessRegistry;
  let agents: AgentLoopService;
  let llm: LlmSelector;
  let interactions: InteractionService;
  let permissionPresets: PermissionPresetService;
  let sessionId: string;
  let adapterAlias: string;
  let interactionAlias: string;
  let permissionAlias: string;
  let effects: Array<() => void>;

  beforeEach(async () => {
    process.env.HARNESS__GUARD = "auto";
    previousToolEnv = {};
    effects = [];
    for (const key of toolEnvKeys) {
      previousToolEnv[key] = process.env[key];
    }
    process.env.HARNESS__SANDBOX__MODE = "workspace-write";
    process.env.HARNESS__TOOLS__MAX_CONCURRENT = "1";
    process.env.HARNESS__TOOLS__SHELL__ALLOWED_COMMANDS = "node";
    process.env.HARNESS__TOOLS__WEB_FETCH__ALLOWLIST = "";
    workspaceRoot = await tempDir("harness-skill-tool-");
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-skill-tool-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    interactionAlias = `harness-skill-tool-interactions-${randomUUID()}`;
    permissionAlias = `harness-skill-tool-permissions-${randomUUID()}`;
    interactions = Service.get<InteractionService>("harness-interactions");
    await interactions.initialize({ adapter: "ram", alias: interactionAlias });
    permissionPresets = Service.get<PermissionPresetService>(
      "harness-permissions"
    );
    await permissionPresets.initialize({
      adapter: "ram",
      alias: permissionAlias,
    });
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      maxConcurrent: 1,
    });
    prompts = new SystemPromptService();
    skills = new SkillRegistryService();
    registry = new HarnessRegistry();
    agents = new AgentLoopService();
    llm = new LlmSelector();
    await mkdir(join(workspaceRoot, ".harness", "skills"), {
      recursive: true,
    });

    const context: BundleContext = {
      // As the server boots it: the services read `operation` from the context they receive.
      context: new Context().accumulate({ operation: "plugin" }),
      bus,
      registry,
      sessions,
      tools,
      prompts,
      skills,
      agents,
      llm,
      plugin: {
        name: "skill-invalidation-test",
        version: "0.0.0",
        directory: workspaceRoot,
        manifest: { bundles: [] },
      },
      registerModel: () => () => undefined,
      effect: (dispose: () => void) => {
        effects.push(dispose);
      },
    };
    await baseBundle.register(context);

    const session = await sessions.createSession({ title: "skill writes" });
    sessionId = session.sessionId;
  });

  afterEach(async () => {
    while (effects?.length) {
      const dispose = effects.pop();
      try {
        dispose?.();
      } catch {
        // Disposal is best-effort during teardown.
      }
    }
    await interactions?.dispose();
    await permissionPresets?.dispose();
    bus.clear();
    await removeDir(workspaceRoot);
    const { Adapter } = await import("@decaf-ts/core");
    Adapter.unregister(adapterAlias);
    if (previousGuard === undefined) {
      delete process.env.HARNESS__GUARD;
    } else {
      process.env.HARNESS__GUARD = previousGuard;
    }
    for (const key of toolEnvKeys) {
      const previous = previousToolEnv[key];
      if (previous === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous;
      }
    }
  });

  void itReportsOnFailure(
    "STEP 1 - fs_write creates a first-time SKILL.md and the base-bundle observer refreshes the catalog",
    async () => {
      const report = newReport();
      const relative = join(
        ".harness",
        "skills",
        "tool-created-skill",
        "SKILL.md"
      );
      const content =
        "---\nname: tool-created-skill\ndescription: Written by fs_write\n---\n\nBody written through the tool pipeline.\n";

      const results = await tools.execute(sessionId, [
        toolCall("call-skill-write", "fs_write", {
          path: relative,
          content,
        }),
      ]);

      report.assertToBe(1, results.length, "result count");
      report.assertToBe(false, results[0].isError, "fs_write isError");

      const catalog = await waitFor(
        () => skills.catalog(),
        (entries) => entries.some((entry) => entry.name === "tool-created-skill"),
        5000,
        50
      );
      const entry = catalog.find(
        (skill) => skill.name === "tool-created-skill"
      );
      report.assertToBeDefined(entry, "catalog entry written by the tool");
      report.assertToBe("project", entry?.source, "catalog source");
      report.assertToBe(
        "Written by fs_write",
        entry?.description,
        "catalog description"
      );

      let stableRevision = skills.revisionNumber();
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await sleep(100);
        const current = skills.revisionNumber();
        if (current === stableRevision) break;
        stableRevision = current;
      }
      const revision = skills.revisionNumber();
      const outside = await tools.execute(sessionId, [
        toolCall("call-outside-write", "fs_write", {
          path: join("notes", "outside.txt"),
          content: "outside the skill root",
        }),
      ]);
      report.assertToBe(false, outside[0].isError, "outside write isError");
      await sleep(150);
      report.assertToBe(
        revision,
        skills.revisionNumber(),
        "revision unchanged for a write outside the skill root"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { catalog, revision },
      });
    }
  );
});
