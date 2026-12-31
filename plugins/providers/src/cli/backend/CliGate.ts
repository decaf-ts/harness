import { existsSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { LlmCore } from "@decaf-ts/harness/llm";
import type {
  CliAnswers,
  CliAskUser,
  CliQuestion,
  CliToolCall,
  CliVerdict,
} from "./CliDriver";
import { isInsideFolder, resolveWorkspaceGit } from "./git-folder";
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
  "harness-interactions": {
    askQuestions(
      sessionId: string,
      questions: unknown[],
      options?: { signal?: AbortSignal }
    ): Promise<{ answers: Array<{ selected?: string[]; custom?: string }> }>;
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
  /** Asks the person a question of the CLI; `undefined` when nobody can answer. */
  askUser: CliAskUser;
}

/** The answer of one question as the program reads it: the labels, then the custom text, joined by ", ". */
function answerText(answer: { selected?: string[]; custom?: string } | undefined): string {
  const parts = Array.isArray(answer?.selected) ? [...answer.selected] : [];
  const custom = answer?.custom;
  if (typeof custom === "string" && custom.length > 0) parts.push(custom);
  return parts.join(", ");
}

/** The names of a failure raised across the plugin boundary, where its class is not imported. */
function failureNames(error: unknown): string[] {
  const known = error as { constructor?: { name?: unknown }; name?: unknown } | null;
  return [known?.constructor?.name, known?.name].filter(
    (name): name is string => typeof name === "string" && name.length > 0 && name !== "Error"
  );
}

/** Whether the failure says no person can be asked from this session. */
export function questionUnavailable(error: unknown): boolean {
  return failureNames(error).some(
    (name) =>
      name === "InteractionDelegatedError" ||
      name === "UserQuestionError" ||
      name === "QuestionUnavailableError"
  );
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

/** Every path a call changes: `paths` for one or more files, `path` for the one-file shape. */
function targetsOf(call: CliToolCall): string[] {
  if (Array.isArray(call.paths)) return call.paths;
  return call.path === undefined ? [] : [call.path];
}

/**
 * @description Decide the tools of a CLI for one conversation
 * @summary Each call reads the mode of the conversation again, by {@link cliPermission}. A review
 * conversation (its `harness-task-flow` says it reads only) decides everything first and asks nobody:
 * a read passes, a command only while its text has no shell metacharacter and the reading list of
 * `reviewDenial` allows it, and every other tool is refused with the review text. A write to
 * the persistence root of the server, or to any path that may land elsewhere than it reads, is denied
 * in every mode, without asking; a write of one or more files is refused whole, and the refusal names
 * the path at fault. Full access allows the rest; the other modes deny all the data of the server,
 * its home included. In the other modes a tool that only reads passes and every other one that
 * reaches the gate is asked to the person: which ones reach it is the mode of the program. A call
 * marked `byMode` is decided by the gate itself under the mode: a write whose real targets are all
 * inside the workspace passes in `edits` and `auto`, and any other write is asked about once, naming
 * every real place. A write to the git folder of the workspace asks in `edits`; in `auto` it passes
 * for a plain checkout that the profile opened, while the hooks folder and the git `config` and
 * `config.worktree` files stay read only and ask, and a worktree or a git folder outside the
 * workspace asks as well. When git does not answer and the workspace has a `.git` entry, every
 * byMode write asks. A doubt denies or asks, never
 * allows: a service that does not answer denies. The
 * questions of the CLI are asked through `harness-interactions` here too: `askUser` encodes each
 * answer as the program reads it (labels, then custom text, joined by ", ") and answers `undefined`
 * when the session is delegated or no surface can answer.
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

  /** One path of a write as text a person reads: quoted and escaped when the sandbox rules are here. */
  const pathText = (path: unknown): string =>
    core ? core.shownPath(String(path)) : JSON.stringify(String(path));

  /** Why a write may not happen in any mode. */
  const unwritable = async (call: CliToolCall): Promise<string | undefined> => {
    const paths = targetsOf(call);
    if (paths.length === 0) {
      return `${call.name} was refused: give an absolute file path without ".."`;
    }
    // `..` after a link, `~` and a relative path may land elsewhere than they read.
    for (const path of paths) {
      if (typeof path !== "string" || !isAbsolute(path) || path.split(/[\\/]/).includes("..")) {
        return `${call.name} was refused: ${pathText(path)} is not an absolute file path without ".."`;
      }
    }
    if (!core) throw new Error("the sandbox rules are not available");
    const policy = { ...sandbox(), mode: "danger-full-access" as const };
    for (const path of paths) {
      const real = await core.realTarget(path);
      if (await core.isSandboxData(policy, path)) {
        const link = real === path ? "" : `, through the link in ${core.shownPath(path)}`;
        return `${call.name} was refused: ${core.shownPath(real)} is data of the harness and is not writable${link}`;
      }
    }
    return undefined;
  };

  /** Why a write to the data the mode of a policy protects may not happen. */
  const serverData = async (call: CliToolCall, policy: SandboxPolicy): Promise<string | undefined> => {
    if (!core) throw new Error("the sandbox rules are not available");
    for (const path of targetsOf(call)) {
      const real = await core.realTarget(path);
      if (await core.isSandboxData(policy, path)) {
        const link = real === path ? "" : `, through the link in ${core.shownPath(path)}`;
        return `${call.name} was refused: ${core.shownPath(real)} is data of the harness and is not writable${link}`;
      }
    }
    return undefined;
  };

  /** Whether every real target of a write stays inside the workspace of the policy. */
  const inWorkspace = async (call: CliToolCall, policy: SandboxPolicy): Promise<boolean> => {
    if (!core) throw new Error("the sandbox rules are not available");
    const paths = targetsOf(call);
    if (paths.length === 0) return false;
    const roots = await Promise.all(
      [policy.workspaceRoot, ...(policy.additionalWritableRoots ?? [])].map((root) =>
        core.realTarget(root)
      )
    );
    for (const path of paths) {
      const real = await core.realTarget(path);
      if (!roots.some((root) => isInsideFolder(root, real))) return false;
    }
    return true;
  };

  /** Whether a byMode write touches the git folder that the mode of the conversation asks about. */
  const gitAsks = async (call: CliToolCall, mode: "edits" | "auto"): Promise<boolean> => {
    if (!core) throw new Error("the sandbox rules are not available");
    const git = await resolveWorkspaceGit(cwd).catch(() => undefined);
    // Fail closed: with a `.git` entry but no answer from git, ask about every byMode write.
    if (!git) return existsSync(join(cwd, ".git"));
    const targets = await Promise.all(targetsOf(call).map((path) => core.realTarget(path)));
    const hooks = targets.some((target) => isInsideFolder(git.hooks, target));
    const config = targets.some(
      (target) =>
        isInsideFolder(git.config, target) || isInsideFolder(git.configWorktree, target)
    );
    const inGit = targets.some(
      (target) =>
        isInsideFolder(git.dir, target) ||
        isInsideFolder(git.commonDir, target) ||
        isInsideFolder(git.entry, target)
    );
    if (mode === "edits") return hooks || inGit;
    return hooks || config || (inGit && !git.inside);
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

  /**
   * Asks once for the real place of every file of a write, and refuses when a link leads elsewhere
   * after the answer.
   */
  const askWrite = async (call: CliToolCall, mode: string): Promise<CliVerdict> => {
    if (!core) throw new Error("the sandbox rules are not available");
    const paths = targetsOf(call);
    if (paths.length === 0) throw new Error("the sandbox rules are not available");
    const targets: Array<{ path: string; real: string }> = [];
    for (const path of paths) targets.push({ path, real: await core.realTarget(path) });
    const places = targets.map(({ path, real }) => {
      const link = real === path ? "" : `, through the link in ${core.shownPath(path)}`;
      return `${core.shownPath(real)}${link}`;
    });
    const verdict = await ask(
      call,
      `Write while the sandbox mode is "${mode}": ${places.join("; ")}`
    );
    if (!verdict.allowed) return verdict;
    for (const { path, real } of targets) {
      if ((await core.realTarget(path)) !== real) {
        return deny(`${call.name} was refused: the path no longer leads to the place that was approved`);
      }
    }
    return verdict;
  };

  /** Asks the harness the questions of the CLI; a delegated session or one with no surface is nobody. */
  const askUser: CliAskUser = async (questions: CliQuestion[], signal?: AbortSignal) => {
    let interactions: GateServices["harness-interactions"] | undefined;
    try {
      interactions = service("harness-interactions");
    } catch {
      interactions = undefined;
    }
    if (!interactions?.askQuestions) return undefined;
    try {
      const result = await interactions.askQuestions(
        sessionId,
        questions,
        signal ? { signal } : {}
      );
      const answers = Array.isArray(result?.answers) ? result.answers : [];
      const keyed: CliAnswers = {};
      questions.forEach((question, index) => {
        keyed[question.question] = answerText(answers[index]);
      });
      return keyed;
    } catch (error: unknown) {
      if (questionUnavailable(error)) return undefined;
      throw error;
    }
  };

  return {
    permission,
    askUser,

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
          if (why) return deny(why);
          if (
            call.byMode === true &&
            (allowed === "edits" || allowed === "auto") &&
            (await inWorkspace(call, policy)) &&
            !(await gitAsks(call, allowed))
          ) {
            return { allowed: true };
          }
          return await askWrite(call, mode);
        }
        if (call.access !== "command") {
          return await ask(call, `Use the tool "${call.name}" while the sandbox mode is "${mode}"`);
        }
        const command = typeof call.input["command"] === "string" ? call.input["command"] : "";
        const isolation = call.withoutIsolation === false ? "" : " without isolation";
        return await ask(
          call,
          `Run a command${isolation} while the sandbox mode is "${mode}"` +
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
