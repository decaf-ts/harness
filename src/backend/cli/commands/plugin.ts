import { Command } from "commander";
import { formatTable, printJson, writeOut } from "../output";
import {
  cliServices,
  parseAdapterOption,
  withCliRuntime,
  type CliRuntimeOptions,
} from "../runtime";

interface PluginRuntimeOptions {
  persistence?: string;
  dataDir?: string;
  alias?: string;
  profile?: string;
  enablePlugin?: string[];
  disablePlugin?: string[];
  json?: boolean;
}

function collect(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}

function toRuntime(options: PluginRuntimeOptions): CliRuntimeOptions {
  return {
    profile: options.profile ?? "base",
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
  };
}

export function pluginCommand(): Command {
  const command = new Command()
    .name("plugin")
    .description("inspect installed harness plugins");

  command.addCommand(
    new Command()
      .name("list")
      .description("list discovered plugins, their state and bundles")
      .option("--persistence <adapter>", 'persistence adapter: "fs" or "ram"')
      .option("--data-dir <path>", "persistence root for the fs adapter")
      .option("--alias <alias>", "persistence adapter alias")
      .option("--profile <name>", "built-in profile to mount", "base")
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
      .option("--json", "print the plugin statuses as JSON")
      .action(async (options: PluginRuntimeOptions) => {
        await withCliRuntime(toRuntime(options), async () => {
          const { loader } = cliServices();
          const statuses = await loader.status();
          if (options.json) {
            printJson(statuses);
            return;
          }
          writeOut(
            formatTable(statuses, [
              { header: "PLUGIN", value: (entry) => entry.name },
              { header: "VERSION", value: (entry) => entry.version },
              {
                header: "ENABLED",
                value: (entry) => (entry.enabled ? "yes" : "no"),
              },
              {
                header: "BUNDLES",
                value: (entry) => (entry.bundles ?? []).join(", "),
              },
              {
                header: "ERROR",
                value: (entry) => entry.error ?? "",
              },
            ])
          );
        });
      })
  );

  command.action(() => {
    command.help();
  });

  return command;
}
