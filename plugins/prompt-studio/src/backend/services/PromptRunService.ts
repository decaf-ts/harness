import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { redactSensitiveText } from "@decaf-ts/harness-plugin-sdk/shared";
import { promptStudioRunsAtOnce } from "../../shared/config.js";
import type {
  PromptStudioCompletionView,
  PromptStudioParams,
  PromptStudioUsage,
} from "../../shared/contracts.js";
import {
  PromptStudioConflictError,
  PromptStudioNotFoundError,
  PromptStudioUnprocessableError,
} from "../../shared/errors.js";
import { maxTemperatureFor } from "../../shared/params.js";
import { PromptStudioCompletion } from "../../shared/models/PromptStudioCompletion.js";
import { PROMPT_STUDIO_CHANGED_EVENT } from "../updates/PromptStudioSource.js";
import { buildRunRequest, sendableParams } from "./compose.js";
import {
  cloneJson,
  PromptStudioService,
} from "./PromptStudioService.js";

const log = Logging.for("HarnessPromptStudioRuns");

/** Usage of an answer when it reported tokens; an all-zero count means no usage arrived. */
function answerUsage(answered: any): PromptStudioUsage | undefined {
  const raw = answered?.usage;
  if (!raw || typeof raw !== "object") return undefined;
  const usage = raw as PromptStudioUsage;
  const counted =
    Number(usage.inputTokens ?? 0) +
    Number(usage.outputTokens ?? 0) +
    Number(usage.cacheReadTokens ?? 0) +
    Number(usage.cacheWriteTokens ?? 0) +
    Number(usage.reasoningTokens ?? 0);
  return Math.max(counted, Number(usage.totalTokens ?? 0)) > 0
    ? usage
    : undefined;
}

function sanitize(
  error: unknown,
  apiKey?: string
): string {
  let message = error instanceof Error ? error.message : String(error);
  if (apiKey && apiKey.trim().length) {
    message = message.split(apiKey.trim()).join("[redacted]");
  }
  return redactSensitiveText(message) ?? "The model call failed";
}

/**
 * @description Prompt Studio completions: queue, gate, provider call, cost and recovery
 * @summary Registered as `harness-prompt-studio-runs`. At most
 * {@link promptStudioRunsAtOnce} calls run at once (the operator setting
 * `PROMPT_STUDIO__RUNS_AT_ONCE`, default 4); the rest stay queued. Each
 * completion asks the call gate before it starts, streams through the chosen
 * provider and model only, records its cost once and announces every state
 * change on the `PromptStudio` update source.
 * @class PromptRunService
 * @extends Service
 * @category Plugins
 */
@service("harness-prompt-studio-runs")
export class PromptRunService extends Service {
  private readonly pending: string[] = [];
  private readonly running = new Map<string, AbortController>();
  private readonly executions = new Set<Promise<void>>();
  private readonly cancelled = new Set<string>();
  private readonly locks = new Map<string, Promise<void>>();
  private lastTimestamp = 0;
  private stopped = false;
  private recovery?: Promise<number>;

  constructor() {
    super();
  }

  private prompts(): PromptStudioService {
    return Service.get<PromptStudioService>("harness-prompt-studio");
  }

  private nextTimestamp(): number {
    const now = Date.now();
    this.lastTimestamp = Math.max(now, this.lastTimestamp + 1);
    return this.lastTimestamp;
  }

  private emitChanged(promptId: string): void {
    let bus: any;
    try {
      bus = Service.get<any>("harness-event-bus");
    } catch {
      return;
    }
    void Promise.resolve(
      bus.dispatch(PROMPT_STUDIO_CHANGED_EVENT, { promptId })
    ).catch(() => undefined);
  }

  private serializeCompletion<T>(id: string, work: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(id) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(work);
    this.locks.set(
      id,
      run.then(
        () => undefined,
        () => undefined
      )
    );
    return run;
  }

  /**
   * @description Create a queued completion of a prompt
   * @param {string} promptId - the prompt.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<PromptStudioCompletionView>} the queued completion.
   */
  async generate(
    promptId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioCompletionView> {
    const { log: logger } = (await this.logCtx(args, "generate", true)).for(
      this.generate
    );
    const prompts = this.prompts();
    const completion = await prompts.composeAndCreate(
      promptId,
      async (prompt, composed) => {
        const provider = (prompt.provider ?? "").trim();
        const model = (prompt.model ?? "").trim();
        if (!provider || !model) {
          throw new PromptStudioUnprocessableError(
            "The prompt needs a provider and a model"
          );
        }
        if (!composed.hasContent) {
          throw new PromptStudioUnprocessableError(
            "The prompt has no content to send"
          );
        }
        prompts.assertProviderAllowed(provider);
        const gate = Service.get<any>("harness-llm-call-gate");
        const stop = await gate.check({
          projectId: prompt.projectId,
          provider,
          runId: prompt.id,
        });
        if (stop) {
          throw new PromptStudioConflictError(
            stop.reason,
            "PromptStudioGateError"
          );
        }
        await prompts.markVersionsUsed(composed.usedVersionIds);
        const now = this.nextTimestamp();
        const row = new PromptStudioCompletion({
          id: `completion-${randomUUID()}`,
          projectId: prompt.projectId,
          promptId: prompt.id,
          status: "queued",
          provider,
          model,
          params: await this.freezeParams(prompt),
          sent: cloneJson(composed.sent),
          hash: composed.hash,
          fragments: cloneJson(composed.fragments),
          variables: cloneJson(composed.variables),
          refs: composed.refs,
          priceKnown: false,
          evaluations: [],
          createdAt: now,
          updatedAt: now,
        });
        return prompts.createCompletion(row);
      }
    );
    logger.info("Queued completion", {
      promptId,
      completionId: completion.id,
    });
    this.emitChanged(completion.promptId);
    this.pending.push(completion.id);
    setImmediate(() => this.pump());
    return prompts.completionView(completion);
  }

  /** Prepare the queue when the plugin registers. */
  activate(): void {
    this.stopped = false;
    this.recovery = undefined;
    this.cancelled.clear();
  }

  /** Freeze only the stored parameters the chosen model takes and sends. */
  private async freezeParams(prompt: {
    provider?: string;
    model?: string;
    params?: PromptStudioParams;
  }): Promise<PromptStudioParams> {
    const provider = (prompt.provider ?? "").trim();
    const model = (prompt.model ?? "").trim();
    let supported: string[] | undefined;
    let efforts: string[] = [];
    let protocol: string | undefined;
    try {
      const llm = Service.get<any>("harness-llm");
      if (typeof llm.effortsOf === "function") {
        efforts = llm.effortsOf(provider, model) ?? [];
      }
      if (typeof llm.clientFor === "function") {
        const client = await llm.clientFor(provider, model);
        try {
          protocol = (client as any)?.providerId;
          if (typeof client?.supportedParameters === "function") {
            supported = client.supportedParameters(model);
          }
        } finally {
          const shared = llm.client;
          if (
            client &&
            client !== shared &&
            typeof client.shutdown === "function"
          ) {
            await client.shutdown().catch(() => undefined);
          }
        }
      }
    } catch {
      return cloneJson(prompt.params ?? {});
    }
    return sendableParams(
      prompt.params ?? {},
      supported,
      efforts,
      maxTemperatureFor(protocol)
    );
  }

  private pump(): void {
    if (this.stopped) return;
    while (this.running.size < promptStudioRunsAtOnce() && this.pending.length) {
      const id = this.pending.shift()!;
      if (this.cancelled.has(id)) continue;
      const controller = new AbortController();
      this.running.set(id, controller);
      const execution = this.execute(id, controller)
        .catch(() => undefined)
        .finally(() => {
          this.running.delete(id);
          this.cancelled.delete(id);
          this.executions.delete(execution);
          this.pump();
        });
      this.executions.add(execution);
    }
  }

  private async finishFailed(
    row: PromptStudioCompletion,
    message: string
  ): Promise<void> {
    await this.serializeCompletion(row.id, async () => {
      const prompts = this.prompts();
      const latest = await prompts.readCompletion(row.id);
      if (
        !latest ||
        (latest.status !== "running" && latest.status !== "queued")
      ) {
        return;
      }
      await prompts.updateCompletion(
        new PromptStudioCompletion({
          ...latest,
          status: "failed",
          error: message,
          updatedAt: Date.now(),
        })
      );
    });
    this.emitChanged(row.promptId);
  }

  private apiKeyOf(client: any): string | undefined {
    try {
      const key = client?.config?.apiKey;
      return typeof key === "string" ? key : undefined;
    } catch {
      return undefined;
    }
  }

  /** Model that served the answer: the stream's reported model, else the requested one. */
  private servedModel(answered: any, requested: string): string {
    const candidates = [answered?.model, answered?.message?.model];
    for (const candidate of candidates) {
      if (typeof candidate === "string" && candidate.trim().length) {
        return candidate.trim();
      }
    }
    return requested;
  }

  private async execute(id: string, controller: AbortController): Promise<void> {
    const prompts = this.prompts();
    const initial = await prompts.readCompletion(id);
    if (!initial || initial.status !== "queued") return;
    let client: any;
    let row = initial;
    try {
      const gate = Service.get<any>("harness-llm-call-gate");
      const stop = await gate.check({
        projectId: row.projectId,
        provider: row.provider,
        runId: row.id,
      });
      if (this.cancelled.has(id) || controller.signal.aborted) return;
      if (stop) {
        await this.finishFailed(row, stop.reason);
        return;
      }
      const startedAt = this.nextTimestamp();
      const started = await this.serializeCompletion(id, async () => {
        const current = await prompts.readCompletion(id);
        if (!current || current.status !== "queued") return undefined;
        return prompts.updateCompletion(
          new PromptStudioCompletion({
            ...current,
            status: "running",
            startedAt,
            updatedAt: Date.now(),
          })
        );
      });
      if (!started || started.status !== "running") return;
      row = started;
      this.emitChanged(row.promptId);
      if (this.cancelled.has(id) || controller.signal.aborted) return;

      prompts.assertProviderAllowed(row.provider);
      const llm = Service.get<any>("harness-llm");
      client = await llm.clientFor(row.provider, row.model);
      const supported =
        typeof client?.supportedParameters === "function"
          ? client.supportedParameters(row.model)
          : undefined;
      const request = buildRunRequest(
        row.model,
        row.sent ?? [],
        row.params ?? {},
        supported,
        controller.signal,
        maxTemperatureFor((client as any)?.providerId)
      );
      const answered = await client.stream(request, () => undefined);
      if (this.cancelled.has(id) || controller.signal.aborted) return;
      const output =
        typeof answered?.message?.content === "string"
          ? answered.message.content
          : "";
      const usage = answerUsage(answered);
      let recorded: any;
      if (usage) {
        const quote = (cost: any): any =>
          typeof cost?.quote === "function"
            ? cost.quote({
                provider: row.provider,
                model: row.model,
                usage,
              })
            : undefined;
        try {
          const cost = Service.get<any>("harness-cost");
          if (cost?.collecting === false) {
            recorded = quote(cost);
          } else {
            try {
              recorded = cost.record({
                id: row.id,
                projectId: row.projectId,
                provider: row.provider,
                model: row.model,
                usage,
              });
            } catch (recordError: unknown) {
              recorded = quote(cost);
              log.warn("Could not record the completion cost", {
                completionId: row.id,
                error: sanitize(recordError),
              });
            }
          }
        } catch (error: unknown) {
          log.warn("Could not record the completion cost", {
            completionId: row.id,
            error: sanitize(error),
          });
        }
      }
      const now = Date.now();
      const priceKnown = recorded?.priceKnown === true;
      const updated = await this.serializeCompletion(id, async () => {
        const current = await prompts.readCompletion(id);
        if (!current || current.status !== "running") return undefined;
        if (this.cancelled.has(id) || controller.signal.aborted) return undefined;
        return prompts.updateCompletion(
          new PromptStudioCompletion({
            ...current,
            status: "done",
            answeredModel: this.servedModel(answered, row.model),
            output,
            ...(usage !== undefined ? { usage: cloneJson(usage) } : {}),
            priceKnown,
            ...(priceKnown
              ? {
                  cost: recorded.totalCost,
                  currency: recorded.currency,
                }
              : {}),
            durationMs: Math.max(0, now - (row.startedAt ?? now)),
            error: undefined,
            updatedAt: now,
          })
        );
      });
      if (updated) this.emitChanged(row.promptId);
    } catch (error: unknown) {
      if (this.cancelled.has(id) || controller.signal.aborted) return;
      await this.finishFailed(row, sanitize(error, this.apiKeyOf(client)));
    } finally {
      let shared: unknown;
      try {
        shared = Service.get<any>("harness-llm")?.client;
      } catch {
        shared = undefined;
      }
      if (client && client !== shared && typeof client.shutdown === "function") {
        await client.shutdown().catch(() => undefined);
      }
    }
  }

  /**
   * @description Cancel a queued or running completion
   * @param {string} id - the completion id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<PromptStudioCompletionView>} the cancelled completion.
   */
  async cancel(
    id: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PromptStudioCompletionView> {
    await this.logCtx(args, "cancel", true);
    const prompts = this.prompts();
    const exists = await prompts.readCompletion(id);
    if (!exists) {
      throw new PromptStudioNotFoundError(`Unknown completion "${id}"`);
    }
    const updated = await this.serializeCompletion(id, async () => {
      const current = await prompts.readCompletion(id);
      if (!current) {
        throw new PromptStudioNotFoundError(`Unknown completion "${id}"`);
      }
      if (current.status !== "queued" && current.status !== "running") {
        throw new PromptStudioConflictError(
          `Completion "${id}" is ${current.status} and cannot be cancelled`
        );
      }
      this.cancelled.add(id);
      const at = this.pending.indexOf(id);
      if (at >= 0) this.pending.splice(at, 1);
      const controller = this.running.get(id);
      if (controller) controller.abort();
      return prompts.updateCompletion(
        new PromptStudioCompletion({
          ...current,
          status: "cancelled",
          updatedAt: Date.now(),
        })
      );
    });
    this.emitChanged(updated.promptId);
    return prompts.completionView(updated);
  }

  /**
   * @description Mark every queued or running completion as interrupted at server start
   * @summary Runs once per boot before the server listens.
   * @return {Promise<number>} how many rows were changed.
   */
  async recoverInterrupted(): Promise<number> {
    if (!this.recovery) {
      this.recovery = this.interruptLive();
    }
    return this.recovery;
  }

  private async interruptLive(): Promise<number> {
    const prompts = this.prompts();
    const rows = await prompts.allCompletions();
    const affected = new Set<string>();
    let count = 0;
    for (const row of rows) {
      if (row.status !== "queued" && row.status !== "running") continue;
      await prompts.updateCompletion(
        new PromptStudioCompletion({
          ...row,
          status: "interrupted",
          updatedAt: Date.now(),
        })
      );
      affected.add(row.promptId);
      count += 1;
    }
    for (const promptId of affected) this.emitChanged(promptId);
    return count;
  }

  /** Stop the queue when the plugin or server stops; live rows become `interrupted`. */
  async stop(): Promise<void> {
    this.stopped = true;
    this.pending.length = 0;
    for (const controller of this.running.values()) controller.abort();
    await Promise.allSettled([...this.executions]);
    try {
      await this.interruptLive();
    } catch (error: unknown) {
      log.warn("Could not interrupt live completions on stop", {
        error: sanitize(error),
      });
    }
    this.cancelled.clear();
  }
}
