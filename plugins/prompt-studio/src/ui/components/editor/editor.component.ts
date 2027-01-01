/**
 * @module harness-prompt-studio/ui/components/editor
 * @description Editor area of Prompt Studio: the Messages, Variables, Evaluators and Details tabs.
 * @summary The Messages tab draws the System and User messages with their blocks; the Variables
 * tab shows the prompt and project variables; the Evaluators tab carries its count; the Details
 * tab draws the details component. Tabs show the number of variables and of evaluators. The
 * owner keeps the draft messages and texts: the editor receives the draft and emits every change.
 */
import { CommonModule } from "@angular/common";
import { DragDropModule } from "@angular/cdk/drag-drop";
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
  DcfTabComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { inject } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioBlock,
  PromptStudioDatasetView,
  PromptStudioMessage,
  PromptStudioEvaluatorView,
  PromptStudioPromptView,
  PromptStudioRatingCounts,
} from "../../../shared/contracts";
import type { PromptStudioCost } from "../../helpers/format";
import { DcfHarnessPromptStudioDetailsComponent } from "../details/details.component";
import { DcfHarnessEvaluatorListComponent } from "../evaluator-list/evaluator-list.component";
import {
  DcfHarnessPromptStudioMessageComponent,
  type PromptStudioMessageRole,
} from "../message/message.component";
import type { IPromptStudioVariableChange } from "../variable-popover/variable-popover.component";
import { DcfHarnessPromptStudioVariablesComponent } from "../variables/variables.component";
import { harnessPromptStudioEditorTheme, type IHarnessPromptStudioEditorTheme } from "./theme";

/** Draft id of the system message kept for the spec 1 helper that no longer edits texts. */
export const PROMPT_STUDIO_SYSTEM_DRAFT_ID = "__prompt_studio_system__";

/**
 * @description Editor area (`ngx-decaf-harness-prompt-studio-editor`)
 * @class DcfHarnessPromptStudioEditorComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-editor",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessEvaluatorListComponent,
    DcfHarnessPromptStudioDetailsComponent,
    DcfHarnessPromptStudioMessageComponent,
    DcfHarnessPromptStudioVariablesComponent,
    DcfTabComponent,
    DcfTranslatePipe,
    DragDropModule,
  ],
  templateUrl: "./editor.component.html",
  styleUrl: "./editor.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioEditorComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioEditorTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioEditorTheme>(() =>
    mergeTheme<IHarnessPromptStudioEditorTheme>(harnessPromptStudioEditorTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-editor-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** The prompt being edited (draft messages and variables merged by the owner). */
  readonly prompt = input<PromptStudioPromptView | null>(null);
  /** Draft texts by variant id, kept by the owner across a reload. */
  readonly texts = input<Record<string, string>>({});
  /** Datasets of the data blocks, with their items and affix. */
  readonly datasets = input<readonly PromptStudioDatasetView[]>([]);
  /** Latest item texts by item id, for data blocks. */
  readonly dataTexts = input<Record<string, string>>({});
  /**
   * Variant ids whose draft text differs from the last saved text, kept by the owner of the
   * draft: the block asks its owner to save when it is left while dirty.
   */
  readonly dirtyVariants = input<readonly string[]>([]);
  /** Project variables of the prompt's project. */
  readonly projectVariables = input<Record<string, string>>({});
  /** Total completions shown on the Details tab. */
  readonly totalCompletions = input(0);
  /** Inference cost per currency shown on the Details tab. */
  readonly costs = input<readonly PromptStudioCost[]>([]);
  /** Finished completions of the prompt with no known price, shown on the Details tab. */
  readonly unpricedCount = input(0);
  /** Number of evaluators of the prompt, shown on the Evaluators tab. */
  readonly evaluatorCount = input(0);
  /** Evaluators of the prompt shown on the Evaluators tab. */
  readonly evaluators = input<readonly PromptStudioEvaluatorView[]>([]);
  /** Rating counts by variant or item id (archived completions included). */
  readonly ratings = input<PromptStudioRatingCounts>({});
  /** Ref id highlighted in the completion list; empty when none. */
  readonly highlightRef = input("");
  /** Whether a save is in flight. */
  readonly saving = input(false);
  /** Whether the fields and Save are not editable (another prompt is being loaded). */
  readonly disabled = input(false);

  /** Emitted with the full message list after any block or variant structural edit. */
  readonly messagesChange = output<PromptStudioMessage[]>();
  /** Emitted with the text of one variant as it changes. */
  readonly textChange = output<{ id: string; value: string }>();
  /** Emitted when Save is pressed or a save shortcut fires. */
  readonly saveEvent = output<void>();
  /** Emitted when Ctrl/Cmd + Shift + Enter saves and adds a text block after it. */
  readonly saveAndAddEvent = output<void>();
  /** Emitted with the notes saved on the Details tab. */
  readonly notesEvent = output<{ notes: string }>();
  /** Emitted with a prompt variable value changed on its tab or in a popover. */
  readonly variableChangeEvent = output<IPromptStudioVariableChange>();
  /** Emitted when a variant is added to a block, with the new variant id. */
  readonly addVariantEvent = output<{ blockId: string; variantId: string }>();
  /** Emitted when a variant is duplicated, with the new variant id. */
  readonly duplicateVariantEvent = output<{
    blockId: string;
    variantId: string;
    newId: string;
  }>();
  /** Emitted when a variant is cleared to an empty text. */
  readonly clearVariantEvent = output<{ blockId: string; variantId: string }>();
  /** Emitted when the link to the project panel is pressed. */
  readonly openProjectEvent = output<void>();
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
  /** Emitted when the Evaluators tab changes or deletes an evaluator, so its owner reloads. */
  readonly evaluatorsChangedEvent = output<void>();

  private readonly translate = inject(TranslateService);

  /** Active tab: 0 Messages, 1 Variables, 2 Evaluators, 3 Details. */
  protected readonly activeTab = signal(0);

  /** Number of prompt variables. */
  protected readonly variableCount = computed(
    () => Object.keys(this.prompt()?.variables ?? {}).length
  );

  /** Tab entries, with the counts of the Variables and Evaluators tabs. */
  protected readonly tabItems = computed(() => {
    const variables = this.translate.instant("harness.promptStudio.tabs.variables");
    const evaluators = this.translate.instant("harness.promptStudio.tabs.evaluators");
    return [
      { title: "harness.promptStudio.tabs.messages" },
      { title: `${variables} (${this.variableCount()})` },
      { title: `${evaluators} (${this.evaluatorCount()})` },
      { title: "harness.promptStudio.tabs.details" },
    ];
  });

  /** Draft messages of the prompt, always with a system and a user message. */
  protected readonly messages = computed<PromptStudioMessage[]>(() => {
    const source = this.prompt()?.messages ?? [];
    const system = source.find((message) => message.role === "system");
    const user = source.find((message) => message.role === "user");
    return [
      { role: "system", blocks: [...(system?.blocks ?? [])] },
      { role: "user", blocks: [...(user?.blocks ?? [])] },
    ];
  });

  /** Blocks of the system message. */
  protected readonly systemBlocks = computed(() => this.blocksOf("system"));

  /** Blocks of the user message. */
  protected readonly userBlocks = computed(() => this.blocksOf("user"));

  private blocksOf(role: PromptStudioMessageRole): PromptStudioBlock[] {
    return this.messages().find((message) => message.role === role)?.blocks ?? [];
  }

  /** Emits the full message list with one role's blocks replaced. */
  private emitRoleBlocks(role: PromptStudioMessageRole, blocks: PromptStudioBlock[]): void {
    this.messagesChange.emit(
      this.messages().map((message) =>
        message.role === role ? { ...message, blocks: [...blocks] } : message
      )
    );
  }

  /** Replaces the blocks of a message after a block or variant edit. */
  protected handleBlocksChange(change: {
    role: PromptStudioMessageRole;
    blocks: PromptStudioBlock[];
  }): void {
    if (this.disabled()) return;
    this.emitRoleBlocks(change.role, change.blocks);
  }

  /** Moves a dragged block inside its message or to the other message. */
  protected handleDrop(drop: {
    fromRole: PromptStudioMessageRole;
    toRole: PromptStudioMessageRole;
    fromIndex: number;
    toIndex: number;
  }): void {
    if (this.disabled()) return;
    const messages = this.messages().map((message) => ({
      ...message,
      blocks: [...message.blocks],
    }));
    const from = messages.find((message) => message.role === drop.fromRole);
    const to = messages.find((message) => message.role === drop.toRole);
    if (!from || !to) return;
    if (drop.fromIndex < 0 || drop.fromIndex >= from.blocks.length) return;
    const [moving] = from.blocks.splice(drop.fromIndex, 1);
    const target = Math.max(0, Math.min(drop.toIndex, to.blocks.length));
    to.blocks.splice(target, 0, moving);
    this.messagesChange.emit(messages);
  }

  /** Creates an empty text block with one new variant. */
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

  /** Saves the variant and adds a new text block right after it. */
  protected handleSaveAndAdd(blockId: string): void {
    if (this.disabled()) return;
    this.saveEvent.emit();
    const messages = this.messages().map((message) => ({
      ...message,
      blocks: [...message.blocks],
    }));
    for (const message of messages) {
      const index = message.blocks.findIndex((block) => block.id === blockId);
      if (index < 0) continue;
      message.blocks.splice(index + 1, 0, this.newTextBlock());
      this.messagesChange.emit(messages);
      return;
    }
  }

  /** Saves the prompt texts. */
  protected handleSave(): void {
    if (this.disabled()) return;
    this.saveEvent.emit();
  }
}
