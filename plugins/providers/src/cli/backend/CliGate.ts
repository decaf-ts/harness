import { isAbsolute } from "node:path";
import type { LlmCore } from "@decaf-ts/harness/llm";
import type { CliToolCall, CliVerdict } from "./CliDriver";
import { cliPermission, type CliPermission, type CliPresetRule } from "./permission";

/** Longest command shown in the reason of an approval. */
const MAX_SHOWN = 200;

type SandboxMode = NonNullable<Parameters<LlmCore["isSandboxData"]>[0]["mode"]>;
type SandboxPolicy = Parameters<LlmCore["isSandboxData"]>[0] & { mode: SandboxMode };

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
  core?: Pick<LlmCore, "isSandboxData" | "realTarget" | "shownPath">;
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
 * @summary Each call reads the mode of the conversation again, by {@link cliPermission}. A review
 * conversation (its `harness-task-flow` says it reads only) decides everything first and asks nobody:
 * a read passes, a command only while its text has no shell metacharacter and the reading list of
 * `reviewDenial` allows it, and every other tool is refused with the review text. A write to
 * the persistence root of the server, or to a path that may land elsewhere than it reads, is denied
 * in every mode, without asking. Full access allows the rest; the other modes deny all the data of
 * the server, its home included. In the other modes a tool that only reads passes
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
    return serverData(call, { ...sandbox(), mode: "danger-full-access" });
  };

  /** Why a write to the data the mode of a policy protects may not happen. */
  const serverData = async (call: CliToolCall, policy: SandboxPolicy): Promise<string | undefined> => {
    if (!core) throw new Error("the sandbox rules are not available");
    return (await core.isSandboxData(policy, call.path ?? ""))
      ? `${call.name} was refused: ${call.path} is data of the harness and is not writable`
      : undefined;
  };

  /** What a review allows and refuses; `undefined` when the conversation is not a review. */
  const reviewOf = async (call: CliToolCall): Promise<CliVerdict | undefined> => {
    let flow:
      | {
          readsOnly(sessionId: string): Promise<boolean>;
          reviewDenial(
            toolName: string,
            args: Record<string, unknown>
          ): string | undefined;
        }
      | undefined;
    try {
      flow = options.lookup("harness-task-flow") as typeof flow;
    } catch {
      flow = undefined;
    }
    if (!flow) return undefined;
    let reviewing: boolean;
    try {
      reviewing = await flow.readsOnly(sessionId);
    } catch {
      return deny(`${call.name} was refused: nobody could decide it`);
    }
    if (!reviewing) return undefined;
    if (call.access === "read") return { allowed: true };
    if (call.access === "command") {
      const command =
        typeof call.input["command"] === "string" ? call.input["command"] : "";
      // A shell reads this text: a quote, `$`, `*` or `\` could write an option the list refuses.
      const argv = /^[A-Za-z0-9_@%+=:,./ -]+$/.test(command)
        ? command.trim().split(/ +/)
        : undefined;
      const why = flow.reviewDenial("shell", argv ? { argv } : {});
      return why ? deny(why) : { allowed: true };
    }
    const why = flow.reviewDenial("fs_write", {});
    return why ? deny(why) : { allowed: true };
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

  /** Asks for the real place of a write, and refuses when a link leads elsewhere after the answer. */
  const askWrite = async (call: CliToolCall, mode: string): Promise<CliVerdict> => {
    if (!core || !call.path) throw new Error("the sandbox rules are not available");
    const target = await core.realTarget(call.path);
    const link = target === call.path ? "" : `, through the link in ${core.shownPath(call.path)}`;
    const verdict = await ask(
      call,
      `Write while the sandbox mode is "${mode}": ${core.shownPath(target)}${link}`
    );
    if (!verdict.allowed || (await core.realTarget(call.path)) === target) return verdict;
    return deny(`${call.name} was refused: the path no longer leads to the place that was approved`);
  };

  return {
    permission,

    async gate(call) {
      try {
        const review = await reviewOf(call);
        if (review) return review;
        if (call.access === "write") {
          const why = await unwritable(call);
          if (why) return deny(why);
        }
        // Read last: nothing that takes time comes between the mode and what it decides.
        const allowed = await permission();
        if (allowed === "full" || call.access === "read") return { allowed: true };
        const policy = sandbox();
        const { mode } = policy;
        if (call.access === "write") {
          const why = await serverData(call, policy);
          return why ? deny(why) : await askWrite(call, mode);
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
      try {
        const review = await reviewOf(call);
        if (review) return review.allowed ? undefined : review.message;
      } catch {
        return `${call.name} was refused: nobody could decide it`;
      }
      if (call.access !== "write") return undefined;
      try {
        const why = await unwritable(call);
        if (why || (await permission()) === "full") return why;
        return await serverData(call, sandbox());
      } catch {
        return `${call.name} was refused: nobody could decide it`;
      }
    },
  };
}
