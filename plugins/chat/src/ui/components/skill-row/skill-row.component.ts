import { CommonModule } from "@angular/common";
import {
  Component,
  computed,
  input,
  linkedSignal,
  output,
  ChangeDetectionStrategy,
  ElementRef,
  effect,
  inject,
  model,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
  AgentTranslateFallbackPipe,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCardComponent,
  DcfIconComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { AgentChatToolPartStatus } from "../../../shared/types";
import { harnessChatSkillRowTheme } from "./theme";
import type { IHarnessChatSkillRowTheme } from "./theme";
import { resolveSkillRowView } from "./skill-row.model";

/**
 * @description Dedicated chat row for a `skill` tool invocation
 * @summary Collapses a skill call to one borderless line (icon, `Skill` title and the skill
 * name, or the first error line on failure) that opens an `ngx-decaf-card` with the skill name in an
 * `ngx-decaf-badge` and
 * the exact tool output in a bounded, scrollable block. While running the
 * name carries the reduced-motion-aware highlight. The view model is derived only from the
 * durable call slice, so replay renders the same row. The trigger is an unstyled library
 * `ngx-decaf-button`, which keeps native Enter/Space activation and forwards
 * `aria-expanded`/`aria-controls` to its inner button.
 * @class DcfHarnessChatSkillRowComponent
 * @example
 * ```html
 * <ngx-decaf-harness-chat-skill-row
 *   name="skill"
 *   [status]="part.status"
 *   [toolInput]="part.input"
 *   [toolOutput]="part.output"
 *   [error]="part.error ?? null"
 * />
 * ```
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-chat-skill-row",
  templateUrl: "./skill-row.component.html",
  styleUrl: "./skill-row.component.scss",
  imports: [
    CommonModule,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCardComponent,
    DcfIconComponent,
    AgentTranslateFallbackPipe,
  ],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatSkillRowComponent implements IDecafComponent {
  readonly theme: IHarnessChatSkillRowTheme = harnessChatSkillRowTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-chat-skill-row-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service dark palette. */
  readonly enableDarkMode = input(true);
  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${harnessChatSkillRowTheme.root} ${this.className()}`.trim()
  );

  constructor() {
    effect(() => {
      const dark =
        this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          dark
        )
      );
    });
  }

  /** Raw tool name (usually `skill`). */
  readonly name = input<string>("skill");
  /** Lifecycle status of the skill call. */
  readonly status = input<AgentChatToolPartStatus>("queued");
  /** Raw tool arguments; a `{ name }` object names the skill. */
  readonly toolInput = input<unknown>(undefined);
  /** Raw tool result (the injected instructions). */
  readonly toolOutput = input<unknown>(undefined);
  /** Optional error text for a failed call. */
  readonly error = input<string | null>(null);
  /** Controlled expanded state. */
  readonly open = input<boolean>(false);

  /** Emits every expanded/collapsed transition. */
  // Public event name is already in use.
  readonly toggle = output<boolean>();

  /** Stable id linking the trigger to the disclosure region, derived from `uid`. */
  readonly contentId = computed(() => `${this.uid()}-instructions`);

  /** Replay-stable view model derived from the call slice. */
  readonly view = computed(() =>
    resolveSkillRowView({
      name: this.name(),
      status: this.status(),
      input: this.toolInput(),
      output: this.toolOutput(),
      error: this.error(),
    })
  );

  /** Effective expanded state, initialized from `open`. */
  readonly expanded = linkedSignal(() => this.open());

  /** Whether the row is currently running. */
  readonly running = computed(() => this.view().state === "running");

  /**
   * @description Summary shown beside the `Skill` title
   * @summary The skill name normally; in the error state the first error line replaces the
   * name, falling back to the name when the call carried no error text or output.
   * @type {Signal<string>}
   */
  readonly summary = computed(() => {
    const view = this.view();
    return view.state === "error" && view.errorSummary
      ? view.errorSummary
      : view.title;
  });

  /** Sets the expanded state and emits the change. */
  setExpanded(expanded: boolean): void {
    this.expanded.set(expanded);
    this.toggle.emit(expanded);
  }

  /** Toggles the expanded state from the header trigger. */
  handleTrigger(): void {
    if (!this.view().expandable) return;
    this.setExpanded(!this.expanded());
  }
}
