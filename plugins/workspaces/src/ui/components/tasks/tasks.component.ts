/**
 * @module harness-workspaces/ui/components/tasks/tasks.component
 * @description The Background tasks group of the session info box.
 * @summary Commands and agents of the conversation, read again each time the updates entry says `SessionTasks`
 * changed. The time of a running task goes on from its start, with one clock, only while one runs.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { Dynamic } from "@decaf-ts/for-angular";
import { SESSION_TASKS_UPDATES, type SessionTaskInfo, type SessionTasksAnswer } from "@decaf-ts/harness/shared";
import { DcfHarnessInfoGroupComponent, harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { HARNESS_UPDATES } from "@decaf-ts/harness-core/ui/shell";
import { TranslatePipe } from "@ngx-translate/core";
import type { SessionInfoTransport } from "../../transport/session-info.transport";
import { useSessionInfoTransport } from "../../transport/use-transport";
import { harnessWorkspacesTasksTheme } from "./theme";

/**
 * @description Time running, `m:ss`, or `h:mm:ss` from one hour; below zero shows zero
 * @param {number} ms - milliseconds.
 * @returns {string} the text.
 * @function formatElapsed
 */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const two = (value: number): string => String(value).padStart(2, "0");
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}:${two(minutes % 60)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}

/**
 * @description Background tasks of a conversation (`ngx-decaf-harness-workspaces-tasks`)
 * @class DcfHarnessWorkspacesTasksComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-tasks",
  standalone: true,
  imports: [TranslatePipe, DcfHarnessInfoGroupComponent],
  templateUrl: "./tasks.component.html",
  styleUrl: "./tasks.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesTasksComponent {
  private readonly updates = inject(HARNESS_UPDATES);
  private readonly injector = inject(Injector);
  private readonly list = viewChild<ElementRef<HTMLElement>>("list");
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly theme = harnessWorkspacesTasksTheme;
  protected readonly rows = harnessInfoRowTheme;

  readonly sessionId = input<string>();
  readonly apiBaseUrl = input<string>("");
  readonly apiToken = input<string>();

  private readonly transport: () => SessionInfoTransport = useSessionInfoTransport(
    () => this.apiBaseUrl(),
    () => this.apiToken()
  );

  protected readonly answer = signal<SessionTasksAnswer | null>(null);
  protected readonly failed = signal(false);
  /** Tasks whose stop was asked and that are still listed. */
  private readonly asked = signal<ReadonlySet<string>>(new Set());
  /** Tasks the server refused to stop. */
  protected readonly refused = signal<ReadonlySet<string>>(new Set());
  private readonly now = signal(Date.now());
  private readonly running = computed(() => (this.answer()?.running.length ?? 0) > 0);
  private reading = 0;

  constructor() {
    effect((onCleanup) => {
      const id = this.sessionId();
      if (!id) return;
      onCleanup(untracked(() => this.updates.observe(SESSION_TASKS_UPDATES, id, () => void this.load())));
    });
    effect((onCleanup) => {
      if (!this.running()) return;
      this.now.set(Date.now());
      const clock = setInterval(() => this.now.set(Date.now()), 1000);
      onCleanup(() => clearInterval(clock));
    });
    inject(DestroyRef).onDestroy(() => {
      this.reading += 1;
    });
  }

  protected elapsed(task: SessionTaskInfo): string {
    return formatElapsed(this.now() - task.startedAt);
  }

  protected isStopping(task: SessionTaskInfo): boolean {
    return task.stopping || this.asked().has(task.id);
  }

  protected async stop(task: SessionTaskInfo): Promise<void> {
    if (this.isStopping(task)) return;
    this.asked.update((ids) => new Set(ids).add(task.id));
    this.refused.update((ids) => without(ids, task.id));
    try {
      const { stopped } = await this.transport().stopTask(this.sessionId()!, task.id);
      // Already ended: the list is read again, in case the update was missed.
      if (!stopped) await this.load();
    } catch {
      this.asked.update((ids) => without(ids, task.id));
      this.refused.update((ids) => new Set(ids).add(task.id));
    }
  }

  protected async load(): Promise<void> {
    const reading = ++this.reading;
    this.failed.set(false);
    try {
      const answer = await this.transport().tasks(this.sessionId()!);
      if (reading !== this.reading) return;
      const listed = new Set(answer.running.map((task) => task.id));
      this.asked.update((ids) => keep(ids, listed));
      this.refused.update((ids) => keep(ids, listed));
      const hadFocus = this.host.nativeElement.contains(document.activeElement);
      this.answer.set(answer);
      // The row with the focus may leave: keep the focus in the box.
      if (hadFocus) {
        afterNextRender(
          () => {
            if (!this.host.nativeElement.contains(document.activeElement)) this.list()?.nativeElement.focus();
          },
          { injector: this.injector }
        );
      }
    } catch {
      if (reading === this.reading) this.failed.set(true);
    }
  }
}

function without(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(ids);
  next.delete(id);
  return next;
}

/** Keeps the ids that are still in the list; a task that left forgets its stop. */
function keep(ids: ReadonlySet<string>, listed: ReadonlySet<string>): ReadonlySet<string> {
  return new Set([...ids].filter((id) => listed.has(id)));
}
