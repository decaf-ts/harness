import { Service } from "@decaf-ts/core";
import {
  bootstrapHarnessServer,
  env,
  envStringArray,
  resolveEnabledPlugins,
  resolvePersistenceRoot,
  type AgentLoopService,
  type HarnessBootstrapOptions,
  type HarnessPersistenceAdapter,
  type HarnessServer,
  type LlmSelector,
  type PluginLoaderService,
  type AccountService,
  type SessionLogService,
  type SkillRegistryService,
  type ToolRegistry,
} from "../server";
import { asCliError, CliError } from "./errors";

export interface CliRuntimeOptions {
  profile?: string;
  persistence?: HarnessPersistenceAdapter;
  persistenceRoot?: string;
  alias?: string;
  port?: number;
  host?: string;
  pluginRoots?: string[];
  enabledPlugins?: string[];
  disabledPlugins?: string[];
  patchPath?: string | false;
  /** `false` for a command that never listens, so nobody can answer a question. */
  listens?: boolean;
}

export interface CliServices {
  sessions: SessionLogService;
  agents: AgentLoopService;
  llm: LlmSelector;
  skills: SkillRegistryService;
  tools: ToolRegistry;
  loader: PluginLoaderService;
  accounts: AccountService;
}

export function resolveBootstrapOptions(
  options: CliRuntimeOptions = {}
): HarnessBootstrapOptions {
  const adapter = options.persistence ?? env.persistence.adapter;
  return {
    profile: options.profile ?? env.harness.profile,
    port: options.port ?? env.harness.port,
    host: options.host ?? env.harness.host,
    persistence: {
      adapter,
      root: options.persistenceRoot ?? resolvePersistenceRoot(),
      alias: options.alias ?? env.persistence.alias,
      watch: env.persistence.watch,
    },
    pluginRoots: options.pluginRoots ?? envStringArray(env.plugins.roots),
    enabledPlugins:
      options.enabledPlugins ??
      resolveEnabledPlugins(envStringArray(env.plugins.enabled)),
    disabledPlugins:
      options.disabledPlugins ?? envStringArray(env.plugins.disabled),
    patchPath: options.patchPath,
    listens: options.listens,
  };
}

export async function bootCliRuntime(
  options: CliRuntimeOptions = {}
): Promise<HarnessServer> {
  try {
    return await bootstrapHarnessServer(resolveBootstrapOptions(options));
  } catch (error) {
    throw asCliError(error, "Failed to boot the harness runtime", "CliBootError");
  }
}

export async function withCliRuntime<T>(
  options: CliRuntimeOptions,
  work: (server: HarnessServer) => Promise<T>
): Promise<T> {
  const server = await bootCliRuntime({ ...options, listens: false });
  try {
    return await work(server);
  } finally {
    try {
      await server.close();
    } catch {
      // shutdown failures must not mask the command result
    }
  }
}

export function cliServices(): CliServices {
  return {
    sessions: Service.get<SessionLogService>("harness-sessions"),
    agents: Service.get<AgentLoopService>("harness-agents"),
    llm: Service.get<LlmSelector>("harness-llm"),
    skills: Service.get<SkillRegistryService>("harness-skills"),
    tools: Service.get<ToolRegistry>("harness-tools"),
    loader: Service.get<PluginLoaderService>("harness-plugins"),
    accounts: Service.get<AccountService>("harness-account"),
  };
}

export async function activateModel(
  llm: LlmSelector,
  provider?: string,
  model?: string
): Promise<void> {
  if (!provider && !model) return;
  try {
    if (provider) {
      await llm.selectProvider(
        provider as Parameters<LlmSelector["selectProvider"]>[0],
        model ? { model } : {}
      );
      return;
    }
    if (model) {
      await llm.selectProvider(llm.provider, { model });
    }
  } catch (error) {
    throw asCliError(error, "Failed to select the requested model", "CliModelError");
  }
}

export function serverUrl(server: Pick<HarnessServer, "host" | "port">): string {
  const host = server.host === "0.0.0.0" || server.host === "" ? "127.0.0.1" : server.host;
  return `http://${host}:${server.port}`;
}

async function readStdin(): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk: string) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data.trim()));
    process.stdin.on("error", (error) => reject(error));
    process.stdin.resume();
  });
}

export async function resolvePrompt(parts: readonly string[]): Promise<string> {
  const text = parts.join(" ").trim();
  if (text) return text;
  const stdin = process.stdin;
  if (!stdin || stdin.isTTY) {
    throw new CliError(
      "No prompt provided. Pass a prompt or pipe one on stdin.",
      "CliUsageError",
      2
    );
  }
  const piped = await readStdin();
  if (!piped) {
    throw new CliError(
      "No prompt provided on stdin.",
      "CliUsageError",
      2
    );
  }
  return piped;
}

export function parseIntOption(value: string | undefined, name: string): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new CliError(
      `Expected a non-negative integer for ${name}, received "${value}"`,
      "CliUsageError",
      2
    );
  }
  return parsed;
}

export function parseAdapterOption(
  value: string | undefined
): HarnessPersistenceAdapter | undefined {
  if (value === undefined) return undefined;
  if (value !== "fs" && value !== "ram") {
    throw new CliError(
      `Expected persistence adapter "fs" or "ram", received "${value}"`,
      "CliUsageError",
      2
    );
  }
  return value;
}
