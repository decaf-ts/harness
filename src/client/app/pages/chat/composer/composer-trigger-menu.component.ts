import { Component, computed, input, output } from "@angular/core";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import {
  composerTriggerActiveCandidate,
  composerTriggerPositions,
  type ComposerTriggerCandidate,
  type ComposerTriggerMenuState,
} from "./composer-trigger-menu";

let composerTriggerMenuSequence = 0;

/** Payload emitted when a candidate is picked or drilled. */
export interface ComposerTriggerMenuPick {
  source: string;
  index: number;
  candidate: ComposerTriggerCandidate;
  action: "pick" | "drill";
}

/**
 * @description Accessible popover for composer `/` and `@` completions
 * @summary Renders one group per trigger source with listbox semantics,
 * `aria-activedescendant` highlighting, and full keyboard support: arrows move
 * the highlight, Home/End jump, Enter picks, Tab or ArrowRight drills, and
 * Escape closes. Pending groups announce loading; sources that fail are removed
 * by the reducer before they reach this view.
 * @class ComposerTriggerMenuComponent
 * @category Composer
 */
@Component({
  selector: "ngx-harness-composer-trigger-menu",
  templateUrl: "./composer-trigger-menu.component.html",
  styleUrls: ["./composer-trigger-menu.component.scss"],
  imports: [AgentTranslateFallbackPipe],
  standalone: true,
})
export class ComposerTriggerMenuComponent {
  /** Menu state produced by the pure trigger-menu reducer. */
  readonly state = input.required<ComposerTriggerMenuState>();
  /** Disables activation while a submission is in flight. */
  readonly disabled = input<boolean>(false);

  /** Emits the settled pick. */
  readonly pick = output<ComposerTriggerMenuPick>();
  /** Emits a drill action (directory descent). */
  readonly drill = output<ComposerTriggerMenuPick>();
  /** Emits a pointer hover so the host can park the highlight. */
  readonly hover = output<{ source: string; index: number }>();
  /** Emits keyboard navigation (`1` down, `-1` up). */
  readonly navigate = output<1 | -1>();
  /** Emits an explicit highlight jump (Home/End). */
  readonly highlight = output<{ source: string; index: number }>();
  /** Emits when the user dismisses the menu. */
  readonly close = output<void>();

  private readonly instance = ++composerTriggerMenuSequence;

  /** Flattened candidate positions. */
  readonly positions = computed(() => composerTriggerPositions(this.state()));
  /** Active candidate under the highlight. */
  readonly active = computed(() =>
    composerTriggerActiveCandidate(this.state())
  );
  /** Whether any group is still loading. */
  readonly pending = computed(() =>
    this.state().groups.some((group) => group.status === "pending")
  );
  /** Whether the menu has any highlightable candidate. */
  readonly hasCandidates = computed(() => this.positions().length > 0);
  /** Active option id referenced by `aria-activedescendant`. */
  readonly activeDescendant = computed(() => {
    const active = this.active();
    return active ? this.optionId(active.source, active.index) : null;
  });
  /** Trigger character prefixed to each candidate name. */
  readonly triggerChar = computed(() => this.state().trigger ?? "");

  /** Stable DOM id for one option. */
  optionId(source: string, index: number): string {
    return `composer-trigger-${this.instance}-${slug(source)}-${index}`;
  }

  /** Stable DOM id for one group title. */
  groupTitleId(source: string): string {
    return `composer-trigger-${this.instance}-${slug(source)}-title`;
  }

  /** Display title for a group. */
  groupTitle(source: string, title?: string): string {
    if (title && title.length > 0) return title;
    return source.charAt(0).toUpperCase() + source.slice(1);
  }

  /** Whether a candidate is the active one. */
  isActive(source: string, index: number): boolean {
    const active = this.state().highlight;
    return (
      active !== null && active.source === source && active.index === index
    );
  }

  /** Park the highlight on a hovered candidate. */
  onRowHover(source: string, index: number): void {
    if (this.disabled()) return;
    this.hover.emit({ source, index });
  }

  /** Activate a candidate as a settling pick. */
  pickCandidate(source: string, index: number): void {
    if (this.disabled()) return;
    const candidate = this.candidateAt(source, index);
    if (!candidate) return;
    this.pick.emit({ source, index, candidate, action: "pick" });
  }

  /** Activate a candidate's drill action. */
  drillCandidate(source: string, index: number): void {
    if (this.disabled()) return;
    const candidate = this.candidateAt(source, index);
    if (!candidate) return;
    this.drill.emit({ source, index, candidate, action: "drill" });
  }

  /** Handles keyboard navigation for the open menu. */
  onKeydown(event: KeyboardEvent): void {
    if (this.disabled() || !this.state().open) return;
    const active = this.active();
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        this.navigate.emit(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        this.navigate.emit(-1);
        break;
      case "Home": {
        const first = this.positions()[0];
        if (!first) return;
        event.preventDefault();
        this.highlight.emit(first);
        break;
      }
      case "End": {
        const list = this.positions();
        const last = list[list.length - 1];
        if (!last) return;
        event.preventDefault();
        this.highlight.emit(last);
        break;
      }
      case "Enter":
        if (!active) return;
        event.preventDefault();
        this.pickCandidate(active.source, active.index);
        break;
      case "Tab":
        if (!active) return;
        event.preventDefault();
        if (event.shiftKey) {
          this.close.emit();
          break;
        }
        if (active.candidate.drill)
          this.drillCandidate(active.source, active.index);
        else this.pickCandidate(active.source, active.index);
        break;
      case "ArrowRight":
        if (active?.candidate.drill) {
          event.preventDefault();
          this.drillCandidate(active.source, active.index);
        }
        break;
      case "Escape":
        event.preventDefault();
        this.close.emit();
        break;
      default:
        break;
    }
  }

  private candidateAt(
    source: string,
    index: number
  ): ComposerTriggerCandidate | null {
    const group = this.state().groups.find((entry) => entry.source === source);
    return group?.items[index] ?? null;
  }
}

function slug(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-");
}
