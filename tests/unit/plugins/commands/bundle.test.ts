/**
 * The custom commands plugin on, off and on again, seen by one dispatcher: the contract between both is
 * `src/backend/server/services/commandSource.ts`.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, ModelService, Repository, Service } from "@decaf-ts/core";
import manifest from "../../../../plugins/commands/package.json";
import { commandsBundle } from "../../../../plugins/commands/src/backend/bundle";
import { CustomCommandsController } from "../../../../plugins/commands/src/backend/custom.controller";
import type { CustomCommandService } from "../../../../plugins/commands/src/backend/custom.service";
import { CustomCommandRecord } from "../../../../plugins/commands/src/backend/models/CustomCommandRecord";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import type { HarnessRegistry } from "../../../../src/backend/core/registry/HarnessRegistry";
import "../../../../src/backend/core/registry/HarnessRegistry";
import { normalizePluginCapabilities, restrictBundleContext } from "../../../../src/backend/plugins/capabilities";
import { CommandRegistry } from "../../../../src/backend/plugins/commands/CommandRegistry";
import { ContributionRegistry } from "../../../../src/backend/plugins/contributions/ContributionRegistry";
import { createPluginContext } from "../../../../src/backend/plugins/contributions/context";
import {
  CommandDispatcherService,
  type CommandDispatcherDependencies,
} from "../../../../src/backend/server/services/CommandDispatcherService";
import {
  COMMAND_HOST_SERVICE,
  COMMAND_SOURCE_SERVICE,
  commandHost,
  type CommandSource,
} from "../../../../src/backend/server/services/commandSource";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const alias = `commands-bundle-${randomUUID()}`;
let root: string;
let adapter: HarnessFilesystemAdapter;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "commands-bundle-"));
  adapter = new HarnessFilesystemAdapter({ user: "harness", rootDir: join(root, "data"), watch: false }, alias);
  await adapter.initialize();
  Adapter.setCurrent(alias);
  Repository.forModel(CustomCommandRecord, alias);
});
afterAll(async () => {
  await adapter.shutdown();
  Adapter.unregister(alias);
  await rm(root, { recursive: true, force: true });
});

describe("the plugin on and off", () => {
  it("gives its commands only while it is on, and keeps what was saved", async () => {
    const registry = Service.get<HarnessRegistry>("harness-registry");
    const contributions = new ContributionRegistry();
    const removeHost = registry.provide(
      COMMAND_HOST_SERVICE,
      { ...commandHost(contributions), folder: join(root, "commands") },
      "@decaf-ts/harness"
    );
    const mounted = new Set<unknown>();
    const mount = (value: unknown) => {
      mounted.add(value);
      return () => void mounted.delete(value);
    };
    const turnOn = async (): Promise<() => void> => {
      const effects: Array<() => unknown> = [];
      const context = createPluginContext(
        {
          registry,
          bus: {}, tools: {}, prompts: {}, skills: {},
          effect: (dispose: () => unknown) => void effects.push(dispose),
          registerModel: mount,
          registerController: mount,
        } as never,
        contributions,
        "commands"
      );
      const granted = normalizePluginCapabilities(manifest.decaf.plugin.capabilities);
      await commandsBundle.register(restrictBundleContext(context, granted) as never);
      return () => {
        while (effects.length) effects.pop()!();
      };
    };
    const dispatcher = new CommandDispatcherService({
      contributions,
      loader: { commands: new CommandRegistry(), status: async () => [] },
      source: () => registry.serviceProviders(COMMAND_SOURCE_SERVICE).at(-1)?.value as CommandSource | undefined,
    } as unknown as CommandDispatcherDependencies);
    const names = async () => (await dispatcher.list()).map(({ name }) => name);

    expect(await names()).toEqual([]);
    let turnOff = await turnOn();
    expect(mounted).toEqual(new Set([CustomCommandRecord, CustomCommandsController]));
    const service = Service.get<CustomCommandService>("harness-custom-commands");
    await service.create({ scope: "global", name: "mine", prompt: "x" });
    await service.create({ scope: "global", name: "quiet", prompt: "x" });
    await service.toggle({ id: "global:quiet", enabled: false });
    expect(await names()).toEqual(["mine"]);

    const revision = contributions.catalogRevision;
    turnOff();
    expect(await names()).toEqual([]);
    expect(mounted.size).toBe(0);
    // Open command menus reload on it.
    expect(contributions.catalogRevision).toBeGreaterThan(revision);
    const rows = await ModelService.forModel<CustomCommandRecord, ModelService<CustomCommandRecord>>(CustomCommandRecord)
      .select()
      .execute();
    expect(rows).toHaveLength(2);

    turnOff = await turnOn();
    expect(await names()).toEqual(["mine"]);
    expect((await service.list("global")).commands.map(({ name, enabled, origin }) => [name, enabled, origin])).toEqual([
      ["mine", true, "created"],
      ["quiet", false, "created"],
    ]);
    turnOff();
    removeHost();
  });
});
