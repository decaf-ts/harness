import "reflect-metadata";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import {
  HARNESS_CAPABILITIES,
  HarnessRegistry,
} from "../../../src/backend/core/registry/HarnessRegistry";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { registerBuiltinTools } from "../../../src/backend/core/tools/builtin";
import {
  TOOL_GUARD_MODES,
  TOOL_POST_EXECUTE_EVENT,
  TOOL_PRE_EXECUTE_EVENT,
  isToolGuardMode,
  deniedToolResult,
} from "../../../src/backend/core/tools/pipeline";
import {
  Session,
  SessionEvent,
  SessionEventTypeRegistry,
  deriveMessageFromEvent,
  isEmptyContent,
  sessionEventTypes,
} from "../../../src/shared/session/models";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../src/backend/core/prompt/SystemPromptService";
import { ChatCompletionsLlmService } from "../../support/llm-adapters";
import { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import { isLlmService } from "../../../src/backend/core/llm/LlmService";
import { BundledSkillProvider } from "@decaf-ts/harness-plugin-sdk/skills";
import { SkillRegistryService } from "../../../src/backend/core/skills/SkillRegistryService";
import { SkillCatalogPublisher } from "../../../src/backend/core/skills/SkillCatalogPublisher";
import {
  TodoReadTool,
  TodoStore,
  TodoWriteTool,
} from "../../../src/backend/core/tools/builtin/todo.tool";
import {
  HARNESS_SETTINGS_ID,
  Settings,
} from "../../../src/backend/server/models/Settings";
import { SettingsService } from "../../../src/backend/server/services/SettingsService";
import {
  BUILTIN_PROFILES,
  baseBundle,
  hostAppBundle,
  resolveProfile,
  sdkAppBundle,
  webAppBundle,
} from "../../../src/backend/plugins/builtin/profiles";
import { describe, it, expect } from "vitest";

const HARNESS_ROOT = join(__dirname, "..", "..", "..");
const TESTS_ROOT = join(HARNESS_ROOT, "tests");
const SELF = join(__dirname, "baseline-inventory.test.ts");

const TEST_FILE_PATTERN = /\.(test|spec)\.(ts|tsx|mjs|cjs)$/;

interface TestSource {
  path: string;
  relativePath: string;
  content: string;
}

function collectFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "upstream") continue;
      collectFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

const testSources: TestSource[] = collectFiles(TESTS_ROOT)
  .filter((file) => TEST_FILE_PATTERN.test(file) && file !== SELF)
  .map((file) => ({
    path: file,
    relativePath: relative(HARNESS_ROOT, file),
    content: readFileSync(file, "utf8"),
  }));

function testsReferencing(tokens: readonly string[]): string[] {
  return testSources
    .filter((source) => tokens.some((token) => source.content.includes(token)))
    .map((source) => source.relativePath);
}

type CoverageStatus = "covered" | "partial" | "uncovered";

interface Capability {
  id: string;
  name: string;
  sources: readonly string[];
  testTokens: readonly string[];
  expectedStatus: CoverageStatus;
}

const CAPABILITIES: readonly Capability[] = [
  {
    id: "registry",
    name: "Registry and built-in tool inventory",
    sources: [
      "src/backend/core/registry/HarnessRegistry.ts",
      "src/backend/core/tools/ToolRegistry.ts",
      "src/backend/core/tools/builtin/index.ts",
    ],
    testTokens: ["HarnessRegistry", "ToolRegistry"],
    expectedStatus: "covered",
  },
  {
    id: "tools-pipeline",
    name: "Tools pipeline and built-in tool registration",
    sources: [
      "src/backend/core/tools/pipeline.ts",
      "src/backend/core/tools/builtin/index.ts",
      "src/backend/core/tools/Tool.ts",
    ],
    testTokens: [
      "TOOL_PRE_EXECUTE_EVENT",
      "TOOL_POST_EXECUTE_EVENT",
      "registerBuiltinTools",
    ],
    expectedStatus: "covered",
  },
  {
    id: "session",
    name: "Session models, log and projections",
    sources: [
      "src/shared/session/models.ts",
      "src/backend/core/session/SessionLogService.ts",
    ],
    testTokens: [
      "SessionLogService",
      "deriveMessages",
      "deriveMessageFromEvent",
    ],
    expectedStatus: "covered",
  },
  {
    id: "prompt",
    name: "Prompt assembly",
    sources: ["src/backend/core/prompt/SystemPromptService.ts"],
    testTokens: ["SystemPromptService"],
    expectedStatus: "covered",
  },
  {
    id: "llm",
    name: "LLM services (chat completions/mock seam)",
    sources: [
      "plugins/providers/src/backend/adapters.ts",
      "src/backend/core/llm/MockLlmService.ts",
      "src/backend/core/llm/LlmSelector.ts",
      "src/backend/core/llm/LlmService.ts",
      "src/backend/core/llm/ChatCompletionsClient.ts",
      "src/backend/core/llm/MockLlmClient.ts",
      "src/backend/core/llm/config.ts",
      "src/backend/core/llm/constants.ts",
      "src/backend/core/llm/helpers.ts",
      "src/backend/core/llm/interfaces.ts",
      "src/backend/core/llm/messages.ts",
      "src/backend/core/llm/stream.ts",
      "src/backend/core/llm/types.ts",
    ],
    testTokens: [
      "ChatCompletionsLlmService",
      "MockLlmService",
      "LlmSelector",
    ],
    expectedStatus: "covered",
  },
  {
    id: "skills",
    name: "Skills (bundled provider and creator catalog)",
    sources: [
      "harness-plugin-sdk/src/skills/BundledSkillProvider.ts",
      "src/backend/core/skills/SkillRegistryService.ts",
      "src/backend/core/skills/SkillCatalogPublisher.ts",
    ],
    testTokens: [
      "BundledSkillProvider",
      "SkillRegistryService",
      "SkillCatalogPublisher",
    ],
    expectedStatus: "covered",
  },
  {
    id: "todo",
    name: "Todo tool",
    sources: ["src/backend/core/tools/builtin/todo.tool.ts"],
    testTokens: ["TodoStore", "TodoWriteTool", "todo_write"],
    expectedStatus: "covered",
  },
  {
    id: "settings",
    name: "Settings model and service",
    sources: [
      "src/backend/server/models/Settings.ts",
      "src/backend/server/services/SettingsService.ts",
    ],
    testTokens: ['"/settings"', "settings.body", "HARNESS_SETTINGS_ID"],
    expectedStatus: "covered",
  },
  {
    id: "bundles",
    name: "Base and web-app bundle profiles",
    sources: [
      "src/backend/plugins/builtin/base.bundle.ts",
      "src/backend/plugins/builtin/web-app.bundle.ts",
      "src/backend/plugins/builtin/profiles.ts",
    ],
    testTokens: [
      "baseBundle",
      "webAppBundle",
      "sdkAppBundle",
      "resolveProfile",
    ],
    expectedStatus: "covered",
  },
  {
    id: "test-support",
    name: "Test-support baseline",
    sources: [
      "vitest.config.ts",
      "vitest.coverage.config.ts",
      "vitest.package-coverage.config.ts",
      "tests/unit",
      "tests/integration",
      "tests/parity/contract",
    ],
    testTokens: ["vitest", "itReportsOnFailure"],
    expectedStatus: "covered",
  },
];

interface BaselineFailure {
  suite: string;
  test: string;
  command: string;
}

const BASELINE_FAILURES: readonly BaselineFailure[] = [
  {
    suite: "tests/unit/core/tools/skill-registry.test.ts",
    test:
      "STEP 5 - a real fs.watch reload reflects an added and edited SKILL.md without re-registering the provider",
    command:
      "npx vitest run tests/unit/core/tools/skill-registry.test.ts",
  },
  {
    suite: "tests/integration/server/creator-plugin-boot.test.ts",
    test:
      "STEP 3 - bundle-level mock context: an explicit decaf root registers five creator plus 118 decaf providers without throwing",
    command:
      'NODE_OPTIONS="--preserve-symlinks --max-old-space-size=12288" npx vitest run tests/integration --maxWorkers=16',
  },
  {
    suite: "tests/integration/core/skills-self-update.test.ts",
    test:
      "STEP 2 - a first-time skill directory created after registration refreshes the catalog without save()",
    command:
      'NODE_OPTIONS="--preserve-symlinks --max-old-space-size=12288" npx vitest run tests/integration --maxWorkers=16',
  },
];

function coverageStatus(capability: Capability): CoverageStatus {
  if (!capability.sources.every((source) => existsSync(join(HARNESS_ROOT, source)))) {
    return "uncovered";
  }
  const references = testsReferencing(capability.testTokens);
  if (references.length === 0) return "uncovered";
  return "covered";
}

function expectCapability(capability: Capability): void {
  for (const source of capability.sources) {
    expect({
      source,
      exists: existsSync(join(HARNESS_ROOT, source)),
    }).toEqual({ source, exists: true });
  }
  const references = testsReferencing(capability.testTokens);
  expect(references).not.toHaveLength(0);
  expect(coverageStatus(capability)).toBe(capability.expectedStatus);
}

describe("Phase 0.7 baseline present-capability inventory", () => {
  it("enumerates every required baseline capability with a coverage status", () => {
    const ids = CAPABILITIES.map((capability) => capability.id);
    expect(ids).toEqual([
      "registry",
      "tools-pipeline",
      "session",
      "prompt",
      "llm",
      "skills",
      "todo",
      "settings",
      "bundles",
      "test-support",
    ]);

    const statuses = Object.fromEntries(
      CAPABILITIES.map((capability) => [
        capability.id,
        coverageStatus(capability),
      ])
    );
    expect(statuses).toEqual({
      registry: "covered",
      "tools-pipeline": "covered",
      session: "covered",
      prompt: "covered",
      llm: "covered",
      skills: "covered",
      todo: "covered",
      settings: "covered",
      bundles: "covered",
      "test-support": "covered",
    });
  });

  it("registry: exposes the six capability keys and resolves through HarnessRegistry", () => {
    expect(HARNESS_CAPABILITIES).toEqual([
      "tools",
      "llm",
      "sessions",
      "skills",
      "prompts",
      "agents",
    ]);
    expect(typeof HarnessRegistry).toBe("function");
    expect(typeof HarnessRegistry.prototype.register).toBe("function");
  });

  it("registry: registers the concrete built-in tool inventory", () => {
    const registry = new ToolRegistry();
    registry.configure({
      workspaceRoot: HARNESS_ROOT,
      guardMode: "never",
      maxConcurrent: 1,
    });
    const dispose = registerBuiltinTools(registry, {
      workspaceRoot: HARNESS_ROOT,
    });
    try {
      const names = registry
        .list()
        .map((definition) => definition.name)
        .sort();
      expect(names).toEqual([
        "fs_read",
        "fs_write",
        "shell",
        "todo_read",
        "todo_write",
        "web_fetch",
      ]);
    } finally {
      dispose();
    }
  });

  it("tools pipeline: exposes the pre/post execute hooks and guard modes", () => {
    expect(TOOL_PRE_EXECUTE_EVENT).toBe("tools/pre-execute");
    expect(TOOL_POST_EXECUTE_EVENT).toBe("tools/post-execute");
    expect(TOOL_GUARD_MODES).toEqual(["auto", "ask", "never"]);
    expect(isToolGuardMode("auto")).toBe(true);
    expect(isToolGuardMode("sometimes")).toBe(false);
    expect(typeof deniedToolResult).toBe("function");
  });

  it("session: exposes models, the durable log and event-derived message projection", () => {
    expect(typeof Session).toBe("function");
    expect(typeof SessionEvent).toBe("function");
    expect(typeof SessionLogService).toBe("function");
    expect(typeof SessionLogService.prototype.deriveMessages).toBe("function");
    expect(typeof deriveMessageFromEvent).toBe("function");
    expect(sessionEventTypes).toBeInstanceOf(SessionEventTypeRegistry);
    expect(typeof isEmptyContent).toBe("function");
  });

  it("prompt: exposes the system prompt assembly service", () => {
    expect(typeof SystemPromptService).toBe("function");
    expect(typeof SystemPromptService.prototype.assemble).toBe("function");
  });

  it("llm: exposes the chat completions and mock services behind a selector seam", () => {
    expect(typeof ChatCompletionsLlmService).toBe("function");
    expect(typeof MockLlmService).toBe("function");
    expect(typeof LlmSelector).toBe("function");
    expect(typeof isLlmService).toBe("function");
  });

  it("skills: exposes the bundled provider and the creator skills catalog", () => {
    expect(typeof BundledSkillProvider).toBe("function");
    expect(typeof SkillRegistryService).toBe("function");
    expect(typeof SkillCatalogPublisher).toBe("function");

    const creatorRoot = join(
      HARNESS_ROOT,
      "plugins",
      "creator",
      "skills",
      "creator"
    );
    const creatorSkills = readdirSync(creatorRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    expect(creatorSkills).toEqual([
      "creator-mode",
      "harness-plugin-publish",
      "harness-provider",
      "harness-theme",
      "harness-ui-contrib",
    ]);
  });

  it("todo: exposes the in-memory store and read/write tools", () => {
    expect(typeof TodoStore).toBe("function");
    expect(typeof TodoWriteTool).toBe("function");
    expect(typeof TodoReadTool).toBe("function");
    const store = new TodoStore();
    expect(new TodoWriteTool(store).name).toBe("todo_write");
    expect(new TodoReadTool(store).name).toBe("todo_read");
  });

  it("settings: exposes the singleton settings model and service", () => {
    expect(typeof Settings).toBe("function");
    expect(typeof SettingsService).toBe("function");
    expect(typeof SettingsService.prototype.get).toBe("function");
    expect(typeof SettingsService.prototype.update).toBe("function");
    expect(HARNESS_SETTINGS_ID).toBe("global");
  });

  it("bundles: exposes base, web-app, sdk-app, acp-app and host-app bundles and the base/headless/web/desktop/sdk/acp/acp-app profiles", () => {
    expect(baseBundle.name).toBe("base");
    expect(webAppBundle.name).toBe("web-app");
    expect(sdkAppBundle.name).toBe("sdk-app");
    expect(hostAppBundle.name).toBe("host-app");
    expect(Object.keys(BUILTIN_PROFILES).sort()).toEqual([
      "acp",
      "acp-app",
      "base",
      "desktop",
      "headless",
      "sdk",
      "web",
    ]);
    expect(resolveProfile("base").bundles).toEqual([
      "base",
      "ai",
    ]);
    expect(resolveProfile("headless").bundles).toEqual([
      "base",
      "ai",
    ]);
    expect(resolveProfile("web").bundles).toEqual([
      "base",
      "ai",
      "web-app",
      "commands",
      "host-app",
    ]);
    expect(resolveProfile("web").bundles).toContain("host-app");
    expect(resolveProfile("desktop").bundles).toEqual([
      "base",
      "ai",
      "web-app",
      "commands",
      "host-app",
    ]);
    expect(resolveProfile("sdk").bundles).toEqual([
      "base",
      "ai",
      "sdk-app",
    ]);
  });

  it("test-support: has the jest harness, suite roots and parity contract suite", () => {
    const vitestConfigPath = join(HARNESS_ROOT, "vitest.config.ts");
    expect(existsSync(vitestConfigPath)).toBe(true);
    const vitestConfig = readFileSync(vitestConfigPath, "utf8");
    expect(vitestConfig).toContain("include:");
    expect(statSync(join(HARNESS_ROOT, "tests", "unit")).isDirectory()).toBe(
      true
    );
    expect(
      statSync(join(HARNESS_ROOT, "tests", "integration")).isDirectory()
    ).toBe(true);
    expect(
      statSync(join(HARNESS_ROOT, "tests", "parity", "contract")).isDirectory()
    ).toBe(true);

    const scripts = (
      JSON.parse(readFileSync(join(HARNESS_ROOT, "package.json"), "utf8")) as {
        scripts?: Record<string, string>;
      }
    ).scripts;
    expect(scripts).toEqual(
      expect.objectContaining({
        "test:unit": expect.stringContaining("vitest"),
        "test:integration": expect.stringContaining("vitest"),
        "test:all": expect.stringContaining("vitest"),
        "parity:contract": expect.stringContaining("vitest"),
      })
    );
    expect(scripts["test:unit"]).not.toContain("jest");
    expect(scripts["test:all"]).not.toContain("jest");
  });

  it("test-support: records each pre-existing baseline failure with its suite and command", () => {
    expect(BASELINE_FAILURES).toHaveLength(3);
    for (const failure of BASELINE_FAILURES) {
      expect(existsSync(join(HARNESS_ROOT, failure.suite))).toBe(true);
      expect(failure.test.length).toBeGreaterThan(0);
      expect(failure.command).toContain("vitest");
    }
  });

  it.each(CAPABILITIES)(
    "capability $id ($name) is present where declared and has current test coverage",
    (capability) => {
      expectCapability(capability);
    }
  );
});
