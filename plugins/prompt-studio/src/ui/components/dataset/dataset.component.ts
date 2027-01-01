/**
 * @module harness-prompt-studio/ui/components/dataset
 * @description Dataset page of Prompt Studio: details with token statistics, prefix and suffix
 * with the wrapped first item preview, affixation templates, the prompts using the dataset and
 * the item list with create, rename, duplicate, collapse, delete, search and versioned text edits.
 * @summary The component draws the dataset from the shared `PromptStudioDatasetDrafts` owner (one
 * owner of item text drafts, prefix and suffix drafts, their save queue and their local backups);
 * item text saves carry `baseVersion` and `baseUpdatedAt`, affix saves carry the dataset
 * `baseUpdatedAt`, stale saves keep both texts as versions or keep the newer stored affix with a
 * notice, and leaving flushes until no draft differs. The page keeps its own structural actions
 * (create, duplicate, delete, rename) and the search, collapse and window state.
 */
import { CommonModule } from "@angular/common";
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
  DcfTooltipDirective,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessTextEditorComponent } from "@decaf-ts/harness-core/ui";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui/menu";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui/menu";
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioDatasetView,
  PromptStudioItemView,
} from "../../../shared/contracts";
import { promptStudioTokenCount } from "../../../shared/tokens";
import { promptStudioErrorMessage } from "../../helpers/error";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { DcfHarnessPromptStudioAffixTemplatesComponent } from "../affix-templates/affix-templates.component";
import { promptStudioStorage, removeDatasetBackups } from "../workspace/backup";
import { PromptStudioDatasetDrafts } from "../workspace/dataset-drafts";
import { promptStudioNoticeKey } from "../workspace/merge";
import type { PromptStudioMergeNotice } from "../workspace/merge";
import {
  harnessPromptStudioDatasetTheme,
  type IHarnessPromptStudioDatasetTheme,
} from "./theme";

/**
 * @description Dataset page (`ngx-decaf-harness-prompt-studio-dataset`)
 * @class DcfHarnessPromptStudioDatasetComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-dataset",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessMenuComponent,
    DcfHarnessModalComponent,
    DcfHarnessPromptStudioAffixTemplatesComponent,
    DcfHarnessTextEditorComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
  ],
  templateUrl: "./dataset.component.html",
  styleUrl: "./dataset.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioDatasetComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioDatasetTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioDatasetTheme>(() =>
    mergeTheme<IHarnessPromptStudioDatasetTheme>(harnessPromptStudioDatasetTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-dataset-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Dataset shown, with its items, statistics and using prompts. */
  readonly dataset = input<PromptStudioDatasetView | null>(null);
  /** Whether the fields are not editable (another dataset is being loaded). */
  readonly disabled = input(false);
  /** Writer id of the draft backup; defaults to a generated id of this instance. */
  readonly writerId = input("");
  /**
   * Shared draft and save owner of dataset texts (item texts, prefix and suffix). When absent
   * (standalone use) the component creates one of its own.
   */
  readonly draftStore = input<PromptStudioDatasetDrafts | null>(null);

  /** Emitted after a change the side menu shows (name, item count). */
  readonly changedEvent = output<void>();
  /** Emitted once the dataset was deleted. */
  readonly deletedEvent = output<string>();
  /** Emitted when a prompt using the dataset is opened. */
  readonly openPromptEvent = output<string>();

  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Id of the dataset loaded from the input. */
  private readonly loadedId = signal("");
  /** Item text drafts, affix drafts and canonical view of the shared owner. */
  private readonly ownStore: PromptStudioDatasetDrafts;
  /** Search term filtering the item list. */
  protected readonly search = signal("");
  /** Ids of the collapsed items. */
  protected readonly collapsed = signal<Set<string>>(new Set());
  /** Whether the inline templates section is open. */
  protected readonly inlineOpen = signal(true);
  /** Whether the block templates section is open. */
  protected readonly blockOpen = signal(true);
  /** Whether the dataset menu is open. */
  protected readonly menuOpen = signal(false);
  /** Anchor of the dataset menu. */
  protected readonly menuAnchor = signal<HTMLElement | null>(null);
  /** Whether the dataset rename window is open. */
  protected readonly renameOpen = signal(false);
  /** Name typed in the dataset rename window. */
  protected readonly renameValue = signal("");
  /** Refusal shown in the dataset rename window. */
  protected readonly renameError = signal<string | null>(null);
  /** Whether the delete dataset confirmation is open. */
  protected readonly deleteOpen = signal(false);
  /** Refusal shown in the delete dataset confirmation. */
  protected readonly deleteError = signal<string | null>(null);
  /** Whether the delete all items confirmation is open. */
  protected readonly deleteItemsOpen = signal(false);
  /** Refusal shown in the delete all items confirmation. */
  protected readonly deleteItemsError = signal<string | null>(null);
  /** Item whose rename window is open. */
  protected readonly renameItemTarget = signal<PromptStudioItemView | null>(null);
  /** Name typed in the item rename window. */
  protected readonly renameItemValue = signal("");
  /** Action failure shown above the list. */
  protected readonly actionError = signal<string | null>(null);
  /** Whether a request is in flight. */
  protected readonly busy = signal(false);
  /** Item whose editor has focus, for the save shortcuts of the editor keymap. */
  protected readonly focusedItem = signal("");
  /** Extra CodeMirror extensions (save shortcuts), loaded on demand. */
  protected readonly editorExtensions = signal<Extension[]>([]);

  /** Whether the component was destroyed, so late imports drop their result. */
  private destroyed = false;
  /** Id of this instance, used when no writer id input is given. */
  private readonly ownWriterId = generateRandomValue(12);

  /** Rows of the dataset menu. */
  protected readonly menuItems = computed<IHarnessMenuItem[]>(() => [
    { id: "collapse", icon: "chevron-up", label: "harness.promptStudio.dataset.collapseAll" },
    { id: "expand", icon: "chevron-down", label: "harness.promptStudio.dataset.expandAll" },
    {
      id: "delete-all",
      icon: "x",
      label: "harness.promptStudio.dataset.deleteAll",
      danger: true,
      separatorBefore: true,
    },
    {
      id: "delete-dataset",
      icon: "trash",
      label: "harness.promptStudio.dataset.deleteDataset",
      danger: true,
    },
  ]);

  constructor() {
    this.ownStore = new PromptStudioDatasetDrafts({
      transport: this.transport,
      translate: this.translate,
      writerId: () => this.writer(),
    });
    void import("@codemirror/view")
      .then(({ keymap }) => {
        if (this.destroyed) return;
        this.editorExtensions.set([
          keymap.of([
            {
              key: "Shift-Mod-Enter",
              run: () => {
                this.runShortcut(true);
                return true;
              },
            },
            {
              key: "Mod-Enter",
              run: () => {
                this.runShortcut(false);
                return true;
              },
            },
          ]),
        ]);
      })
      .catch(() => undefined);
    effect(() => {
      const view = this.dataset();
      untracked(() => {
        if (view && view.id !== this.loadedId()) this.activate(view);
      });
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.backupDraft();
    });
  }

  /** Shared draft owner when given, else this instance's own. */
  private get owner(): PromptStudioDatasetDrafts {
    return this.draftStore() ?? this.ownStore;
  }

  /** Backup writer id of this instance. */
  private writer(): string {
    return this.writerId() || this.ownWriterId;
  }

  /** Dataset view shown: the canonical view of the shared owner, else the input. */
  protected readonly local = computed<PromptStudioDatasetView | null>(() => {
    const id = this.loadedId();
    if (!id) return this.dataset();
    return this.owner.views()[id] ?? null;
  });

  /** Merge notices of stale saves and replays. */
  protected readonly notices = computed(() => this.owner.notices());

  /** Items in list order (top first). */
  protected readonly items = computed<PromptStudioItemView[]>(() =>
    [...(this.local()?.items ?? [])].sort(
      (left, right) => left.order - right.order || left.id.localeCompare(right.id)
    )
  );

  /** Items kept by the search: name or latest text contains the term, ignoring case. */
  protected readonly filteredItems = computed<PromptStudioItemView[]>(() => {
    const term = this.search().trim().toLocaleLowerCase();
    const all = this.items();
    if (!term) return all;
    return all.filter((item) => {
      const name = (item.name ?? "").toLocaleLowerCase();
      const text = this.textOf(item).toLocaleLowerCase();
      return name.includes(term) || text.includes(term);
    });
  });

  /** Token count of the latest text of every item. */
  private readonly itemTokens = computed<number[]>(() =>
    this.items().map((item) => promptStudioTokenCount(this.textOf(item)))
  );

  /** Item count shown. */
  protected readonly itemCount = computed(() => this.items().length);
  /** Average token count of the latest item texts, rounded. */
  protected readonly averageTokens = computed(() => {
    const tokens = this.itemTokens();
    if (!tokens.length) return 0;
    return Math.round(tokens.reduce((total, value) => total + value, 0) / tokens.length);
  });
  /** Median token count of the latest item texts. */
  protected readonly medianTokens = computed(() => {
    const tokens = [...this.itemTokens()].sort((a, b) => a - b);
    if (!tokens.length) return 0;
    const middle = Math.floor(tokens.length / 2);
    return tokens.length % 2 === 1
      ? tokens[middle]
      : Math.round((tokens[middle - 1] + tokens[middle]) / 2);
  });

  /** Prefix shown: its draft, else the stored prefix. */
  protected readonly prefixDraft = computed(() => {
    const view = this.local();
    return view ? this.owner.affixValue(view.id, "prefix", view.prefix ?? "") : "";
  });

  /** Suffix shown: its draft, else the stored suffix. */
  protected readonly suffixDraft = computed(() => {
    const view = this.local();
    return view ? this.owner.affixValue(view.id, "suffix", view.suffix ?? "") : "";
  });

  /** Preview text: the first item wrapped by the current prefix and suffix. */
  protected readonly previewText = computed(() => {
    const first = this.items()[0];
    if (!first) return "";
    const text = this.textOf(first);
    return `${this.prefixDraft()}${text}${this.suffixDraft()}`;
  });

  /** Whether any draft of the dataset differs from the stored dataset. */
  protected readonly dirty = computed(() => {
    const view = this.local();
    return view ? this.owner.dirtyFor(view.id) : false;
  });

  /** Loads a dataset view: resets the page state and attaches it to the shared owner. */
  private activate(view: PromptStudioDatasetView): void {
    this.loadedId.set(view.id);
    if (this.draftStore()) {
      if (!this.draftStore()!.view(view.id)) this.draftStore()!.setView(view);
    } else {
      this.ownStore.attach(view);
    }
    this.collapsed.set(new Set());
    this.search.set("");
    this.actionError.set(null);
  }

  /** Text of an item as shown: its draft, else its stored latest text. */
  protected textOf(item: PromptStudioItemView): string {
    return this.owner.textOf(item);
  }

  /** Name of an item: its own when present, else `Item N` by its unfiltered list place. */
  protected nameOf(item: PromptStudioItemView): string {
    if (item.name && item.name.length) return item.name;
    const index = this.items().findIndex((entry) => entry.id === item.id);
    return this.translate.instant("harness.promptStudio.dataset.itemDefault", {
      number: (index < 0 ? 0 : index) + 1,
    });
  }

  /** Token count shown in one item header. */
  protected tokensOf(item: PromptStudioItemView): number {
    return promptStudioTokenCount(this.textOf(item));
  }

  /** Whether an item body is collapsed. */
  protected isCollapsed(itemId: string): boolean {
    return this.collapsed().has(itemId);
  }

  /** Collapses or expands one item. */
  protected toggleCollapsed(itemId: string): void {
    const next = new Set(this.collapsed());
    if (next.has(itemId)) next.delete(itemId);
    else next.add(itemId);
    this.collapsed.set(next);
  }

  /** Text of an item changed in its editor. */
  protected handleItemText(itemId: string, value: string): void {
    if (this.disabled()) return;
    this.owner.changeItem(itemId, value);
  }

  /** Item header buttons: keeps typed text before collapsing. */
  protected handleCollapse(event: Event, itemId: string): void {
    event.stopPropagation();
    if (this.owner.itemDraft(itemId) !== undefined) void this.saveItem(itemId);
    this.toggleCollapsed(itemId);
  }

  /** Runs the save shortcut of the focused item editor (Shift adds the next empty item). */
  private runShortcut(addNext: boolean): void {
    if (this.disabled()) return;
    const itemId = this.focusedItem();
    if (itemId) void this.saveItem(itemId, { addNext });
  }

  /** Saves one item text when it differs from the stored text. */
  protected async saveItem(itemId: string, options: { addNext?: boolean } = {}): Promise<boolean> {
    if (!this.local() || this.disabled()) return false;
    const ok = await this.owner.saveItem(itemId);
    if (!ok) {
      this.actionError.set(
        this.owner.error() ??
          this.translate.instant("harness.promptStudio.error")
      );
      return false;
    }
    if (options.addNext) return this.addItem();
    return true;
  }

  /** Saves the prefix or suffix draft, sending only the changed field. */
  protected async saveAffix(kind: "prefix" | "suffix"): Promise<boolean> {
    const view = this.local();
    if (!view || this.disabled()) return false;
    const ok = await this.owner.saveAffix(view.id, kind);
    if (!ok) {
      this.actionError.set(
        this.owner.error() ?? this.translate.instant("harness.promptStudio.error")
      );
      return false;
    }
    return true;
  }

  /** Prefix typed. */
  protected handlePrefix(event: unknown): void {
    const view = this.local();
    if (!view || this.disabled()) return;
    this.owner.changeAffix(view.id, "prefix", this.inputValue(event));
  }

  /** Suffix typed. */
  protected handleSuffix(event: unknown): void {
    const view = this.local();
    if (!view || this.disabled()) return;
    this.owner.changeAffix(view.id, "suffix", this.inputValue(event));
  }

  /** Search typed. */
  protected handleSearch(event: unknown): void {
    this.search.set(this.inputValue(event));
  }

  /** Saves the affix draft of a field when it is left. */
  protected async blurAffix(kind: "prefix" | "suffix"): Promise<void> {
    await this.saveAffix(kind);
  }

  /** Applies an affixation template: fills the drafts and stores the changed fields. */
  protected async applyTemplate(pair: { prefix: string; suffix: string }): Promise<void> {
    const view = this.local();
    if (!view || this.disabled()) return;
    this.owner.changeAffix(view.id, "prefix", pair.prefix);
    this.owner.changeAffix(view.id, "suffix", pair.suffix);
    await this.saveAffix("prefix");
    await this.saveAffix("suffix");
  }

  /** Adds an empty item at the top of the list. */
  protected async addItem(): Promise<boolean> {
    const view = this.local();
    if (!view || this.disabled()) return false;
    this.actionError.set(null);
    try {
      const created = await this.transport.createItem(view.id, {});
      this.insertItem(view.id, created);
      this.changedEvent.emit();
      return true;
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
      return false;
    }
  }

  /** Duplicates an item with its latest text. */
  protected async duplicateItem(item: PromptStudioItemView): Promise<void> {
    const view = this.local();
    if (!view || this.disabled()) return;
    this.actionError.set(null);
    try {
      const created = await this.transport.createItem(view.id, { text: this.textOf(item) });
      this.insertItem(view.id, created);
      this.changedEvent.emit();
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  /** Adds a created item to the canonical view of the shared owner. */
  private insertItem(datasetId: string, created: PromptStudioItemView): void {
    const current = this.owner.view(datasetId);
    if (!current) return;
    this.owner.setView({ ...current, items: [created, ...(current.items ?? [])] });
  }

  /** Deletes an item after dropping its draft. */
  protected async deleteItem(item: PromptStudioItemView): Promise<void> {
    const view = this.local();
    if (!view || this.disabled()) return;
    this.actionError.set(null);
    try {
      await this.transport.deleteItem(item.id);
      this.owner.removeItem(item.id);
      this.changedEvent.emit();
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  /** Opens the rename window of an item. */
  protected openRenameItem(item: PromptStudioItemView): void {
    if (this.disabled()) return;
    this.renameItemTarget.set(item);
    this.renameItemValue.set(item.name ?? "");
  }

  /** Keeps the item name typed in its rename window. */
  protected handleRenameItemInput(event: unknown): void {
    this.renameItemValue.set(this.inputValue(event));
  }

  /** Stores the item name. */
  protected async saveRenameItem(): Promise<void> {
    const target = this.renameItemTarget();
    if (!target) return;
    this.actionError.set(null);
    try {
      const updated = await this.transport.patchItem(target.id, {
        name: this.renameItemValue().trim(),
      });
      this.owner.applyItemUpdate(updated);
      this.renameItemTarget.set(null);
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  /** Discards the item rename. */
  protected cancelRenameItem(): void {
    this.renameItemTarget.set(null);
    this.renameItemValue.set("");
  }

  /** Keeps typed text and persists the drafts before another request. */
  async flushPending(): Promise<boolean> {
    const view = this.local();
    if (!view) return true;
    const ok = await this.owner.flush([view.id]);
    if (!ok) {
      this.actionError.set(
        this.owner.error() ?? this.translate.instant("harness.promptStudio.error")
      );
      return false;
    }
    return true;
  }

  /** Writes the local backup of the open dataset when it holds unsaved changes. */
  backupDraft(): boolean {
    const view = this.local();
    if (!view) return true;
    return this.owner.backup([view.id]);
  }

  /** Sends the pending drafts with keepalive requests when the page unloads. */
  sendOnLeave(): void {
    const view = this.local();
    if (!view) return;
    this.owner.sendKeepalive([view.id]);
  }

  /** Whether a save queue of the shared owner is running. */
  isSaving(): boolean {
    return this.owner.saving();
  }

  /** Opens the dataset rename window. */
  protected openRename(): void {
    if (this.disabled()) return;
    this.renameValue.set(this.local()?.name ?? "");
    this.renameError.set(null);
    this.renameOpen.set(true);
  }

  /** Keeps the dataset name typed in its rename window. */
  protected handleRenameInput(event: unknown): void {
    this.renameValue.set(this.inputValue(event));
  }

  /** Stores the dataset name. */
  protected async saveRename(): Promise<void> {
    const view = this.local();
    if (!view) return;
    const name = this.renameValue().trim();
    if (!name.length) {
      this.renameError.set(this.translate.instant("harness.promptStudio.nameRequired"));
      return;
    }
    this.busy.set(true);
    try {
      const updated = await this.transport.patchDataset(view.id, { name });
      this.owner.setView(updated);
      this.renameOpen.set(false);
      this.changedEvent.emit();
    } catch (error) {
      this.renameError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.busy.set(false);
    }
  }

  /** Discards the dataset rename. */
  protected cancelRename(): void {
    this.renameOpen.set(false);
    this.renameError.set(null);
  }

  /** Opens the dataset menu beside its trigger. */
  protected openMenu(event: Event): void {
    if (this.disabled()) return;
    this.menuAnchor.set((event.currentTarget ?? event.target) as HTMLElement | null);
    this.menuOpen.set(true);
  }

  /** Runs the dataset menu action chosen. */
  protected handleMenu(item: IHarnessMenuItem): void {
    this.menuOpen.set(false);
    if (item.id === "collapse") {
      this.collapsed.set(new Set(this.items().map((entry) => entry.id)));
      return;
    }
    if (item.id === "expand") {
      this.collapsed.set(new Set());
      return;
    }
    if (item.id === "delete-all") {
      this.deleteItemsError.set(null);
      this.deleteItemsOpen.set(true);
      return;
    }
    if (item.id === "delete-dataset") {
      this.deleteError.set(null);
      this.deleteOpen.set(true);
    }
  }

  /** Confirms deleting the dataset. */
  protected async confirmDelete(): Promise<void> {
    const view = this.local();
    if (!view) return;
    this.deleteError.set(null);
    this.busy.set(true);
    try {
      await this.transport.deleteDataset(view.id);
      removeDatasetBackups(promptStudioStorage(), view.id);
      this.owner.forgetDataset(view.id);
      this.deleteOpen.set(false);
      this.deletedEvent.emit(view.id);
      this.changedEvent.emit();
    } catch (error) {
      this.deleteError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.dataset.deleteFailed"))
      );
    } finally {
      this.busy.set(false);
    }
  }

  /** Discards the dataset delete. */
  protected cancelDelete(): void {
    this.deleteOpen.set(false);
    this.deleteError.set(null);
  }

  /** Confirms deleting every item of the dataset. */
  protected async confirmDeleteItems(): Promise<void> {
    const view = this.local();
    if (!view) return;
    this.deleteItemsError.set(null);
    this.busy.set(true);
    try {
      await this.transport.deleteDatasetItems(view.id);
      this.owner.setView({
        ...view,
        items: [],
        itemCount: 0,
        averageTokenCount: 0,
        medianTokenCount: 0,
      });
      this.collapsed.set(new Set());
      this.deleteItemsOpen.set(false);
      this.owner.backup([view.id]);
      this.changedEvent.emit();
    } catch (error) {
      this.deleteItemsError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    } finally {
      this.busy.set(false);
    }
  }

  /** Discards deleting every item. */
  protected cancelDeleteItems(): void {
    this.deleteItemsOpen.set(false);
    this.deleteItemsError.set(null);
  }

  /** Translation key of one merge notice. */
  protected noticeKey(notice: PromptStudioMergeNotice): string {
    return promptStudioNoticeKey(notice);
  }

  /** Dismisses one merge notice. */
  protected dismissNotice(id: number): void {
    this.owner.dismissNotice(id);
  }

  /** Value carried by an input event of the library fields. */
  private inputValue(event: unknown): string {
    const value =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    return value === null || value === undefined ? "" : String(value);
  }
}
