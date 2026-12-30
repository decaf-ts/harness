import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ElementRef, isSignal, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { vi } from 'vitest';
import type { AgentChatSlashCommand } from '../../../shared/types';
import { BUILTIN_COMMAND_DEFINITION_IDS } from '@decaf-ts/harness/shared';
import type { CommandDescriptor } from '@decaf-ts/harness/shared';
import { DcfHarnessChatSlashCommandsComponent } from './slash-commands.component';
import { buildCommandMenuRows } from './command-menu';
import { chatSlashCommandsTheme } from './theme';
import { hasUtility } from '@harness/testing/app-css';

const COMMANDS: AgentChatSlashCommand[] = [
  { name: 'summarise', description: 'Summarise the conversation' },
  { name: 'search', description: 'Search the knowledge base' },
  { name: 'sum', aliases: ['total'], description: 'Sum a column' },
];
const coreCss = readFileSync(join(process.cwd(), '../../node_modules/@decaf-ts/for-angular/assets/core.css'), 'utf8');
let darkMode: ReturnType<typeof signal<boolean>>;

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessChatSlashCommandsComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatSlashCommandsComponent);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfHarnessChatSlashCommandsComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function listboxOf(fixture: ComponentFixture<DcfHarnessChatSlashCommandsComponent>): HTMLElement {
  return element(fixture).querySelector('[data-testid="chat-slash-commands"]') as HTMLElement;
}

function optionsOf(fixture: ComponentFixture<DcfHarnessChatSlashCommandsComponent>): HTMLElement[] {
  return Array.from(element(fixture).querySelectorAll('[data-command-index]')) as HTMLElement[];
}

function optionButton(option: HTMLElement): HTMLButtonElement {
  return option as HTMLButtonElement;
}

function press(fixture: ComponentFixture<DcfHarnessChatSlashCommandsComponent>, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  listboxOf(fixture).dispatchEvent(event);
  fixture.detectChanges();
  return event;
}

function expectSlotRendered(root: HTMLElement, classes: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  expect(
    Array.from(root.querySelectorAll<HTMLElement>('*')).some((el) =>
      tokens.every((token) => el.classList.contains(token))
    )
  ).toBe(true);
}

function compiledRule(className: string): string {
  const selector = `.${className.replaceAll(':', '\\:')}`;
  const start = coreCss.indexOf(selector);
  if (start < 0) throw new Error(`Missing compiled utility ${className}`);
  return coreCss.slice(start, coreCss.indexOf('}', start) + 1);
}

function compiledOutline(target: HTMLElement): void {
  target.focus();
  expect(target.className).toContain('focus-visible:outline-2');
  expect(compiledRule('focus-visible:outline-2')).toContain('outline-style:var(--tw-outline-style)');
  expect(coreCss).toContain('--tw-outline-style:solid');
  expect(Number(compiledRule('focus-visible:outline-2').match(/outline-width:(\d+)px/)?.[1])).toBeGreaterThanOrEqual(2);
}

describe('DcfHarnessChatSlashCommandsComponent', () => {
  beforeEach(() => {
    darkMode = signal(false);
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatSlashCommandsComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: darkMode,
            toggleClass: (elementRef: ElementRef<HTMLElement>, className: string, enabled: boolean) =>
              elementRef.nativeElement.classList.toggle(className, enabled),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      component: { agent: { slash_commands: { label: 'Slash commands', empty: 'No matching commands' } } },
      harness: {
        commands: {
          section: { add: 'Add', commands: 'Commands' },
        },
      },
    });
    translate.setDefaultLang('en');
    translate.use('en');
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    document.head.querySelector('[data-slash-commands-core-css]')?.remove();
  });

  it('renders every command with its title, glyph and description', () => {
    const fixture = mount({ commands: COMMANDS });
    const listbox = listboxOf(fixture);
    expect(listbox.getAttribute('role')).toBe('listbox');
    expect(listbox.getAttribute('aria-label')).toBe('Slash commands');
    const options = optionsOf(fixture);
    expect(options).toHaveLength(3);
    expect(options[0].textContent).toContain('summarise');
    expect(options[0].textContent).toContain('Summarise the conversation');
    expect(options[0].querySelector('[data-slot="glyph"]')?.getAttribute('data-glyph')).toBe('terminal');
    expect(options[0].getAttribute('role')).toBe('option');
    expect(options[0].getAttribute('aria-selected')).toBe('true');
  });

  it('C12 empty query shows the Add and Commands sections in usage order', () => {
    const EN: Record<string, string> = {
      'harness.commands.label.file': 'File',
      'harness.commands.label.goal': 'Goal',
      'harness.commands.label.plan': 'Plan',
      'harness.commands.label.feedback': 'Feedback',
      'harness.commands.label.compact': 'Compact',
      'harness.commands.label.permission': 'Permission',
      'harness.commands.label.model': 'Model',
      'harness.commands.label.export': 'Export',
      'harness.commands.description.goal': 'Set or view the goal for a long-running task',
      'harness.commands.description.plan': 'Enter or leave plan mode',
      'harness.commands.description.feedback': 'Record feedback about this session',
      'harness.commands.description.compact': 'Compact older conversation history',
      'harness.commands.description.permission':
        'Switch the permission preset (sandbox mode + approval policy)',
      'harness.commands.description.model': 'Select the model for this conversation',
      'harness.commands.description.export': 'Download this Session log as a ZIP archive',
    };
    const descriptor = (name: string): CommandDescriptor => {
      const definitionId = (BUILTIN_COMMAND_DEFINITION_IDS as Record<string, string>)[name];
      return { id: definitionId ?? name, name, definitionId, enabled: true, available: true };
    };
    const rows = buildCommandMenuRows(
      ['goal', 'plan', 'feedback', 'compact', 'permission', 'model', 'export'].map(descriptor),
      (key) => EN[key] ?? key
    );
    const fixture = mount({ commands: rows });
    const headings = Array.from(element(fixture).querySelectorAll('[data-testid="chat-slash-section"]')).map(
      (heading) => heading.textContent?.trim()
    );
    expect(headings).toEqual(['Add', 'Commands']);
    const options = optionsOf(fixture);
    expect(options.map((option) => option.getAttribute('data-command'))).toEqual([
      'file',
      'goal',
      'plan',
      'feedback',
      'compact',
      'permission',
      'model',
      'export',
    ]);
    expect(options[0].textContent?.trim()).toBe('File');
    expect(options[0].querySelector('[data-slot="glyph"]')?.getAttribute('data-glyph')).toBe('paperclip');
    expect(options[1].textContent).toContain('Goal');
    expect(options[1].textContent).toContain('Set or view the goal for a long-running task');
    expect(options[1].querySelector('[data-slot="glyph"]')?.getAttribute('data-glyph')).toBe('target');
    expect(options[1].querySelector('[data-slot="alias"]')).toBeNull();
    expect(options[4].querySelector('[data-slot="alias"]')).toBeNull();
  });

  it('C14 menu keys move accept and close with aria-activedescendant', () => {
    const fixture = mount({ commands: COMMANDS });
    const selected: AgentChatSlashCommand[] = [];
    let closed = 0;
    fixture.componentInstance.select.subscribe((command) => selected.push(command));
    fixture.componentInstance.close.subscribe(() => closed++);
    const listbox = listboxOf(fixture);
    expect(listbox.getAttribute('aria-activedescendant')).toBe(fixture.componentInstance.optionId(0));
    press(fixture, 'ArrowDown');
    expect(listbox.getAttribute('aria-activedescendant')).toBe(fixture.componentInstance.optionId(1));
    press(fixture, 'ArrowUp');
    press(fixture, 'ArrowUp');
    expect(fixture.componentInstance.activeIndex()).toBe(2);
    press(fixture, 'Tab');
    expect(selected).toEqual([COMMANDS[2]]);
    expect(closed).toBe(1);
    selected.length = 0;
    closed = 0;
    press(fixture, 'Home');
    press(fixture, 'Enter');
    expect(selected).toEqual([COMMANDS[0]]);
    expect(closed).toBe(1);
    closed = 0;
    const shiftTabEvent = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    listbox.dispatchEvent(shiftTabEvent);
    fixture.detectChanges();
    expect(shiftTabEvent.defaultPrevented).toBe(true);
    expect(closed).toBe(1);
  });

  it('renders the plugin owner and the stable per-command test id', () => {
    const pluginCommand: AgentChatSlashCommand = {
      name: 'dummy.echo',
      description: 'Echo the trailing arguments back from the dummy plugin.',
      pluginId: 'dummy',
    };
    const fixture = mount({
      commands: [{ name: 'help', description: 'Show commands', builtin: true }, pluginCommand],
    });

    const echo = element(fixture).querySelector('[data-testid="chat-slash-command-dummy.echo"]') as HTMLElement | null;
    expect(echo).not.toBeNull();
    expect(echo?.querySelector('button')?.getAttribute('data-command')).toBe('dummy.echo');
    const owner = echo?.querySelector('[data-plugin]');
    expect(owner?.textContent?.trim()).toBe('dummy');
    expect(owner?.getAttribute('data-plugin')).toBe('dummy');
    expect(element(fixture).querySelector('[data-testid="chat-slash-command-help"]')).not.toBeNull();
  });

  it('only renders the commands it is given, so a disabled plugin command is absent', () => {
    const fixture = mount({ commands: [{ name: 'dummy.echo', pluginId: 'dummy' }] });

    expect(element(fixture).querySelector('[data-testid="chat-slash-command-terminal.hidden"]')).toBeNull();
    expect(optionsOf(fixture)).toHaveLength(1);
  });

  it('filters by prefix, with or without the leading slash', () => {
    const withoutSlash = mount({ commands: COMMANDS, query: 'sum' });
    expect(optionsOf(withoutSlash).map((option) => option.getAttribute('data-command'))).toEqual(['summarise', 'sum']);
    const withSlash = mount({ commands: COMMANDS, query: '/sea' });
    expect(optionsOf(withSlash).map((option) => option.getAttribute('data-command'))).toEqual(['search']);
  });

  it('matches aliases', () => {
    const fixture = mount({ commands: COMMANDS, query: 'tot' });
    expect(optionsOf(fixture).map((option) => option.getAttribute('data-command'))).toEqual(['sum']);
  });

  it('renders the empty state when nothing matches', () => {
    const fixture = mount({ commands: COMMANDS, query: 'zzz' });
    expect(optionsOf(fixture)).toHaveLength(0);
    const empty = element(fixture).querySelector('[data-testid="chat-slash-empty"]');
    expect(empty?.textContent).toContain('No matching commands');
    expect(fixture.componentInstance.activeDescendant()).toBeNull();
  });

  it('does not render while closed', () => {
    const fixture = mount({ commands: COMMANDS, open: false });
    expect(element(fixture).querySelector('[data-testid="chat-slash-commands"]')).toBeNull();
  });

  it('moves the highlight with arrow keys and wraps', () => {
    const fixture = mount({ commands: COMMANDS });
    const down = press(fixture, 'ArrowDown');
    expect(down.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.activeIndex()).toBe(1);
    expect(optionsOf(fixture)[1].getAttribute('aria-selected')).toBe('true');
    press(fixture, 'ArrowDown');
    press(fixture, 'ArrowDown');
    expect(fixture.componentInstance.activeIndex()).toBe(0);
    press(fixture, 'ArrowUp');
    expect(fixture.componentInstance.activeIndex()).toBe(2);
  });

  it('jumps to the first and last command with Home/End', () => {
    const fixture = mount({ commands: COMMANDS });
    press(fixture, 'End');
    expect(fixture.componentInstance.activeIndex()).toBe(2);
    press(fixture, 'Home');
    expect(fixture.componentInstance.activeIndex()).toBe(0);
  });

  it('selects the highlighted command with Enter and closes', () => {
    const fixture = mount({ commands: COMMANDS });
    const selected: AgentChatSlashCommand[] = [];
    let closed = 0;
    fixture.componentInstance.select.subscribe((command) => selected.push(command));
    fixture.componentInstance.close.subscribe(() => closed++);
    press(fixture, 'ArrowDown');
    press(fixture, 'Enter');
    expect(selected).toEqual([COMMANDS[1]]);
    expect(closed).toBe(1);
  });

  it('does not select on Enter when nothing matches', () => {
    const fixture = mount({ commands: COMMANDS, query: 'zzz' });
    const selected: AgentChatSlashCommand[] = [];
    fixture.componentInstance.select.subscribe((command) => selected.push(command));
    press(fixture, 'Enter');
    expect(selected).toEqual([]);
  });

  it('ignores unmapped keys', () => {
    const fixture = mount({ commands: COMMANDS });
    const event = press(fixture, 'a');
    expect(event.defaultPrevented).toBe(false);
    expect(fixture.componentInstance.activeIndex()).toBe(0);
  });

  it('closes on Escape', () => {
    const fixture = mount({ commands: COMMANDS });
    let closed = 0;
    fixture.componentInstance.close.subscribe(() => closed++);
    const event = press(fixture, 'Escape');
    expect(event.defaultPrevented).toBe(true);
    expect(closed).toBe(1);
  });

  it('selects a clicked command', () => {
    const fixture = mount({ commands: COMMANDS });
    const selected: AgentChatSlashCommand[] = [];
    let closed = 0;
    fixture.componentInstance.select.subscribe((command) => selected.push(command));
    fixture.componentInstance.close.subscribe(() => closed++);
    optionButton(optionsOf(fixture)[2]).click();
    expect(selected).toEqual([COMMANDS[2]]);
    expect(closed).toBe(1);
  });

  it('scrolls the active option into view', async () => {
    const fixture = mount({ commands: COMMANDS });
    const option = optionsOf(fixture)[1];
    const scrollIntoView = vi.fn();
    option.scrollIntoView = scrollIntoView;
    press(fixture, 'ArrowDown');
    await Promise.resolve();
    await Promise.resolve();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('resets the highlight when the query changes', () => {
    const fixture = mount({ commands: COMMANDS });
    press(fixture, 'End');
    fixture.componentRef.setInput('query', 'sea');
    fixture.detectChanges();
    expect(fixture.componentInstance.activeIndex()).toBe(0);
  });

  it('highlights an option on mouse move', () => {
    const fixture = mount({ commands: COMMANDS });
    optionsOf(fixture)[2].dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.activeIndex()).toBe(2);
  });

  it('exposes the upstream inputs and outputs and the IDecafComponent members as signals', () => {
    const component = mount().componentInstance;
    for (const member of [
      'commands',
      'query',
      'open',
      'ariaLabel',
      'className',
      'uid',
      'locale',
      'refreshing',
      'enableDarkMode',
    ])
      expect(isSignal(component[member as keyof typeof component])).toBe(true);
    expect(typeof component.select.subscribe).toBe('function');
    expect(typeof component.close.subscribe).toBe('function');
    expect(isSignal(component.elementClass)).toBe(true);
    expect(isSignal(component.locale)).toBe(true);
  });

  it('joins the theme root classes with the caller className in elementClass', () => {
    const fixture = mount({ className: 'caller-slash-commands custom-width' });
    expect(fixture.componentInstance.elementClass()).toContain(chatSlashCommandsTheme.root);
    expect(fixture.componentInstance.elementClass()).toContain('caller-slash-commands custom-width');
    expect(element(fixture).querySelector('.caller-slash-commands')).not.toBeNull();
  });

  it('renders every theme slot and every union key with its fallback', () => {
    const themedCommands: AgentChatSlashCommand[] = [
      {
        name: 'summarise',
        title: 'Summarise',
        alias: '/summarise',
        glyph: 'terminal',
        section: 'add',
        description: 'Summarise the conversation',
      },
      { name: 'dummy.echo', title: 'dummy.echo', section: 'commands', pluginId: 'dummy' },
    ];
    const fixture = mount({ commands: themedCommands });
    for (const slot of [
      'root',
      'list',
      'sectionTitle',
      'option',
      'optionActive',
      'glyph',
      'rowText',
      'titleRow',
      'name',
      'alias',
      'description',
      'plugin',
      'emptyList',
      'empty',
      'emptyState',
    ] as const) {
      if (slot === 'emptyList' || slot === 'empty' || slot === 'emptyState')
        fixture.componentRef.setInput('query', 'zzz');
      else fixture.componentRef.setInput('query', '');
      fixture.detectChanges();
      expectSlotRendered(element(fixture), chatSlashCommandsTheme[slot]);
    }
    fixture.componentRef.setInput('query', '');
    fixture.detectChanges();
    expect(fixture.componentInstance.filtered().map((command) => command.name)).toEqual(
      themedCommands.map((command) => command.name)
    );
    fixture.componentRef.setInput('query', 'zzz');
    fixture.detectChanges();
    expect(element(fixture).textContent).toContain('No matching commands');
  });

  it('keeps one state class over its base slot in computed style with core.css loaded', () => {
    const style = document.createElement('style');
    style.dataset['slashCommandsCoreCss'] = 'true';
    style.textContent = coreCss;
    document.head.append(style);
    const fixture = mount({ commands: COMMANDS });
    fixture.componentInstance.setActive(1);
    fixture.detectChanges();
    const active = optionButton(optionsOf(fixture)[1]);
    const inactive = optionButton(optionsOf(fixture)[0]);
    expect(active.classList.contains('bg-[var(--dcf-harness-interactive-active)]')).toBe(true);
    expect(inactive.classList.contains('bg-transparent')).toBe(true);
    expect(hasUtility('bg-[var(--dcf-harness-interactive-active)]')).toBe(true);
    expect(compiledRule('bg-transparent')).toContain('background-color:#0000');
  });

  it('receives the dark palette class and ignores it when enableDarkMode is false', () => {
    const fixture = mount();
    darkMode.set(true);
    fixture.detectChanges();
    expect(element(fixture).classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    expect(element(fixture).classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('renders library components for every control and state', () => {
    const fixture = mount({ commands: COMMANDS });
    expect(element(fixture).querySelectorAll('ngx-decaf-button')).toHaveLength(3);
    expect(element(fixture).querySelectorAll('button')).toHaveLength(3);
    expect(element(fixture).querySelectorAll('button, select, input, textarea')).toHaveLength(3);
    fixture.componentRef.setInput('query', 'zzz');
    fixture.detectChanges();
    expect(element(fixture).querySelector('ngx-decaf-empty-state')).not.toBeNull();
    expect(element(fixture).querySelectorAll('button, select, input, textarea')).toHaveLength(0);
  });

  it('exposes accessible names and states from translated keys and lets inputs override them', () => {
    const fixture = mount({ commands: COMMANDS });
    expect(listboxOf(fixture).getAttribute('aria-label')).toBe('Slash commands');
    expect(optionsOf(fixture)[0].getAttribute('aria-selected')).toBe('true');
    expect(listboxOf(fixture).getAttribute('aria-activedescendant')).toBe(fixture.componentInstance.optionId(0));
    fixture.componentInstance.setActive(1);
    fixture.detectChanges();
    expect(optionsOf(fixture)[1].getAttribute('aria-selected')).toBe('true');
    fixture.componentRef.setInput('ariaLabel', 'Available commands');
    fixture.detectChanges();
    expect(listboxOf(fixture).getAttribute('aria-label')).toBe('Available commands');
  });

  it('shows a visible focus outline and a 24 by 24 target on every interactive element', () => {
    const fixture = mount({ commands: COMMANDS });
    compiledOutline(listboxOf(fixture));
    for (const option of optionsOf(fixture)) {
      const button = optionButton(option);
      compiledOutline(button);
      expect(button.classList.contains('min-h-6')).toBe(true);
    }
    expect(compiledRule('min-h-6')).toContain('min-height:calc(var(--spacing) * 6)');
    expect(coreCss).toContain('--spacing:.25rem');
  });

  it('renders upstream listbox option semantics and resolves the compiled option focus outline', () => {
    const style = document.createElement('style');
    style.dataset['slashCommandsCoreCss'] = 'true';
    style.textContent = coreCss;
    document.head.append(style);
    const fixture = mount({ commands: COMMANDS });
    const listbox = listboxOf(fixture);
    const option = optionsOf(fixture)[0];
    expect(listbox.getAttribute('role')).toBe('listbox');
    expect(option.tagName).toBe('BUTTON');
    expect(option.getAttribute('role')).toBe('option');
    expect(option.getAttribute('aria-selected')).toBe('true');
    compiledOutline(option);
    expect(compiledRule('focus-visible:outline-2')).toContain('outline-width:2px');
  });

  it('merges the consumer theme override over the default slots', () => {
    const fixture = mount({ commands: COMMANDS, theme: { list: 'custom-dock-list' } });
    const listbox = listboxOf(fixture);
    expect(listbox.classList.contains('custom-dock-list')).toBe(true);
    expect(listbox.classList.contains('border')).toBe(false);
  });
});
