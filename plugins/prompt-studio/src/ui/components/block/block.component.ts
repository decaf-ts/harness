/**
 * @module harness-prompt-studio/ui/components/block
 * @description One block of a message: header with drag handle, name, token count, collapse,
 * copy and menu; variant bar and text editor (with variable highlight, variable popover and
 * `{{` completion) for a text block.
 * @summary The owner keeps the messages and texts; the block emits every edit. Ctrl or Cmd +
 * Enter emits `saveEvent`; Ctrl or Cmd + Shift + Enter emits `saveAndAddEvent`; leaving the
 * editor with changes saves the variant. Muting draws the block faded; deleting asks first in a
 * confirmation window. An unnamed block shows `Block#` and the first 6 characters of its id without
 * its generated `block-` prefix.
 * The header carries the highlight control: pressing it emits `highlightEvent` with the active
 * variant or item id of the block until pressed again. Every variant chip and every dataset
 * item chip shows the rating bar of its ref id from the `ratings` input.
 * Pressing another highlighted variable while one is edited switches the popover edit to it, and
 * the active variable follows the resolved scope and value when the owner stores a change.
 */
import { CommonModule } from "@angular/common";
import { DragDropModule } from "@angular/cdk/drag-drop";
import type { Extension } from "@codemirror/state";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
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
  DcfInputFieldComponent,
  DcfTranslatePipe,
  DcfTooltipDirective,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessTextEditorComponent } from "@decaf-ts/harness-core/ui";
import { estimateContent } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioBlock,
  PromptStudioDatasetView,
  PromptStudioItemView,
  PromptStudioRating,
  PromptStudioRatingCounts,
} from "../../../shared/contracts";
import {
  promptStudioRatingCount,
  promptStudioRatingSegments,
  promptStudioRatingTotal,
} from "../../helpers/rating";
import { PROMPT_STUDIO_RATING_COLORS } from "../rating/theme";
import { resolveVariables, shortBlockId } from "../../../shared/compose";
import { substituteTemplate } from "../../../shared/template";
import { promptStudioTokenCount } from "../../../shared/tokens";
import { DcfHarnessPromptStudioBlockMenuComponent } from "../block-menu/block-menu.component";
import type { PromptStudioBlockMenuAction } from "../block-menu/block-menu.component";
import { DcfHarnessPromptStudioVariantBarComponent } from "../variant-bar/variant-bar.component";
import {
  DcfHarnessPromptStudioVariablePopoverComponent,
  type IPromptStudioVariableChange,
} from "../variable-popover/variable-popover.component";
import {
  promptStudioVariableExtensions,
  type PromptStudioSuggestion,
  type PromptStudioVariableExtensions,
  type PromptStudioVariableSource,
} from "../variable-popover/variable-extension";
import type {
  PromptStudioVariableInfo,
  PromptStudioVariableOffer,
} from "../variable-popover/theme";
import { harnessPromptStudioBlockTheme, type IHarnessPromptStudioBlockTheme } from "./theme";

/**
 * @description One block (`ngx-decaf-harness-prompt-studio-block`)
 * @class DcfHarnessPromptStudioBlockComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-block",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfHarnessPromptStudioBlockMenuComponent,
    DcfHarnessPromptStudioVariablePopoverComponent,
    DcfHarnessPromptStudioVariantBarComponent,
    DcfHarnessTextEditorComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
    DragDropModule,
  ],
  templateUrl: "./block.component.html",
  styleUrl: "./block.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioBlockComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioBlockTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioBlockTheme>(() =>
    mergeTheme<IHarnessPromptStudioBlockTheme>(harnessPromptStudioBlockTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-block-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** The block shown. */
  readonly block = input.required<PromptStudioBlock>();
  /** Draft text of the active variant. */
  readonly text = input("");
  /** Prompt variables (name and value) used by the highlight and the copy text. */
  readonly promptVariables = input<Record<string, string>>({});
  /** Project variables (name and value) used by the highlight and the copy text. */
  readonly projectVariables = input<Record<string, string>>({});
  /** Head version number by variant id. */
  readonly versions = input<Record<string, number>>({});
  /** Rating counts by variant or item id (archived completions included). */
  readonly ratings = input<PromptStudioRatingCounts>({});
  /** Ref id highlighted in the completion list; empty when none. */
  readonly highlightRef = input("");
  /** Dataset of a data block, with its items and affix. */
  readonly dataset = input<PromptStudioDatasetView | null>(null);
  /** Latest item texts by item id, for a data block. */
  readonly itemTexts = input<Record<string, string>>({});
  /** Whether the block is not editable (another prompt is being loaded). */
  readonly disabled = input(false);
  /** Whether the active variant text changed since the last save. */
  readonly dirty = input(false);
  /** Whether the block can move up inside its message. */
  readonly canMoveUp = input(true);
  /** Whether the block can move down inside its message. */
  readonly canMoveDown = input(true);

  /** Emitted with the text typed in the active variant. */
  readonly textChange = output<{ id: string; value: string }>();
  /** Emitted when another variant is picked as active. */
  readonly selectVariantEvent = output<string>();
  /** Emitted when a variant is added, with the id the owner should create. */
  readonly addVariantEvent = output<{ variantId: string }>();
  /** Emitted with a variant renamed. */
  readonly renameVariantEvent = output<{ variantId: string; name: string }>();
  /** Emitted when the active variant is cleared. */
  readonly clearVariantEvent = output<string>();
  /** Emitted when a variant is duplicated, with the new variant id. */
  readonly duplicateVariantEvent = output<{ variantId: string; newId: string }>();
  /** Emitted when a variant is deleted. */
  readonly deleteVariantEvent = output<string>();
  /** Emitted with `up` or `down` from the keyboard move actions. */
  readonly moveEvent = output<"up" | "down">();
  /** Emitted with the new name of the block. */
  readonly renameEvent = output<{ name: string }>();
  /** Emitted when the block is muted or unmuted. */
  readonly muteEvent = output<void>();
  /** Emitted when deleting the block was confirmed. */
  readonly deleteEvent = output<void>();
  /** Emitted when the person saves the variant. */
  readonly saveEvent = output<void>();
  /** Emitted when the person saves the variant and adds a text block after it. */
  readonly saveAndAddEvent = output<void>();
  /** Emitted with a variable value changed in the popover. */
  readonly variableValueChange = output<IPromptStudioVariableChange>();
  /** Emitted when the dataset link of a data block is pressed. */
  readonly openDatasetEvent = output<string>();
  /** Emitted with the text typed in the active item of a data block. */
  readonly dataTextChange = output<{ itemId: string; value: string }>();
  /** Emitted when another item chip of a data block is picked. */
  readonly selectDataItemEvent = output<string>();
  /** Emitted when "Execute for all variants" is chosen in the block menu. */
  readonly executeAllEvent = output<void>();
  /** Emitted with the active ref id when the highlight control is pressed. */
  readonly highlightEvent = output<string>();

  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Whether the block body is hidden. */
  protected readonly collapsed = signal(false);
  /** Whether the rename window is open. */
  protected readonly renameOpen = signal(false);
  /** Name typed in the rename window. */
  protected readonly renameValue = signal("");
  /** Whether the delete confirmation is open. */
  protected readonly deleteOpen = signal(false);
  /** Whether the copy control just copied the block. */
  protected readonly copied = signal(false);
  /** Variable pointed at, focused or pressed. */
  protected readonly activeVariable = signal<PromptStudioVariableInfo | null>(null);
  /** Whether the active variable value is being edited. */
  protected readonly editingVariable = signal(false);
  /** Whether the name offers are shown. */
  protected readonly suggestionOpen = signal(false);
  /** Names offered while typing `{{`. */
  protected readonly suggestions = signal<readonly PromptStudioVariableOffer[]>([]);
  /** Index of the offer the arrow keys point at. */
  protected readonly suggestionActive = signal(0);
  /** Extra CodeMirror extensions, loaded on demand. */
  protected readonly editorExtensions = signal<Extension[]>([]);
  /** Save-shortcut extensions of a data block item editor (no variable scanning: items are literal). */
  protected readonly dataExtensions = signal<Extension[]>([]);

  private variableExtensions: PromptStudioVariableExtensions | null = null;
  private lastHoverKey = "";
  private copyTimer: ReturnType<typeof setTimeout> | undefined;
  private destroyed = false;

  /** Active variant id of a text block. */
  protected readonly activeId = computed(() => this.block().activeId);
  /** Active variant or item id of the block, the ref id the highlight control toggles. */
  protected readonly activeRef = computed(() =>
    this.block().kind === "data" ? this.resolvedActiveId() : this.block().activeId
  );
  /** Whether the block's active ref is the highlighted one. */
  protected readonly highlighted = computed<boolean>(
    () => !!this.activeRef() && this.highlightRef() === this.activeRef()
  );
  /**
   * Active item id of a data block: the stored id when the dataset still has that item, else the
   * first remaining item (an item deleted with "Delete all items" or an unset active id).
   */
  protected readonly resolvedActiveId = computed(() => {
    const items = this.datasetItems();
    const id = this.block().activeId;
    if (items.some((item) => item.id === id)) return id;
    return items[0]?.id ?? "";
  });
  /** Editor document identity: a new variant or item starts a new undo history. */
  protected readonly documentId = computed(() =>
    this.block().kind === "data"
      ? `${this.block().id}:${this.resolvedActiveId()}`
      : `${this.block().id}:${this.activeId()}`
  );

  /** Resolved variable values: the prompt scope wins over the project scope. */
  private readonly values = computed(
    () => resolveVariables(this.projectVariables(), this.promptVariables()).values
  );

  /** Composed text of the active variant: variables substituted, as it is sent. */
  protected readonly composedText = computed(() =>
    substituteTemplate(this.text(), this.values())
  );

  /** Items of the data block's dataset in item order (top first). */
  protected readonly datasetItems = computed<PromptStudioItemView[]>(() =>
    [...(this.dataset()?.items ?? [])].sort(
      (left, right) => left.order - right.order || left.id.localeCompare(right.id)
    )
  );

  /** Latest text of the active item of a data block. */
  protected readonly activeItemText = computed(() => {
    const id = this.resolvedActiveId();
    const draft = this.itemTexts()[id];
    if (draft !== undefined) return draft;
    return this.datasetItems().find((item) => item.id === id)?.text ?? "";
  });

  /** Composed text of a data block: the dataset prefix, the item text and the suffix, literally. */
  protected readonly dataComposedText = computed(() => {
    const dataset = this.dataset();
    if (!dataset) return "";
    return `${dataset.prefix ?? ""}${this.activeItemText()}${dataset.suffix ?? ""}`;
  });

  /** Estimated tokens of the composed block text. */
  protected readonly tokens = computed(() =>
    this.block().kind === "data"
      ? promptStudioTokenCount(this.dataComposedText())
      : estimateContent(this.composedText())
  );

  /** Name shown in the header: its own, or `Block#` plus the first 6 characters of the id without its generated prefix. */
  protected readonly blockLabel = computed(() => {
    const block = this.block();
    if (block.name && block.name.length) return block.name;
    return this.translate.instant("harness.promptStudio.block.unnamed", {
      id: shortBlockId(block.id),
    });
  });

  private readonly variableSource: PromptStudioVariableSource = {
    resolve: (name) => this.resolveVariable(name),
    names: () => this.availableNames(),
    hover: (variable) => this.setHover(variable),
    activate: (variable) => {
      // Pressing another highlighted variable while a value is edited switches the edit to it.
      this.lastHoverKey = variableKey(variable);
      this.activeVariable.set(variable);
      this.editingVariable.set(true);
    },
    suggest: (suggestion: PromptStudioSuggestion | null) => {
      this.suggestionOpen.set(!!suggestion && suggestion.names.length > 0);
      this.suggestions.set(suggestion?.names ?? []);
      this.suggestionActive.set(suggestion?.active ?? 0);
      if (!suggestion || !suggestion.names.length) this.suggestions.set([]);
    },
    save: () => {
      if (!this.disabled()) this.saveEvent.emit();
    },
    saveAndAdd: () => {
      if (!this.disabled()) this.saveAndAddEvent.emit();
    },
  };

  constructor() {
    void import("@codemirror/view")
      .then(({ keymap }) => {
        if (this.destroyed) return;
        this.dataExtensions.set([
          keymap.of([
            {
              key: "Mod-Enter",
              run: () => {
                if (!this.disabled()) this.saveEvent.emit();
                return true;
              },
            },
            {
              key: "Shift-Mod-Enter",
              run: () => {
                if (!this.disabled()) this.saveEvent.emit();
                return true;
              },
            },
          ]),
        ]);
      })
      .catch(() => undefined);
    void promptStudioVariableExtensions(this.variableSource).then((built) => {
      if (this.destroyed) return;
      this.variableExtensions = built;
      this.editorExtensions.set(built.extensions);
    });
    effect(() => {
      const prompt = this.promptVariables();
      const project = this.projectVariables();
      untracked(() => {
        this.variableExtensions?.refresh();
        // A saved value (and a prompt override) reaches the popover: keep the active variable in
        // step with the resolved scope and value.
        const current = this.activeVariable();
        if (!current) return;
        const resolved = this.resolveVariable(current.name, prompt, project);
        if (!resolved) return;
        this.lastHoverKey = variableKey(resolved);
        this.activeVariable.set(resolved);
      });
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      clearTimeout(this.copyTimer);
    });
  }

  /** Variable info of a name, prompt scope winning over project scope. */
  private resolveVariable(
    name: string,
    prompt: Record<string, string> = this.promptVariables(),
    project: Record<string, string> = this.projectVariables()
  ): PromptStudioVariableInfo | null {
    if (Object.prototype.hasOwnProperty.call(prompt ?? {}, name)) {
      return { name, scope: "prompt", value: prompt[name] ?? "" };
    }
    if (Object.prototype.hasOwnProperty.call(project ?? {}, name)) {
      return { name, scope: "project", value: project[name] ?? "" };
    }
    return null;
  }

  /** Names offered while typing `{{`: prompt names first, then project ones not in the prompt. */
  private availableNames(): PromptStudioVariableOffer[] {
    const prompt = this.promptVariables() ?? {};
    const project = this.projectVariables() ?? {};
    const offers: PromptStudioVariableOffer[] = Object.keys(prompt).map((name) => ({
      name,
      scope: "prompt",
    }));
    for (const name of Object.keys(project)) {
      if (!Object.prototype.hasOwnProperty.call(prompt, name)) {
        offers.push({ name, scope: "project" });
      }
    }
    return offers;
  }

  /** Shows a hovered variable, skipping repeated events of the same variable. */
  private setHover(variable: PromptStudioVariableInfo | null): void {
    // While a value is edited the panel stays pinned: leaving the editor toward the value field,
    // the override or the Save button clears the editor's hover and must not close the panel.
    if (this.editingVariable()) return;
    const key = variableKey(variable);
    if (key === this.lastHoverKey) return;
    this.lastHoverKey = key;
    this.activeVariable.set(variable);
  }

  /** Emits the text typed in the active variant or the active item of a data block. */
  protected handleText(value: string): void {
    if (this.disabled()) return;
    if (this.block().kind === "data") {
      const itemId = this.resolvedActiveId();
      if (!itemId) return;
      this.dataTextChange.emit({ itemId, value });
      return;
    }
    this.textChange.emit({ id: this.activeId(), value });
  }

  /** Makes another item of a data block active. */
  protected selectDataItem(itemId: string): void {
    if (this.disabled()) return;
    this.selectDataItemEvent.emit(itemId);
  }

  /** Opens the dataset page of a data block. */
  protected openDataset(): void {
    const datasetId = this.block().datasetId;
    if (datasetId) this.openDatasetEvent.emit(datasetId);
  }

  /** Number of rated completions of a ref id. */
  protected ratingTotal(id: string): number {
    return promptStudioRatingTotal(this.ratings()[id]);
  }

  /** Whether an item chip shows a rating bar. */
  protected hasRatings(id: string): boolean {
    return this.ratingTotal(id) > 0;
  }

  /** Bar segments of a ref id. */
  protected ratingSegments(id: string): Array<{ grade: PromptStudioRating; share: number }> {
    return promptStudioRatingSegments(this.ratings()[id]).map((segment) => ({
      grade: segment.grade,
      share: segment.share,
    }));
  }

  /** Colour class of a bar segment. */
  protected ratingColor(grade: PromptStudioRating): string {
    return PROMPT_STUDIO_RATING_COLORS[grade];
  }

  /** Accessible description of an item rating bar. */
  protected ratingsLabel(id: string): string {
    const counts = promptStudioRatingCount(this.ratings()[id]);
    return this.translate.instant("harness.promptStudio.rating.barLabel", {
      great: counts.great,
      good: counts.good,
      neutral: counts.neutral,
      bad: counts.bad,
    });
  }

  /** Name shown on an item chip: its own, else `Item N` by its place. */
  protected itemLabel(item: PromptStudioItemView, index: number): string {
    if (item.name && item.name.length) return item.name;
    return this.translate.instant("harness.promptStudio.block.itemDefault", { number: index + 1 });
  }

  /** Adds an empty variant to the block, with a new id the owner creates. */
  protected handleAddVariant(): void {
    if (this.disabled()) return;
    this.addVariantEvent.emit({ variantId: `var-${generateRandomValue()}` });
  }

  /** Duplicates a variant with a new id, the owner copying the text. */
  protected handleDuplicateVariant(variantId: string): void {
    if (this.disabled()) return;
    this.duplicateVariantEvent.emit({
      variantId,
      newId: `var-${generateRandomValue()}`,
    });
  }

  /** Saves the variant when the editor is left with changes. */
  protected handleBlur(): void {
    if (this.disabled()) return;
    if (this.dirty()) this.saveEvent.emit();
  }

  /** Keyboard shortcuts of the block editor. */
  protected handleKeydown(event: KeyboardEvent): void {
    if (this.disabled()) return;
    // CodeMirror handles its own keymap first (Mod-Enter and Shift-Mod-Enter included)
    // and marks the event handled; do not run the shortcut a second time.
    if (event.defaultPrevented) return;
    if (!(event.ctrlKey || event.metaKey) || event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    if (this.block().kind === "data") {
      this.saveEvent.emit();
      return;
    }
    if (event.shiftKey) this.saveAndAddEvent.emit();
    else this.saveEvent.emit();
  }

  /** Copies the composed text of the block on the clipboard. */
  protected copyBlock(): void {
    const text = this.composedText();
    try {
      void navigator.clipboard?.writeText(text).catch(() => undefined);
    } catch {
      // A browser without the clipboard API still leaves the text in the editor.
    }
    this.copied.set(true);
    clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => this.copied.set(false), 2000);
  }

  /** Runs the action chosen in the block menu. */
  protected handleMenu(action: PromptStudioBlockMenuAction): void {
    if (this.disabled()) return;
    if (action === "up" || action === "down") {
      this.moveEvent.emit(action);
      return;
    }
    if (action === "rename") {
      this.renameValue.set(this.block().name ?? "");
      this.renameOpen.set(true);
      return;
    }
    if (action === "mute") {
      this.muteEvent.emit();
      return;
    }
    if (action === "execute") {
      this.executeAllEvent.emit();
      return;
    }
    if (action === "delete") {
      this.deleteOpen.set(true);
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

  /** Emits the new name of the block. */
  protected saveRename(): void {
    this.renameEvent.emit({ name: this.renameValue().trim() });
    this.renameOpen.set(false);
  }

  /** Discards the rename. */
  protected cancelRename(): void {
    this.renameOpen.set(false);
    this.renameValue.set("");
  }

  /** Discards the delete. */
  protected cancelDelete(): void {
    this.deleteOpen.set(false);
  }

  /** Confirms the delete of the block. */
  protected confirmDelete(): void {
    this.deleteOpen.set(false);
    this.deleteEvent.emit();
  }

  /** Completes the open suggestion with the chosen variable name. */
  protected handlePick(name: string): void {
    this.variableExtensions?.accept(name);
    this.suggestionOpen.set(false);
    this.suggestions.set([]);
  }

  /** Emits a variable value changed in the popover. */
  protected handleVariableValue(change: IPromptStudioVariableChange): void {
    this.editingVariable.set(false);
    this.variableValueChange.emit(change);
  }

  /** Closes the edit of the variable value. */
  protected handleVariableClose(): void {
    this.editingVariable.set(false);
  }
}

/** Identity key of a hovered or edited variable, or `""` for none. */
function variableKey(variable: PromptStudioVariableInfo | null): string {
  return variable ? `${variable.scope}:${variable.name}:${variable.value}` : "";
}
