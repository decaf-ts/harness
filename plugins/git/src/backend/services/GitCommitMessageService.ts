import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  GIT_COMMIT_PATHS_MAX,
  GIT_COMMIT_PATHS_MAX_BYTES,
  GIT_SUGGEST_DIFF_LIMIT,
  isGitHash,
  relativePathProblem,
  type GitMessageSuggestion,
  type GitPullRequestSuggestion,
  type GitSuggestInfo,
} from "../../shared/contracts.js";
import {
  GitForbiddenError,
  GitNotFoundError,
  GitUnavailableError,
  GitUpstreamError,
  GitValidationError,
} from "../../shared/errors.js";
import type { GitTargetOptions } from "../workspace-gate.js";
import { resolveTarget } from "../workspace-gate.js";
import {
  rangeDiffArgv,
  rangeSubjectsArgv,
  verifyCommitArgv,
} from "../git-parsers.js";
import {
  buildPullRequestPrompt,
  splitPullRequestSuggestion,
} from "../pull-request.js";
import type { GitRepositoryService } from "./GitRepositoryService.js";
import type { GitSettingsService } from "./GitSettingsService.js";

/** A resolved provider/model pair. */
export interface CommitModelRoute {
  provider: string;
  model: string;
}

/** Minimal view of one LLM stream chunk. */
interface LlmChunkLike {
  type?: string;
  text?: string;
  reason?: string;
}

/** Minimal view of the server LLM selector. */
interface LlmLike {
  stream(
    request: Record<string, unknown>,
    onChunk: (chunk: LlmChunkLike) => void | Promise<void>,
    ...args: unknown[]
  ): Promise<{ message?: { content?: unknown }; finishReason?: string }>;
  defaultSelectionSnapshot?: { provider: string; model: string };
  resolveSelection?: (requested?: {
    provider?: string;
    model?: string;
  }) => { provider?: string; model?: string };
  provider?: string;
  modelName?: string;
}

/**
 * @description Parse a `provider/model` selection
 * @summary The first slash splits the pair, so a model id may carry slashes.
 * @param {unknown} value - configured selection.
 * @return {CommitModelRoute | undefined} the parsed route, or undefined.
 * @function parseModelRoute
 */
export function parseModelRoute(value: unknown): CommitModelRoute | undefined {
  if (typeof value !== "string") return undefined;
  const at = value.indexOf("/");
  if (at <= 0 || at === value.length - 1) return undefined;
  return { provider: value.slice(0, at), model: value.slice(at + 1) };
}

/**
 * @description Cut a diff to the model's character budget
 * @param {string} diff - the unified diff.
 * @return {string} the diff, cut with a marker past the limit.
 * @function truncateDiff
 */
export function truncateDiff(diff: string): string {
  return diff.length <= GIT_SUGGEST_DIFF_LIMIT
    ? diff
    : `${diff.slice(0, GIT_SUGGEST_DIFF_LIMIT)}\n...(diff truncated)`;
}

/**
 * @description Build the commit-message prompt
 * @param {readonly string[]} files - changed file paths.
 * @param {string} diff - the change diff.
 * @return {string} the prompt text.
 * @function buildCommitPrompt
 */
export function buildCommitPrompt(
  files: readonly string[],
  diff: string
): string {
  const cut = truncateDiff(diff);
  return [
    "Write ONE git commit message for the change below.",
    "Rules: imperative mood; a subject line of at most 72 characters; optionally a blank line and a short body;",
    "follow Conventional Commits (type(scope): subject) when the change fits one; reply with the message ONLY,",
    "no quotes, no code fences, no commentary.",
    "",
    `Files (${files.length}):`,
    ...files.slice(0, 50).map((file) => `- ${file}`),
    "",
    "Diff:",
    cut === "" ? "(no textual diff: new or binary files only)" : cut,
  ].join("\n");
}

/**
 * @description Strip fences and quotes a model may wrap the message in
 * @param {string} text - raw model text.
 * @return {string} the cleaned message.
 * @function cleanMessage
 */
export function cleanMessage(text: string): string {
  return text
    .trim()
    .replace(/^```[a-z]*\n?|\n?```$/g, "")
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();
}

function defaultRouteOf(llm: LlmLike): CommitModelRoute | undefined {
  const snapshot = llm.defaultSelectionSnapshot;
  if (snapshot && snapshot.provider && snapshot.model) {
    return { provider: snapshot.provider, model: snapshot.model };
  }
  try {
    const resolved = llm.resolveSelection?.();
    if (resolved?.provider && resolved.model) {
      return { provider: resolved.provider, model: resolved.model };
    }
  } catch {
    // Fall through to the active provider fields.
  }
  if (
    typeof llm.provider === "string" &&
    llm.provider !== "" &&
    typeof llm.modelName === "string" &&
    llm.modelName !== ""
  ) {
    return { provider: llm.provider, model: llm.modelName };
  }
  return undefined;
}

/**
 * @description Suggest a commit message or a pull request text
 * @summary Registered as `harness-git-message`. Reads the server LLM selector
 * through `ctx.llm` semantics (`Service.get("harness-llm")`), never sets a
 * session id, offers no tools, cuts the diff at 12000 characters and limits the
 * call to 60000 ms. Both the commit message and the pull request texts use the
 * same switch and model; it never commits and creates nothing.
 * @class GitCommitMessageService
 * @extends Service
 */
@service("harness-git-message")
export class GitCommitMessageService extends Service {
  private llmOverride?: { value: unknown };

  constructor() {
    super();
  }

  /**
   * @description Replace the LLM seam (test and embedding hook)
   * @param {unknown} llm - the LLM-like object, or undefined to simulate an unavailable service.
   * @return {void}
   * @method
   */
  useLlm(llm: unknown): void {
    this.llmOverride = { value: llm };
  }

  /**
   * @description Remove the LLM override
   * @return {void}
   * @method
   */
  clearLlmOverride(): void {
    this.llmOverride = undefined;
  }

  private llm(): LlmLike | undefined {
    if (this.llmOverride !== undefined) {
      return this.llmOverride.value as LlmLike | undefined;
    }
    try {
      return Service.get("harness-llm") as unknown as LlmLike;
    } catch {
      return undefined;
    }
  }

  private repository(): GitRepositoryService {
    return Service.get<GitRepositoryService>("harness-git-repository");
  }

  private settingsService(): GitSettingsService {
    return Service.get<GitSettingsService>("harness-git-settings");
  }

  /**
   * @description Report whether message generation is enabled and a model is reachable
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitSuggestInfo>} enabled and available flags.
   * @method
   */
  async info(...args: MaybeContextualArg<any>): Promise<GitSuggestInfo> {
    const { log } = (await this.logCtx(args, "info", true)).for(this.info);
    const settings = await this.settingsService().get(...args);
    const llm = this.llm();
    const available =
      llm !== undefined && typeof llm.stream === "function";
    log.debug("Read commit message availability", { available });
    return { enabled: settings.commitAiEnabled, available };
  }

  /**
   * @description Generate one commit message from the changes that would be committed
   * @summary With no selection the staged changes are used, else the unstaged ones, else the
   * untracked files. `includeUnstaged` uses every change (diff from HEAD) and `paths` uses
   * exactly those files (diff from HEAD restricted to them).
   * @param {string} workspaceId - registered workspace id.
   * @param {GitTargetOptions & { includeUnstaged?: boolean; paths?: readonly string[] }} [options] - repository/worktree selection and what to describe.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitMessageSuggestion>} the message and the model used.
   * @method
   */
  async suggest(
    workspaceId: string,
    options: GitTargetOptions & { includeUnstaged?: boolean; paths?: readonly string[] } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitMessageSuggestion> {
    const { log } = (await this.logCtx(args, "suggest", true)).for(
      this.suggest
    );
    const settings = await this.settingsService().get(...args);
    if (!settings.commitAiEnabled) {
      throw new GitForbiddenError("commit message generation is turned off");
    }
    const { llm, route } = this.model(settings.commitModel);
    const repository = this.repository();
    const status = await repository.status(workspaceId, options, ...args);
    if (!status.isRepo) {
      throw new GitNotFoundError("The workspace is not a git repository");
    }
    const entries = status.entries;
    const staged = entries.filter(
      (entry) => entry.xy[0] !== " " && entry.xy[0] !== "?"
    );
    const unstaged = entries.filter(
      (entry) => entry.xy !== "??" && entry.xy[1] !== " " && entry.xy[1] !== "?"
    );
    const untracked = entries.filter((entry) => entry.xy === "??");
    if (options.paths !== undefined && options.includeUnstaged === true) {
      throw new GitValidationError("paths and includeUnstaged cannot be used together");
    }
    let focus: { files: readonly { path: string }[]; diff: string };
    if (options.paths !== undefined) {
      const paths = this.selectedPaths(options.paths);
      for (const path of paths) {
        if (!entries.some((entry) => entry.path === path)) {
          throw new GitValidationError(`path is not changed: ${path}`);
        }
      }
      focus = { files: paths.map((path) => ({ path })), diff: await this.rangeDiff(workspaceId, options, paths) };
    } else if (options.includeUnstaged === true) {
      if (entries.length === 0) throw new GitValidationError("no pending changes");
      focus = { files: entries, diff: await this.rangeDiff(workspaceId, options) };
    } else {
      if (staged.length === 0 && unstaged.length === 0 && untracked.length === 0) {
        throw new GitValidationError("no pending changes");
      }
      focus =
        staged.length > 0
          ? {
              files: staged,
              diff: (
                await repository.diff(
                  workspaceId,
                  undefined,
                  true,
                  options,
                  ...args
                )
              ).diff,
            }
          : unstaged.length > 0
            ? {
                files: unstaged,
                diff: (
                  await repository.diff(
                    workspaceId,
                    undefined,
                    false,
                    options,
                    ...args
                  )
                ).diff,
              }
            : { files: untracked, diff: "" };
    }
    const prompt = buildCommitPrompt(
      focus.files.map((entry) => entry.path),
      focus.diff
    );
    const text = await this.streamPrompt(llm, route, prompt);
    const message = cleanMessage(text);
    if (message === "") {
      throw new GitUpstreamError("the model returned no message");
    }
    log.info("Suggested a git commit message", { model: route.model });
    return { message, provider: route.provider, model: route.model };
  }

  /**
   * @description Generate a pull request title and description from the branch
   * @summary Uses the same model and switch as the commit message: refuses
   * with 403 when `commitAiEnabled` is off, before any call. Sends the
   * subjects of `from..head`, the unified diff of `from...head` (cut at 12000
   * characters) and the present description as the form to fill, and splits
   * the answer into a title of one line and a description.
   * @param {string} workspaceId - registered workspace id.
   * @param {GitPullRequestSuggestRequest} request - `from`, `head` and the present description.
   * @param {GitTargetOptions} [options] - repository/worktree selection.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GitPullRequestSuggestion>} the split texts and the model used.
   * @throws {GitForbiddenError} (403) when `commitAiEnabled` is off.
   * @throws {GitUnavailableError} (503) when no model is reachable or configured.
   * @throws {GitValidationError} (400) for a hash that is not the form of a commit or is not here.
   * @throws {GitNotFoundError} (404) outside a repository or for an unknown workspace.
   * @throws {GitUpstreamError} (502) when the model fails or answers nothing.
   * @method
   */
  async suggestPullRequest(
    workspaceId: string,
    request: { from: string; head: string; description: string },
    options: GitTargetOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<GitPullRequestSuggestion> {
    const { log } = (await this.logCtx(args, "suggestPullRequest", true)).for(
      this.suggestPullRequest
    );
    const settings = await this.settingsService().get(...args);
    if (!settings.commitAiEnabled) {
      throw new GitForbiddenError("commit message generation is turned off");
    }
    const { llm, route } = this.model(settings.commitModel);
    if (!isGitHash(request.from) || !isGitHash(request.head)) {
      throw new GitValidationError("from and head must be commit hashes");
    }
    const repository = this.repository();
    const runner = repository.gitRunner;
    const target = await resolveTarget(runner, workspaceId, options);
    if (target === null) {
      throw new GitNotFoundError("The workspace is not a git repository");
    }
    const [fromResult, headResult] = await Promise.all([
      runner.run(verifyCommitArgv(request.from), target.checkoutRoot, {
        read: true,
        ...(options.signal !== undefined ? { signal: options.signal } : {}),
      }),
      runner.run(verifyCommitArgv(request.head), target.checkoutRoot, {
        read: true,
        ...(options.signal !== undefined ? { signal: options.signal } : {}),
      }),
    ]);
    if (fromResult.exitCode !== 0 || headResult.exitCode !== 0) {
      throw new GitValidationError("from and head must be commits of this repository");
    }
    const [subjectsResult, diffResult] = await Promise.all([
      runner.run(
        rangeSubjectsArgv(request.from, request.head),
        target.checkoutRoot,
        {
          read: true,
          ...(options.signal !== undefined ? { signal: options.signal } : {}),
        }
      ),
      runner.run(
        rangeDiffArgv(request.from, request.head),
        target.checkoutRoot,
        {
          read: true,
          ...(options.signal !== undefined ? { signal: options.signal } : {}),
        }
      ),
    ]);
    if (subjectsResult.exitCode !== 0 || diffResult.exitCode !== 0) {
      throw new GitUpstreamError("the branch could not be read");
    }
    const subjects = subjectsResult.stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const prompt = buildPullRequestPrompt(
      subjects,
      truncateDiff(diffResult.stdout),
      request.description
    );
    const text = await this.streamPrompt(llm, route, prompt);
    const split = splitPullRequestSuggestion(text);
    if (split.title === "") {
      throw new GitUpstreamError("the model returned no text");
    }
    log.info("Suggested a pull request text", { model: route.model });
    return {
      title: split.title,
      description: split.description,
      provider: route.provider,
      model: route.model,
    };
  }

  /** Validates the `paths` list of a suggestion and returns it unchanged. */
  private selectedPaths(raw: unknown): string[] {
    if (!Array.isArray(raw)) throw new GitValidationError("paths must be a list of paths");
    if (raw.length === 0) throw new GitValidationError("paths must not be empty");
    if (raw.length > GIT_COMMIT_PATHS_MAX) {
      throw new GitValidationError(`paths must have at most ${GIT_COMMIT_PATHS_MAX} entries`);
    }
    let bytes = 0;
    const paths: string[] = [];
    for (const value of raw) {
      const problem = relativePathProblem(value);
      if (problem !== null) throw new GitValidationError(problem);
      bytes += Buffer.byteLength(value as string) + 1;
      if (bytes > GIT_COMMIT_PATHS_MAX_BYTES) {
        throw new GitValidationError(`paths must be at most ${GIT_COMMIT_PATHS_MAX_BYTES} bytes in total`);
      }
      paths.push(value as string);
    }
    return paths;
  }

  /** `git diff HEAD` of the selected changes (every change or the named paths). */
  private async rangeDiff(
    workspaceId: string,
    options: GitTargetOptions,
    paths?: readonly string[]
  ): Promise<string> {
    const runner = this.repository().gitRunner;
    const target = await resolveTarget(runner, workspaceId, options);
    if (target === null) {
      throw new GitNotFoundError("The workspace is not a git repository");
    }
    const argv = [
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--no-color",
      "-U3",
      "HEAD",
      ...(paths && paths.length > 0 ? ["--", ...paths] : []),
    ];
    const result = await runner.run(argv, target.checkoutRoot, {
      read: true,
      ...(options.signal !== undefined ? { signal: options.signal } : {}),
    });
    if (result.exitCode !== 0) {
      throw new GitUpstreamError(result.stderr.trim() || "git diff failed");
    }
    return result.stdoutTruncated ? result.stdout.slice(0, GIT_SUGGEST_DIFF_LIMIT) : result.stdout;
  }

  /** Choose the LLM seam and the model route, or refuse with 503. */
  private model(commitModel: string): {
    llm: LlmLike & { stream: NonNullable<LlmLike["stream"]> };
    route: CommitModelRoute;
  } {
    const llm = this.llm();
    if (llm === undefined || typeof llm.stream !== "function") {
      throw new GitUnavailableError("the harness LLM service is unavailable");
    }
    const route = parseModelRoute(commitModel) ?? defaultRouteOf(llm);
    if (
      route === undefined ||
      typeof route.provider !== "string" ||
      route.provider === "" ||
      typeof route.model !== "string" ||
      route.model === ""
    ) {
      throw new GitUnavailableError(
        "cannot resolve a model for commit messages"
      );
    }
    return { llm: llm as LlmLike & { stream: NonNullable<LlmLike["stream"]> }, route };
  }

  /** Call the model once over one prompt and return the raw text. */
  private async streamPrompt(
    llm: LlmLike & { stream: NonNullable<LlmLike["stream"]> },
    route: CommitModelRoute,
    prompt: string
  ): Promise<string> {
    let text = "";
    try {
      const response = await llm.stream(
        {
          provider: route.provider,
          model: route.model,
          messages: [
            {
              id: randomUUID(),
              role: "user",
              content: prompt,
            },
          ],
          signal: AbortSignal.timeout(60000),
        },
        (chunk) => {
          if (chunk?.type === "text-delta" && typeof chunk.text === "string") {
            text += chunk.text;
          } else if (chunk?.type === "finish" && chunk.reason === "error") {
            throw new GitUpstreamError("the model ended with an error");
          }
        }
      );
      if (text === "" && response?.finishReason === "error") {
        throw new GitUpstreamError("the model ended with an error");
      }
      if (text === "" && typeof response?.message?.content === "string") {
        text = response.message.content;
      }
    } catch (error: unknown) {
      if (error instanceof GitUpstreamError) throw error;
      throw new GitUpstreamError(
        error instanceof Error ? error.message : String(error)
      );
    }
    return text;
  }
}
