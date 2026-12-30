import "reflect-metadata";
import { join } from "node:path";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import {
  HarnessRegistry,
  HARNESS_CAPABILITIES,
} from "../../../src/backend/core/registry/HarnessRegistry";
import { SkillRegistryService } from "../../../src/backend/core/skills/SkillRegistryService";
import type { SkillProvider } from "../../../src/backend/core/skills/SkillRegistryService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { INSPECTOR_PROVIDER_IDS } from "../../../src/backend/plugins/inspect/types";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import {
  HARNESS_INSPECT_TOOL_NAME,
  HarnessInspectTool,
  redactHarnessConfig,
} from "../../../src/backend/plugins/tools/harness-inspect.tool";
import { env } from "../../../src/backend/core/config";
import {
  ProbeTool,
  removeDir,
  tempDir,
} from "../core/tools/support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("harness_inspect: read-only live snapshot shape", () => {
  let workspaceRoot: string;
  let bus: EventBus;
  let registry: HarnessRegistry;
  let tools: ToolRegistry;
  let prompts: SystemPromptService;
  let skills: SkillRegistryService;
  let plugins: PluginLoaderService;
  let disposeSkillProvider: () => void;
  let disposeProbeTool: () => void;
  let tool: HarnessInspectTool;

  beforeEach(async () => {
    workspaceRoot = await tempDir("harness-inspect-unit-");
    bus = new EventBus();
    bus.clear();
    registry = new HarnessRegistry();
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot,
      maxConcurrent: 1,
    });
    prompts = new SystemPromptService();
    skills = new SkillRegistryService();
    const provider: SkillProvider = {
      name: "inspect-fixture",
      discover: async () => [
        {
          name: "inspect-skill",
          description: "Fixture skill for inspection",
          source: "project",
        },
      ],
      load: async (name: string) => ({
        name,
        description: "Fixture skill for inspection",
        source: "project",
        content: "Fixture skill body.",
      }),
    };
    disposeSkillProvider = skills.registerProvider(provider);
    disposeProbeTool = tools.register(
      new ProbeTool("inspect_probe", () => "inspected")
    );

    const installRoot = join(workspaceRoot, "plugins");
    plugins = new PluginLoaderService();
    plugins.initialize(
      { roots: [installRoot], installRoot, enabled: [] },
      (plugin) => ({ plugin }) as any
    );

    tool = new HarnessInspectTool({
      registry,
      bus,
      tools,
      skills,
      prompts,
      plugins,
    });
  });

  afterEach(async () => {
    disposeProbeTool();
    disposeSkillProvider();
    bus.clear();
    await removeDir(workspaceRoot);
  });

  it("returns services, event channels, session event types, tools, skills, prompt sections, plugins and redacted config", async () => {
    const before = {
      revision: skills.revisionNumber(),
      tools: tools.list().length,
      sections: prompts.listSections().length,
      channels: bus.listChannels().length,
    };

    const output = await tool.execute(
      {},
      {
        sessionId: "inspect-session",
        workspaceRoot,
        workingDirectory: workspaceRoot,
      }
    );
    const snapshot = output.meta as Record<string, any>;

    expect(tool.name).toBe(HARNESS_INSPECT_TOOL_NAME);
    expect(tool.parameters).toEqual({
      type: "object",
      additionalProperties: false,
      properties: {
        provider: {
          type: "string",
          enum: [...INSPECTOR_PROVIDER_IDS],
          description: expect.any(String),
        },
        id: {
          type: "string",
          description: expect.any(String),
        },
        detail: {
          type: "string",
          enum: ["summary", "full"],
          description: expect.any(String),
        },
      },
    });
    expect(Object.keys((snapshot as any))).toEqual(
      expect.arrayContaining([
        "services",
        "eventChannels",
        "sessionEventTypes",
        "approvalChannel",
        "guardMode",
        "tools",
        "skills",
        "promptSections",
        "plugins",
        "pluginWatcher",
        "routes",
        "compatibility",
        "config",
      ])
    );
    expect(snapshot.routes).toEqual([]);
    expect(snapshot.compatibility.ok).toBe(true);
    expect(Array.isArray(snapshot.compatibility.plugins)).toBe(true);
    expect((snapshot.services as any[]).length).toBe(
      HARNESS_CAPABILITIES.length
    );
    expect((snapshot.sessionEventTypes as any[]).map((entry) => entry.type)).toContain(
      "skills/catalog-update"
    );
    expect((snapshot.tools as any[]).map((definition) => definition.name)).toContain(
      "inspect_probe"
    );
    expect((snapshot.skills as any[]).map((entry) => entry.name)).toContain(
      "inspect-skill"
    );
    expect(Array.isArray(snapshot.eventChannels)).toBe(true);
    expect(Array.isArray(snapshot.promptSections)).toBe(true);
    expect(Array.isArray(snapshot.plugins)).toBe(true);

    expect(snapshot.config.harness.llm.apiKey).toBe("***redacted***");
    expect(snapshot.config.llm.apiKey).toBe("***redacted***");
    expect(snapshot.config.harness.llm.model).toBe(env.harness.llm.model);
    expect(snapshot.config.persistence.adapter).toBe(env.persistence.adapter);

    const after = {
      revision: skills.revisionNumber(),
      tools: tools.list().length,
      sections: prompts.listSections().length,
      channels: bus.listChannels().length,
    };
    expect(after).toEqual(before);
  });

  it("redacts every secret-like key at any depth while preserving non-secret keys", () => {
    const redacted = redactHarnessConfig({
      apiKey: "live-key",
      api_key: "live-underscore-key",
      token: "live-token",
      secret: "live-secret",
      password: "live-password",
      keep: "visible",
      nested: {
        credential: "live-credential",
        authorization: "Bearer live",
        keep: "nested-visible",
      },
      list: [{ token: "live-list-token", plain: 7 }],
    });

    expect(redacted).toEqual({
      apiKey: "***redacted***",
      api_key: "***redacted***",
      token: "***redacted***",
      secret: "***redacted***",
      password: "***redacted***",
      keep: "visible",
      nested: {
        credential: "***redacted***",
        authorization: "***redacted***",
        keep: "nested-visible",
      },
      list: [{ token: "***redacted***", plain: 7 }],
    });
  });
});
