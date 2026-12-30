/**
 * @module harness-creator/tests/unit/creator-console-bundle.test
 * @summary Verifies the creator console mount gate added for SAA-3351: the
 * second `/creator/requests` controller, its two models, and the pipeline
 * configuration only register when the host BundleContext exposes
 * `registerModel` plus a plugin loader. A host without `registerModel` keeps
 * the original one-controller/four-effect creator bundle.
 */

import { describe, expect, vi } from "vitest";
vi.mock("@decaf-ts/for-nest", () => ({ expose: () => () => undefined }));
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
    Delete: () => methodDecorator(),
    Body: () => () => undefined,
    Param: () => () => undefined,
    Headers: () => () => undefined,
    Res: () => () => undefined,
  };
});

import { join, resolve } from "node:path";
import { Service } from "@decaf-ts/core";
import type { BundledSkillProvider } from "@decaf-ts/harness-plugin-sdk";
import {
  CREATOR_THEME,
  createCreatorBundle,
  type CreatorBundleContext,
} from "../../src/backend/bundle.js";
import { CreatorController } from "../../src/backend/http/CreatorController.js";
import {
  CREATOR_PIPELINE_SERVICE_KEY,
  CreatorPipelineService,
} from "../../src/backend/console/CreatorPipelineService.js";
import { CreatorAuditEvent } from "../../src/backend/models/CreatorAuditEvent.js";
import { CreatorRequest } from "../../src/backend/models/CreatorRequest.js";
import { CreatorRequestsController } from "../../src/backend/console/http/CreatorRequestsController.js";
import type { CreatorPluginOperations } from "../../src/backend/console/types.js";
import { HarnessImproveTool } from "../../src/backend/tools/harness-improve.tool.js";

const PACKAGE_ROOT = resolve(__dirname, "../..");
const CREATOR_SKILLS_ROOT = join(PACKAGE_ROOT, "skills", "creator");

function fakeLoader(): CreatorPluginOperations {
  return {
    async status() {
      return [];
    },
    async install() {
      throw new Error("install is not used by the mount test");
    },
    async remove() {
      throw new Error("remove is not used by the mount test");
    },
  };
}

interface FakeOptions {
  registerModel?: boolean;
  loader?: boolean;
}

function createFakeContext(options: FakeOptions = {}) {
  const effects: Array<() => void> = [];
  const providers: BundledSkillProvider[] = [];
  const themes: Array<Record<string, unknown>> = [];
  const controllers: Array<new (...args: never[]) => unknown> = [];
  const models: unknown[] = [];
  let revision = 0;

  const context: Record<string, unknown> = {
    plugin: { directory: PACKAGE_ROOT },
    context: undefined,
    effect<T extends () => void>(disposer: T): T {
      effects.push(disposer);
      return disposer;
    },
    registerSkillProvider(provider: BundledSkillProvider): () => void {
      providers.push(provider);
      revision += 1;
      return () => {
        const index = providers.indexOf(provider);
        if (index >= 0) {
          providers.splice(index, 1);
          revision += 1;
        }
      };
    },
    registerController(controller: new (...args: never[]) => unknown): () => void {
      controllers.push(controller);
      return () => {
        const index = controllers.indexOf(controller);
        if (index >= 0) controllers.splice(index, 1);
      };
    },
    registerTheme(theme: Record<string, unknown>): () => void {
      themes.push(theme);
      return () => {
        const index = themes.indexOf(theme);
        if (index >= 0) themes.splice(index, 1);
      };
    },
    skills: {
      registerProvider(provider: BundledSkillProvider): () => void {
        return (context.registerSkillProvider as typeof context.registerSkillProvider)(
          provider
        );
      },
      revisionNumber(): number {
        return revision;
      },
    },
  };

  if (options.loader !== false) {
    context.plugins = fakeLoader();
  }
  if (options.registerModel) {
    context.registerModel = (model: unknown): (() => void) => {
      models.push(model);
      return () => {
        const index = models.indexOf(model);
        if (index >= 0) models.splice(index, 1);
      };
    };
  }

  return { context, effects, providers, themes, controllers, models };
}

function pipeline(): CreatorPipelineService {
  return Service.get<CreatorPipelineService>(CREATOR_PIPELINE_SERVICE_KEY);
}

describe("creator console bundle mount", () => {
  it("mounts the requests controller, models, and pipeline when registerModel is exposed", async () => {
    pipeline().reset();
    const harness = createFakeContext({ registerModel: true });
    const bundle = createCreatorBundle({
      creatorSkillsRoot: CREATOR_SKILLS_ROOT,
      environment: {},
    });

    await bundle.register(harness.context as unknown as CreatorBundleContext);

    expect(harness.controllers).toHaveLength(2);
    expect(harness.controllers[0]).toBe(CreatorController);
    expect(harness.controllers[1]).toBe(CreatorRequestsController);
    expect(harness.models).toEqual([CreatorRequest, CreatorAuditEvent]);
    expect(harness.effects).toHaveLength(8);
    expect(harness.themes).toEqual([CREATOR_THEME]);
    expect(pipeline().isConfigured()).toBe(true);

    while (harness.effects.length) harness.effects.pop()!();

    expect(harness.controllers).toHaveLength(0);
    expect(harness.models).toHaveLength(0);
    expect(harness.themes).toHaveLength(0);
    expect(pipeline().isConfigured()).toBe(false);
  });

  it("keeps the original one-controller bundle when registerModel is absent", async () => {
    pipeline().reset();
    const harness = createFakeContext({ registerModel: false });
    const bundle = createCreatorBundle({
      creatorSkillsRoot: CREATOR_SKILLS_ROOT,
      environment: {},
    });

    await bundle.register(harness.context as unknown as CreatorBundleContext);

    expect(harness.controllers).toEqual([CreatorController]);
    expect(harness.models).toHaveLength(0);
    expect(harness.effects).toHaveLength(4);
    expect(harness.themes).toEqual([CREATOR_THEME]);
    expect(pipeline().isConfigured()).toBe(false);
  });

  it("registers harness_improve with an effect disposer when the host exposes a tool registry", async () => {
    pipeline().reset();
    const harness = createFakeContext({ registerModel: true });
    const registered: unknown[] = [];
    (harness.context as Record<string, unknown>).tools = {
      register(tool: unknown): () => void {
        registered.push(tool);
        return () => {
          const index = registered.indexOf(tool);
          if (index >= 0) registered.splice(index, 1);
        };
      },
    };
    const bundle = createCreatorBundle({
      creatorSkillsRoot: CREATOR_SKILLS_ROOT,
      environment: {},
    });
    await bundle.register(harness.context as unknown as CreatorBundleContext);
    expect(registered).toHaveLength(1);
    expect(registered[0]).toBeInstanceOf(HarnessImproveTool);
    expect((registered[0] as HarnessImproveTool).requiresApproval).toBe(false);
    while (harness.effects.length) harness.effects.pop()!();
    expect(registered).toHaveLength(0);
  });
});
