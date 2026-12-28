import { Command } from "commander";
import {
  env,
  envStringArray,
  resolveEnabledPlugins,
  resolveHarnessHomeForRead,
} from "../../server";
import { CliError } from "../errors";
import { printJson, redact, writeOut } from "../output";

export interface ConfigSnapshot {
  harness: {
    home: string;
    host: string;
    port: number;
    profile: string;
    llm: {
      provider: string;
      baseUrl: string;
      apiKey: string;
      model: string;
      timeoutMs: number;
    };
    guard: unknown;
    auth: { token: string };
    cors: { origins: string[] };
  };
  persistence: {
    adapter: string;
    root: string;
    alias: string;
    watch: boolean;
  };
  logging: { level: string; style: boolean };
  plugins: {
    roots: string[];
    enabled: string[];
    disabled: string[];
    registries: string[];
  };
}

export function configSnapshot(): ConfigSnapshot {
  return redact({
    harness: {
      home: resolveHarnessHomeForRead(),
      host: env.harness.host,
      port: env.harness.port,
      profile: env.harness.profile,
      llm: {
        provider: env.harness.llm.provider,
        baseUrl: env.harness.llm.baseUrl,
        apiKey: env.harness.llm.apiKey,
        model: env.harness.llm.model,
        timeoutMs: env.harness.llm.timeoutMs,
      },
      guard: env.harness.guard,
      auth: { token: env.harness.auth.token },
      cors: { origins: envStringArray(env.harness.cors.origins) },
    },
    persistence: {
      adapter: env.persistence.adapter,
      root: env.persistence.root,
      alias: env.persistence.alias,
      watch: env.persistence.watch,
    },
    logging: {
      level: env.logging.level,
      style: env.logging.style,
    },
    plugins: {
      mode: env.plugins.mode,
      roots: envStringArray(env.plugins.roots),
      sourceRoots: envStringArray(env.plugins.sourceRoots),
      enabled: resolveEnabledPlugins(envStringArray(env.plugins.enabled)),
      disabled: envStringArray(env.plugins.disabled),
      registries: envStringArray(env.plugins.registries),
    },
  }) as ConfigSnapshot;
}

function readPath(source: unknown, path: string): unknown {
  const segments = path.split(".").filter(Boolean);
  let current: unknown = source;
  for (const segment of segments) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

export function configCommand(): Command {
  const command = new Command()
    .name("config")
    .description("inspect the resolved harness configuration (secrets redacted)");

  command.addCommand(
    new Command()
      .name("show")
      .description("print the resolved configuration with secrets redacted")
      .action(() => {
        printJson(configSnapshot());
      })
  );

  command.addCommand(
    new Command()
      .name("get")
      .description("print one configuration value by dot path")
      .argument("<path>", 'dot path, for example "harness.llm.provider"')
      .action((path: string) => {
        const value = readPath(configSnapshot(), path);
        if (value === undefined) {
          throw new CliError(
            `Unknown configuration path "${path}"`,
            "CliUsageError",
            2
          );
        }
        if (value !== null && typeof value === "object") {
          printJson(value);
        } else {
          writeOut(String(value));
        }
      })
  );

  command.action(() => {
    command.help();
  });

  return command;
}
