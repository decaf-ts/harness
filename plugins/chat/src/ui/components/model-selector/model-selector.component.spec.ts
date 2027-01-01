import { ElementRef, isSignal, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import type { AgentChatModel } from '../../../shared/types';
import { DcfHarnessChatModelSelectorComponent } from './model-selector.component';
import { chatModelSelectorTheme } from './theme';

const MODELS: AgentChatModel[] = [
  {
    id: 'gpt-5',
    name: 'GPT-5',
    provider: 'OpenAI',
    description: 'General model',
    reasoning: {
      efforts: [
        { id: 'low', name: 'Low' },
        { id: 'high', name: 'High' },
      ],
      defaultEffort: 'low',
    },
  },
  {
    id: 'claude-4',
    name: 'Claude 4',
    provider: 'Anthropic',
    description: 'Long context',
    reasoning: {
      efforts: [
        { id: 'balanced', name: 'Balanced' },
        { id: 'deep', name: 'Deep' },
      ],
    },
  },
  { id: 'local', name: 'Local model', provider: 'Decaf', description: 'Offline model' },
  { id: 'community-small', name: 'Community Small', description: 'Community description' },
];
let darkMode: ReturnType<typeof signal<boolean>>;

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessChatModelSelectorComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatModelSelectorComponent);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfHarnessChatModelSelectorComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function triggerOf(fixture: ComponentFixture<DcfHarnessChatModelSelectorComponent>): HTMLButtonElement {
  return element(fixture).querySelector<HTMLButtonElement>('ngx-decaf-button[data-action="trigger"] button')!;
}

function menuOf(fixture: ComponentFixture<DcfHarnessChatModelSelectorComponent>): HTMLElement {
  return element(fixture).querySelector<HTMLElement>('[role="menu"]')!;
}

function normalize(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function searchOf(fixture: ComponentFixture<DcfHarnessChatModelSelectorComponent>): HTMLInputElement {
  return element(fixture).querySelector<HTMLInputElement>('ngx-decaf-input[data-role="search"] input')!;
}

function modelRowsOf(fixture: ComponentFixture<DcfHarnessChatModelSelectorComponent>): HTMLButtonElement[] {
  return Array.from(element(fixture).querySelectorAll<HTMLButtonElement>('button[data-model-id]'));
}

function effortRowsOf(fixture: ComponentFixture<DcfHarnessChatModelSelectorComponent>): HTMLButtonElement[] {
  return Array.from(menuOf(fixture).querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'));
}

function open(fixture: ComponentFixture<DcfHarnessChatModelSelectorComponent>): void {
  triggerOf(fixture).click();
  fixture.detectChanges();
}

function openPane(fixture: ComponentFixture<DcfHarnessChatModelSelectorComponent>, label: string): void {
  const row = Array.from(menuOf(fixture).querySelectorAll<HTMLButtonElement>('button[role="menuitem"]')).find(
    (button) => normalize(button.textContent).startsWith(label)
  );
  row!.click();
  fixture.detectChanges();
}

function enterModelPane(fixture: ComponentFixture<DcfHarnessChatModelSelectorComponent>): void {
  open(fixture);
  openPane(fixture, 'Model');
}

function search(fixture: ComponentFixture<DcfHarnessChatModelSelectorComponent>, value: string): void {
  const input = searchOf(fixture);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  fixture.detectChanges();
}

function expectSlot(scope: ParentNode, slot: string): void {
  const tokens = slot.split(/\s+/).filter(Boolean);
  const found = Array.from(scope.querySelectorAll<HTMLElement>('*')).some((element) =>
    tokens.every((token) => element.classList.contains(token))
  );
  expect(found).toBe(true);
}

describe('DcfHarnessChatModelSelectorComponent', () => {
  beforeEach(() => {
    darkMode = signal(false);
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatModelSelectorComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: darkMode,
            toggleClass: (ref: ElementRef<HTMLElement>, className: string, enabled: boolean) =>
              ref.nativeElement.classList.toggle(className, enabled),
          },
        },
      ],
    });
    TestBed.inject(TranslateService).setTranslation('en', {
      component: {
        agent: {
          model_selector: {
            label: 'Model',
            trigger: 'Select model',
            search: 'Search models',
            empty: 'No models match your search.',
            model: 'Model',
            effort: 'Effort',
            provider_default: 'Provider default',
            other: 'Other',
            no_matching: 'No models found',
            context_unknown: 'unknown',
          },
        },
      },
      harness: {
        workspace: {
          composer: {
            fastMode: 'Fast mode',
            fastModeHint: 'Faster responses at a higher price',
          },
        },
      },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setDefaultLang('en');
    translate.use('en');
  });

  afterEach(() => TestBed.resetTestingModule());

  describe('trigger', () => {
    it('shows the model name and the placeholder without a selection', () => {
      const selected = mount({ models: MODELS, model: 'gpt-5' });
      expect(normalize(triggerOf(selected).textContent)).toContain('GPT-5');
      expect(triggerOf(selected).querySelector('ngx-decaf-harness-chat-icon[name="bolt"]')).not.toBeNull();
      expect(normalize(triggerOf(selected).textContent)).not.toContain('OpenAI');
      const empty = mount({ models: MODELS });
      expect(normalize(triggerOf(empty).textContent)).toContain('Select model');
      expect(triggerOf(empty).getAttribute('aria-haspopup')).toBe('menu');
      expect(triggerOf(empty).getAttribute('aria-expanded')).toBe('false');
    });

    it('opens upward and ignores clicks while disabled', () => {
      const fixture = mount({ models: MODELS });
      open(fixture);
      expect(menuOf(fixture).classList.contains('bottom-full')).toBe(true);
      expect(menuOf(fixture).classList.contains('mb-1')).toBe(true);
      fixture.componentInstance.closePanel();
      fixture.componentRef.setInput('disabled', true);
      fixture.detectChanges();
      triggerOf(fixture).click();
      fixture.detectChanges();
      expect(fixture.componentInstance.isOpen()).toBe(false);
    });
  });

  describe('root pane', () => {
    it('shows the model row and the effort row only for models with reasoning', () => {
      const fixture = mount({ models: MODELS, model: 'gpt-5' });
      open(fixture);
      const rows = Array.from(menuOf(fixture).querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'));
      expect(normalize(rows[0].textContent)).toContain('Model');
      expect(normalize(rows[0].textContent)).toContain('GPT-5');
      expect(normalize(rows[1].textContent)).toContain('Effort');
      expect(normalize(rows[1].textContent)).toContain('Low');
      fixture.componentRef.setInput('model', 'local');
      fixture.detectChanges();
      expect(menuOf(fixture).querySelectorAll('button[role="menuitem"]')).toHaveLength(1);
    });

    it('shows the provider default label when no effort is set', () => {
      const fixture = mount({ models: MODELS, model: 'claude-4' });
      open(fixture);
      expect(normalize(menuOf(fixture).textContent)).toContain('Provider default');
    });
  });

  describe('model pane', () => {
    it('groups by provider with an Other group last and marks the selected model', () => {
      const fixture = mount({ models: MODELS, model: 'claude-4' });
      enterModelPane(fixture);
      const groups = Array.from(menuOf(fixture).querySelectorAll<HTMLElement>('[role="group"]'));
      expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
        'OpenAI',
        'Anthropic',
        'Decaf',
        'Other',
      ]);
      expect(groups[0].querySelector('[role="menuitem"]')).not.toBeNull();
      expect(groups[0].querySelector('[data-slot="group-title"]')?.tagName).toBe('DIV');
      expect(modelRowsOf(fixture).map((row) => row.dataset['modelId'])).toEqual(MODELS.map((item) => item.id));
      expect(modelRowsOf(fixture)[1].getAttribute('aria-current')).toBe('true');
      const checks = modelRowsOf(fixture).map((row) =>
        row.querySelector<HTMLElement>('[data-slot="row-check"]')
      );
      const labels = modelRowsOf(fixture).map((row) =>
        row.querySelector<HTMLElement>('[data-slot="option-label"]')
      );
      expect(checks.every(Boolean)).toBe(true);
      expect(checks[1]?.querySelector('ngx-decaf-harness-chat-icon[name="check"]')).not.toBeNull();
      expect(checks[0]?.children).toHaveLength(0);
      expect(labels.every((label) => label?.classList.contains('text-left'))).toBe(true);
      expect(labels.every((label) => !label?.classList.contains('text-right'))).toBe(true);
      expect(groups[0].querySelector('[data-slot="group-title"]')?.classList.contains('pl-9')).toBe(true);
      expect(menuOf(fixture).querySelector('[data-slot="pane-title"]')?.classList.contains('text-left')).toBe(
        true
      );
      expect(menuOf(fixture).querySelector('[data-slot="back-icon"]')?.classList.contains('w-5')).toBe(true);
    });

    it('focuses the search field on open', async () => {
      const fixture = mount({ models: MODELS });
      enterModelPane(fixture);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(document.activeElement).toBe(searchOf(fixture));
    });
  });

  describe('model pane', () => {
    it('filters across groups and hides empty groups', () => {
      const fixture = mount({ models: MODELS });
      enterModelPane(fixture);
      search(fixture, 'community description');
      expect(modelRowsOf(fixture).map((row) => row.dataset['modelId'])).toEqual(['community-small']);
      expect(
        Array.from(menuOf(fixture).querySelectorAll('[role="group"]')).map((group) => group.getAttribute('aria-label'))
      ).toEqual(['Other']);
      search(fixture, 'gpt-5');
      expect(modelRowsOf(fixture).map((row) => row.dataset['modelId'])).toEqual(['gpt-5']);
      search(fixture, 'offline');
      expect(modelRowsOf(fixture).map((row) => row.dataset['modelId'])).toEqual(['local']);
      search(fixture, 'anthropic');
      expect(modelRowsOf(fixture).map((row) => row.dataset['modelId'])).toEqual(['claude-4']);
      search(fixture, 'openai');
      expect(modelRowsOf(fixture).map((row) => row.dataset['modelId'])).toEqual(['gpt-5']);
      search(fixture, '');
      expect(modelRowsOf(fixture)).toHaveLength(MODELS.length);
    });

    it('shows the empty state when nothing matches', () => {
      const fixture = mount({ models: [] });
      enterModelPane(fixture);
      expect(menuOf(fixture).querySelector('[role="status"]')?.textContent).toContain('No models found');
      search(fixture, 'missing');
      expect(menuOf(fixture).querySelector('[role="status"]')?.textContent).toContain('No models found');
    });
  });

  describe('effort pane', () => {
    it('lists the efforts of the current model and marks the effective one', () => {
      const fixture = mount({ models: MODELS, model: 'claude-4', effort: 'deep' });
      open(fixture);
      openPane(fixture, 'Effort');
      const rows = effortRowsOf(fixture);
      expect(normalize(rows[0].textContent)).toContain('Provider default');
      expect(normalize(rows[1].textContent)).toContain('Balanced');
      expect(normalize(rows[2].textContent)).toContain('Deep');
      expect(rows[2].getAttribute('aria-current')).toBe('true');
      const checks = rows.map((row) => row.querySelector<HTMLElement>('[data-slot="row-check"]'));
      const labels = rows.map((row) => row.querySelector<HTMLElement>('[data-slot="option-label"]'));
      expect(checks.every(Boolean)).toBe(true);
      expect(checks[0]?.children).toHaveLength(0);
      expect(checks[1]?.children).toHaveLength(0);
      expect(checks[2]?.querySelector('ngx-decaf-harness-chat-icon[name="check"]')).not.toBeNull();
      expect(labels.every((label) => label?.classList.contains('text-left'))).toBe(true);
      expect(labels.every((label) => !label?.classList.contains('text-right'))).toBe(true);
    });
  });

  describe('choosing', () => {
    it('emits the model and closes with focus on the trigger', async () => {
      const fixture = mount({ models: MODELS });
      const changed: AgentChatModel[] = [];
      fixture.componentInstance.modelChange.subscribe((item) => changed.push(item));
      enterModelPane(fixture);
      modelRowsOf(fixture)[1].click();
      fixture.detectChanges();
      await Promise.resolve();
      expect(changed).toEqual([MODELS[1]]);
      expect(fixture.componentInstance.isOpen()).toBe(false);
      expect(document.activeElement).toBe(triggerOf(fixture));
    });

    it('emits the effort and closes with focus on the trigger', async () => {
      const fixture = mount({ models: MODELS, model: 'claude-4' });
      const changed: Array<string | undefined> = [];
      fixture.componentInstance.effortChange.subscribe((item) => changed.push(item));
      open(fixture);
      openPane(fixture, 'Effort');
      effortRowsOf(fixture)[0].click();
      fixture.detectChanges();
      await Promise.resolve();
      expect(changed).toEqual([undefined]);
      expect(fixture.componentInstance.isOpen()).toBe(false);
      expect(document.activeElement).toBe(triggerOf(fixture));
    });
  });

  describe('keyboard', () => {
    it('goes back one level with Escape and closes at the root', async () => {
      const fixture = mount({ models: MODELS, model: 'gpt-5' });
      enterModelPane(fixture);
      searchOf(fixture).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(fixture.componentInstance.pane()).toBe('root');
      expect(document.activeElement).toBe(menuOf(fixture).querySelector('button[role="menuitem"]'));
      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      menuOf(fixture).dispatchEvent(escape);
      fixture.detectChanges();
      await Promise.resolve();
      expect(fixture.componentInstance.isOpen()).toBe(false);
      expect(document.activeElement).toBe(triggerOf(fixture));
      expect(escape.defaultPrevented).toBe(true);
    });

    it('moves focus with the arrow keys and leaves Home End and Space to the search field', () => {
      const fixture = mount({ models: MODELS });
      enterModelPane(fixture);
      const input = searchOf(fixture);
      input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      expect(document.activeElement).toBe(modelRowsOf(fixture)[0]);
      modelRowsOf(fixture)[0].dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })
      );
      expect(document.activeElement).toBe(input);
      for (const key of ['Home', 'End', ' ']) {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        input.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }
    });

    it('closes on Tab and on an outside click', () => {
      const tabFixture = mount({ models: MODELS });
      open(tabFixture);
      menuOf(tabFixture).dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      tabFixture.detectChanges();
      expect(tabFixture.componentInstance.isOpen()).toBe(false);
      const clickFixture = mount({ models: MODELS });
      open(clickFixture);
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      clickFixture.detectChanges();
      expect(clickFixture.componentInstance.isOpen()).toBe(false);
    });
  });

  describe('component contract', () => {
    it('exposes signals, outputs and every theme slot', () => {
      const fixture = mount({ models: MODELS, model: 'gpt-5' });
      const component = fixture.componentInstance;
      for (const key of [
        'models',
        'model',
        'effort',
        'disabled',
        'ariaLabel',
        'className',
        'uid',
        'locale',
        'refreshing',
        'enableDarkMode',
        'showContextWindow',
      ]) {
        expect(isSignal(component[key as keyof typeof component])).toBe(true);
      }
      expect(typeof component.modelChange.subscribe).toBe('function');
      expect(typeof component.effortChange.subscribe).toBe('function');
      expect(typeof component.openChange.subscribe).toBe('function');
      open(fixture);
      expectSlot(element(fixture), chatModelSelectorTheme.root);
      expectSlot(element(fixture), chatModelSelectorTheme.trigger);
      expectSlot(element(fixture), chatModelSelectorTheme.label);
      expectSlot(element(fixture), chatModelSelectorTheme.panel);
      expectSlot(element(fixture), chatModelSelectorTheme.row);
      expectSlot(element(fixture), chatModelSelectorTheme.rowLabel);
      expectSlot(element(fixture), chatModelSelectorTheme.rowValue);
      openPane(fixture, 'Model');
      expectSlot(element(fixture), chatModelSelectorTheme.header);
      expectSlot(element(fixture), chatModelSelectorTheme.back);
      expectSlot(element(fixture), chatModelSelectorTheme.backIcon);
      expectSlot(element(fixture), chatModelSelectorTheme.paneTitle);
      expectSlot(element(fixture), chatModelSelectorTheme.searchField);
      expectSlot(element(fixture), chatModelSelectorTheme.list);
      expectSlot(element(fixture), chatModelSelectorTheme.group);
      expectSlot(element(fixture), chatModelSelectorTheme.groupTitle);
      expectSlot(element(fixture), chatModelSelectorTheme.rowCheck);
      expectSlot(element(fixture), chatModelSelectorTheme.optionLabel);
      fixture.componentRef.setInput('models', []);
      fixture.detectChanges();
      expectSlot(element(fixture), chatModelSelectorTheme.empty);
      expectSlot(element(fixture), chatModelSelectorTheme.emptyState);
      expect(chatModelSelectorTheme.root).toContain('dcf-chat-model-selector');
      expect(element(fixture).classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
      darkMode.set(true);
      fixture.detectChanges();
      expect(element(fixture).classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
    });
  });

  describe('fast mode', () => {
    it('shows the row with its price hint only when the effective model supports fast', () => {
      const fast = { id: 'fast-model', name: 'Fast model', provider: 'P', providerId: 'p', supportsFast: true };
      const plain = { id: 'plain-model', name: 'Plain model', provider: 'P', providerId: 'p' };
      const fixture = mount({ variant: 'panel', models: [fast, plain], model: fast.id, fastMode: false });
      open(fixture);
      const row = element(fixture).querySelector<HTMLElement>('[data-slot="fast-mode-row"]');
      expect(row).not.toBeNull();
      expect(normalize(row!.textContent)).toContain('Fast mode');
      expect(normalize(row!.querySelector('[data-slot="fast-mode-hint"]')?.textContent)).toBe(
        'Faster responses at a higher price'
      );
      expectSlot(element(fixture), chatModelSelectorTheme.panelSettingText);
      expectSlot(element(fixture), chatModelSelectorTheme.panelSettingHint);
      const emitted: boolean[] = [];
      fixture.componentInstance.fastModeChange.subscribe((value) => emitted.push(value));
      row!.querySelector<HTMLButtonElement>('[data-action="fast-mode"]')!.click();
      fixture.detectChanges();
      expect(emitted).toEqual([true]);

      fixture.componentRef.setInput('model', plain.id);
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-slot="fast-mode-row"]')).toBeNull();
    });

    it('disables the switch and ties its hint to it when the selector is disabled', () => {
      const fast = { id: 'fast-model', name: 'Fast model', provider: 'P', providerId: 'p', supportsFast: true };
      const fixture = mount({ variant: 'panel', models: [fast], model: fast.id, fastMode: false });
      open(fixture);
      const hint = element(fixture).querySelector<HTMLElement>('[data-slot="fast-mode-hint"]')!;
      const toggle = element(fixture).querySelector<HTMLButtonElement>('[data-action="fast-mode"]')!;
      expect(hint.id).not.toBe('');
      expect(toggle.getAttribute('aria-describedby')).toBe(hint.id);
      expect(document.getElementById(toggle.getAttribute('aria-describedby')!)).toBe(hint);

      const emitted: boolean[] = [];
      fixture.componentInstance.fastModeChange.subscribe((value) => emitted.push(value));
      fixture.componentRef.setInput('disabled', true);
      fixture.detectChanges();
      expect(toggle.disabled).toBe(true);
      toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      fixture.detectChanges();
      expect(emitted).toEqual([]);

      fixture.componentRef.setInput('disabled', false);
      fixture.detectChanges();
      expect(toggle.disabled).toBe(false);
      toggle.click();
      fixture.detectChanges();
      expect(emitted).toEqual([true]);
    });
  });

  it('hides the Effort, Fast mode and Auto-compact rows when showPanelSettings is false, keeping the chat default', () => {
    const fast = {
      id: 'fast-model',
      name: 'Fast model',
      provider: 'P',
      providerId: 'p',
      supportsFast: true,
      reasoning: MODELS[0].reasoning,
    };
    const hidden = mount({ variant: 'panel', models: [fast], model: fast.id, showPanelSettings: false });
    open(hidden);
    const root = element(hidden);
    expect(root.querySelector('[data-model-id]')).not.toBeNull();
    expect(root.querySelector('[data-action="effort-row"]')).toBeNull();
    expect(root.querySelector('[data-slot="fast-mode-row"]')).toBeNull();
    expect(root.querySelector('[data-auto-compact]')).toBeNull();
    expect(root.textContent).not.toContain('Auto-compact');

    TestBed.resetTestingModule();
    darkMode = signal(false);
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatModelSelectorComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: darkMode,
            toggleClass: (ref: ElementRef<HTMLElement>, className: string, enabled: boolean) =>
              ref.nativeElement.classList.toggle(className, enabled),
          },
        },
      ],
    });
    const shown = mount({ variant: 'panel', models: [fast], model: fast.id });
    open(shown);
    expect(element(shown).querySelector('[data-action="effort-row"]')).not.toBeNull();
    expect(element(shown).querySelector('[data-slot="fast-mode-row"]')).not.toBeNull();
    expect(element(shown).querySelector('[data-auto-compact]')).not.toBeNull();
  });

  it('asks for the model of a provider chosen in the tray, told apart by id', () => {
    const models = [
      { id: 'm', name: 'm', provider: 'Same', providerId: 'p' },
      { id: 'm', name: 'm', provider: 'Same', providerId: 'q' },
    ];
    const fixture = mount({ variant: 'panel', models, model: models[0] });
    const picked: string[] = [];
    fixture.componentInstance.providerPickEvent.subscribe((id) => picked.push(id));
    open(fixture);

    const tray = element(fixture).querySelectorAll<HTMLButtonElement>('[data-provider]');
    expect(tray).toHaveLength(2);
    tray[1].click();
    fixture.detectChanges();
    tray[0].click();

    expect(picked).toEqual(['q']);
  });

  it('says CLI inside the button of each CLI provider, selected or not', () => {
    const models = [
      { id: 'n', name: 'n', provider: 'Other', providerId: 'p' },
      { id: 'm', name: 'm', provider: 'Claude Code', providerId: 'claude-cli' },
    ];
    const fixture = mount({ variant: 'panel', models, model: models[0] });
    open(fixture);
    const [other, cli] = Array.from(element(fixture).querySelectorAll<HTMLButtonElement>('[data-provider]'));
    expect(other.querySelector('[data-slot="cli"]')).toBeNull();
    expect(other.getAttribute('aria-label')).toBe('Other');
    expect(normalize(cli.querySelector('[data-slot="cli"]')?.textContent)).toBe('harness.workspace.composer.cli');
    expect(cli.getAttribute('aria-label')).toBe('Claude Code, harness.workspace.composer.cli');
  });

  it('opens the efforts in a box beside the panel, which keeps its models', async () => {
    const fixture = mount({ variant: 'panel', models: MODELS, model: MODELS[0] });
    const changed: (string | undefined)[] = [];
    fixture.componentInstance.effortChange.subscribe((id) => changed.push(id));
    open(fixture);
    const find = (selector: string) => element(fixture).querySelector<HTMLButtonElement>(selector);
    const row = find('[data-action="effort-row"]')!;
    const press = async (target: HTMLElement, key: string) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    };

    await press(row, 'ArrowRight');
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(find('[data-model-id="gpt-5"]')).not.toBeNull();
    expect(find('[data-testid="effort-low"]')!.getAttribute('aria-checked')).toBe('true');

    await press(find('[data-testid="effort-low"]')!, 'Escape');
    expect(find('[data-testid="effort"]')).toBeNull();
    expect(menuOf(fixture)).not.toBeNull();

    row.click();
    fixture.detectChanges();
    find('[data-testid="effort-high"]')!.click();
    fixture.detectChanges();
    expect(changed).toEqual(['high']);
    expect(find('[data-testid="effort"]')).toBeNull();
    expect(menuOf(fixture)).not.toBeNull();
  });

  it('opens the efforts on hover and closes them only when the pointer stays elsewhere', async () => {
    const fixture = mount({ variant: 'panel', models: MODELS, model: MODELS[0] });
    open(fixture);
    const over = (selector: string) => {
      element(fixture).querySelector(selector)!.dispatchEvent(new Event('pointerover', { bubbles: true }));
      fixture.detectChanges();
    };
    const wait = () => new Promise((resolve) => setTimeout(resolve, 300));
    const box = () => element(fixture).querySelector('[data-testid="effort"]');

    over('[data-action="effort-row"]');
    over('[data-model-id="gpt-5"]');
    over('[data-testid="effort"]');
    await wait();
    fixture.detectChanges();
    expect(box()).not.toBeNull();

    over('[data-model-id="gpt-5"]');
    await wait();
    fixture.detectChanges();
    expect(box()).toBeNull();
  });

  describe('context window', () => {
    const WITH_CONTEXT: AgentChatModel[] = [
      { id: 'known', name: 'Known', provider: 'OpenAI', contextWindow: 128000 },
      { id: 'missing', name: 'Missing', provider: 'OpenAI' },
      { id: 'zero', name: 'Zero', provider: 'OpenAI', contextWindow: 0 },
    ];

    const contextOf = (row: HTMLElement): string =>
      normalize(row.querySelector('[data-slot="context-window"]')?.textContent);

    it('[C67] shows each model row context window size when the optional input is on', () => {
      const fixture = mount({ models: WITH_CONTEXT, showContextWindow: true });
      enterModelPane(fixture);
      const rows = modelRowsOf(fixture);
      expect(contextOf(rows.find((row) => row.dataset['modelId'] === 'known')!)).toBe('128K');
      expect(contextOf(rows.find((row) => row.dataset['modelId'] === 'missing')!)).toBe('unknown');
      const zero = contextOf(rows.find((row) => row.dataset['modelId'] === 'zero')!);
      expect(zero).toBe('unknown');
      expect(zero).not.toBe('0');
      expectSlot(element(fixture), chatModelSelectorTheme.rowContext);
    });

    it('[C67] shows the context window in the single-panel model rows too', () => {
      const fixture = mount({
        variant: 'panel',
        models: WITH_CONTEXT,
        model: 'known',
        showContextWindow: true,
      });
      open(fixture);
      const rows = Array.from(element(fixture).querySelectorAll<HTMLElement>('[data-model-id]'));
      expect(contextOf(rows.find((row) => row.dataset['modelId'] === 'known')!)).toBe('128K');
      expect(contextOf(rows.find((row) => row.dataset['modelId'] === 'missing')!)).toBe('unknown');
      expect(contextOf(rows.find((row) => row.dataset['modelId'] === 'zero')!)).toBe('unknown');
    });

    it('[C68] leaves the chat composer rows unchanged when the optional input is absent', () => {
      const fixture = mount({ models: WITH_CONTEXT });
      enterModelPane(fixture);
      expect(element(fixture).querySelector('[data-slot="context-window"]')).toBeNull();
      expect(modelRowsOf(fixture).every((row) => !normalize(row.textContent).includes('128K'))).toBe(true);
    });
  });
});
