/**
 * @module harness-prompt-studio/ui/components/message
 * @description One message section (System Message or User Message) of the prompt editor: its
 * blocks, the insert control between blocks, "Add Block", the token count, a collapse control
 * and a copy control.
 * @summary The composed text of the message uses the same composition as Preview and Generate.
 * The section only emits the changes; the editor recomposes the messages.
 */
import { CommonModule } from "@angular/common";
import { CdkDragDrop, DragDropModule } from "@angular/cdk/drag-drop";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  model,
  output,
  signal,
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
import { estimateContent } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioBlock,
  PromptStudioDatasetView,
  PromptStudioRatingCounts,
} from "../../../shared/contracts";
import {
  composePrompt,
  type PromptStudioDatasetData,
  type PromptStudioVersionLike,
} from "../../../shared/compose";
import { DcfHarnessPromptStudioBlockComponent } from "../block/block.component";
import { DcfHarnessPromptStudioBlockMenuComponent } from "../block-menu/block-menu.component";
import type { PromptStudioBlockMenuAction } from "../block-menu/block-menu.component";
import type { IPromptStudioVariableChange } from "../variable-popover/variable-popover.component";
import { harnessPromptStudioMessageTheme, type IHarnessPromptStudioMessageTheme } from "./theme";

/** Role of a message section. */
export type PromptStudioMessageRole = "system" | "user";

/**
 * @description One message section (`ngx-decaf-harness-prompt-studio-message`)
 * @class DcfHarnessPromptStudioMessageComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-message",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessPromptStudioBlockComponent,
    DcfHarnessPromptStudioBlockMenuComponent,
    DcfIconComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
    DragDropModule,
  ],
  templateUrl: "./message.component.html",
  styleUrl: "./message.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioMessageComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioMessageTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioMessageTheme>(() =>
    mergeTheme<IHarnessPromptStudioMessageTheme>(harnessPromptStudioMessageTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-message-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Message role. */
  readonly role = input.required<PromptStudioMessageRole>();
  /** Blocks of the message. */
  readonly blocks = input<readonly PromptStudioBlock[]>([]);
  /** Draft text by variant id. */
  readonly texts = input<Record<string, string>>({});
  /** Head version number by variant id. */
  readonly versions = input<Record<string, number>>({});
  /** Rating counts by variant or item id (archived completions included). */
  readonly ratings = input<PromptStudioRatingCounts>({});
  /** Ref id highlighted in the completion list; empty when none. */
  readonly highlightRef = input("");
  /** Datasets of the data blocks, with their items and affix. */
  readonly datasets = input<readonly PromptStudioDatasetView[]>([]);
  /** Latest item texts by item id, for data blocks. */
  readonly dataTexts = input<Record<string, string>>({});
  /** Prompt variables used by copy, token count and highlight. */
  readonly promptVariables = input<Record<string, string>>({});
  /** Project variables used by copy, token count and highlight. */
  readonly projectVariables = input<Record<string, string>>({});
  /** Variant ids whose text changed since the last save. */
  readonly dirtyVariants = input<readonly string[]>([]);
  /** Whether the message is not editable (another prompt is being loaded). */
  readonly disabled = input(false);

  /** Emitted with the new block list of this message. */
  readonly blocksChange = output<{ role: PromptStudioMessageRole; blocks: PromptStudioBlock[] }>();
  /** Emitted when a block is dropped on this message. */
  readonly dropEvent = output<{
    fromRole: PromptStudioMessageRole;
    toRole: PromptStudioMessageRole;
    fromIndex: number;
    toIndex: number;
  }>();
  /** Emitted with the typed text of a variant. */
  readonly textChange = output<{ id: string; value: string }>();
  /** Emitted when a variant is picked as active. */
  readonly selectVariantEvent = output<{ blockId: string; variantId: string }>();
  /** Emitted when a variant is added to a block. */
  readonly addVariantEvent = output<{ blockId: string; variantId: string }>();
  /** Emitted when a variant is renamed. */
  readonly renameVariantEvent = output<{ blockId: string; variantId: string; name: string }>();
  /** Emitted when a variant is cleared. */
  readonly clearVariantEvent = output<{ blockId: string; variantId: string }>();
  /** Emitted when a variant is duplicated. */
  readonly duplicateVariantEvent = output<{
    blockId: string;
    variantId: string;
    newId: string;
  }>();
  /** Emitted when a variant is deleted. */
  readonly deleteVariantEvent = output<{ blockId: string; variantId: string }>();
  /** Emitted when the variant is saved. */
  readonly saveEvent = output<void>();
  /** Emitted when the variant is saved and a text block is added after it. */
  readonly saveAndAddEvent = output<{ blockId: string }>();
  /** Emitted with a variable value changed in a block popover. */
  readonly variableValueChange = output<IPromptStudioVariableChange>();
  /** Emitted when a data block asks for the dataset selection window. */
  readonly addDataRequestEvent = output<{
    role: PromptStudioMessageRole;
    index: number | null;
  }>();
  /** Emitted when a dataset link of a data block is pressed. */
  readonly openDatasetEvent = output<string>();
  /** Emitted with the text typed in the active item of a data block. */
  readonly dataTextChange = output<{ itemId: string; value: string }>();
  /** Emitted when "Execute for all variants" is chosen on a block. */
  readonly executeAllEvent = output<{ blockId: string }>();
  /** Emitted with the active ref id when a block's highlight control is pressed. */
  readonly highlightEvent = output<string>();

  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Whether the blocks are hidden. */
  protected readonly collapsed = signal(false);
  /** Whether the copy control just copied the message. */
  protected readonly copied = signal(false);
  private copyTimer: ReturnType<typeof setTimeout> | undefined;

  /** Translation key of the message title. */
  protected readonly titleKey = computed(() =>
    this.role() === "system"
      ? "harness.promptStudio.message.system"
      : "harness.promptStudio.message.user"
  );

  /** Dataset data by dataset id, for the data blocks of the message. */
  private readonly datasetData = computed<Map<string, PromptStudioDatasetData>>(() =>
    new Map(
      this.datasets().map((dataset) => [
        dataset.id,
        {
          prefix: dataset.prefix ?? "",
          suffix: dataset.suffix ?? "",
          itemIds: [...(dataset.items ?? [])]
            .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id))
            .map((item) => item.id),
        },
      ])
    )
  );

  /** Composed text of the message, with variables substituted and data items literal. */
  protected readonly composedText = computed(() => {
    const versions = new Map<string, PromptStudioVersionLike>();
    for (const [id, body] of Object.entries(this.texts() ?? {})) {
      versions.set(id, { id, number: this.versions()[id] ?? 1, body });
    }
    const itemNames = new Map<string, string>();
    for (const dataset of this.datasets()) {
      for (const item of dataset.items ?? []) {
        if (item.name !== undefined) itemNames.set(item.id, item.name);
        const body = this.dataTexts()[item.id] ?? item.text ?? "";
        versions.set(item.id, { id: item.id, number: item.version, body });
      }
    }
    return (
      composePrompt(
        {
          messages: [{ role: this.role(), blocks: [...this.blocks()] }],
          variables: this.promptVariables(),
        },
        versions,
        this.projectVariables(),
        itemNames,
        this.datasetData()
      ).sent.find((message) => message.role === this.role())?.text ?? ""
    );
  });

  /** Dataset of one data block. */
  protected datasetOf(block: PromptStudioBlock): PromptStudioDatasetView | null {
    if (block.kind !== "data" || !block.datasetId) return null;
    return this.datasets().find((dataset) => dataset.id === block.datasetId) ?? null;
  }

  /**
   * Active variant or item id of a block: for a data block the first remaining item is used when
   * the stored active item no longer exists in the dataset.
   */
  protected activeIdOf(block: PromptStudioBlock): string {
    if (block.kind !== "data") return block.activeId;
    const dataset = this.datasetOf(block);
    if (!dataset) return block.activeId;
    const items = [...(dataset.items ?? [])].sort(
      (left, right) => left.order - right.order || left.id.localeCompare(right.id)
    );
    return items.some((item) => item.id === block.activeId)
      ? block.activeId
      : items[0]?.id ?? block.activeId;
  }

  /** Estimated tokens of the composed message. */
  protected readonly tokens = computed(() => estimateContent(this.composedText()));

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.copyTimer));
  }

  /** Copies the composed text of the message on the clipboard. */
  protected copyMessage(): void {
    try {
      void navigator.clipboard?.writeText(this.composedText()).catch(() => undefined);
    } catch {
      // A browser without the clipboard API leaves the text in the blocks.
    }
    this.copied.set(true);
    clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => this.copied.set(false), 2000);
  }

  /** Emits a new block list of this message. */
  private emitBlocks(blocks: PromptStudioBlock[]): void {
    if (this.disabled()) return;
    this.blocksChange.emit({ role: this.role(), blocks });
  }

  /** Creates a new text block with one empty variant. */
  private newTextBlock(): PromptStudioBlock {
    const variantId = `var-${generateRandomValue()}`;
    return {
      id: `block-${generateRandomValue()}`,
      kind: "text",
      muted: false,
      activeId: variantId,
      variants: [{ id: variantId }],
    };
  }

  /** Adds a block at the end of the message (Add Block menu); Data asks for a dataset first. */
  protected handleAdd(action: PromptStudioBlockMenuAction): void {
    if (this.disabled() || (action !== "text" && action !== "data")) return;
    if (action === "data") {
      this.addDataRequestEvent.emit({ role: this.role(), index: null });
      return;
    }
    this.emitBlocks([...this.blocks(), this.newTextBlock()]);
  }

  /** Adds a block at the chosen place (insert control between blocks). */
  protected handleInsert(index: number, action: PromptStudioBlockMenuAction): void {
    if (this.disabled() || (action !== "text" && action !== "data")) return;
    if (action === "data") {
      this.addDataRequestEvent.emit({ role: this.role(), index });
      return;
    }
    const blocks = [...this.blocks()];
    blocks.splice(index, 0, this.newTextBlock());
    this.emitBlocks(blocks);
  }

  /** Handles a block dropped on this message. */
  protected handleDrop(event: CdkDragDrop<PromptStudioMessageRole>): void {
    if (this.disabled()) return;
    const fromRole = (event.previousContainer.data ?? this.role()) as PromptStudioMessageRole;
    this.dropEvent.emit({
      fromRole,
      toRole: this.role(),
      fromIndex: event.previousIndex,
      toIndex: event.currentIndex,
    });
  }

  /** Updates one block of this message. */
  private updateBlock(blockId: string, change: (block: PromptStudioBlock) => PromptStudioBlock): void {
    this.emitBlocks(
      this.blocks().map((block) => (block.id === blockId ? change(block) : block))
    );
  }

  /** Moves a block up or down inside the message. */
  protected handleMove(blockId: string, direction: "up" | "down"): void {
    if (this.disabled()) return;
    const blocks = [...this.blocks()];
    const index = blocks.findIndex((block) => block.id === blockId);
    if (index < 0) return;
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= blocks.length) return;
    const [moving] = blocks.splice(index, 1);
    blocks.splice(target, 0, moving);
    this.emitBlocks(blocks);
  }

  /** Toggles the mute of a block. */
  protected handleMute(blockId: string): void {
    this.updateBlock(blockId, (block) => ({ ...block, muted: !block.muted }));
  }

  /** Removes a block after its confirmation. */
  protected handleDelete(blockId: string): void {
    this.emitBlocks(this.blocks().filter((block) => block.id !== blockId));
  }

  /** Renames a block. */
  protected handleRename(blockId: string, name: string): void {
    this.updateBlock(blockId, (block) => {
      const next = { ...block };
      if (name.length) next.name = name;
      else delete next.name;
      return next;
    });
  }

  /** Makes another variant of a block active. */
  protected handleSelectVariant(blockId: string, variantId: string): void {
    this.updateBlock(blockId, (block) => {
      if (!block.variants.some((variant) => variant.id === variantId)) return block;
      this.selectVariantEvent.emit({ blockId, variantId });
      return { ...block, activeId: variantId };
    });
  }

  /** Adds an empty variant to a block and makes it active. */
  protected handleAddVariant(blockId: string, variantId: string): void {
    const block = this.blocks().find((entry) => entry.id === blockId);
    if (!block) return;
    // The owner learns the new variant first so its text exists before the structure is saved.
    this.addVariantEvent.emit({ blockId, variantId });
    this.updateBlock(blockId, (current) => ({
      ...current,
      activeId: variantId,
      variants: [...current.variants, { id: variantId }],
    }));
  }

  /** Renames a variant of a block. */
  protected handleRenameVariant(blockId: string, variantId: string, name: string): void {
    this.updateBlock(blockId, (block) => ({
      ...block,
      variants: block.variants.map((variant) => {
        if (variant.id !== variantId) return variant;
        const next = { ...variant };
        if (name.length) next.name = name;
        else delete next.name;
        return next;
      }),
    }));
    this.renameVariantEvent.emit({ blockId, variantId, name });
  }

  /** Clears a variant of a block. */
  protected handleClearVariant(blockId: string, variantId: string): void {
    this.clearVariantEvent.emit({ blockId, variantId });
  }

  /** Duplicates a variant of a block with the same latest text and makes it active. */
  protected handleDuplicateVariant(blockId: string, variantId: string, newId: string): void {
    const block = this.blocks().find((entry) => entry.id === blockId);
    if (!block) return;
    // The owner copies the text first so the structural save carries it.
    this.duplicateVariantEvent.emit({ blockId, variantId, newId });
    this.updateBlock(blockId, (current) => ({
      ...current,
      activeId: newId,
      variants: [
        ...current.variants,
        { id: newId, ...(current.variants.find((variant) => variant.id === variantId)?.name ? { name: current.variants.find((variant) => variant.id === variantId)!.name } : {}) },
      ],
    }));
  }

  /** Makes another item of a data block active. */
  protected handleSelectDataItem(blockId: string, itemId: string): void {
    this.updateBlock(blockId, (block) => (block.kind === "data" ? { ...block, activeId: itemId } : block));
  }

  /** Deletes a variant of a block while at least one other remains. */
  protected handleDeleteVariant(blockId: string, variantId: string): void {
    const block = this.blocks().find((entry) => entry.id === blockId);
    if (!block || block.variants.length <= 1) return;
    this.updateBlock(blockId, (current) => {
      const variants = current.variants.filter((variant) => variant.id !== variantId);
      return {
        ...current,
        variants,
        activeId: current.activeId === variantId ? variants[0].id : current.activeId,
      };
    });
    this.deleteVariantEvent.emit({ blockId, variantId });
  }
}
