import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, ModelService } from "@decaf-ts/core";
import type { LlmCore } from "@decaf-ts/harness/llm";
import { DEFAULT_PERMISSION_PRESETS } from "../../../../../src/backend/core/interaction/PermissionPresetService";
import * as llmCore from "../../../../../src/backend/core/llm/public";
import { CliService, type CliDependencies } from "../../../src/cli/backend/CliService";
import type { CliDriver } from "../../../src/cli/backend/CliDriver";
import { CliProfile } from "../../../src/cli/shared/models/CliProfile";
import { CliProvider } from "../../../src/cli/shared/models/CliProvider";
import { CliSession } from "../../../src/cli/shared/models/CliSession";
import { bootRam, newSelector, resetProviderPersistenceCaches } from "../support";
import {
  EMPTY_SEARCH_PATH,
  installFakeClaude,
  type FakeClaude,
} from "../../../../../tests/integration/server/fixtures/fake-claude";
import {
  installFakeCodex,
  type FakeCodex,
} from "../../../../../tests/integration/server/fixtures/fake-codex";

/** One line of the log of the processes. */
export interface LogLine {
  message: string;
  meta?: Record<string, unknown>;
}

/** A `CliService` over the RAM adapter, with a real model selector and nothing of this computer. */
export interface CliBench {
  service: CliService;
  /** Starts a new service over the same rows, as a restart does. */
  restart(more?: CliDependencies): Promise<CliService>;
  llm: ReturnType<typeof newSelector>;
  secrets: Map<string, string>;
  log: LogLine[];
  /** A temporary folder. */
  root: string;
  /** Puts a fake `claude` on `PATH`; until then there is none. */
  install(): FakeClaude;
  /** Puts a fake `codex` on `PATH`; until then there is none. */
  installCodex(): FakeCodex;
  close(): Promise<void>;
}

/** Detaches the models of the CLIs from the adapter of an earlier test. */
function resetCaches(): void {
  resetProviderPersistenceCaches();
  for (const row of [CliProvider, CliProfile, CliSession]) {
    (ModelService.forModel(row as never) as unknown as { _repository?: unknown })._repository =
      undefined;
  }
}

/** Makes a {@link CliBench}. Its environment has only a home, a `PATH` and what the test adds. */
export async function openBench(
  clis?: CliDependencies["clis"],
  variables: Record<string, string> = {}
): Promise<CliBench> {
  const root = mkdtempSync(join(tmpdir(), "harness-cli-unit-"));
  const real = { ...process.env };
  const setEnvironment = (values: NodeJS.ProcessEnv) => {
    for (const name of Object.keys(process.env)) delete process.env[name];
    Object.assign(process.env, values);
  };
  setEnvironment({
    HOME: join(root, "home"),
    HARNESS__HOME: join(root, "harness"),
    PATH: EMPTY_SEARCH_PATH,
    ...variables,
  });
  const { adapter, alias } = await bootRam();
  resetCaches();
  const llm = newSelector();
  const secrets = new Map<string, string>();
  const log: LogLine[] = [];
  const note = (message: string, meta?: object) =>
    void log.push({ message, meta: meta as Record<string, unknown> });
  const deps: CliDependencies = {
    harnessHome: join(root, "harness"),
    llm: llm as never,
    llmCore: llmCore as unknown as LlmCore,
    registerLlmProvider: (contribution) => llm.registerProvider(contribution as never),
    secrets: {
      store: async (name, value) => void secrets.set(name, value),
      retrieve: async (name) => secrets.get(name) as string,
      exists: async (name) => secrets.has(name),
      delete: async (name) => void secrets.delete(name),
    },
    log: { info: note, warn: note },
    ...(clis ? { clis } : {}),
  };
  const bench: CliBench = {
    service: new CliService(),
    restart: async (more) => {
      await bench.service.dispose();
      bench.service = new CliService();
      await bench.service.attach({ ...deps, ...more });
      return bench.service;
    },
    llm,
    secrets,
    log,
    root,
    install: () => {
      const fake = installFakeClaude(join(root, "bin"));
      process.env.PATH = fake.searchPath;
      return fake;
    },
    installCodex: () => {
      const fake = installFakeCodex(join(root, "bin-codex"));
      process.env.PATH = fake.searchPath;
      return fake;
    },
    close: async () => {
      await bench.service.dispose();
      setEnvironment(real);
      await adapter.shutdown();
      Adapter.unregister(alias);
      resetCaches();
      rmSync(root, { recursive: true, force: true });
    },
  };
  await bench.service.attach(deps);
  return bench;
}

/** A driver of a program that is not a real one: `sh` is on every `PATH`. */
export function otherDriver(more: Partial<CliDriver> = {}): CliDriver {
  return {
    id: "other",
    command: "sh",
    status: async () => ({ installed: true, version: "1.0", signedIn: true, account: "me" }),
    models: async () => [
      { id: "small", reasoningEfforts: ["low", "high"] },
      { id: "large", contextWindow: 200_000 },
    ],
    usage: async () => ({
      status: "ok",
      windows: [{ kind: "5h", usedPercent: 10, remainingPercent: 90, resetsAt: null }],
      stale: false,
    }),
    async *turn(request) {
      yield { type: "text", text: `${request.model}: ${request.prompt}` };
      yield { type: "usage", inputTokens: 1, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 };
    },
    ...more,
  };
}

/**
 * A `harness-permissions` over the real presets: the conversation is on `preset()`, which the
 * person chose unless `chosen` says otherwise.
 */
export function fakePermissions(preset: () => string, chosen: () => boolean = () => true) {
  return {
    humanWidening: true,
    apply: async () => preset(),
    effective: async () => ({ preset: preset(), selected: chosen() }),
    resolve: (name: string) => DEFAULT_PERMISSION_PRESETS[name],
  };
}
