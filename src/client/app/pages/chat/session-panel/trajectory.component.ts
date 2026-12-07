import {
  Component,
  ElementRef,
  computed,
  effect,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import {
  TRAJECTORY_ROW_HEIGHT,
  formatDuration,
  virtualizeTrajectory,
  type HarnessTrajectoryKind,
  type HarnessTrajectoryRow,
} from "./session-trajectory";

/**
 * @description Virtualized activity ledger for one session
 * @summary Renders the projection produced by {@link projectTrajectoryRows} as a
 * bounded, scrollable list. Only the rows intersecting the viewport plus an
 * overscan are mounted, so a session with thousands of events keeps a small DOM.
 * While the reader is at the tail the ledger follows new rows; scrolling upward
 * stops following and offers a "Latest" control to resume. Pure row data in,
 * localized labels out — the component never reads the session log itself.
 * @class HarnessTrajectoryComponent
 * @example
 * ```html
 * <ngx-harness-trajectory [rows]="rows()" [loading]="loading()" />
 * ```
 * @category Client
 */
@Component({
  selector: "ngx-harness-trajectory",
  templateUrl: "./trajectory.component.html",
  styleUrls: ["./trajectory.component.scss"],
  imports: [AgentTranslateFallbackPipe],
  standalone: true,
})
export class HarnessTrajectoryComponent {
  /** Ordered rows to render. */
  readonly rows = input<HarnessTrajectoryRow[]>([]);
  /** Whether the initial history is still loading. */
  readonly loading = input<boolean>(false);

  /** Fixed row height shared with the virtualization window. */
  readonly rowHeight = TRAJECTORY_ROW_HEIGHT;

  /** Whether the ledger is following the tail. */
  readonly atBottom = signal(true);

  /** Current scroll offset of the ledger. */
  private readonly scrollTop = signal(0);
  /** Measured ledger viewport height. */
  private readonly viewportHeight = signal(400);
  /** Scroll container of the ledger. */
  private readonly ledger = viewChild<ElementRef<HTMLElement>>("ledger");

  /** Bounded slice of rows rendered for the current scroll position. */
  readonly trajectoryWindow = computed(() =>
    virtualizeTrajectory(this.rows(), {
      scrollTop: this.scrollTop(),
      viewportHeight: this.viewportHeight(),
      rowHeight: this.rowHeight,
    }),
  );

  constructor() {
    effect((onCleanup) => {
      const element = this.ledger()?.nativeElement;
      if (!element) return;
      const measure = (): void =>
        this.viewportHeight.set(element.clientHeight || 400);
      measure();
      if (typeof ResizeObserver !== "function") return;
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    });

    effect(() => {
      const count = this.rows().length;
      const element = this.ledger()?.nativeElement;
      if (!count || !element || !this.atBottom()) return;
      queueMicrotask(() => this.scrollToBottom());
    });
  }

  /** Tracks the ledger scroll offset and whether it follows the tail. */
  onScroll(event: Event): void {
    const element = event.target as HTMLElement;
    this.scrollTop.set(element.scrollTop);
    const distance =
      element.scrollHeight - element.scrollTop - element.clientHeight;
    this.atBottom.set(distance <= this.rowHeight);
  }

  /** Scrolls the ledger to the newest row and resumes tail following. */
  scrollToBottom(): void {
    const element = this.ledger()?.nativeElement;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
    this.scrollTop.set(element.scrollTop);
    this.atBottom.set(true);
  }

  /** Translation key for a trajectory row family. */
  kindLabelKey(kind: HarnessTrajectoryKind): string {
    return `harness.sessionPanel.kind.${kind}`;
  }

  /** Fallback label for a trajectory row family. */
  kindLabelFallback(kind: HarnessTrajectoryKind): string {
    switch (kind) {
      case "turn":
        return "Turn";
      case "step":
        return "Step";
      case "user":
        return "You";
      case "assistant":
        return "Assistant";
      case "tool":
        return "Tool";
      case "system":
        return "System";
      default:
        return "Event";
    }
  }

  /** Formats a millisecond duration for the template. */
  formatMs(ms: number): string {
    return formatDuration(ms);
  }
}
