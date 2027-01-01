/**
 * @module harness-chat/ui/components/model-selector/model-selector.component
 * @description Model and reasoning-effort selector for agent chat, with compact triggers and a single-panel variant.
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfEmptyStateComponent,
  DcfIconComponent,
  DcfImageComponent,
  DcfInputFieldComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
  NgxMediaService,
  DcfTooltipDirective,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import type { AgentChatModel, AgentChatModelEffort, AgentChatModelFavorite } from '../../../shared/types';
import { modelKey } from '../../../shared/modelKey';
import { isCliProvider, resolveProviderMark } from '../../../shared/providerMark';
import type { ProviderMark } from '../../../shared/providerMark';
import { HarnessInnerAriaDirective } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessMenuComponent } from '@decaf-ts/harness-core/ui/menu';
import type { IHarnessMenuItem } from '@decaf-ts/harness-core/ui/menu';
import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { formatTokenCount } from '../context-meter/context-meter.component';
import { chatModelSelectorTheme } from './theme';
import type { IChatModelSelectorTheme } from './theme';

/** Model and effort menu for the chat composer: the default two-level menu or the single-panel variant. */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-chat-model-selector',
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfEmptyStateComponent,
    DcfIconComponent,
    DcfImageComponent,
    DcfInputFieldComponent,
    DcfTranslatePipe,
    DcfHarnessChatIconComponent,
    DcfHarnessMenuComponent,
    HarnessInnerAriaDirective,
    DcfTooltipDirective,
  ],
  templateUrl: './model-selector.component.html',
  styleUrl: './model-selector.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatModelSelectorComponent implements IDecafComponent {
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Models offered by the selector. */
  readonly models = input<AgentChatModel[]>([]);
  /** Current model id or model object. */
  readonly model = input<AgentChatModel | string | null>(null);
  /** Current reasoning effort id, or `null` for the provider default. */
  readonly effort = input<string | null>(null);
  /** Disables the trigger and panel. */
  readonly disabled = input(false);
  /** Icon-only triggers: one for the model and, when the model has reasoning efforts, one for the effort. */
  readonly compact = input(false);
  /** `panel` renders the single dropdown panel (search, provider tray, models, Effort, Fast mode, Auto-compact) with a labelled trigger. */
  readonly variant = input<'default' | 'panel'>('default');
  /** Whether the `panel` variant shows the Effort, Fast mode and Auto-compact rows (set false by a host that does not bind them). */
  readonly showPanelSettings = input(true);
  /** Whether Fast mode is on for the selected model. */
  readonly fastMode = input(false);
  /** Per-session auto-compact setting shown by the Auto-compact segment. */
  readonly autoCompact = input<'auto' | '200k' | '1m'>('auto');
  /** Favourite models listed first in the active provider's list. */
  readonly favorites = input<readonly AgentChatModelFavorite[]>([]);
  /** Whether each model row shows the model's context window size ("unknown" when not known). */
  readonly showContextWindow = input(false);
  /** Optional provider icon URL overrides keyed by provider label. */
  readonly providerIcons = input<Readonly<Record<string, string>>>({});
  /** Translation key of the search placeholder in the single panel. */
  readonly searchPlaceholder = input<string>('harness.workspace.composer.search');
  /** Optional accessible name override for the trigger. */
  readonly ariaLabel = input('');
  /** Caller-provided classes appended to the root theme slot. */
  readonly className = input('');
  /** Per-instance identifier for the shared component contract. */
  readonly uid = input(`dcf-chat-model-selector-${generateRandomValue()}`);
  /** Current locale model for the shared component contract. */
  readonly locale = model('');
  /** Refreshing model for the shared component contract. */
  readonly refreshing = model(false);
  /** Whether this component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Emits the provider id chosen in the tray when it is not the one of the selected model. */
  readonly providerPickEvent = output<string>();
  /** Emits the selected model. */
  readonly modelChange = output<AgentChatModel>();
  /** Emits the selected effort id, or `undefined` for provider default. */
  readonly effortChange = output<string | undefined>();
  /** Emits every open/closed transition. */
  readonly openChange = output<boolean>();
  /** Emits the new Fast mode state. */
  readonly fastModeChange = output<boolean>();
  /** Emits the chosen Auto-compact setting. */
  readonly autoCompactChange = output<'auto' | '200k' | '1m'>();
  /** Emits a model favourite toggle. */
  readonly favoriteToggleEvent = output<AgentChatModelFavorite>();
  /** Emits when the Manage providers button is activated. */
  readonly manageProvidersEvent = output<void>();

  readonly theme = input<Partial<IChatModelSelectorTheme>>();
  protected readonly resolvedTheme = computed<IChatModelSelectorTheme>(() =>
    mergeTheme<IChatModelSelectorTheme>(chatModelSelectorTheme, this.theme())
  );
  readonly elementClass = computed(() => `${this.resolvedTheme().root} ${this.className()}`.trim());
  readonly isOpen = signal(false);
  readonly pane = signal<'root' | 'model' | 'effort'>('root');
  readonly search = signal('');
  readonly selected = computed<AgentChatModel | null>(() => {
    const current = this.model();
    if (!current) return null;
    if (typeof current !== 'string') return current;
    return this.models().find((item) => item.id === current) ?? null;
  });
  readonly currentEffort = computed(() => {
    const model = this.selected();
    const effortId = this.effort() ?? model?.reasoning?.defaultEffort;
    return model?.reasoning?.efforts.find((item) => item.id === effortId) ?? null;
  });
  readonly providerGroups = computed(() => {
    const groups = new Map<string, { name: string; models: AgentChatModel[] }>();
    const withoutProvider: AgentChatModel[] = [];
    for (const item of this.models()) {
      if (!item.provider) {
        withoutProvider.push(item);
        continue;
      }
      const key = this.providerKey(item);
      const group = groups.get(key) ?? { name: item.provider, models: [] };
      group.models.push(item);
      groups.set(key, group);
    }
    const query = this.search().trim().toLocaleLowerCase();
    const matches = (item: AgentChatModel) =>
      !query ||
      [item.name, item.id, item.description ?? '', item.provider ?? ''].join(' ').toLocaleLowerCase().includes(query);
    const result = [...groups]
      .map(([key, group]) => ({ key, name: group.name, models: group.models.filter(matches) }))
      .filter((group) => group.models.length);
    const other = withoutProvider.filter(matches);
    if (other.length) {
      const name = 'component.agent.model_selector.other';
      result.push({ key: name, name, models: other });
    }
    return result;
  });
  readonly hasModelMatches = computed(() => this.providerGroups().some((group) => group.models.length));
  readonly efforts = computed<AgentChatModelEffort[]>(() => this.selected()?.reasoning?.efforts ?? []);
  /** Providers in catalogue order with the metadata needed for their mark. */
  readonly providers = computed<{ key: string; name: string; providerId?: string; baseUrl?: string }[]>(() => {
    const out: { key: string; name: string; providerId?: string; baseUrl?: string }[] = [];
    const seen = new Set<string>();
    for (const item of this.models()) {
      const key = this.providerKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key,
        name: item.provider ?? 'component.agent.model_selector.other',
        ...(item.providerId ? { providerId: item.providerId } : {}),
        ...(item.baseUrl ? { baseUrl: item.baseUrl } : {}),
      });
    }
    return out;
  });
  /** Key of the provider the single panel shows: its id, else its label. */
  readonly activeProvider = signal<string | null>(null);
  /** Whether the box of Effort choices is open beside the single panel. */
  readonly effortOpen = signal(false);
  private effortLeaving: ReturnType<typeof setTimeout> | undefined;
  /** Rows of the Effort box: the provider default (empty id) when the model has none, then its efforts. */
  protected readonly effortItems = computed<IHarnessMenuItem[]>(() => {
    const fallback = this.selected()?.reasoning?.defaultEffort;
    const current = this.effort() ?? fallback;
    const rows = this.efforts().map((item) => ({
      id: item.id,
      label: item.name,
      literal: true,
      checked: current === item.id,
    }));
    return fallback
      ? rows
      : [{ id: '', label: 'harness.workspace.composer.effortDefault', checked: !this.effort() }, ...rows];
  });
  /** Models of the active provider, favourites first in starring order then catalogue order. */
  readonly activeModels = computed<AgentChatModel[]>(() => {
    const active = this.activeProvider();
    const all = active ? this.models().filter((item) => this.providerKey(item) === active) : this.models();
    const favorites = this.favorites();
    const ordered: AgentChatModel[] = [];
    const used = new Set<string>();
    for (const fav of favorites) {
      const match = all.find(
        (item) =>
          item.id === fav.model &&
          fav.provider === (item.providerId ?? item.provider ?? '')
      );
      if (match && !used.has(modelKey(match))) {
        ordered.push(match);
        used.add(modelKey(match));
      }
    }
    for (const item of all) {
      if (!used.has(modelKey(item))) ordered.push(item);
    }
    return ordered;
  });
  /** Model whose fast capability drives the Fast mode row: selected, else default, else first. */
  readonly effectiveFastModel = computed<AgentChatModel | null>(
    () => this.selected() ?? this.models().find((item) => item.isDefault === true) ?? this.models()[0] ?? null
  );
  /** Whether the effective model supports Fast mode; the row shows only for these models. */
  readonly showFast = computed(() => this.effectiveFastModel()?.supportsFast === true);
  /** Id of the Fast mode hint, linked to the switch for assistive technology. */
  readonly fastModeHintId = computed(() => `${this.uid()}-fast-mode-hint`);
  /** Effort label shown in the trigger and the Effort row, when the model has efforts. */
  readonly panelEffortLabel = computed<string | null>(() => this.currentEffort()?.name ?? null);
  /** Accessible name of the labelled trigger: model and effort. */
  readonly triggerLabel = computed(() =>
    [this.selected()?.name ?? '', this.panelEffortLabel() ?? ''].filter((part) => part.length > 0).join(' ')
  );
  /** Mark of the selected model's provider, or `null` without a selection. */
  protected readonly selectedMark = computed<ProviderMark | null>(() => {
    const item = this.selected();
    if (!item) return null;
    return this.markForProvider({
      name: item.provider ?? '',
      ...(item.providerId ? { providerId: item.providerId } : {}),
      ...(item.baseUrl ? { baseUrl: item.baseUrl } : {}),
    });
  });
  /** Auto-compact segment choices in display order. */
  protected readonly autoCompactChoices = [
    { value: 'auto', key: 'harness.workspace.composer.autoCompactAuto' },
    { value: '200k', key: 'harness.workspace.composer.autoCompact200k' },
    { value: '1m', key: 'harness.workspace.composer.autoCompact1m' },
  ] as const;

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.elementRef, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
  }

  /** Toggles the root menu unless disabled. */
  toggle(): void {
    if (!this.disabled()) {
      if (this.isOpen()) this.closePanel();
      else this.openPanel();
    }
  }

  /** Toggles the menu straight on one pane (compact triggers). */
  togglePane(pane: 'model' | 'effort'): void {
    if (this.disabled()) return;
    if (this.isOpen()) this.closePanel();
    else this.openPanel(pane);
  }

  /** Opens the menu on the root pane, or straight on a nested pane, and focuses it. */
  openPanel(pane: 'root' | 'model' | 'effort' = 'root'): void {
    if (this.disabled() || this.isOpen()) return;
    this.pane.set('root');
    this.search.set('');
    this.keepEffortList();
    this.effortOpen.set(false);
    if (this.variant() === 'panel') {
      const selected = this.selected();
      this.activeProvider.set(selected ? this.providerKey(selected) : (this.providers()[0]?.key ?? null));
    }
    this.isOpen.set(true);
    this.openChange.emit(true);
    if (this.variant() === 'panel') {
      setTimeout(() => this.searchInput()?.focus(), 0);
      return;
    }
    if (pane === 'root') setTimeout(() => this.focusFirstRow(), 0);
    else this.showPane(pane);
  }

  /** Closes the menu and returns focus to the trigger when requested. */
  closePanel(returnFocus = false): void {
    if (!this.isOpen()) return;
    this.isOpen.set(false);
    this.pane.set('root');
    this.search.set('');
    this.effortOpen.set(false);
    this.openChange.emit(false);
    if (returnFocus) queueMicrotask(() => this.triggerElement()?.focus());
  }

  /** Opens the requested nested pane and moves focus into it. */
  showPane(pane: 'model' | 'effort'): void {
    this.pane.set(pane);
    if (pane === 'model') {
      this.search.set('');
      setTimeout(() => this.searchInput()?.focus(), 0);
    } else {
      setTimeout(() => this.focusFirstRow(), 0);
    }
  }

  /** Returns from a nested pane to the root and restores its first-row focus. */
  goToRoot(): void {
    this.pane.set('root');
    setTimeout(() => this.focusFirstRow(), 0);
  }

  /** Emits the chosen model and closes the menu. */
  selectModel(item: AgentChatModel): void {
    if (this.disabled()) return;
    this.modelChange.emit(item);
    this.closePanel(true);
  }

  /** Emits the selected effort and closes the menu (or collapses the effort list in the panel). */
  selectEffort(effortId: string | undefined): void {
    if (this.disabled()) return;
    this.effortChange.emit(effortId);
    if (this.variant() === 'panel') {
      this.effortOpen.set(false);
      return;
    }
    this.closePanel(true);
  }

  /** Resolves the provider mark from the provider id and base URL host. */
  providerMark(providerId: string | undefined, baseUrl?: string): ProviderMark {
    return resolveProviderMark(providerId, baseUrl);
  }

  /** Resolves the mark of a provider tray entry, honouring an explicit icon URL override. */
  protected markForProvider(provider: { name: string; providerId?: string; baseUrl?: string }): ProviderMark {
    const override = this.providerIcons()[provider.name];
    if (override) return { kind: 'image', label: provider.name, src: override };
    return this.providerMark(provider.providerId, provider.baseUrl);
  }

  /** Whether a provider of the tray is a CLI of the computer. */
  protected isCli(provider: { providerId?: string; baseUrl?: string }): boolean {
    return isCliProvider(provider.providerId, provider.baseUrl);
  }

  /** Whether the model is a favourite of its provider. */
  isFavourite(item: AgentChatModel): boolean {
    return this.favorites().some(
      (entry) =>
        entry.model === item.id && entry.provider === (item.providerId ?? item.provider ?? '')
    );
  }

  /** Formatted context window of a model, or `null` when the harness does not know its size. */
  protected contextSize(item: AgentChatModel): string | null {
    const size = item.contextWindow;
    return typeof size === 'number' && Number.isFinite(size) && size > 0 ? formatTokenCount(size) : null;
  }

  /** Whether the row is the selected model: same provider and id. */
  protected isSelected(item: AgentChatModel): boolean {
    const selected = this.selected();
    return !!selected && modelKey(selected) === modelKey(item);
  }

  /** Identity of a row in a list. */
  protected rowKey(item: AgentChatModel): string {
    return modelKey(item);
  }

  private providerKey(item: AgentChatModel): string {
    return item.providerId ?? item.provider ?? 'component.agent.model_selector.other';
  }

  /** Shows a provider of the tray and asks the host for its model. */
  protected handleTrayPick(key: string): void {
    this.activeProvider.set(key);
    this.search.set('');
    this.effortOpen.set(false);
    const providerId = this.providers().find((entry) => entry.key === key)?.providerId;
    const selected = this.selected();
    if (!this.disabled() && providerId && providerId !== selected?.providerId) {
      this.providerPickEvent.emit(providerId);
    }
  }

  /** Closes the panel and asks the host to open the providers settings page. */
  protected handleManage(): void {
    this.closePanel();
    this.manageProvidersEvent.emit();
  }

  /** Toggles Fast mode without selecting the row. */
  protected handleFastToggle(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.disabled()) return;
    this.fastModeChange.emit(!this.fastMode());
  }

  /** Emits a new Auto-compact value when it differs from the current one. */
  protected handleAutoCompact(value: 'auto' | '200k' | '1m'): void {
    if (this.autoCompact() === value) return;
    this.autoCompactChange.emit(value);
  }

  /** Toggles a model favourite without selecting the model. */
  protected handleFavouriteToggle(event: Event, item: AgentChatModel): void {
    event.preventDefault();
    event.stopPropagation();
    this.favoriteToggleEvent.emit({
      provider: item.providerId ?? item.provider ?? '',
      model: item.id,
    });
  }

  /** Selects a panel row on Enter or Space. */
  protected handleRowKeydown(event: KeyboardEvent, item: AgentChatModel): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectModel(item);
    }
  }

  /** Opens the Effort box; a key also moves the focus into it. */
  protected openEffortList(focus: boolean): void {
    this.keepEffortList();
    if (this.efforts().length === 0) return;
    this.effortOpen.set(true);
    // After the box was drawn.
    if (focus) {
      setTimeout(() =>
        this.elementRef.nativeElement.querySelector<HTMLElement>('ngx-decaf-harness-menu button')?.focus()
      );
    }
  }

  /** Right arrow opens the Effort box from its row, left arrow closes it. */
  protected handleEffortKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowRight') this.openEffortList(true);
    else if (event.key === 'ArrowLeft') this.effortOpen.set(false);
    else return;
    event.preventDefault();
  }

  /**
   * As a submenu: the pointer on the row opens the box; on another part of the panel closes it,
   * late enough for the pointer to cross on its way to the box.
   */
  protected handlePanelPointer(event: PointerEvent): void {
    // A touch chooses by its click.
    if (event.pointerType === 'touch') return;
    const target = event.target as HTMLElement;
    if (target.closest('[data-action="effort-row"]')) this.openEffortList(false);
    else if (target.closest('ngx-decaf-harness-menu')) this.keepEffortList();
    else if (this.effortOpen()) {
      this.effortLeaving ??= setTimeout(() => this.effortOpen.set(false), 250);
    }
  }

  private keepEffortList(): void {
    clearTimeout(this.effortLeaving);
    this.effortLeaving = undefined;
  }

  /** Updates the search text from the library input event. */
  onSearchInput(value: string | null | undefined): void {
    this.search.set(value ?? '');
  }

  /** Handles nested-menu Escape, arrow navigation, and Tab dismissal. */
  onPanelKeydown(event: KeyboardEvent): void {
    const inSearch = (event.target as HTMLElement | null)?.matches('input[type="search"]') ?? false;
    if (inSearch && [' ', 'Home', 'End'].includes(event.key)) {
      event.stopPropagation();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      // The box opened by the pointer closes alone.
      if (this.effortOpen()) {
        this.effortOpen.set(false);
        if (!inSearch) this.elementRef.nativeElement.querySelector<HTMLElement>('[data-action="effort-row"]')?.focus();
        return;
      }
      if (this.pane() !== 'root') {
        this.pane.set('root');
        setTimeout(() => this.focusFirstRow(), 0);
      } else {
        this.closePanel(true);
      }
      return;
    }
    if (event.key === 'Tab') {
      this.closePanel();
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.moveFocus(event.key === 'ArrowDown' ? 1 : -1, event.target as HTMLElement);
    }
  }

  /** Closes the panel when a pointer click lands outside the selector. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isOpen()) return;
    const target = event.target as Node | null;
    if (target && this.elementRef.nativeElement.contains(target)) return;
    this.closePanel();
  }

  /** Returns the localized current effort value or provider default key. */
  effortLabel(): string {
    return this.currentEffort()?.name ?? 'component.agent.model_selector.provider_default';
  }

  private moveFocus(delta: number, current: HTMLElement): void {
    const panel = this.elementRef.nativeElement.querySelector<HTMLElement>('[role="menu"]');
    if (!panel) return;
    const items = Array.from(
      panel.querySelectorAll<HTMLElement>('input[type="search"], [role="menuitem"], [role="menuitemradio"], button')
    ).filter((item) => !item.closest('ngx-decaf-harness-menu'));
    if (!items.length) return;
    const index = items.indexOf(current);
    const next = index < 0 ? 0 : (index + delta + items.length) % items.length;
    items[next]?.focus();
  }

  private focusFirstRow(): void {
    this.elementRef.nativeElement.querySelector<HTMLButtonElement>('[role="menu"] button[role="menuitem"]')?.focus();
  }

  private searchInput(): HTMLInputElement | null {
    return this.elementRef.nativeElement.querySelector<HTMLInputElement>('input[type="search"]');
  }

  private triggerElement(): HTMLButtonElement | null {
    const root = this.elementRef.nativeElement;
    return (
      root.querySelector<HTMLButtonElement>('[data-action="trigger"] button') ??
      root.querySelector<HTMLButtonElement>('[data-action="trigger"]')
    );
  }
}
