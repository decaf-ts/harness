/**
 * @module harness-prompt-studio/ui/components/variant-bar
 * @description Variant bar of a block: one chip per wording, the active chip marked, the version
 * number when above 1, a per-chip menu and "+" to add a variant.
 * @summary Composes the library badge/button and the harness menu. An unnamed variant is
 * numbered by its place (`Variant N`). The menu offers History, Rename, Clear, Duplicate and
 * Delete; Delete is refused while the block has only one variant; History opens the version
 * history dialog. Under every chip a rating bar splits by the share of each grade across all
 * rated completions of that ref id. The component only emits the chosen action; the owner keeps
 * the messages and the texts.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { CommonModule } from "@angular/common";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui/menu";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioBlock,
  PromptStudioRating,
  PromptStudioRatingCounts,
  PromptStudioVariant,
} from "../../../shared/contracts";
import { promptStudioRatingCount } from "../../helpers/rating";
import { DcfHarnessPromptStudioVersionHistoryComponent } from "../version-history/version-history.component";
import {
  PROMPT_STUDIO_RATING_COLORS,
  PROMPT_STUDIO_RATING_GRADES,
} from "../rating/theme";
import {
  harnessPromptStudioVariantBarTheme,
  type IHarnessPromptStudioVariantBarTheme,
} from "./theme";
import { inject } from "@angular/core";

/**
 * @description Variant bar (`ngx-decaf-harness-prompt-studio-variant-bar`)
 * @class DcfHarnessPromptStudioVariantBarComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-variant-bar",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessMenuComponent,
    DcfHarnessModalComponent,
    DcfHarnessPromptStudioVersionHistoryComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./variant-bar.component.html",
  styleUrl: "./variant-bar.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioVariantBarComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioVariantBarTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioVariantBarTheme>(() =>
    mergeTheme<IHarnessPromptStudioVariantBarTheme>(harnessPromptStudioVariantBarTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-variant-bar-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** The block whose variants are shown. */
  readonly block = input.required<PromptStudioBlock>();
  /** Head version number by variant id. */
  readonly versions = input<Record<string, number>>({});
  /** Rating counts by variant id (archived completions included). */
  readonly ratings = input<PromptStudioRatingCounts>({});
  /** Whether the chips and the menu are disabled (another prompt is being loaded). */
  readonly disabled = input(false);

  /** Emitted with the variant id picked as active. */
  readonly selectEvent = output<string>();
  /** Emitted when "+" adds a variant. */
  readonly addEvent = output<void>();
  /** Emitted with the new name of a variant. */
  readonly renameEvent = output<{ variantId: string; name: string }>();
  /** Emitted when the active variant is cleared to an empty text. */
  readonly clearEvent = output<string>();
  /** Emitted when a variant is duplicated. */
  readonly duplicateEvent = output<string>();
  /** Emitted when a variant is deleted. */
  readonly deleteEvent = output<string>();

  private readonly translate = inject(TranslateService);
  /** Variant whose menu is open. */
  protected readonly menuVariant = signal<string | null>(null);
  /** Variant of the menu opened last: the menu emits its close before its select. */
  private readonly lastMenuVariant = signal<string | null>(null);
  /** Anchor of the open menu. */
  protected readonly menuAnchor = signal<HTMLElement | null>(null);
  /** Whether the rename window is open. */
  protected readonly renameOpen = signal(false);
  /** Variant being renamed. */
  protected readonly renameTarget = signal<string | null>(null);
  /** Name typed in the rename window. */
  protected readonly renameValue = signal("");
  /** Variant whose version history dialog is open. */
  protected readonly historyVariant = signal<string | null>(null);

  /** Rows of the open variant menu. */
  protected readonly menuItems = computed<IHarnessMenuItem[]>(() => [
    { id: "history", icon: "history", label: "harness.promptStudio.variant.history" },
    { id: "rename", icon: "pencil", label: "harness.promptStudio.variant.rename" },
    { id: "clear", icon: "x", label: "harness.promptStudio.variant.clear" },
    { id: "duplicate", icon: "copy", label: "harness.promptStudio.variant.duplicate" },
    {
      id: "delete",
      icon: "trash",
      label: "harness.promptStudio.variant.delete",
      danger: true,
      separatorBefore: true,
      disabled: this.block().variants.length <= 1,
    },
  ]);

  /** Display name of a variant: its own name, or numbered by its place. */
  protected variantLabel(variant: PromptStudioVariant, index: number): string {
    if (variant.name && variant.name.length) return variant.name;
    return this.translate.instant("harness.promptStudio.variant.default", { number: index + 1 });
  }

  /** Head version number of a variant, 1 when none is known. */
  protected versionOf(id: string): number {
    return this.versions()[id] ?? 1;
  }

  /** Name of the variant whose history is open, for the dialog title. */
  protected readonly historyName = computed<string>(() => {
    const id = this.historyVariant();
    if (!id) return "";
    const index = this.block().variants.findIndex((variant) => variant.id === id);
    const variant = this.block().variants[index];
    return variant ? this.variantLabel(variant, index < 0 ? 0 : index) : "";
  });

  /** Counts of one ref id, with zeroes when none were reported. */
  private countsOf(id: string) {
    return promptStudioRatingCount(this.ratings()[id]);
  }

  /** Number of rated completions of one ref id. */
  protected ratingTotal(id: string): number {
    const counts = this.countsOf(id);
    return counts.great + counts.good + counts.neutral + counts.bad;
  }

  /** Whether a chip shows a rating bar (at least one rated completion). */
  protected hasRatings(id: string): boolean {
    return this.ratingTotal(id) > 0;
  }

  /** Bar segments of one ref id: one per grade with a share above zero. */
  protected ratingSegments(id: string): Array<{ grade: PromptStudioRating; share: number }> {
    const total = this.ratingTotal(id);
    if (total <= 0) return [];
    const counts = this.countsOf(id);
    return PROMPT_STUDIO_RATING_GRADES.filter((grade) => counts[grade] > 0).map((grade) => ({
      grade,
      share: (counts[grade] / total) * 100,
    }));
  }

  /** Colour class of a bar segment. */
  protected ratingColor(grade: PromptStudioRating): string {
    return PROMPT_STUDIO_RATING_COLORS[grade];
  }

  /** Accessible description of a rating bar. */
  protected ratingsLabel(id: string): string {
    const counts = this.countsOf(id);
    return this.translate.instant("harness.promptStudio.rating.barLabel", {
      great: counts.great,
      good: counts.good,
      neutral: counts.neutral,
      bad: counts.bad,
    });
  }

  /** Makes the chosen variant active. */
  protected select(id: string): void {
    if (this.disabled()) return;
    this.selectEvent.emit(id);
  }

  /** Adds an empty variant. */
  protected add(): void {
    if (this.disabled()) return;
    this.addEvent.emit();
  }

  /** Opens the menu of one variant beside its trigger. */
  protected openMenu(id: string, event: Event): void {
    if (this.disabled()) return;
    const target = event.currentTarget as HTMLElement | null;
    this.menuAnchor.set(target);
    this.lastMenuVariant.set(id);
    this.menuVariant.set(id);
  }

  /** Runs the chosen action of the variant menu. */
  protected handleMenu(item: IHarnessMenuItem): void {
    const variantId = this.menuVariant() ?? this.lastMenuVariant();
    this.menuVariant.set(null);
    this.lastMenuVariant.set(null);
    this.menuAnchor.set(null);
    if (!variantId) return;
    if (item.id === "history") {
      this.historyVariant.set(variantId);
      return;
    }
    if (item.id === "rename") {
      const variant = this.block().variants.find((entry) => entry.id === variantId);
      this.renameTarget.set(variantId);
      this.renameValue.set(variant?.name ?? "");
      this.renameOpen.set(true);
      return;
    }
    if (item.id === "clear") {
      this.clearEvent.emit(variantId);
      return;
    }
    if (item.id === "duplicate") {
      this.duplicateEvent.emit(variantId);
      return;
    }
    if (item.id === "delete") {
      if (this.block().variants.length <= 1) return;
      this.deleteEvent.emit(variantId);
    }
  }

  /** Keeps the name typed in the rename window. */
  protected handleRenameInput(event: unknown): void {
    const value =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    this.renameValue.set(value === null || value === undefined ? "" : String(value));
  }

  /** Stores the new name of the variant. */
  protected saveRename(): void {
    const variantId = this.renameTarget();
    if (!variantId) return;
    this.renameEvent.emit({ variantId, name: this.renameValue().trim() });
    this.renameOpen.set(false);
    this.renameTarget.set(null);
  }

  /** Discards the rename. */
  protected cancelRename(): void {
    this.renameOpen.set(false);
    this.renameTarget.set(null);
    this.renameValue.set("");
  }
}
