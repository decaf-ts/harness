/**
 * @module harness-prompt-studio/ui/components/editor
 * @description Editor area of Prompt Studio: the prompt tab and the Details tab.
 * @summary Composes the library tabs component. The prompt tab edits the text of the active
 * variant of the system message and of the user message; the Details tab draws the details
 * component. The owner keeps the draft texts and patches the prompt.
 */
import { CommonModule } from "@angular/common";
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
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { PromptStudioPromptView } from "../../../shared/contracts";
import type { PromptStudioCost } from "../../helpers/format";
import { DcfHarnessPromptStudioDetailsComponent } from "../details/details.component";
import { harnessPromptStudioEditorTheme, type IHarnessPromptStudioEditorTheme } from "./theme";

/** Draft id of the system message while the prompt has no system block yet. */
export const PROMPT_STUDIO_SYSTEM_DRAFT_ID = "__prompt_studio_system__";

/** The tab entries: the prompt and its details. */
const TAB_ITEMS = [
  { title: "harness.promptStudio.tabs.prompt" },
  { title: "harness.promptStudio.tabs.details" },
];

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
    DcfHarnessPromptStudioDetailsComponent,
    DcfTabComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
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

  /** The prompt being edited. */
  readonly prompt = input<PromptStudioPromptView | null>(null);
  /** Draft texts by variant id, kept by the owner across a reload. */
  readonly texts = input<Record<string, string>>({});
  /** Total completions shown on the Details tab. */
  readonly totalCompletions = input(0);
  /** Inference cost per currency shown on the Details tab. */
  readonly costs = input<readonly PromptStudioCost[]>([]);
  /** Finished completions of the prompt with no known price, shown on the Details tab. */
  readonly unpricedCount = input(0);
  /** Whether a save is in flight. */
  readonly saving = input(false);
  /** Whether the fields and Save are not editable (another prompt is being loaded). */
  readonly disabled = input(false);

  /** Emitted with the text of one variant as it changes. */
  readonly textChange = output<{ id: string; value: string }>();
  /** Emitted when Save is pressed. */
  readonly saveEvent = output<void>();
  /** Emitted with the notes saved on the Details tab. */
  readonly notesEvent = output<{ notes: string }>();

  protected readonly tabItems = TAB_ITEMS;
  /** Active tab: 0 the prompt, 1 the details. */
  protected readonly activeTab = signal(0);

  /** Variant shown for the system message; a draft id while the system message has no block. */
  protected readonly systemId = computed(
    () => this.activeId("system") ?? PROMPT_STUDIO_SYSTEM_DRAFT_ID
  );
  /** Variant shown for the user message. */
  protected readonly userId = computed(() => this.activeId("user"));
  /** Text of the system variant. */
  protected readonly systemText = computed(() => this.textOf(this.systemId()));
  /** Text of the user variant. */
  protected readonly userText = computed(() => this.textOf(this.userId()));

  private activeId(role: "system" | "user"): string | null {
    const prompt = this.prompt();
    if (!prompt) return null;
    for (const message of prompt.messages ?? []) {
      if (message.role !== role) continue;
      const block = (message.blocks ?? []).find((entry) => !entry.muted) ?? (message.blocks ?? [])[0];
      if (block?.activeId) return block.activeId;
    }
    return null;
  }

  private textOf(id: string | null): string {
    if (!id) return "";
    const draft = this.texts();
    if (Object.prototype.hasOwnProperty.call(draft, id)) return draft[id];
    return this.prompt()?.texts?.[id] ?? "";
  }

  /** Emits the text typed in one variant field. */
  protected handleText(id: string | null, event: unknown): void {
    if (!id || this.disabled()) return;
    const value =
      typeof event === "string"
        ? event
        : ((event as { value?: unknown } | null)?.value != null
            ? String((event as { value?: unknown }).value)
            : "");
    this.textChange.emit({ id, value });
  }

  /** Emits the save of the prompt texts. */
  protected handleSave(): void {
    if (this.disabled()) return;
    this.saveEvent.emit();
  }
}
