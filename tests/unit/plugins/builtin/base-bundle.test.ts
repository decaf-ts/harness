import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Context, Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { PROVIDER_CALL_CHANNEL } from "../../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import type { PermissionPresetService } from "../../../../src/backend/core/interaction/PermissionPresetService";
import "../../../../src/backend/core/interaction/InteractionService";
import "../../../../src/backend/core/interaction/PermissionPresetService";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { HarnessRegistry } from "../../../../src/backend/core/registry/HarnessRegistry";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SkillRegistryService } from "../../../../src/backend/core/skills/SkillRegistryService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import "../../../../src/backend/core/workspace/WorkspaceFiles";
import "../../../../src/backend/core/workspace/WorkspaceRegistry";
import { baseBundle } from "../../../../src/backend/plugins/builtin/base.bundle";
import type { BundleContext } from "../../../../src/backend/plugins/types";
import { removeDir, tempDir } from "../../core/tools/support";

const PROJECTS_KEY = Symbol.for("harness-projects");

type RegistryCache = { cache: Record<symbol, unknown> };

function registryCache(): RegistryCache["cache"] {
  return (Injectables.getRegistry() as unknown as RegistryCache).cache;
}

class ExplodingProjectService {
  constructor() {
    throw new Error("project service failed to construct");
  }
}

describe("base bundle optional services", () => {
  const previousGuard = process.env.HARNESS__GUARD;
  const toolEnvKeys = [
    "HARNESS__SANDBOX__MODE",
    "HARNESS__TOOLS__MAX_CONCURRENT",
    "HARNESS__TOOLS__SHELL__ALLOWED_COMMANDS",
    "HARNESS__TOOLS__WEB_FETCH__ALLOWLIST",
  ] as const;
  let previousToolEnv: Record<string, string | undefined> = {};
  let previousProjectsEntry: unknown;
  let previousProjectsHadEntry = false;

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
  let adapterAlias: string;
  let interactionAlias: string;
  let permissionAlias: string;
  let effects: Array<() => void>;
  let context: BundleContext;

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
    const cache = registryCache();
    previousProjectsHadEntry = Object.prototype.hasOwnProperty.call(
      cache,
      PROJECTS_KEY
    );
    previousProjectsEntry = cache[PROJECTS_KEY];
    delete cache[PROJECTS_KEY];

    workspaceRoot = await tempDir("harness-base-bundle-");
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-base-bundle-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    interactionAlias = `harness-base-bundle-interactions-${randomUUID()}`;
    permissionAlias = `harness-base-bundle-permissions-${randomUUID()}`;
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

    context = {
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
        name: "base-bundle-test",
        version: "0.0.0",
        directory: workspaceRoot,
        manifest: { bundles: [] },
      },
      registerModel: () => () => undefined,
      effect: (dispose: () => void) => {
        effects.push(dispose);
      },
    };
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
    const cache = registryCache();
    if (previousProjectsHadEntry) {
      cache[PROJECTS_KEY] = previousProjectsEntry;
    } else {
      delete cache[PROJECTS_KEY];
    }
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

  it("fails registration with the error of a registered service whose construction throws", async () => {
    Injectables.register(
      ExplodingProjectService,
      PROJECTS_KEY,
      { singleton: true },
      true
    );

    await expect(baseBundle.register(context)).rejects.toMatchObject({
      message: expect.stringContaining("project service failed to construct"),
      cause: expect.objectContaining({
        message: "project service failed to construct",
      }),
    });
  });

  it("registers without the project admission gate when the service is absent", async () => {
    const register = vi.spyOn(bus, "register");

    await expect(baseBundle.register(context)).resolves.toBeUndefined();

    expect(register).toHaveBeenCalled();
    expect(
      register.mock.calls.filter(([event]) => event === PROVIDER_CALL_CHANNEL)
    ).toEqual([]);
  });
});
