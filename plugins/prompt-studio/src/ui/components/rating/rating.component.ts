/**
 * @module harness-prompt-studio/ui/components/rating
 * @description Four-level rating control of a completion: Great, Good, Neutral and Bad.
 * @summary Each grade is a button with its icon, its colour and its name in text; the name is also
 * its accessible label and tooltip. Pressing a grade stores it with `PATCH
 * /prompt-studio/completions/:id { rating }`; pressing the grade already set sends `{ rating:
 * null }` and clears it. The control owns the `PATCH` and emits `ratedEvent` with the stored
 * completion, so every owner refreshes its counts from the server answer.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  DcfTooltipDirective,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioCompletionView,
  PromptStudioRating,
} from "../../../shared/contracts";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { promptStudioErrorMessage } from "../../helpers/error";
import {
  PROMPT_STUDIO_RATING_COLORS,
  PROMPT_STUDIO_RATING_GRADES,
  PROMPT_STUDIO_RATING_ICONS,
  harnessPromptStudioRatingTheme,
  type IHarnessPromptStudioRatingTheme,
} from "./theme";

/**
 * @description Four-level rating control (`ngx-decaf-harness-prompt-studio-rating`)
 * @class DcfHarnessPromptStudioRatingComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-rating",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfIconComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
  ],
  templateUrl: "./rating.component.html",
  styleUrl: "./rating.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioRatingComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioRatingTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioRatingTheme>(() =>
    mergeTheme<IHarnessPromptStudioRatingTheme>(harnessPromptStudioRatingTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-rating-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Completion whose rating is edited. */
  readonly completionId = input.required<string>();
  /** Stored rating of the completion, `null` when none. */
  readonly rating = input<PromptStudioRating | null>(null);
  /** Whether the buttons are disabled. */
  readonly disabled = input(false);

  /** Emitted with the completion the server stored after a rating or a clear. */
  readonly ratedEvent = output<PromptStudioCompletionView>();

  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);

  /** Grade the control shows as pressed; follows the input and the server answer. */
  protected readonly current = signal<PromptStudioRating | null>(null);
  /** Whether a rating request is in flight. */
  protected readonly busy = signal(false);
  /** Refusal text of the last rating request. */
  protected readonly error = signal<string | null>(null);
  /** Grades in display order. */
  protected readonly grades = PROMPT_STUDIO_RATING_GRADES;

  constructor() {
    effect(() => {
      const value = this.rating();
      untracked(() => this.current.set(value ?? null));
    });
  }

  /** Accessible label and tooltip of a grade: "Rate: Great". */
  protected rateLabel(grade: PromptStudioRating): string {
    const name = this.translate.instant(`harness.promptStudio.rating.${grade}`);
    return this.translate.instant("harness.promptStudio.rating.rate", { grade: name });
  }

  /** Whether the grade is the stored one. */
  protected pressed(grade: PromptStudioRating): boolean {
    return this.current() === grade;
  }

  /** Icon name of a grade. */
  protected icon(grade: PromptStudioRating): string {
    return PROMPT_STUDIO_RATING_ICONS[grade];
  }

  /** Colour token class of a grade dot. */
  protected colorClass(grade: PromptStudioRating): string {
    return PROMPT_STUDIO_RATING_COLORS[grade];
  }

  /** CSS classes of one grade button. */
  protected buttonClass(grade: PromptStudioRating): string {
    const theme = this.resolvedTheme();
    return theme.button + (this.pressed(grade) ? " " + theme.buttonActive : "");
  }

  /**
   * Stores the pressed grade, or clears it when it is already set. The marker follows the server
   * answer; a refused request keeps the previous grade and shows its message.
   */
  protected async rate(grade: PromptStudioRating): Promise<void> {
    if (this.disabled() || this.busy()) return;
    const next = this.current() === grade ? null : grade;
    this.busy.set(true);
    this.error.set(null);
    try {
      const updated = await this.transport.patchCompletion(this.completionId(), { rating: next });
      this.current.set(updated.rating ?? null);
      this.ratedEvent.emit(updated);
    } catch (failure) {
      this.error.set(
        promptStudioErrorMessage(failure, this.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.busy.set(false);
    }
  }
}
