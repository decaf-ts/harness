import { readlink, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import type { LlmCore } from "@decaf-ts/harness/llm";
import type { CliToolCall, CliVerdict } from "./CliDriver";
import { cliPermission, type CliPermission, type CliPresetRule } from "./permission";

/** Longest command shown in the reason of an approval. */
const MAX_SHOWN = 200;
/** Links followed to find where a write lands, so that a loop of links ends. */
const MAX_LINKS = 32;

type SandboxPolicy = Parameters<LlmCore["isSandboxData"]>[0] & { mode: string };

/** The services of the harness the gate asks. */
interface GateServices {
  "harness-permissions": {
    readonly humanWidening?: boolean;
    apply(sessionId: string): Promise<unknown>;
    effective(sessionId: string): Promise<{ preset: string; selected: boolean }>;
    resolve(name: string): CliPresetRule;
  };
  "harness-sandbox-policy": {
    resolve(request: { sessionId: string; workspaceRoot: string }): SandboxPolicy;
  };
  "harness-approval-broker": {
    request(request: object): Promise<boolean | { approved: boolean }>;
  };
}

/**
 * @description What a gate needs of one conversation
 * @interface CliGateOptions
 * @category Providers
 */
export interface CliGateOptions {
  /** Id of the conversation of the harness. */
  sessionId: string;
  /** Folder of its workspace. */
  cwd: string;
  /** The host's `@decaf-ts/harness/llm` module, which holds the decision about a write. */
  core?: Pick<LlmCore, "isSandboxData">;
  /** Reads a service of the harness by name. */
  lookup(name: string): unknown;
}

/**
 * @description The questions a CLI asks before it runs a tool
 * @interface CliGate
 * @category Providers
 */
export interface CliGate {
  /** What the mode of the conversation lets the CLI do, read now. */
  permission(): Promise<CliPermission>;
  /** Decides one tool, and asks the person when the mode does not. */
  gate(call: CliToolCall): Promise<CliVerdict>;
  /** Why a tool may not run whatever the rules of the CLI say; `undefined` when they may decide. */
  forbids(call: CliToolCall): Promise<string | undefined>;
}

/** Where a write to a path lands, also through a link whose target does not exist yet. */
async function landing(path: string, links = 0): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    // it does not exist, or one of its links leads nowhere
  }
  const parent = dirname(path);
  if (parent === path) return path;
  const folder = await landing(parent, links);
  const link = await readlink(join(folder, basename(path))).catch(() => undefined);
  if (link === undefined) return join(folder, basename(path));
  if (links >= MAX_LINKS) throw new Error("too many links");
  return landing(resolve(folder, link), links + 1);
}

/** Waits for an answer until the CLI stops waiting for it. */
function untilStopped<T>(answer: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return answer;
  return new Promise<T>((done, fail) => {
    const stopped = () => fail(new Error("the CLI stopped waiting"));
    signal.addEventListener("abort", stopped, { once: true });
    answer.then(done, fail).finally(() => signal.removeEventListener("abort", stopped));
  });
}

/**
 * @description Decide the tools of a CLI for one conversation
 * @summary Each call reads the mode of the conversation again, by {@link cliPermission}. A write to
 * the data of the server, or to a path that may land elsewhere than it reads, is denied in every
 * mode, without asking. Full access allows the rest. In the other modes a tool that only reads passes
 * and every other one that reaches the gate is asked to the person: which ones reach it is the mode of
 * the program. A doubt denies or asks, never allows: a service that does not answer denies.
 * @param {CliGateOptions} options - the conversation.
 * @return {CliGate} the gate.
 * @function createCliGate
 * @category Providers
 */
export function createCliGate(options: CliGateOptions): CliGate {
  const { sessionId, cwd, core } = options;
  const service = <N extends keyof GateServices>(name: N) => options.lookup(name) as GateServices[N];
  const deny = (message: string): CliVerdict => ({ allowed: false, message });

  const sandbox = (): SandboxPolicy =>
    service("harness-sandbox-policy").resolve({ sessionId, workspaceRoot: cwd });

  const permission = async (): Promise<CliPermission> => {
    const presets = service("harness-permissions");
    // The mode of the conversation lives in memory and the CLI does not know about it.
    await presets.apply(sessionId);
    const { preset, selected } = await presets.effective(sessionId);
    return cliPermission(presets.resolve(preset), selected, presets.humanWidening === true);
  };

  /** Why a write may not happen in any mode. */
  const unwritable = async (call: CliToolCall): Promise<string | undefined> => {
    const { path } = call;
    // `..` after a link, `~` and a relative path may land elsewhere than they read.
    if (!path || !isAbsolute(path) || path.split(/[\\/]/).includes("..")) {
      return `${call.name} was refused: give an absolute file path without ".."`;
    }
    if (!core) throw new Error("the sandbox rules are not available");
    const policy = sandbox();
    const data =
      (await core.isSandboxData(policy, await landing(path))) ||
      (await core.isSandboxData(policy, path));
    return data
      ? `${call.name} was refused: ${path} is data of the harness and is not writable`
      : undefined;
  };

  const ask = async (call: CliToolCall, reason: string): Promise<CliVerdict> => {
    if (call.signal?.aborted) return deny(`${call.name} was not run: the answer was stopped`);
    const answer = await untilStopped(
      service("harness-approval-broker").request({
        call: { id: call.id, name: call.name, args: call.input },
        tool: { name: call.name, description: "A tool of the CLI of this computer", parameters: {} },
        sessionId,
        reason,
      }),
      call.signal
    );
    const approved = answer === true || (typeof answer === "object" && answer?.approved === true);
    return approved ? { allowed: true } : deny(`${call.name} was not approved`);
  };

  return {
    permission,

    async gate(call) {
      try {
        if (call.access === "write") {
          const why = await unwritable(call);
          if (why) return deny(why);
        }
        // Read last: nothing that takes time comes between the mode and what it decides.
        const allowed = await permission();
        if (allowed === "full" || call.access === "read") return { allowed: true };
        const { mode } = sandbox();
        if (call.access === "write") {
          return await ask(call, `Write while the sandbox mode is "${mode}": ${call.path}`);
        }
        if (call.access !== "command") {
          return await ask(call, `Use the tool "${call.name}" while the sandbox mode is "${mode}"`);
        }
        const command = typeof call.input["command"] === "string" ? call.input["command"] : "";
        return await ask(
          call,
          `Run a command without isolation while the sandbox mode is "${mode}"` +
            (command ? `: ${command.slice(0, MAX_SHOWN)}` : "")
        );
      } catch {
        return deny(`${call.name} was refused: nobody could decide it`);
      }
    },

    async forbids(call) {
      if (call.access !== "write") return undefined;
      try {
        return await unwritable(call);
      } catch {
        return `${call.name} was refused: nobody could decide it`;
      }
    },
  };
}
