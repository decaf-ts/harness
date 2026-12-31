import { tmpdir } from "node:os";
import type { CliStatus } from "../../shared/contracts";
import type { CliConfig } from "../CliDriver";
import { codexEnvironment } from "./environment";
import { askCodex } from "./server";

/** Longest field kept of what the program says. */
const MAX_TEXT = 200;

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, MAX_TEXT) : undefined;
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/**
 * @description The command that signs in to a profile, to run in a terminal of this computer
 * @summary The folder of the profile is the `CODEX_HOME` of that shell; the login of this computer
 * needs none.
 * @param {string} [folder] - folder of the profile; none for the login of this computer.
 * @param {NodeJS.Platform} [os] - platform; on Windows the command is one of PowerShell.
 * @return {string} the command.
 * @function signInCommand
 * @category Providers
 */
export function signInCommand(folder?: string, os: NodeJS.Platform = process.platform): string {
  const login = "codex login";
  if (!folder) return login;
  if (os === "win32") return `$env:CODEX_HOME='${folder.replace(/'/g, "''")}'; ${login}`;
  return `CODEX_HOME='${folder.replace(/'/g, "'\\''")}' ${login}`;
}

/**
 * @description Ask the program for its version and its login
 * @summary Runs `codex --version` and `codex app-server` with `account/read` (`refreshToken:
 * false`), in a temporary folder so that no project comes in. A program that does not answer in 30
 * seconds or refuses `initialize` gives `stale` with `unanswered`, never signed out. The login file
 * is never read: the program is the only one that looks at it.
 * @param {CliConfig} config - how to run the program.
 * @return {Promise<CliStatus>} the state; `stale`, with its reason, when the program did not tell
 * its login.
 * @function codexStatus
 * @category Providers
 */
export async function codexStatus(config: CliConfig): Promise<CliStatus> {
  const known: CliStatus = { installed: true, signInCommand: signInCommand(config.folder) };
  const versionAsk = config.processes
    .run({
      cli: "codex",
      command: config.command,
      args: ["--version"],
      env: codexEnvironment(config),
      cwd: tmpdir(),
      reason: "version",
    })
    .then(({ stdout }) => /\d+(\.\d+)+[\w.-]*/.exec(stdout)?.[0]?.slice(0, MAX_TEXT))
    .catch(() => undefined);
  const loginAsk = askCodex(config, "login state", (server) =>
    server.request("account/read", { refreshToken: false })
  )
    .then((answer) => object(answer))
    .catch(() => undefined);
  const [version, answer] = await Promise.all([versionAsk, loginAsk]);
  const state: CliStatus = { ...known, ...(version ? { version } : {}) };
  if (!answer || !("account" in answer)) return { ...state, stale: true, reason: "unanswered" };
  const account = answer.account;
  if (account === null) return { ...state, signedIn: false };
  const bag = object(account);
  if (!bag || typeof bag.type !== "string") return { ...state, stale: true, reason: "unanswered" };
  if (bag.type !== "chatgpt") return { ...state, signedIn: true };
  const email = text(bag.email);
  const organization = text(bag.workspaceName);
  const plan = text(bag.planType);
  return {
    ...state,
    signedIn: true,
    ...(email ? { account: email } : {}),
    ...(organization ? { organization } : {}),
    ...(plan ? { plan } : {}),
  };
}
