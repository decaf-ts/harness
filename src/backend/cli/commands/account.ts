import { resolve } from "node:path";
import { Command } from "commander";
import { CliError } from "../errors";
import { writeOut } from "../output";
import {
  cliServices,
  parseAdapterOption,
  withCliRuntime,
  type CliRuntimeOptions,
} from "../runtime";

interface AccountSetOptions {
  username?: string;
  persistence?: string;
  dataDir?: string;
  alias?: string;
  profile?: string;
}

function readStdinText(): Promise<string> {
  return new Promise<string>((resolveText, rejectText) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk: string) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolveText(data));
    process.stdin.on("error", (error) => rejectText(error));
    process.stdin.resume();
  });
}

function readHiddenLine(promptText: string): Promise<string> {
  return new Promise<string>((resolveLine, rejectLine) => {
    const stdin = process.stdin;
    process.stderr.write(promptText);
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const finish = (error?: Error): void => {
      stdin.removeListener("data", onData);
      stdin.setRawMode?.(false);
      stdin.pause();
      process.stderr.write("\n");
      if (error) rejectLine(error);
      else resolveLine(value);
    };
    const onData = (chunk: string): void => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          finish();
          return;
        }
        if (char === "\u0003") {
          finish(new CliError("Aborted", "CliUsageError", 1));
          return;
        }
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        if (char === "\u001b") continue;
        value += char;
      }
    };
    stdin.on("data", onData);
  });
}

function validatePassword(password: string): string {
  if (password.length < 8 || password.length > 200) {
    throw new CliError(
      "A password of 8 to 200 characters is required",
      "CliUsageError",
      1
    );
  }
  return password;
}

/**
 * @description Read the new password: twice on a terminal, once from standard input
 * @summary Never from an argument or an environment variable, and never echoed
 * on a terminal.
 * @return {Promise<string>} the typed password.
 * @function readAccountPassword
 * @category CLI
 */
export async function readAccountPassword(): Promise<string> {
  if (process.stdin.isTTY) {
    const first = await readHiddenLine("Password: ");
    const second = await readHiddenLine("Repeat password: ");
    if (first !== second) {
      throw new CliError("The passwords do not match", "CliUsageError", 1);
    }
    return validatePassword(first);
  }
  const text = await readStdinText();
  const line = text.replace(/\r?\n$/, "").split(/\r?\n/, 1)[0] ?? "";
  if (!line) {
    throw new CliError("A password is required on standard input", "CliUsageError", 2);
  }
  return validatePassword(line);
}

function toRuntime(options: AccountSetOptions): CliRuntimeOptions {
  return {
    profile: options.profile ?? "base",
    persistence: parseAdapterOption(options.persistence),
    persistenceRoot: options.dataDir,
    alias: options.alias,
    enabledPlugins: [],
  };
}

/**
 * @description `harness account` command: creates the account or replaces its password
 * @summary The password is typed twice on a terminal or read from standard
 * input, never from an argument or the environment. Writes through
 * `AccountService` of the booted runtime, with `listens: false`, so a running
 * server on the same data folder applies it within a second.
 * @return {Command} the command.
 * @function accountCommand
 * @category CLI
 */
export function accountCommand(): Command {
  const command = new Command()
    .name("account")
    .description("create the account of this harness or replace its password");

  command.addCommand(
    new Command()
      .name("set")
      .description(
        "create the account or replace its password (password typed on a terminal or read from standard input)"
      )
      .option("--username <name>", "user name of the account (required when creating it)")
      .option("--persistence <adapter>", 'persistence adapter: "fs" or "ram"')
      .option("--data-dir <path>", "persistence root for the fs adapter")
      .option("--alias <alias>", "persistence adapter alias")
      .option("--profile <name>", "built-in profile to mount", "base")
      .action(async (options: AccountSetOptions) => {
        const password = await readAccountPassword();
        await withCliRuntime(toRuntime(options), async (server) => {
          const { accounts } = cliServices();
          const result = await accounts.setAccount({
            username: options.username,
            password,
          });
          const folder = resolve(server.config.persistence.root);
          writeOut(
            `${
              result.created ? "Created" : "Updated"
            } the account "${result.username}" in ${folder}`
          );
        });
      })
  );

  command.action(() => {
    command.help();
  });

  return command;
}
