import {
  Component,
  ElementRef,
  computed,
  effect,
  input,
  linkedSignal,
  output,
  viewChild,
} from "@angular/core";
import { AgentTranslateFallbackPipe } from "@decaf-ts/for-angular/agent";
import {
  COMPOSER_COMMAND_DEFAULT_GROUP,
  COMPOSER_COMMANDS,
  filterComposerCommands,
  groupComposerCommands,
  type ComposerCommand,
} from "./composer-commands";

let composerCommandPaletteSequence = 0;

/**
 * @description Accessible command palette for the harness composer
 * @summary Renders a combobox search field over a grouped listbox of composer
 * commands. Implements the WAI-ARIA combobox pattern: the search input owns
 * `aria-activedescendant`, arrows move the active option, Home/End jump,
 * Enter selects, and Escape closes. Filtering/ranking is delegated to the pure
 * command core.
 * @class ComposerCommandPaletteComponent
 * @category Composer
 */
@Component({
  selector: "ngx-harness-composer-command-palette",
  templateUrl: "./composer-command-palette.component.html",
  styleUrls: ["./composer-command-palette.component.scss"],
  imports: [AgentTranslateFallbackPipe],
  standalone: true,
})
export class ComposerCommandPaletteComponent {
  /** Command catalog. */
  readonly commands = input<readonly ComposerCommand[]>(COMPOSER_COMMANDS);
  /** Controlled query value (leading `/` optional). */
  readonly query = input<string>("");
  /** Whether the palette is visible. */
  readonly open = input<boolean>(true);
  /** Disables every control. */
  readonly disabled = input<boolean>(false);

  /** Emits the selected command. */
  readonly select = output<ComposerCommand>();
  /** Emits when the palette should close. */
  readonly close = output<void>();
  /** Emits every query edit. */
  readonly queryChange = output<string>();

  private readonly instance = ++composerCommandPaletteSequence;
  /** Search input, focused when the palette opens. */
  readonly searchInput = viewChild<ElementRef<HTMLInputElement>>("search");
  /** Local query, re-synced when the controlled input changes. */
  readonly localQuery = linkedSignal(() => this.query());

  /** Filtered command list. */
  readonly filtered = computed(() =>
    filterComposerCommands(this.commands(), this.localQuery())
  );
  /** Grouped filtered commands. */
  readonly groups = computed(() => groupComposerCommands(this.filtered()));
  /** Active option index, reset to the first row whenever the filter changes. */
  readonly activeIndex = linkedSignal<ComposerCommand[], number>({
    source: () => this.filtered(),
    computation: () => 0,
  });

  /** Input id. */
  readonly inputId = `composer-command-palette-${this.instance}-input`;
  /** Listbox id. */
  readonly listId = `composer-command-palette-${this.instance}-list`;
  /** Active option id referenced by the combobox. */
  readonly activeDescendant = computed(() =>
    this.filtered().length > 0 ? this.optionId(this.activeIndex()) : null
  );

  constructor() {
    effect(() => {
      if (this.open()) {
        queueMicrotask(() => this.focusSearch());
      }
    });
  }

  /** Stable DOM id for one option. */
  optionId(index: number): string {
    return `composer-command-palette-${this.instance}-option-${index}`;
  }

  /** Flat index of a command within the filtered list. */
  flatIndex(command: ComposerCommand): number {
    return this.filtered().indexOf(command);
  }

  /** Display label for a command group. */
  groupLabel(group: string): string {
    const value = group || COMPOSER_COMMAND_DEFAULT_GROUP;
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  /** Focus the search field. */
  focusSearch(): void {
    this.searchInput()?.nativeElement.focus();
  }

  /** Emit the edited query and reset the highlight. */
  onQueryInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.localQuery.set(value);
    this.activeIndex.set(0);
    this.queryChange.emit(value);
  }

  /** Handles combobox keyboard navigation. */
  onKeydown(event: KeyboardEvent): void {
    if (this.disabled()) return;
    const total = this.filtered().length;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (total > 0) this.activeIndex.update((index) => (index + 1) % total);
        break;
      case "ArrowUp":
        event.preventDefault();
        if (total > 0)
          this.activeIndex.update((index) => (index - 1 + total) % total);
        break;
      case "Home":
        if (total > 0) {
          event.preventDefault();
          this.activeIndex.set(0);
        }
        break;
      case "End":
        if (total > 0) {
          event.preventDefault();
          this.activeIndex.set(total - 1);
        }
        break;
      case "Enter":
        if (total > 0) {
          event.preventDefault();
          this.selectActive();
        }
        break;
      case "Escape":
        event.preventDefault();
        this.close.emit();
        break;
      default:
        break;
    }
  }

  /** Select the active command. */
  selectActive(): void {
    const command = this.filtered()[this.activeIndex()];
    if (command) this.choose(command);
  }

  /** Emit a specific command and close. */
  choose(command: ComposerCommand): void {
    if (this.disabled()) return;
    this.select.emit(command);
    this.close.emit();
  }
}
