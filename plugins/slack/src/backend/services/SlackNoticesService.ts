import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { beganToWaitForPerson } from "@decaf-ts/harness-plugin-sdk/shared";
import {
  SLACK_DEDUPE_WINDOW_MS,
  SLACK_MESSAGES_PER_MINUTE,
  SLACK_RETRY_DELAYS_MS,
  classifySlackFailure,
  composeSlackText,
  slackSentState,
  type SlackNoticeKind,
} from "../../shared/slack.js";
import { defaultSlackClient, type SlackClientFactory } from "./slack-client.js";

const log = Logging.for("HarnessSlackNotices");

/** Channel of the workflow run events on the harness bus. */
export const SLACK_WORKFLOW_RUN_CHANNEL = "workflow/run";

/** Event of a workflow run reaching an end state. */
const WORKFLOW_RUN_END = "workflow/run-end";

/** Event of a workflow block Notify. */
const WORKFLOW_NOTIFY = "workflow/notify";

/** Event of a workflow gate still waiting after its reminder. */
const WORKFLOW_GATE_LATE = "workflow/gate-late";

/** What the notices need of the settings row. */
export interface SlackNoticeSettings {
  enabled: boolean;
  credential: string;
  channel: string;
  waits: boolean;
  done: boolean;
  failed: boolean;
  notify: boolean;
}

/** Where the notices read the settings, resolve the key and write the last state. */
export interface SlackNoticesSettingsSource {
  get(): Promise<SlackNoticeSettings>;
  resolveKey(settings: SlackNoticeSettings): Promise<string | undefined>;
  recordState?(state: string): Promise<void>;
}

/** One task event as the notices read it. */
export interface SlackTaskEventLike {
  type?: string;
  task: {
    id: string;
    title: string;
    status: string;
    parentId?: string | null;
    waiting?: { on?: string; who?: string; why?: string };
  };
  from?: { status: string; waitingWho?: string };
}

/** Task service surface the notices listen to. */
export interface SlackTaskEventsLike {
  onTask(listener: (event: SlackTaskEventLike) => void): () => void;
}

/** The views the notices read of a workflow run. */
export interface SlackWorkflowRunLike {
  variables?: Record<string, unknown>;
  pendingOptions?: string[];
  pendingNodeId?: string;
  input?: string;
}

/** Workflow service surface the notices read. */
export interface SlackWorkflowsReader {
  getRun(runId: string): Promise<SlackWorkflowRunLike | undefined>;
  get(workflowId: string): Promise<{ name?: string } | undefined>;
}

/** Event bus surface the notices subscribe with. */
export interface SlackBusLike {
  register(
    channel: string,
    mode: string,
    handler: (payload: unknown) => unknown,
    ...args: unknown[]
  ): () => void;
}

/** What the notices attach to. */
export interface SlackNoticesDeps {
  /** Bus that carries `workflow/run`. */
  bus?: SlackBusLike;
  /** Task service that announces card changes. */
  tasks?: SlackTaskEventsLike;
  /** Workflow service that names and reads runs. */
  workflows?: SlackWorkflowsReader;
  /** Settings source; defaults to the registered settings service. */
  settings?: SlackNoticesSettingsSource;
  /** Slack client builder; defaults to the integration client. */
  client?: SlackClientFactory;
  /** Clock, for the dedupe window and the rate window. */
  now?: () => number;
  /** Trailing context handed to the bus subscription. */
  context?: unknown;
}

interface QueuedNotice {
  text: string;
  attempt: number;
}

/**
 * @description Tells the chosen Slack channel when something needs the person
 * @summary Listens to `harness-tasks` and `workflow/run`, composes one masked
 * and escaped message, dedupes the same card or run and state within 60 seconds,
 * keeps at most 20 messages a minute (joining the rest into one) and delivers
 * from an in-memory queue, one at a time, outside card work. Network failures
 * and `429` are tried again after 10 seconds, 1 minute and 5 minutes; permanent
 * Slack answers are not. Registered as `harness-slack-notices`.
 * @class SlackNoticesService
 * @extends Service
 * @category Plugins
 */
@service("harness-slack-notices")
export class SlackNoticesService extends Service {
  private deps?: SlackNoticesDeps;
  private settingsSource?: SlackNoticesSettingsSource;
  private clientFactory: SlackClientFactory = defaultSlackClient;
  private clock: () => number = () => Date.now();
  private attached = false;
  private disposers: Array<() => void> = [];
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private summaryTimer?: ReturnType<typeof setTimeout>;
  private work: Promise<void> = Promise.resolve();
  private dedupe = new Map<string, number>();
  private sentTimes: number[] = [];
  private leftOut = 0;

  constructor() {
    super();
  }

  /**
   * @description Subscribes to card and workflow events
   * @summary Idempotent: a second call first detaches the previous
   * subscriptions. Every listener returns at once; the sending happens later in
   * the in-memory queue, so a failure of Slack never holds the write of a card.
   * @param {SlackNoticesDeps} deps - bus, task service, workflows, settings and client.
   * @return {() => void} disposer that detaches and drops the timers.
   */
  attach(deps: SlackNoticesDeps): () => void {
    this.detach();
    this.deps = deps;
    this.settingsSource = deps.settings ?? (Service.get("harness-slack-settings") as unknown as SlackNoticesSettingsSource);
    this.clientFactory = deps.client ?? defaultSlackClient;
    this.clock = deps.now ?? (() => Date.now());
    this.attached = true;
    if (deps.tasks) {
      const dispose = deps.tasks.onTask((event) => {
        this.enqueue(() => this.onTaskEvent(event));
      });
      this.disposers.push(dispose);
    }
    if (deps.bus) {
      try {
        const dispose = deps.bus.register(
          SLACK_WORKFLOW_RUN_CHANNEL,
          "emit",
          (payload: unknown) => {
            this.enqueue(() => this.onWorkflowEvent(payload));
          },
          deps.context,
          { description: "Tells the Slack channel when a workflow needs the person, ends or fails." }
        );
        this.disposers.push(dispose);
      } catch (error: unknown) {
        log.warn("Slack could not subscribe to workflow events", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return () => this.detach();
  }

  /**
   * @description Unwinds the subscriptions and the timers
   * @return {void}
   */
  detach(): void {
    this.attached = false;
    for (const dispose of this.disposers.splice(0)) {
      try {
        dispose();
      } catch {
        // A listener already gone is fine.
      }
    }
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    if (this.summaryTimer) {
      clearTimeout(this.summaryTimer);
      this.summaryTimer = undefined;
    }
    this.dedupe.clear();
    this.sentTimes = [];
    this.leftOut = 0;
    this.deps = undefined;
    this.settingsSource = undefined;
  }

  /**
   * @description Waits until the queued work up to now settled
   * @summary Used by tests and by shutdown; a timer already scheduled (a
   * retry or the joined summary) is not waited for.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves when the current queue is empty.
   */
  whenIdle(...args: MaybeContextualArg<any>): Promise<void> {
    void args;
    return this.work;
  }

  private enqueue(task: () => Promise<void>): void {
    this.work = this.work
      .then(() => (this.attached ? task() : undefined))
      .catch((error: unknown) => {
        log.warn("A Slack notice failed before reaching Slack", {
          error: error instanceof Error ? error.message : String(error),
        });
      });
  }

  private async onTaskEvent(event: SlackTaskEventLike): Promise<void> {
    const task = event?.task;
    if (!task || task.parentId) return;
    let kind: SlackNoticeKind | undefined;
    let what = "";
    let reason: string | undefined;
    if (beganToWaitForPerson(event)) {
      if (task.status === "in_review") {
        kind = "waits";
        what = "Waiting for you";
        reason = task.waiting?.why;
      } else if (task.status === "blocked") {
        if (task.waiting?.on === "external") {
          kind = "failed";
          what = "Failed";
        } else {
          kind = "waits";
          what = "Waiting for you";
        }
        reason = task.waiting?.why;
      }
    } else if (task.status === "done" && event.from?.status !== "done") {
      kind = "done";
      what = "Done";
    }
    if (!kind) return;
    const text = composeSlackText({ what, title: task.title, reason });
    await this.notice(`task:${task.id}:${kind}`, kind, text);
  }

  private async onWorkflowEvent(payload: unknown): Promise<void> {
    if (!payload || typeof payload !== "object") return;
    const event = payload as Record<string, unknown>;
    const type = typeof event.type === "string" ? event.type : "";
    const runId = typeof event.runId === "string" ? event.runId : "";
    const workflowId = typeof event.workflowId === "string" ? event.workflowId : "";
    if (!runId) return;
    if (type === WORKFLOW_NOTIFY) {
      const message = typeof event.message === "string" ? event.message.trim() : "";
      if (!message) return;
      const name = await this.workflowName(workflowId);
      const text = composeSlackText({ what: name, title: message });
      await this.notice(`run:${runId}:notify`, "notify", text);
      return;
    }
    if (type === WORKFLOW_GATE_LATE) {
      if (await this.belongsToCard(runId)) return;
      const name = await this.workflowName(workflowId);
      const label = typeof event.label === "string" ? event.label.trim() : "";
      const text = composeSlackText({
        what: name,
        title: "Waiting for you",
        reason: label || undefined,
      });
      await this.notice(`run:${runId}:waits`, "waits", text);
      return;
    }
    if (type !== WORKFLOW_RUN_END) return;
    const status = typeof event.status === "string" ? event.status : "";
    const kind: SlackNoticeKind | undefined =
      status === "awaiting_human"
        ? "waits"
        : status === "succeeded"
          ? "done"
          : status === "failed" || status === "blocked"
            ? "failed"
            : undefined;
    if (!kind) return;
    if (await this.belongsToCard(runId)) return;
    const name = await this.workflowName(workflowId);
    const title = kind === "waits" ? "Waiting for you" : kind === "done" ? "Done" : "Failed";
    const error = typeof event.error === "string" ? event.error.trim() : "";
    const text = composeSlackText({
      what: name,
      title,
      reason: kind === "failed" && error ? error : undefined,
    });
    await this.notice(`run:${runId}:${kind}`, kind, text);
  }

  private async belongsToCard(runId: string): Promise<boolean> {
    try {
      const run = await this.deps?.workflows?.getRun(runId);
      const taskId = run?.variables?.["taskId"];
      return typeof taskId === "string" && taskId.trim().length > 0;
    } catch {
      return false;
    }
  }

  private async workflowName(workflowId: string): Promise<string> {
    try {
      const view = await this.deps?.workflows?.get(workflowId);
      const name = typeof view?.name === "string" ? view.name.trim() : "";
      return name || "Workflow";
    } catch {
      return "Workflow";
    }
  }

  private enabled(settings: SlackNoticeSettings, kind: SlackNoticeKind): boolean {
    if (!settings.enabled || !settings.channel?.trim() || !settings.credential?.trim()) return false;
    return Boolean(settings[kind]);
  }

  private async notice(dedupeKey: string, kind: SlackNoticeKind, text: string): Promise<void> {
    if (!this.attached || !this.settingsSource) return;
    const settings = await this.settingsSource.get();
    if (!this.enabled(settings, kind)) return;
    const now = this.clock();
    const last = this.dedupe.get(dedupeKey);
    if (last !== undefined && now - last < SLACK_DEDUPE_WINDOW_MS) return;
    this.dedupe.set(dedupeKey, now);
    this.pruneDedupe(now);
    this.sentTimes = this.sentTimes.filter((time) => now - time < SLACK_DEDUPE_WINDOW_MS);
    if (this.sentTimes.length >= SLACK_MESSAGES_PER_MINUTE) {
      this.leftOut += 1;
      this.scheduleSummary(now);
      return;
    }
    this.sentTimes.push(now);
    await this.deliver({ text, attempt: 0 });
  }

  private pruneDedupe(now: number): void {
    if (this.dedupe.size < 200) return;
    for (const [key, at] of this.dedupe) {
      if (now - at >= SLACK_DEDUPE_WINDOW_MS) this.dedupe.delete(key);
    }
  }

  private scheduleSummary(now: number): void {
    if (this.summaryTimer) return;
    const oldest = this.sentTimes[0] ?? now;
    const delay = Math.max(0, oldest + SLACK_DEDUPE_WINDOW_MS - now);
    const timer = setTimeout(() => {
      this.summaryTimer = undefined;
      this.timers.delete(timer);
      if (!this.attached) return;
      this.enqueue(() => this.flushSummary());
    }, delay);
    timer.unref?.();
    this.summaryTimer = timer;
    this.timers.add(timer);
  }

  private async flushSummary(): Promise<void> {
    const count = this.leftOut;
    this.leftOut = 0;
    if (count <= 0) return;
    const now = this.clock();
    this.sentTimes = this.sentTimes.filter((time) => now - time < SLACK_DEDUPE_WINDOW_MS);
    if (this.sentTimes.length < SLACK_MESSAGES_PER_MINUTE) this.sentTimes.push(now);
    const text = composeSlackText({
      what: "Too many notices",
      title: `${count} ${count === 1 ? "was" : "were"} left out.`,
    });
    await this.deliver({ text, attempt: 0 });
  }

  private async deliver(item: QueuedNotice): Promise<void> {
    if (!this.attached || !this.settingsSource) return;
    let settings: SlackNoticeSettings;
    try {
      settings = await this.settingsSource.get();
    } catch {
      return;
    }
    if (!settings.enabled || !settings.channel?.trim() || !settings.credential?.trim()) return;
    let key: string | undefined;
    try {
      key = await this.settingsSource.resolveKey(settings);
    } catch {
      key = undefined;
    }
    if (!key) return;
    try {
      const client = await this.clientFactory(key);
      await client.postMessage({
        channel: settings.channel.trim(),
        text: item.text,
        unfurlLinks: false,
        unfurlMedia: false,
      });
      await this.recordState(slackSentState(this.clock()));
    } catch (error: unknown) {
      const failure = classifySlackFailure(error);
      await this.recordState(failure.reason);
      if (failure.retryable && item.attempt < SLACK_RETRY_DELAYS_MS.length) {
        const delay = SLACK_RETRY_DELAYS_MS[item.attempt]!;
        const timer = setTimeout(() => {
          this.timers.delete(timer);
          if (!this.attached) return;
          this.enqueue(() => this.deliver({ ...item, attempt: item.attempt + 1 }));
        }, delay);
        timer.unref?.();
        this.timers.add(timer);
      }
    }
  }

  private async recordState(state: string): Promise<void> {
    try {
      await this.settingsSource?.recordState?.(state);
    } catch {
      // The state is the last answer, not the record; it never holds a card.
    }
  }
}
