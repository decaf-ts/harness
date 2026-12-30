import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type { TaskService } from "../TaskService";
import type { TaskFlowService } from "../TaskFlowService";
import type {
  PullRequestProblem,
  PullRequestState,
  TaskDelivery,
} from "../delivery";
import { withHarnessContext } from "../../context";

/** Longest wait between two readings of a pull request that failed in a row. */
const MAX_BACKOFF_MS = 600_000;

/**
 * @description What the last reading of one pull request answered
 * @summary `state` is the last good reading kept also after a failure;
 * `problem` says why the last reading failed; `readAt` is when it was read.
 * @interface PullRequestReading
 * @category Tasks
 */
export interface PullRequestReading {
  state?: PullRequestState;
  problem?: PullRequestProblem | "git-off";
  readAt?: number;
}

interface FollowEntry {
  followedAt: number;
  lastReadAt?: number;
  failures: number;
}

/**
 * @description Reads the open pull requests of the tasks that follow them
 * @summary One `setTimeout` for the whole service, armed for the earliest task that is due
 * and none with an empty set, reads the due ones one after the other at the interval of
 * the `pullRequestSeconds` setting, backing off twice as long after each failure up to ten
 * minutes. A good reading is handed to `TaskFlowService.pullRequestRead` without awaiting
 * it; a failure keeps the last state and adds its problem. The set, the readings and the
 * failures are in memory only.
 * @class PullRequestFollowService
 * @extends Service
 * @category Tasks
 */
@service("harness-task-pull-requests")
export class PullRequestFollowService extends Service {
  private deps?: { tasks: TaskService; flow: TaskFlowService };
  private args: MaybeContextualArg<any>[] = [];
  private started = false;
  private disposed = false;
  private gitOff = false;
  private looping = false;
  private timer?: ReturnType<typeof setTimeout>;
  private readonly followed = new Map<string, FollowEntry>();
  private readonly readings = new Map<string, PullRequestReading>();
  private readonly inFlight = new Map<string, Promise<PullRequestReading>>();

  /**
   * @description Store the collaborators and arm nothing until `begin`
   * @summary The disposer clears the timer and drops any reading on its way.
   * @param {{ tasks: TaskService; flow: TaskFlowService }} deps - the task store and the flow.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {function(): void} stops following and clears the timer.
   * @category Tasks
   */
  initialize(
    deps: { tasks: TaskService; flow: TaskFlowService },
    ...args: MaybeContextualArg<any>[]
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.deps = deps;
    this.args = args;
    this.started = false;
    this.disposed = false;
    this.gitOff = false;
    this.looping = false;
    this.followed.clear();
    this.readings.clear();
    this.inFlight.clear();
    this.clearTimer();
    log.info("Initialized the pull request follow service");
    return () => {
      this.disposed = true;
      this.started = false;
      this.clearTimer();
      this.followed.clear();
      this.readings.clear();
      this.inFlight.clear();
    };
  }

  /**
   * @description Read the tasks once and follow every open one with a pull request
   * @summary From here on the timer is armed; before it, `follow` only keeps the id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<void>} resolves once the tasks were read and the timer armed.
   * @category Tasks
   */
  async begin(...args: MaybeContextualArg<any>[]): Promise<void> {
    if (!this.deps || this.disposed) return;
    const tasks = await this.deps.tasks.list({}, ...args);
    for (const task of tasks) {
      if (
        task.pullRequest &&
        task.status !== "done" &&
        task.status !== "cancelled"
      ) {
        this.add(task.id);
      }
    }
    this.started = true;
    this.arm();
  }

  /**
   * @description Follow the pull request of a task
   * @param {string} taskId - the task.
   * @returns {void}
   * @category Tasks
   */
  follow(taskId: string): void {
    const id = String(taskId ?? "");
    if (!id || !this.deps || this.disposed) return;
    this.add(id);
    if (this.started) this.arm();
  }

  /**
   * @description Stop following the pull request of a task and drop its last reading
   * @param {string} taskId - the task.
   * @returns {void}
   * @category Tasks
   */
  unfollow(taskId: string): void {
    const id = String(taskId ?? "");
    if (!id) return;
    this.followed.delete(id);
    this.readings.delete(id);
    this.arm();
  }

  /**
   * @description Read one pull request now
   * @summary A task already being read waits for that reading. A good reading is kept
   * and handed to the flow without being awaited; a failure keeps the last state.
   * @param {string} taskId - the task.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<PullRequestReading>} the reading after this attempt.
   * @category Tasks
   */
  async readNow(
    taskId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PullRequestReading> {
    const id = String(taskId ?? "");
    if (!id || this.disposed || !this.deps) return {};
    const pending = this.inFlight.get(id);
    if (pending) return pending;
    const work = this.performRead(id, ...args).finally(() => {
      if (this.inFlight.get(id) === work) this.inFlight.delete(id);
    });
    this.inFlight.set(id, work);
    return work;
  }

  /**
   * @description Arm the timer again, as after the delivery seam changed
   * @returns {void}
   * @category Tasks
   */
  wake(): void {
    if (!this.deps || this.disposed) return;
    this.gitOff = false;
    this.arm();
  }

  /**
   * @description The last reading kept for a task, or an empty object
   * @param {string} taskId - the task.
   * @returns {PullRequestReading} a copy of the reading.
   * @category Tasks
   */
  reading(taskId: string): PullRequestReading {
    const reading = this.readings.get(String(taskId ?? ""));
    return reading ? { ...reading } : {};
  }

  private add(taskId: string): void {
    if (this.followed.has(taskId)) return;
    const now = Date.now();
    this.followed.set(taskId, { followedAt: now, failures: 0 });
  }

  private intervalMs(): number {
    const seconds = Number(this.deps?.flow.settings().pullRequestSeconds);
    return (Number.isFinite(seconds) && seconds > 0 ? seconds : 30) * 1000;
  }

  private dueOf(entry: FollowEntry): number {
    const base = entry.lastReadAt ?? entry.followedAt;
    const delay = Math.min(
      this.intervalMs() * 2 ** entry.failures,
      MAX_BACKOFF_MS
    );
    return base + delay;
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  private arm(): void {
    this.clearTimer();
    if (
      !this.started ||
      this.disposed ||
      this.gitOff ||
      this.looping ||
      !this.deps ||
      this.followed.size === 0
    ) {
      return;
    }
    let earliest = Infinity;
    for (const entry of this.followed.values()) {
      const due = this.dueOf(entry);
      if (due < earliest) earliest = due;
    }
    if (!Number.isFinite(earliest)) return;
    const delay = Math.max(0, earliest - Date.now());
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.runDue();
    }, delay);
    this.timer.unref?.();
  }

  private async runDue(): Promise<void> {
    if (this.disposed || !this.started || this.gitOff) return;
    this.looping = true;
    try {
      while (!this.disposed && this.started && !this.gitOff) {
        const now = Date.now();
        const due = [...this.followed.entries()]
          .filter(([, entry]) => this.dueOf(entry) <= now)
          .map(([id]) => id);
        if (!due.length) break;
        for (const id of due) {
          if (this.disposed || !this.started || this.gitOff) break;
          await this.readNow(id, ...this.args);
        }
      }
    } finally {
      this.looping = false;
    }
    this.arm();
  }

  private async performRead(
    taskId: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PullRequestReading> {
    const deps = this.deps;
    if (!deps) return {};
    const { log } = this.logCtx(withHarnessContext(args), this.performRead);
    const now = Date.now();
    const previous = this.readings.get(taskId);
    const delivery = deps.flow.delivery() as TaskDelivery | undefined;
    let state: PullRequestState | undefined;
    let problem: PullRequestProblem | "git-off" | undefined;
    if (!delivery || typeof delivery.pullRequestState !== "function") {
      problem = "git-off";
    } else {
      const task = await deps.tasks
        .get(taskId, ...args)
        .catch(() => undefined);
      const ref = task?.pullRequest;
      if (!ref) {
        this.followed.delete(taskId);
        this.readings.delete(taskId);
        if (!this.looping) this.arm();
        return {};
      }
      try {
        const result = await delivery.pullRequestState(ref);
        if (result.ok) state = result.state;
        else problem = result.reason;
      } catch {
        problem = "unreachable";
      }
    }
    if (this.disposed) return {};
    const entry = this.followed.get(taskId);
    let next: PullRequestReading;
    if (state) {
      next = { state, readAt: now };
      if (entry) {
        entry.lastReadAt = now;
        entry.failures = 0;
      }
    } else if (problem === "git-off") {
      next = {
        ...(previous?.state ? { state: previous.state } : {}),
        problem: "git-off",
        readAt: now,
      };
      this.gitOff = true;
      if (entry) {
        entry.lastReadAt = now;
        entry.failures = 0;
      }
    } else {
      next = {
        ...(previous?.state ? { state: previous.state } : {}),
        problem: problem ?? "unreachable",
        readAt: now,
      };
      if (entry) {
        entry.lastReadAt = now;
        entry.failures += 1;
      }
    }
    const changed = this.signature(previous) !== this.signature(next);
    this.readings.set(taskId, next);
    if (changed) deps.tasks.touch(taskId, ...args);
    if (state) {
      void deps.flow
        .pullRequestRead(taskId, state, ...args)
        .catch((error: unknown) => {
          log.error("Could not apply a pull request reading to its task", error);
        });
    }
    if (!this.looping) this.arm();
    return { ...next };
  }

  private signature(reading: PullRequestReading | undefined): string {
    if (!reading) return "";
    const state = reading.state;
    const counts = { pass: 0, fail: 0, pending: 0 };
    for (const check of state?.checks ?? []) counts[check.result] += 1;
    return JSON.stringify({
      problem: reading.problem ?? null,
      state: state?.state ?? null,
      conflict: state?.conflict ?? null,
      decision: state?.decision ?? null,
      checks: state
        ? counts
        : null,
    });
  }
}
