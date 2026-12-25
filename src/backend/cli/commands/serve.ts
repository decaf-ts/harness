import { Command } from "commander";
import type { HarnessServer } from "../../server/bootstrap";
import { writeOut } from "../output";
import {
  bootCliRuntime,
  parseAdapterOption,
  parseIntOption,
  serverUrl,
  type CliRuntimeOptions,
} from "../runtime";

interface ServerCommandOptions {
  port?: string;
  host?: string;
  profile?: string;
  persistence?: string;
  dataDir?: string;
  alias?: string;
  enablePlugin?: string[];
  disablePlugin?: string[];
  patch?: boolean;
}

function collect(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}

function addServerOptions(command: Command): Command {
  return command
    .option("-p, --port <port>", "TCP port to bind")
    .option("-H, --host <host>", "interface to bind")
    .option("--persistence <adapter>", 'persistence adapter: "fs" or "ram"')
    .option("--data-dir <path>", "persistence root for the fs adapter")
    .option("--alias <alias>", "persistence adapter alias")
    .option(
      "--enable-plugin <name>",
      "allowlist an installed plugin (repeatable)",
      collect,
      [] as string[]
    )
    .option(
      "--disable-plugin <name>",
      "disable an installed plugin (repeatable)",
      collect,
      [] as string[]
    )
    .option("--no-patch", "skip the harness patch overlay");
}

function toRuntimeOptions(
  profile: string,
  options: ServerCommandOptions
): CliRuntimeOptions {
  return {
    profile: options.profile ?? profile,
    port: parseIntOption(options.port, "--port"),
    host: options.host,
    persistence: parseAdapterOption(options.persistence),
    persistenceRoot: options.dataDir,
    alias: options.alias,
    enabledPlugins:
      options.enablePlugin && options.enablePlugin.length
        ? options.enablePlugin
        : undefined,
    disabledPlugins:
      options.disablePlugin && options.disablePlugin.length
        ? options.disablePlugin
        : undefined,
    patchPath: options.patch === false ? false : undefined,
  };
}

function waitForShutdown(server: HarnessServer): Promise<void> {
  return new Promise<void>((resolve) => {
    let closing = false;
    const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
      if (closing) return;
      closing = true;
      writeOut(`harness: received ${signal}, shutting down`);
      try {
        await server.close();
        writeOut("harness: stopped");
      } finally {
        resolve();
      }
    };
    process.once("SIGINT", () => void shutdown("SIGINT"));
    process.once("SIGTERM", () => void shutdown("SIGTERM"));
    process.once("SIGHUP", () => void shutdown("SIGHUP"));
  });
}

async function startServer(
  profile: string,
  options: ServerCommandOptions
): Promise<void> {
  const server = await bootCliRuntime(toRuntimeOptions(profile, options));
  await server.listen();
  writeOut(`harness ${server.profile.name} listening on ${serverUrl(server)}`);
  await waitForShutdown(server);
}

export function serveCommand(): Command {
  const command = addServerOptions(
    new Command()
      .name("serve")
      .description("boot the harness backend server (headless API, no web surface)")
  );
  command.option("--profile <name>", "built-in profile to mount", "base");
  return command.action(async (options: ServerCommandOptions) => {
    await startServer("base", options);
  });
}

export function webCommand(): Command {
  const command = addServerOptions(
    new Command()
      .name("web")
      .description("boot the harness web server (backend API + SSE web surface)")
  );
  return command.action(async (options: ServerCommandOptions) => {
    await startServer("web", options);
  });
}
