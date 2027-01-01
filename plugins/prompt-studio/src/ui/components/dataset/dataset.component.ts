/**
 * @module harness-prompt-studio/ui/components/dataset
 * @description Dataset page of Prompt Studio: details with token statistics, prefix and suffix
 * with the wrapped first item preview, affixation templates, the prompts using the dataset and
 * the item list with create, rename, duplicate, collapse, delete, search and versioned text edits.
 * @summary The component owns the drafts of the open dataset (item texts, prefix and suffix) and
 * saves them through the plugin transport: item text follows the versioning rule (`baseVersion`
 * keeps both edits when another tab moved the item), an affix save sends only the changed field,
 * and leaving writes the dataset draft to `localStorage` (`workspace/backup.ts`) so typed text is
 * never lost; opening a dataset replays those entries.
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
import {
  promptStudioStorage,
  readDatasetBackups,
  removeDatasetBackup,
  removeDatasetBackups,
  sameDatasetDraftState,
  writeDatasetBackup,
  type IPromptStudioDatasetBackup,
  type IPromptStudioDatasetDraftState,
} from "../workspace/backup";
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

  /** Emitted after a change the side menu shows (name, item count). */
  readonly changedEvent = output<void>();
  /** Emitted once the dataset was deleted. */
  readonly deletedEvent = output<string>();
  /** Emitted when a prompt using the dataset is opened. */
  readonly openPromptEvent = output<string>();

  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Local copy of the dataset with the edits stored so far. */
  protected readonly local = signal<PromptStudioDatasetView | null>(null);
  /** Item text drafts by item id. */
  protected readonly drafts = signal<Record<string, string>>({});
  /** Prefix draft. */
  protected readonly prefixDraft = signal("");
  /** Suffix draft. */
  protected readonly suffixDraft = signal("");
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

  /** Dataset id currently loaded from the input. */
  private loadedId = "";
  /** Base versions to send for replayed item drafts (keeps both when the server moved on). */
  private readonly replayBaseVersions = new Map<string, number>();
  /** Backup entries accepted on reopen, removed once their replay save succeeds. */
  private replayEntries: IPromptStudioDatasetBackup[] = [];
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
      const text = (this.drafts()[item.id] ?? item.text ?? "").toLocaleLowerCase();
      return name.includes(term) || text.includes(term);
    });
  });

  /** Token count of the latest text of every item. */
  private readonly itemTokens = computed<number[]>(() =>
    this.items().map((item) =>
      promptStudioTokenCount(this.drafts()[item.id] ?? item.text ?? "")
    )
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

  /** Preview text: the first item wrapped by the current prefix and suffix. */
  protected readonly previewText = computed(() => {
    const first = this.items()[0];
    if (!first) return "";
    const text = this.drafts()[first.id] ?? first.text ?? "";
    return `${this.prefixDraft()}${text}${this.suffixDraft()}`;
  });

  /** Whether any draft differs from the stored dataset. */
  protected readonly dirty = computed(() => {
    const view = this.local();
    if (!view) return false;
    if (this.prefixDraft() !== view.prefix || this.suffixDraft() !== view.suffix) return true;
    return view.items.some((item) => (this.drafts()[item.id] ?? item.text ?? "") !== (item.text ?? ""));
  });

  constructor() {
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
        if (view && view.id !== this.loadedId) this.load(view);
      });
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.backupDraft();
    });
  }

  /** Backup writer id of this instance. */
  private writer(): string {
    return this.writerId() || this.ownWriterId;
  }

  /** Loads a dataset view: sorted items, saved texts, affix drafts and backup replay. */
  private load(view: PromptStudioDatasetView): void {
    this.loadedId = view.id;
    const sorted = [...(view.items ?? [])].sort(
      (left, right) => left.order - right.order || left.id.localeCompare(right.id)
    );
    const local: PromptStudioDatasetView = {
      ...view,
      items: sorted.map((item) => ({ ...item })),
      prompts: [...(view.prompts ?? [])],
    };
    this.local.set(local);
    this.prefixDraft.set(view.prefix ?? "");
    this.suffixDraft.set(view.suffix ?? "");
    const drafts: Record<string, string> = {};
    for (const item of sorted) drafts[item.id] = item.text ?? "";
    this.drafts.set(drafts);
    this.collapsed.set(new Set());
    this.search.set("");
    this.actionError.set(null);
    this.replayBaseVersions.clear();
    this.replayBackups(local);
  }

  /**
   * Replays every dataset backup entry over the fresh view: identical content removes the entry;
   * a local item text becomes a draft saved with its base version (the server keeps both when the
   * head moved); an affix applies only while the server still holds the base affix.
   */
  private replayBackups(view: PromptStudioDatasetView): void {
    const storage = promptStudioStorage();
    const entries = readDatasetBackups(storage, view.id);
    if (!entries.length) return;
    let applied = false;
    const accepted: IPromptStudioDatasetBackup[] = [];
    const drafts: Record<string, string> = { ...this.drafts() };
    for (const entry of entries) {
      const server: IPromptStudioDatasetDraftState = {
        name: view.name,
        prefix: view.prefix ?? "",
        suffix: view.suffix ?? "",
        items: Object.fromEntries(
          view.items.map((item) => [item.id, { text: item.text ?? "", version: item.version }])
        ),
      };
      if (sameDatasetDraftState(entry.local, server)) {
        removeDatasetBackup(storage, view.id, entry.writerId);
        continue;
      }
      for (const [itemId, localItem] of Object.entries(entry.local.items)) {
        const baseItem = entry.base.items[itemId];
        const serverItem = view.items.find((item) => item.id === itemId);
        if (!baseItem || !serverItem || localItem.text === baseItem.text) continue;
        if (drafts[itemId] === localItem.text) continue;
        drafts[itemId] = localItem.text;
        this.replayBaseVersions.set(itemId, baseItem.version);
        applied = true;
      }
      if (
        entry.local.prefix !== entry.base.prefix &&
        (view.prefix ?? "") === entry.base.prefix
      ) {
        this.prefixDraft.set(entry.local.prefix);
        applied = true;
      }
      if (
        entry.local.suffix !== entry.base.suffix &&
        (view.suffix ?? "") === entry.base.suffix
      ) {
        this.suffixDraft.set(entry.local.suffix);
        applied = true;
      }
      accepted.push(entry);
    }
    if (!accepted.length) return;
    this.drafts.set(drafts);
    this.replayEntries = accepted;
    if (!applied) {
      for (const entry of accepted) removeDatasetBackup(storage, view.id, entry.writerId);
      this.replayEntries = [];
      return;
    }
    void this.flushPending().then((ok) => {
      if (!ok) return;
      for (const entry of this.replayEntries) {
        removeDatasetBackup(promptStudioStorage(), view.id, entry.writerId);
      }
      this.replayEntries = [];
    });
  }

  /** Text of an item as shown: its draft, else its stored latest text. */
  protected textOf(item: PromptStudioItemView): string {
    return this.drafts()[item.id] ?? item.text ?? "";
  }

  /** Name of an item: its own when present, else `Item N` by its place in the list. */
  protected nameOf(item: PromptStudioItemView, index: number): string {
    if (item.name && item.name.length) return item.name;
    return this.translate.instant("harness.promptStudio.dataset.itemDefault", { number: index + 1 });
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
    this.drafts.update((rows) => ({ ...rows, [itemId]: value }));
  }

  /** Item header buttons: keeps typed text before collapsing. */
  protected handleCollapse(event: Event, itemId: string): void {
    event.stopPropagation();
    if (this.dirty()) void this.saveItem(itemId);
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
    const view = this.local();
    if (!view || this.disabled()) return false;
    const item = view.items.find((entry) => entry.id === itemId);
    if (item) {
      const draft = this.drafts()[itemId] ?? item.text ?? "";
      if (draft !== (item.text ?? "")) {
        const sent = draft;
        const baseVersion = this.replayBaseVersions.get(itemId) ?? item.version;
        try {
          const updated = await this.transport.patchItem(itemId, { text: sent, baseVersion });
          this.replayBaseVersions.delete(itemId);
          this.applyItem(updated, sent);
          this.syncOwnBackup();
        } catch (error) {
          this.actionError.set(
            promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
          );
          return false;
        }
      }
    }
    if (options.addNext) return this.addItem();
    return true;
  }

  /** Applies a saved item view, keeping a draft typed meanwhile. */
  private applyItem(updated: PromptStudioItemView, sentText: string): void {
    this.local.update((view) =>
      view
        ? {
            ...view,
            items: view.items.map((entry) => (entry.id === updated.id ? { ...entry, ...updated } : entry)),
          }
        : view
    );
    this.drafts.update((rows) => {
      const current = rows[updated.id];
      if (current !== undefined && current !== sentText) return rows;
      return { ...rows, [updated.id]: updated.text ?? "" };
    });
  }

  /** Saves the prefix or suffix draft, sending only the changed field. */
  protected async saveAffix(kind: "prefix" | "suffix"): Promise<boolean> {
    const view = this.local();
    if (!view || this.disabled()) return false;
    const draft = kind === "prefix" ? this.prefixDraft() : this.suffixDraft();
    if (draft === (view[kind] ?? "")) return true;
    try {
      const updated = await this.transport.patchDataset(view.id, { [kind]: draft });
      this.local.update((current) =>
        current
          ? { ...current, prefix: updated.prefix ?? current.prefix, suffix: updated.suffix ?? current.suffix }
          : current
      );
      this.syncOwnBackup();
      return true;
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
      return false;
    }
  }

  /** Prefix typed. */
  protected handlePrefix(event: unknown): void {
    this.prefixDraft.set(this.inputValue(event));
  }

  /** Suffix typed. */
  protected handleSuffix(event: unknown): void {
    this.suffixDraft.set(this.inputValue(event));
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
    this.prefixDraft.set(pair.prefix);
    this.suffixDraft.set(pair.suffix);
    const patch: { prefix?: string; suffix?: string } = {};
    if (pair.prefix !== (view.prefix ?? "")) patch.prefix = pair.prefix;
    if (pair.suffix !== (view.suffix ?? "")) patch.suffix = pair.suffix;
    if (!Object.keys(patch).length) return;
    try {
      const updated = await this.transport.patchDataset(view.id, patch);
      this.local.update((current) =>
        current
          ? { ...current, prefix: updated.prefix ?? current.prefix, suffix: updated.suffix ?? current.suffix }
          : current
      );
      this.syncOwnBackup();
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  /** Adds an empty item at the top of the list. */
  protected async addItem(): Promise<boolean> {
    const view = this.local();
    if (!view || this.disabled()) return false;
    this.actionError.set(null);
    try {
      const created = await this.transport.createItem(view.id, {});
      this.local.update((current) =>
        current ? { ...current, items: [created, ...current.items] } : current
      );
      this.drafts.update((rows) => ({ ...rows, [created.id]: created.text ?? "" }));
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
      this.local.update((current) =>
        current ? { ...current, items: [created, ...current.items] } : current
      );
      this.drafts.update((rows) => ({ ...rows, [created.id]: created.text ?? "" }));
      this.changedEvent.emit();
    } catch (error) {
      this.actionError.set(
        promptStudioErrorMessage(error, this.translate.instant("harness.promptStudio.error"))
      );
    }
  }

  /** Deletes an item after dropping its draft. */
  protected async deleteItem(item: PromptStudioItemView): Promise<void> {
    const view = this.local();
    if (!view || this.disabled()) return;
    this.actionError.set(null);
    try {
      await this.transport.deleteItem(item.id);
      this.local.update((current) =>
        current
          ? { ...current, items: current.items.filter((entry) => entry.id !== item.id) }
          : current
      );
      this.drafts.update((rows) => {
        const next = { ...rows };
        delete next[item.id];
        return next;
      });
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
      this.local.update((current) =>
        current
          ? {
              ...current,
              items: current.items.map((entry) =>
                entry.id === target.id ? { ...entry, name: updated.name } : entry
              ),
            }
          : current
      );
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
    let ok = true;
    for (const item of this.items()) {
      if (!(await this.saveItem(item.id))) ok = false;
    }
    if (!(await this.saveAffix("prefix"))) ok = false;
    if (!(await this.saveAffix("suffix"))) ok = false;
    if (ok) {
      for (const entry of this.replayEntries) {
        removeDatasetBackup(promptStudioStorage(), view.id, entry.writerId);
      }
      this.replayEntries = [];
      this.removeOwnBackupIfClean();
    }
    return ok;
  }

  /** Writes the local backup of the open dataset when it holds unsaved changes. */
  backupDraft(): boolean {
    const view = this.local();
    if (!view || !this.dirty()) return true;
    return writeDatasetBackup(promptStudioStorage(), {
      datasetId: view.id,
      writerId: this.writer(),
      base: this.draftState(view, (item) => item.text ?? ""),
      local: this.draftState(view, (item) => this.textOf(item)),
    });
  }

  /** Sends the pending drafts with keepalive requests when the page unloads. */
  sendOnLeave(): void {
    const view = this.local();
    if (!view || !this.dirty()) return;
    const patch: { prefix?: string; suffix?: string } = {};
    if (this.prefixDraft() !== (view.prefix ?? "")) patch.prefix = this.prefixDraft();
    if (this.suffixDraft() !== (view.suffix ?? "")) patch.suffix = this.suffixDraft();
    if (Object.keys(patch).length) {
      void this.transport.patchDataset(view.id, patch).catch(() => undefined);
    }
    for (const item of view.items) {
      const draft = this.drafts()[item.id] ?? item.text ?? "";
      if (draft === (item.text ?? "")) continue;
      try {
        void this.transport
          .patchItem(item.id, { text: draft, baseVersion: item.version }, { keepalive: true })
          .catch(() => undefined);
      } catch {
        // A failed leave save must not stop the page from unloading.
      }
    }
  }

  /** Snapshot of the dataset used by the backup. */
  private draftState(
    view: PromptStudioDatasetView,
    textOf: (item: PromptStudioItemView) => string
  ): IPromptStudioDatasetDraftState {
    const items: IPromptStudioDatasetDraftState["items"] = {};
    for (const item of view.items) {
      Object.defineProperty(items, item.id, {
        value: { text: textOf(item), version: item.version },
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    return {
      name: view.name,
      prefix: this.prefixDraft(),
      suffix: this.suffixDraft(),
      items,
    };
  }

  /** Removes this writer's backup once nothing is dirty. */
  private syncOwnBackup(): void {
    if (!this.dirty()) this.removeOwnBackupIfClean();
  }

  /** Removes this writer's backup entry when the local state matches the server. */
  private removeOwnBackupIfClean(): void {
    const view = this.local();
    if (!view) return;
    const base = this.draftState(view, (item) => item.text ?? "");
    const local = this.draftState(view, (item) => this.textOf(item));
    if (sameDatasetDraftState(base, local)) {
      removeDatasetBackup(promptStudioStorage(), view.id, this.writer());
    }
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
      this.local.update((current) => (current ? { ...current, name: updated.name } : current));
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
      this.local.update((current) =>
        current ? { ...current, items: [], itemCount: 0, averageTokenCount: 0, medianTokenCount: 0 } : current
      );
      this.drafts.set({});
      this.collapsed.set(new Set());
      this.deleteItemsOpen.set(false);
      this.removeOwnBackupIfClean();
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

  /** Value carried by an input event of the library fields. */
  private inputValue(event: unknown): string {
    const value =
      event && typeof event === "object" && "value" in event
        ? (event as { value?: unknown }).value
        : event;
    return value === null || value === undefined ? "" : String(value);
  }
}

