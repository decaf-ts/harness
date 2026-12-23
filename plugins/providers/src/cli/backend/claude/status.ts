import { readFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { CliStatus } from "../../shared/contracts";
import type { CliConfig } from "../CliDriver";
import { claudeEnvironment } from "./environment";

/** The program may renew a login a little before its end: from here on it counts as expired. */
const RENEWAL_MARGIN_MS = 5 * 60_000;

/** Longest field kept of what the program says. */
const MAX_TEXT = 200;

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, MAX_TEXT) : undefined;
}

/**
 * @description Whether the login of a profile expired and only waits to be renewed
 * @summary Any `claude` that finds such a login renews it, and its renewal token works once: a
 * check that races a conversation signs the user out. So nothing but a conversation may start the
 * program then: ask this before any other start (state, models, quota). Of the login file it looks
 * only at the expiry and at whether there is a renewal token. Where the login is not in a file
 * (macOS), or comes from a variable or a token, the answer is no.
 * @param {CliConfig} config - how to run the program.
 * @param {number} [now] - current time in epoch milliseconds.
 * @return {Promise<boolean>} true when the program must not be started to ask.
 * @function renewalPending
 * @category Providers
 */
export async function renewalPending(
  config: Pick<CliConfig, "inherited" | "variables" | "folder" | "token">,
  now = Date.now()
): Promise<boolean> {
  const env = claudeEnvironment(config);
  if (env.CLAUDE_CODE_OAUTH_TOKEN || env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN) return false;
  const folder =
    env.CLAUDE_CONFIG_DIR || join(env.HOME || env.USERPROFILE || homedir(), ".claude");
  try {
    const file = await readFile(join(folder, ".credentials.json"), "utf8");
    const { expiresAt, refreshToken } = JSON.parse(file).claudeAiOauth;
    return typeof expiresAt === "number" && expiresAt - RENEWAL_MARGIN_MS <= now && !!refreshToken;
  } catch {
    return false;
  }
}

/**
 * @description The command that signs in to a profile, to run in a terminal of this computer
 * @param {string} [folder] - folder of the profile; none for the login of this computer.
 * @param {NodeJS.Platform} [os] - platform; on Windows the command is one of PowerShell.
 * @return {string} the command.
 * @function signInCommand
 * @category Providers
 */
export function signInCommand(folder?: string, os: NodeJS.Platform = process.platform): string {
  const login = "claude auth login";
  if (!folder) return login;
  if (os === "win32") return `$env:CLAUDE_CONFIG_DIR='${folder.replace(/'/g, "''")}'; ${login}`;
  return `CLAUDE_CONFIG_DIR='${folder.replace(/'/g, "'\\''")}' ${login}`;
}

/**
 * @description Ask the program for its version and its login
 * @summary Runs `claude --version` and `claude auth status --json` in a temporary folder, so that no
 * settings of a project come in. The second one exits with 1 when signed out and still answers, so
 * its exit code says nothing. With a login that only waits to be renewed it starts nothing.
 * @param {CliConfig} config - how to run the program.
 * @return {Promise<CliStatus>} the state; `stale`, with its reason, when the program did not tell its login.
 * @function claudeStatus
 * @category Providers
 */
export async function claudeStatus(config: CliConfig): Promise<CliStatus> {
  const known: CliStatus = { installed: true, signInCommand: signInCommand(config.folder) };
  if (await renewalPending(config)) {
    return { ...known, signedIn: true, stale: true, reason: "renewal" };
  }
  const ask = (args: string[], reason: string): Promise<string> =>
    config.processes
      .run({
        cli: "claude",
        command: config.command,
        args,
        env: claudeEnvironment(config),
        cwd: tmpdir(),
        reason,
      })
      .then(({ stdout }) => stdout)
      // The failure is in the log of the process.
      .catch(() => "");
  const [printed, answered] = await Promise.all([
    ask(["--version"], "version"),
    ask(["auth", "status", "--json"], "login state"),
  ]);
  const version = /\d+(\.\d+)+[\w.-]*/.exec(printed)?.[0].slice(0, MAX_TEXT);
  const state = { ...known, ...(version ? { version } : {}) };
  let login: Record<string, unknown> | undefined;
  try {
    login = JSON.parse(answered);
  } catch {
    // it did not answer
  }
  if (typeof login?.loggedIn !== "boolean") return { ...state, stale: true, reason: "unanswered" };
  if (!login.loggedIn) return { ...state, signedIn: false };
  const account = text(login.email);
  const organization = text(login.orgId);
  const plan = text(login.subscriptionType);
  return {
    ...state,
    signedIn: true,
    ...(account ? { account } : {}),
    ...(organization ? { organization } : {}),
    ...(plan ? { plan } : {}),
  };
}
