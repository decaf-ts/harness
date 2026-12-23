import { readlink, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { LlmCore } from "@decaf-ts/harness/llm";
import type { CliToolCall, CliVerdict } from "./CliDriver";

/** Longest command shown in the reason of an approval. */
const MAX_SHOWN = 200;
/** Links followed to find where a write lands, so that a loop of links ends. */
const MAX_LINKS = 32;

type SandboxPolicy = Parameters<LlmCore["isSandboxData"]>[0] & { mode: string };

/** The services of the harness the gate asks. */
interface GateServices {
  "harness-permissions": { apply(sessionId: string): Promise<unknown> };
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
  core?: Pick<LlmCore, "assertSandboxWrite" | "isSandboxData">;
  /** Reads a service of the harness by name. */
  lookup(name: string): unknown;
}

/**
 * @description The two questions a CLI asks before it runs a tool
 * @interface CliGate
 * @category Providers
 */
export interface CliGate {
  /** Decides one tool, and asks the person when the sandbox mode does not. */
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
 * @summary Each call reads the sandbox mode of the conversation again. `danger-full-access` allows
 * everything. In the other modes a tool that only reads passes; a write to the data of the server is
 * denied without asking; in `workspace-write` a write inside the workspace passes, by the same rule
 * as the tools of the harness; every command, every other write and every tool whose driver does not
 * say what it does is asked to the person. A doubt denies or asks, never allows: a service that does
 * not answer denies.
 * @param {CliGateOptions} options - the conversation.
 * @return {CliGate} the gate.
 * @function createCliGate
 * @category Providers
 */
export function createCliGate(options: CliGateOptions): CliGate {
  const { sessionId, cwd, core } = options;
  const service = <N extends keyof GateServices>(name: N) => options.lookup(name) as GateServices[N];
  const deny = (message: string): CliVerdict => ({ allowed: false, message });

  const policyOf = async (): Promise<SandboxPolicy> => {
    // The mode of the conversation lives in memory and the CLI does not know about it.
    await service("harness-permissions").apply(sessionId);
    return service("harness-sandbox-policy").resolve({ sessionId, workspaceRoot: cwd });
  };

  const isData = async (policy: SandboxPolicy, path: string): Promise<boolean> => {
    if (!core) throw new Error("the sandbox rules are not available");
    return core.isSandboxData(policy, path);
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

  /** Whether a write inside the workspace passes by the rule of the tools of the harness. */
  const inside = async (policy: SandboxPolicy, path: string): Promise<boolean> => {
    try {
      await core!.assertSandboxWrite(
        { resolve: () => policy as never },
        { sessionId, workspaceRoot: cwd },
        [{ path, subject: `"${path}"` }]
      );
      return true;
    } catch {
      return false;
    }
  };

  const write = async (policy: SandboxPolicy, call: CliToolCall): Promise<CliVerdict> => {
    const { path, guarded = [] } = call;
    // `..` after a link, `~` and a relative path may land elsewhere than they read.
    if (!path || !isAbsolute(path) || path.split(/[\\/]/).includes("..")) {
      return deny(`${call.name} was refused: give an absolute file path without ".."`);
    }
    const target = await landing(path);
    if ((await isData(policy, target)) || (await isData(policy, path))) {
      return deny(`${call.name} was refused: ${path} is data of the harness and is not writable`);
    }
    if (policy.mode !== "workspace-write") {
      return ask(call, `Write while the sandbox mode is "${policy.mode}": ${path}`);
    }
    const configures = [path, target].some((entry) =>
      relative(cwd, entry)
        .split(/[\\/]/)
        .some((part) => guarded.includes(part.toLowerCase()))
    );
    if (configures) return ask(call, `Write to a file that configures the program: ${path}`);
    if (await inside(policy, target)) return { allowed: true };
    return ask(call, `Write outside the session workspace: ${path}`);
  };

  return {
    async gate(call) {
      try {
        const policy = await policyOf();
        if (policy.mode === "danger-full-access" || call.access === "read") {
          return { allowed: true };
        }
        if (call.access === "write") return await write(policy, call);
        if (call.access !== "command") {
          return await ask(call, `Use the tool "${call.name}" while the sandbox mode is "${policy.mode}"`);
        }
        const command = typeof call.input["command"] === "string" ? call.input["command"] : "";
        return await ask(
          call,
          `Run a command without isolation while the sandbox mode is "${policy.mode}"` +
            (command ? `: ${command.slice(0, MAX_SHOWN)}` : "")
        );
      } catch {
        return deny(`${call.name} was refused: nobody could decide it`);
      }
    },

    async forbids(call) {
      if (call.access !== "write") return undefined;
      try {
        const policy = await policyOf();
        if (policy.mode === "danger-full-access" || !call.path) return undefined;
        const path = resolve(cwd, call.path);
        if ((await isData(policy, await landing(path))) || (await isData(policy, path))) {
          return `${call.name} was refused: ${call.path} is data of the harness and is not writable`;
        }
        return undefined;
      } catch {
        return `${call.name} was refused: nobody could decide it`;
      }
    },
  };
}
