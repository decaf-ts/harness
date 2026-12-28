/**
 * @module harness-core/ui/components/shortcuts
 * @description The Keyboard shortcuts section of the settings.
 * @summary Lists the shortcuts the plugins declare, one card per owner, with their keys drawn for the
 * platform. It searches by name or by pressing the keys, records a new key on Change (Escape cancels, a
 * conflict is said with the other action's name and not saved), restores one row or all of them, and
 * shows fixed keys without a button. With a plugin off its shortcuts leave the list and do nothing:
 * the rows come from the registry the application fills while the plugin is on.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  OnDestroy,
  OnInit,
  computed,
  inject,
  input,
  model,
  signal,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfButtonComponent,
  DcfCardComponent,
  DcfInputFieldComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  HARNESS_SHORTCUTS,
  type HarnessShortcutBinding,
  type HarnessShortcutModifier,
  type HarnessShortcutRow,
} from "../../common";
import { HarnessInnerAriaDirective } from "../../directives/harness-inner-aria.directive";
import { ShortcutsHeadingHandler } from "../../handlers/shortcuts-heading.handler";
import { harnessShortcutsTheme } from "./theme";
import type { IHarnessShortcutsTheme } from "./theme";

/** One card of the section: the shortcuts of one owner. */
interface IShortcutGroup {
  readonly title: string;
  readonly rows: readonly HarnessShortcutRow[];
}

/** Modifiers of a captured keyboard event, in the order of the registry. */
function modifiersOf(event: KeyboardEvent): readonly HarnessShortcutModifier[] {
  const modifiers: HarnessShortcutModifier[] = [];
  if (event.ctrlKey) modifiers.push("control");
  if (event.altKey) modifiers.push("alt");
  if (event.shiftKey) modifiers.push("shift");
  if (event.metaKey) modifiers.push("meta");
  return modifiers;
}

/**
 * @description Keyboard shortcuts section (`ngx-decaf-harness-shortcuts`).
 * @class DcfHarnessShortcutsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-shortcuts",
  standalone: true,
  imports: [DcfButtonComponent, DcfCardComponent, DcfInputFieldComponent, DcfTranslatePipe, HarnessInnerAriaDirective],
  templateUrl: "./shortcuts.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessShortcutsComponent implements IDecafComponent, OnInit, OnDestroy {
  /** Theme slots of the section. */
  readonly theme: IHarnessShortcutsTheme = harnessShortcutsTheme;
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-shortcuts-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette. */
  readonly enableDarkMode = input(true);

  private readonly shortcuts = inject(HARNESS_SHORTCUTS, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly query = signal("");
  protected readonly pressed = signal<string | null>(null);
  protected readonly recordingId = signal<string | null>(null);
  protected readonly errorFor = signal<{ id: string; message: string } | null>(null);
  private recordListener?: (event: KeyboardEvent) => void;

  /** Whether the changes are kept in this browser only. */
  protected readonly browserOnly = this.shortcuts?.browserOnly ?? true;

  /** Rows on screen: the pressed keys or the name search. */
  protected readonly rows = computed<readonly HarnessShortcutRow[]>(() => {
    const all = this.shortcuts?.rows() ?? [];
    const pressed = this.pressed();
    if (pressed) return all.filter((row) => row.id === pressed);
    const term = this.query().trim().toLowerCase();
    if (!term) return all;
    return all.filter((row) => row.title.toLowerCase().includes(term));
  });

  /** Rows grouped in one card for each owner, in their order. */
  protected readonly groups = computed<IShortcutGroup[]>(() => {
    const groups: IShortcutGroup[] = [];
    for (const row of this.rows()) {
      let group = groups.find((entry) => entry.title === row.group);
      if (!group) {
        group = { title: row.group, rows: [] };
        groups.push(group);
      }
      (group.rows as HarnessShortcutRow[]).push(row);
    }
    return groups;
  });

  constructor() {
    ShortcutsHeadingHandler.state = this;
    this.destroyRef.onDestroy(() => {
      if (ShortcutsHeadingHandler.state === this) ShortcutsHeadingHandler.state = undefined;
      this.stopRecord();
    });
  }

  ngOnInit(): void {
    // Nothing else to read: the rows live in the registry of the application.
  }

  ngOnDestroy(): void {
    this.stopRecord();
  }

  /** Applies the name search. */
  protected onSearch(event: unknown): void {
    this.pressed.set(null);
    this.query.set(String((event as { value?: unknown } | null)?.value ?? ""));
  }

  /** While the search field has the focus, pressing the keys of an action finds it. */
  protected onSearchKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape" && (this.query() || this.pressed())) {
      event.preventDefault();
      this.query.set("");
      this.pressed.set(null);
      return;
    }
    if (!event.ctrlKey && !event.metaKey && !event.altKey && !/^F\d+$/.test(event.key)) return;
    const id = this.shortcuts?.rowFor(event) ?? null;
    if (!id) return;
    event.preventDefault();
    event.stopPropagation();
    this.pressed.set(id);
  }

  /** Starts recording the next keys for the action; Escape cancels. */
  protected startRecord(row: HarnessShortcutRow): void {
    if (this.recordingId()) this.stopRecord();
    this.errorFor.set(null);
    this.recordingId.set(row.id);
    void this.shortcuts?.recording(true);
    this.recordListener = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (
        event.key === "Escape" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey
      ) {
        this.stopRecord();
        return;
      }
      if (["Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
      const binding: HarnessShortcutBinding = { code: event.code, modifiers: modifiersOf(event) };
      void this.applyChange(row.id, binding);
    };
    document.addEventListener("keydown", this.recordListener, true);
  }

  private stopRecord(): void {
    if (this.recordListener) {
      document.removeEventListener("keydown", this.recordListener, true);
      this.recordListener = undefined;
    }
    if (this.recordingId()) {
      this.recordingId.set(null);
      void this.shortcuts?.recording(false);
    }
  }

  private async applyChange(id: string, binding: HarnessShortcutBinding): Promise<void> {
    const result = await this.shortcuts?.change(id, binding);
    this.stopRecord();
    if (result?.ok) {
      this.errorFor.set(null);
      return;
    }
    const rows = this.shortcuts?.rows() ?? [];
    const other = result?.conflicts?.map((conflict) => rows.find((row) => row.id === conflict)?.title ?? conflict)[0];
    const message = other
      ? this.translate.instant("shortcuts.conflict", { name: other })
      : this.translate.instant("shortcuts.invalid");
    this.errorFor.set({ id, message });
  }

  /** Restores one row to its default. */
  protected restore(row: HarnessShortcutRow): void {
    this.errorFor.set(null);
    void this.shortcuts?.reset(row.id);
  }

  /** Restores every row to its default, from the heading button. */
  resetAll(): void {
    this.errorFor.set(null);
    void this.shortcuts?.resetAll();
  }
}
