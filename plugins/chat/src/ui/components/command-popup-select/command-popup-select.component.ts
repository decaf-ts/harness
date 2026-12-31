/**
 * @module harness-chat/ui/components/command-popup-select/command-popup-select.component
 * @description Popup select opened by the `/model` and `/permission` command menu rows.
 * @summary A focused search field filters the loaded options locally; the
 * highlight opens on the option marked as the session's current value, arrow
 * keys wrap, Enter and Tab accept, Escape and Shift+Tab dismiss and return focus
 * to the composer. The host supplies the options and applies the pick.
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  AngularEngineKeys,
  DcfInputFieldComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import {
  matchTextTier,
  normalizeMenuQuery,
} from '../slash-commands/command-menu';
import { harnessCommandPopupSelectTheme } from './theme';
import type { IHarnessCommandPopupSelectTheme } from './theme';

/** One selectable row of the command popup select. */
export interface HarnessCommandPopupOption {
  /** Stable option identifier handed back on pick. */
  readonly id: string;
  /** Localized primary label. */
  readonly label: string;
  /** Optional short detail line (provider name, preset description). */
  readonly detail?: string;
  /** Whether the option is the session's current value. */
  readonly active?: boolean;
}

/**
 * @description Filter popup options against a typed query
 * @summary Labels match fuzzily (prefix, substring, ordered subsequence) and
 * details match as contiguous substrings; a blank query keeps every row in
 * load order.
 * @param {readonly HarnessCommandPopupOption[]} options - loaded option rows.
 * @param {string} query - live filter text.
 * @return {HarnessCommandPopupOption[]} the filtered rows in ranked order.
 * @function filterPopupOptions
 * @memberOf module:harness-chat/ui/components/command-popup-select/command-popup-select.component
 */
export function filterPopupOptions(
  options: readonly HarnessCommandPopupOption[],
  query: string
): HarnessCommandPopupOption[] {
  const needle = normalizeMenuQuery(query);
  if (!needle) return [...options];
  const ranked: Array<{
    option: HarnessCommandPopupOption;
    index: number;
    tier: number;
  }> = [];
  options.forEach((option, index) => {
    const labelTier = matchTextTier(needle, option.label);
    const detailHit =
      typeof option.detail === 'string' &&
      option.detail.toLowerCase().includes(needle)
        ? 1
        : null;
    const tiers = [labelTier, detailHit].filter(
      (tier): tier is number => tier !== null
    );
    if (tiers.length === 0) return;
    ranked.push({ option, index, tier: Math.min(...tiers) });
  });
  ranked.sort(
    (left, right) => left.tier - right.tier || left.index - right.index
  );
  return ranked.map((entry) => entry.option);
}

/**
 * @description Popup select for the `/model` and `/permission` commands
 * @summary Purely presentational over the caller's options: emits `pick` with
 * the accepted option or `dismiss` when the user closes it. The search input
 * carries the combobox semantics and `aria-activedescendant` points at the
 * highlighted option.
 * @class DcfHarnessChatCommandPopupSelectComponent
 * @category Agent
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-command-popup-select',
  standalone: true,
  imports: [CommonModule, DcfInputFieldComponent],
  templateUrl: './command-popup-select.component.html',
  styleUrl: './command-popup-select.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatCommandPopupSelectComponent implements IDecafComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Loaded option rows. */
  readonly options = input<readonly HarnessCommandPopupOption[]>([]);
  /** Accessible name of the popup (`/model options`). */
  readonly title = input('');
  /** Search field placeholder and accessible name. */
  readonly searchPlaceholder = input('');
  /** Accessible name of the search combobox; defaults to the placeholder. */
  readonly searchLabel = input('');
  /** Empty text shown when no options were loaded. */
  readonly emptyLabel = input('');
  /** Text shown when a query filters every option out. */
  readonly noResultsLabel = input('');
  /** Caller-provided classes appended to the root slot. */
  readonly className = input('');
  /** Per-instance identifier for the shared component contract. */
  readonly uid = input(
    `dcf-harness-command-popup-select-${generateRandomValue()}`
  );
  /** Current locale model for the shared component contract. */
  readonly locale = model('');
  /** Refreshing model for the shared component contract. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Emits the accepted option. */
  readonly pick = output<HarnessCommandPopupOption>();
  /** Emits when the popup should close. */
  readonly dismiss = output<void>();

  /** Consumer theme override merged one level over `harnessCommandPopupSelectTheme`. */
  readonly theme = input<Partial<IHarnessCommandPopupSelectTheme>>();
  /** Theme slots of the popup after the consumer override. */
  protected readonly resolvedTheme =
    computed<IHarnessCommandPopupSelectTheme>(() =>
      mergeTheme<IHarnessCommandPopupSelectTheme>(
        harnessCommandPopupSelectTheme,
        this.theme()
      )
    );
  readonly elementClass = computed(
    () => `${this.resolvedTheme().root} ${this.className()}`.trim()
  );
  /** Live search text. */
  readonly search = signal('');
  /** Filtered rows in display order. */
  readonly filtered = computed<HarnessCommandPopupOption[]>(() =>
    filterPopupOptions(this.options(), this.search())
  );
  /** Highlighted row: the current value on open, the top row while filtering. */
  readonly activeIndex = linkedSignal<
    { rows: HarnessCommandPopupOption[]; query: string },
    number
  >({
    source: () => ({ rows: this.filtered(), query: this.search() }),
    computation: ({ rows, query }) => {
      if (query.trim().length > 0) return 0;
      const active = rows.findIndex((row) => row.active === true);
      return active >= 0 ? active : 0;
    },
  });
  /** Per-instance listbox id. */
  readonly listId = computed(() => `${this.uid()}-listbox`);
  /** Per-instance search input id. */
  readonly searchId = computed(() => `${this.uid()}-search`);
  /** Highlighted option id, or `null` when nothing matches. */
  readonly activeDescendant = computed(() =>
    this.filtered().length > 0 ? this.optionId(this.activeIndex()) : null
  );

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          dark
        )
      );
    });
    effect(() => {
      this.filtered();
      this.activeIndex();
      this.listId();
      this.activeDescendant();
      this.searchLabel();
      this.searchPlaceholder();
      untracked(() => this.syncCombobox());
    });
    afterNextRender(() => {
      this.syncCombobox();
      this.focusSearch();
    });
  }

  /** Stable DOM id of one option row. */
  optionId(index: number): string {
    return `${this.uid()}-option-${index}`;
  }

  /** Updates the local filter text. */
  handleSearch(value: string | null | undefined): void {
    this.search.set(value ?? '');
  }

  /** Highlights an explicit row when it is in range. */
  setActive(index: number): void {
    if (index < 0 || index >= this.filtered().length) return;
    this.activeIndex.set(index);
  }

  /** Moves the highlight by a keyboard delta, wrapping at the ends. */
  navigate(delta: number): void {
    const total = this.filtered().length;
    if (total === 0) return;
    this.setActive((this.activeIndex() + delta + total) % total);
  }

  /** Emits the highlighted option. */
  pickActive(): void {
    const option = this.filtered()[this.activeIndex()];
    if (option) this.pick.emit(option);
  }

  /** Emits the clicked option. */
  choose(option: HarnessCommandPopupOption): void {
    this.pick.emit(option);
  }

  /** Emits the dismissal request. */
  handleDismiss(): void {
    this.dismiss.emit();
  }

  /** Handles the popup combobox keys on the search input. */
  onKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.navigate(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.navigate(-1);
        break;
      case 'Home':
        event.preventDefault();
        this.setActive(0);
        break;
      case 'End':
        event.preventDefault();
        this.setActive(this.filtered().length - 1);
        break;
      case 'Enter':
        event.preventDefault();
        this.pickActive();
        break;
      case 'Tab':
        event.preventDefault();
        if (event.shiftKey) this.handleDismiss();
        else this.pickActive();
        break;
      case 'Escape':
        event.preventDefault();
        this.handleDismiss();
        break;
    }
  }

  /** Focuses the search input on desktop pointers. */
  private focusSearch(): void {
    const input = this.searchElement();
    if (!input) return;
    const coarse =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    if (coarse) return;
    input.focus();
  }

  /** Native search input inside the library field. */
  private searchElement(): HTMLInputElement | null {
    return this.host.nativeElement.querySelector<HTMLInputElement>(
      'ngx-decaf-input input'
    );
  }

  /** Mirrors the combobox ARIA attributes onto the native search input. */
  private syncCombobox(): void {
    const input = this.searchElement();
    if (!input) return;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', this.listId());
    const label = this.searchLabel() || this.searchPlaceholder();
    if (label) input.setAttribute('aria-label', label);
    const active = this.activeDescendant();
    if (active) input.setAttribute('aria-activedescendant', active);
    else input.removeAttribute('aria-activedescendant');
  }
}
