import { Component, ElementRef, isSignal, signal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { provideRouter } from '@angular/router';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';

import { DcfHarnessChatComposerComponent } from './composer.component';
import { chatComposerMentionTheme, chatComposerTheme } from './theme';
import { HARNESS_CHAT_AGENTS } from '../../tokens/agent-mentions.tokens';
import { hasUtility } from '@harness/testing/app-css';

const coreCss = readFileSync(join(process.cwd(), '../../node_modules/@decaf-ts/for-angular/assets/core.css'), 'utf8');
let darkMode: ReturnType<typeof signal<boolean>>;

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessChatComposerComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatComposerComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfHarnessChatComposerComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

@Component({
  standalone: true,
  imports: [DcfHarnessChatComposerComponent],
  template: `<ngx-decaf-harness-chat-composer>
    <span chatComposerStart data-slot="start">Attach</span>
    <span chatComposerEnd data-slot="end">Model</span>
    <span data-slot="legacy">Legacy content</span>
  </ngx-decaf-harness-chat-composer>`,
})
class ChatComposerProjectionHostComponent {}

function textareaOf(fixture: ComponentFixture<DcfHarnessChatComposerComponent>): HTMLTextAreaElement {
  return element(fixture).querySelector('ngx-decaf-text-area textarea') as HTMLTextAreaElement;
}

function actionButton(fixture: ComponentFixture<DcfHarnessChatComposerComponent>, action: string): HTMLButtonElement | null {
  return element(fixture).querySelector(`ngx-decaf-button[data-action="${action}"] button`) as HTMLButtonElement | null;
}

function actionHost(fixture: ComponentFixture<DcfHarnessChatComposerComponent>, action: string): HTMLElement | null {
  return element(fixture).querySelector(`ngx-decaf-button[data-action="${action}"]`) as HTMLElement | null;
}

function typeInto(fixture: ComponentFixture<DcfHarnessChatComposerComponent>, value: string): void {
  const textarea = textareaOf(fixture);
  textarea.value = value;
  textarea.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

function keydown(fixture: ComponentFixture<DcfHarnessChatComposerComponent>, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  textareaOf(fixture).dispatchEvent(event);
  fixture.detectChanges();
  return event;
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('DcfHarnessChatComposerComponent', () => {
  beforeEach(() => {
    darkMode = signal(false);
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatComposerComponent, TranslateModule.forRoot()],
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
      component: {
        agent: {
          composer: {
            label: 'Message',
            placeholder: 'Type a message…',
            promptPlaceholder: 'Type your prompt here...',
            send: 'Send',
            stop: 'Stop response',
            hint: 'Enter to send, Shift+Enter for a new line',
            running_hint: 'Agent is responding…',
          },
        },
      },
    });
    translate.setDefaultLang('en');
    translate.use('en');
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    document.head.querySelector('[data-composer-core-css]')?.remove();
  });

  it('renders a labelled textarea and the send action', () => {
    const fixture = mount();
    const textarea = textareaOf(fixture);

    expect(textarea).not.toBeNull();
    expect(textarea.id).toBe(fixture.componentInstance.textareaId());
    expect(textarea.getAttribute('placeholder')).toBe('Type your prompt here...');
    expect(element(fixture).querySelector('label')?.getAttribute('for')).toBe(fixture.componentInstance.textareaId());
    expect(actionButton(fixture, 'send')).not.toBeNull();
    expect(actionButton(fixture, 'stop')).toBeNull();
    expect(element(fixture).querySelector('[data-testid="chat-composer-hint"]')?.textContent).toContain('Enter to send');
  });

  it('uses an explicit placeholder when provided', () => {
    const fixture = mount({ placeholder: 'Ask the agent' });

    expect(textareaOf(fixture).getAttribute('placeholder')).toBe('Ask the agent');
  });

  it('emits valueChange and keeps the draft in sync while typing', () => {
    const fixture = mount();
    const changes: string[] = [];
    fixture.componentInstance.valueChange.subscribe((value) => changes.push(value));

    typeInto(fixture, 'Hello there');

    expect(fixture.componentInstance.draft()).toBe('Hello there');
    expect(changes).toEqual(['Hello there']);
    expect(textareaOf(fixture).value).toBe('Hello there');
  });

  it('sends on Enter, clears the draft, and refocuses the textarea', async () => {
    const fixture = mount();
    const sent: string[] = [];
    const changes: string[] = [];
    fixture.componentInstance.send.subscribe((value) => sent.push(value));
    fixture.componentInstance.valueChange.subscribe((value) => changes.push(value));

    typeInto(fixture, '  Summarise the orders  ');
    const event = keydown(fixture, { key: 'Enter' });
    await flush();
    fixture.detectChanges();

    expect(event.defaultPrevented).toBe(true);
    expect(sent).toEqual(['Summarise the orders']);
    expect(fixture.componentInstance.draft()).toBe('');
    expect(changes).toEqual(['  Summarise the orders  ', '']);
    expect(document.activeElement).toBe(textareaOf(fixture));
  });

  it('ignores Enter while an IME composition is active', () => {
    const fixture = mount({ value: 'composing' });
    const sent: string[] = [];
    fixture.componentInstance.send.subscribe((value) => sent.push(value));

    const event = keydown(fixture, { key: 'Enter', isComposing: true });

    expect(event.defaultPrevented).toBe(false);
    expect(sent).toEqual([]);
  });

  it('does not send Shift+Enter (newline)', () => {
    const fixture = mount();
    const sent: string[] = [];
    fixture.componentInstance.send.subscribe((value) => sent.push(value));

    typeInto(fixture, 'first line');
    const event = keydown(fixture, { key: 'Enter', shiftKey: true });

    expect(event.defaultPrevented).toBe(false);
    expect(sent).toEqual([]);
  });

  it('does not send blank drafts or while running', () => {
    const blank = mount();
    const blankSent: string[] = [];
    blank.componentInstance.send.subscribe((value) => blankSent.push(value));
    keydown(blank, { key: 'Enter' });
    expect(blankSent).toEqual([]);

    const running = mount({ value: 'pending', running: true });
    const runningSent: string[] = [];
    running.componentInstance.send.subscribe((value) => runningSent.push(value));
    keydown(running, { key: 'Enter' });
    expect(runningSent).toEqual([]);
  });

  it('shows a stop action while running and emits stop', () => {
    const fixture = mount({ value: 'In flight', running: true });
    let stops = 0;
    const sent: string[] = [];
    fixture.componentInstance.stop.subscribe(() => (stops += 1));
    fixture.componentInstance.send.subscribe((value) => sent.push(value));

    expect(actionButton(fixture, 'send')).toBeNull();
    const stop = actionButton(fixture, 'stop');
    expect(stop).not.toBeNull();
    expect(stop?.getAttribute('aria-label')).toBe('Stop response');
    expect(actionHost(fixture, 'stop')?.getAttribute('title')).toBe('Stop response');
    expect(textareaOf(fixture).disabled).toBe(true);

    stop?.click();
    fixture.detectChanges();

    expect(stops).toBe(1);
    expect(sent).toEqual([]);
  });

  it('sends from the icon-only button and exposes its accessible name', () => {
    const fixture = mount({ value: 'click send' });
    const sent: string[] = [];
    fixture.componentInstance.send.subscribe((value) => sent.push(value));
    const send = actionButton(fixture, 'send');

    expect(send?.getAttribute('aria-label')).toBe('Send');
    expect(actionHost(fixture, 'send')?.getAttribute('title')).toBe('Send');
    expect(send?.querySelector('.sr-only')?.textContent).toContain('Send');
    send?.click();
    fixture.detectChanges();

    expect(sent).toEqual(['click send']);
  });

  it('stops from Enter while running', () => {
    const fixture = mount({ value: 'pending', running: true });
    let stops = 0;
    fixture.componentInstance.stop.subscribe(() => (stops += 1));

    const event = keydown(fixture, { key: 'Enter' });

    expect(event.defaultPrevented).toBe(true);
    expect(stops).toBe(1);
    expect(actionButton(fixture, 'stop')?.getAttribute('aria-label')).toBe('Stop response');
    expect(actionButton(fixture, 'stop')?.querySelector('.sr-only')?.textContent).toContain('Stop response');
  });

  it('projects start and end content into the bottom row and keeps the default slot after it', () => {
    const fixture = TestBed.createComponent(ChatComposerProjectionHostComponent);
    fixture.detectChanges();
    const composer = fixture.nativeElement.querySelector('ngx-decaf-harness-chat-composer') as HTMLElement;
    const row = composer.querySelector('[data-testid="chat-composer-actions"]')!;

    expect(row.querySelector('[data-role="start"] [data-slot=start]')?.textContent).toBe('Attach');
    expect(row.querySelector('[data-role="end"] [data-slot=end]')?.textContent).toBe('Model');
    const legacy = composer.querySelector('[data-slot=legacy]')!;
    expect(row.compareDocumentPosition(legacy) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the textarea editable while running when disabledWhileRunning is false', () => {
    const fixture = mount({
      value: 'In flight',
      running: true,
      disabledWhileRunning: false,
    });

    expect(textareaOf(fixture).disabled).toBe(false);
  });

  it('disables the textarea and actions when disabled', () => {
    const fixture = mount({ value: 'Draft', disabled: true });
    let stops = 0;
    fixture.componentInstance.stop.subscribe(() => (stops += 1));

    expect(textareaOf(fixture).disabled).toBe(true);
    expect(actionButton(fixture, 'send')?.disabled).toBe(true);
    fixture.componentInstance.submit();
    expect(stops).toBe(0);
  });

  it('retains the draft when clearOnSend is false', async () => {
    const fixture = mount({ clearOnSend: false, refocusOnSend: false });
    const sent: string[] = [];
    fixture.componentInstance.send.subscribe((value) => sent.push(value));

    typeInto(fixture, 'keep me');
    fixture.componentInstance.submit();
    await flush();

    expect(sent).toEqual(['keep me']);
    expect(fixture.componentInstance.draft()).toBe('keep me');
    expect(textareaOf(fixture).value).toBe('keep me');
  });

  it('emits slash queries for a leading slash without spaces', () => {
    const fixture = mount();
    const queries: (string | null)[] = [];
    fixture.componentInstance.slashQuery.subscribe((value) => queries.push(value));

    typeInto(fixture, '/sum');
    typeInto(fixture, '/summarise this');
    typeInto(fixture, 'hello');

    expect(queries).toEqual(['sum', null, null]);
  });

  it('accepts a slash command into the draft', async () => {
    const fixture = mount();
    const changes: string[] = [];
    fixture.componentInstance.valueChange.subscribe((value) => changes.push(value));

    fixture.componentInstance.acceptSlashCommand('/summarise');
    await flush();
    fixture.detectChanges();

    expect(fixture.componentInstance.draft()).toBe('/summarise ');
    expect(changes).toEqual(['/summarise ']);
    expect(document.activeElement).toBe(textareaOf(fixture));
  });

  it('auto-grows the textarea up to maxRows', () => {
    const fixture = mount({ maxRows: 3 });
    const textarea = textareaOf(fixture);
    Object.defineProperty(textarea, 'scrollHeight', {
      configurable: true,
      value: 120,
    });

    fixture.componentInstance.autoGrow();

    expect(textarea.style.height).toBe('66px');
    expect(textarea.style.overflowY).toBe('auto');
  });

  it('switches the hint to the running state while a response is in flight', () => {
    const fixture = mount({ running: true });

    expect(element(fixture).querySelector('[data-testid="chat-composer-hint"]')?.textContent).toContain('Agent is responding');
  });

  it('does not refocus after a send when refocusOnSend is false', async () => {
    const fixture = mount({ refocusOnSend: false });
    const other = document.createElement('input');
    document.body.appendChild(other);
    other.focus();
    typeInto(fixture, 'no refocus');

    fixture.componentInstance.submit();
    await flush();

    expect(fixture.componentInstance.draft()).toBe('');
    expect(document.activeElement).toBe(other);
    other.remove();
  });

  it('keeps the textarea scroll-hidden when content fits within maxRows', () => {
    const fixture = mount({ maxRows: 6 });
    const textarea = textareaOf(fixture);
    Object.defineProperty(textarea, 'scrollHeight', {
      configurable: true,
      value: 44,
    });

    fixture.componentInstance.autoGrow();

    expect(textarea.style.height).toBe('44px');
    expect(textarea.style.overflowY).toBe('hidden');
  });

  it('prevents native form submission and sends the draft', () => {
    const fixture = mount({ value: 'form submit' });
    const sent: string[] = [];
    fixture.componentInstance.send.subscribe((value) => sent.push(value));

    const event = new Event('submit', { bubbles: true, cancelable: true });
    element(fixture).querySelector('form')!.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(sent).toEqual(['form submit']);
  });

  it('exposes the upstream inputs and outputs and the IDecafComponent members as signals', () => {
    const component = mount().componentInstance;
    for (const member of [
      'value',
      'running',
      'disabled',
      'disabledWhileRunning',
      'clearOnSend',
      'refocusOnSend',
      'placeholder',
      'minRows',
      'maxRows',
      'ariaLabel',
      'uid',
      'locale',
      'refreshing',
      'enableDarkMode',
      'className',
    ]) {
      expect(isSignal(component[member as keyof typeof component])).toBe(true);
    }
    for (const member of ['send', 'stop', 'valueChange', 'slashQuery', 'slashNavigate', 'slashPick', 'slashDismiss'] as const)
      expect(typeof component[member].subscribe).toBe('function');
    expect(isSignal(component.elementClass)).toBe(true);
    expect(isSignal(component.locale)).toBe(true);
  });

  it('joins the theme root classes with the caller className in elementClass', () => {
    const fixture = mount({ className: 'caller-composer custom-width' });
    expect(fixture.componentInstance.elementClass()).toContain(chatComposerTheme.root);
    expect(fixture.componentInstance.elementClass()).toContain('caller-composer custom-width');
    expect(element(fixture).querySelector('.caller-composer')).not.toBeNull();
  });

  it('renders every theme slot and every union key with its fallback', () => {
    const fixture = mount();
    const renders = (value: string) => {
      const classes = value.split(/\s+/).filter(Boolean);
      return Array.from(element(fixture).querySelectorAll<HTMLElement>('*')).some((node) =>
        classes.every((name) => node.classList.contains(name))
      );
    };
    const { background, ...slots } = chatComposerTheme;
    for (const [slot, classes] of Object.entries(slots)) {
      fixture.componentRef.setInput('running', slot === 'stop' || slot === 'stopping');
      fixture.componentRef.setInput('stopping', slot === 'stopping');
      fixture.detectChanges();
      expect(renders(classes), slot).toBe(true);
    }
    for (const [name, classes] of Object.entries(background)) {
      fixture.componentRef.setInput('background', name);
      fixture.detectChanges();
      expect(renders(classes), `background ${name}`).toBe(true);
    }
  });

  it('keeps one state class over its base slot in computed style with core.css loaded', () => {
    const style = document.createElement('style');
    style.dataset['composerCoreCss'] = 'true';
    style.textContent = coreCss;
    document.head.append(style);
    const enabled = mount({ value: 'send' });
    const disabled = mount({ value: 'send', disabled: true });
    expect(actionButton(enabled, 'send')?.classList.contains('bg-[var(--dcf-harness-fg)]')).toBe(true);
    expect(actionButton(disabled, 'send')?.disabled).toBe(true);
    expect(actionButton(disabled, 'send')?.classList.contains('bg-[var(--dcf-harness-fg)]')).toBe(true);
    expect(hasUtility('bg-[var(--dcf-harness-fg)]')).toBe(true);
    expect(coreCss).toContain('--spacing:.25rem');
  });

  it('removes the textarea surface and leaves the focus indicator on the composer box', () => {
    const fixture = mount();
    const textarea = textareaOf(fixture);

    expect(textarea.classList.contains('border-0!')).toBe(true);
    expect(textarea.classList.contains('bg-transparent!')).toBe(true);
    expect(textarea.classList.contains('shadow-none!')).toBe(true);
    expect(textarea.classList.contains('ring-0!')).toBe(true);
    expect(textarea.classList.contains('outline-none!')).toBe(true);
    expect(textarea.classList.contains('focus-visible:border-0!')).toBe(true);
    expect(textarea.classList.contains('focus-visible:ring-0!')).toBe(true);
    expect(textarea.classList.contains('focus-visible:outline-none!')).toBe(true);
    expect(textarea.classList.contains('disabled:border-0!')).toBe(true);
    expect(textarea.classList.contains('focus:ring-0!')).toBe(true);
    expect(element(fixture).querySelector('form')?.className).not.toContain('focus-within:ring');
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
    const fixture = mount({ running: true });
    expect(element(fixture).querySelector('ngx-decaf-text-area')).not.toBeNull();
    expect(element(fixture).querySelectorAll('ngx-decaf-button')).toHaveLength(1);
    expect(element(fixture).querySelectorAll('button, textarea, input, select')).toHaveLength(2);
  });

  it('exposes accessible names and states from translated keys and lets inputs override them', () => {
    const fixture = mount({ value: 'hello' });
    expect(element(fixture).querySelector('label')?.textContent).toContain('Message');
    expect(textareaOf(fixture).id).toBe(element(fixture).querySelector('label')?.getAttribute('for'));
    expect(actionButton(fixture, 'send')?.getAttribute('aria-label')).toBe('Send');
    fixture.componentRef.setInput('ariaLabel', 'Ask your assistant');
    fixture.detectChanges();
    expect(element(fixture).querySelector('label')?.textContent).toContain('Ask your assistant');
  });

  it('shows a visible focus outline and a 24 by 24 target on every interactive element', () => {
    const fixture = mount({ value: 'hello' });
    textareaOf(fixture).focus();
    const form = element(fixture).querySelector('form')!;
    expect(form.className).not.toContain('focus-within:ring');
    expect(form.className).toContain('focus-within:border-[var(--dcf-harness-alias-border-focus)]');
    expect(actionButton(fixture, 'send')?.className).toContain('h-10');
    expect(actionButton(fixture, 'send')?.className).toContain('w-10');
    expect(actionButton(fixture, 'send')?.className).toContain('focus-visible:ring-3');
    expect(chatComposerTheme.root).toContain('focus-within:border-[var(--dcf-harness-alias-border-focus)]');
    expect(chatComposerTheme.send).toContain('focus-visible:ring-[var(--dcf-harness-alias-border-focus)]');
  });

  it('exposes the slash-menu inputs and outputs and keeps their defaults', () => {
    const component = mount().componentInstance;
    expect(isSignal(component.slashMenuOpen)).toBe(true);
    expect(component.slashMenuOpen()).toBe(false);
    expect(component.slashMenuId()).toBeNull();
    expect(component.slashActiveDescendant()).toBeNull();
    for (const member of ['slashNavigate', 'slashPick', 'slashDismiss'] as const)
      expect(typeof component[member].subscribe).toBe('function');
  });

  it('routes slash-menu keys while the menu is open without submitting', () => {
    const fixture = mount({
      value: '/co',
      slashMenuOpen: true,
      slashActiveDescendant: 'menu-list-option-0',
    });
    const moves: number[] = [];
    let picks = 0;
    let dismissals = 0;
    let sent = 0;
    fixture.componentInstance.slashNavigate.subscribe((value) => moves.push(value));
    fixture.componentInstance.slashPick.subscribe(() => picks++);
    fixture.componentInstance.slashDismiss.subscribe(() => dismissals++);
    fixture.componentInstance.send.subscribe(() => sent++);

    const down = keydown(fixture, { key: 'ArrowDown' });
    const up = keydown(fixture, { key: 'ArrowUp' });
    const enter = keydown(fixture, { key: 'Enter' });
    const tab = keydown(fixture, { key: 'Tab' });
    const shiftTab = keydown(fixture, { key: 'Tab', shiftKey: true });
    const escape = keydown(fixture, { key: 'Escape' });

    expect(moves).toEqual([1, -1]);
    expect(picks).toBe(2);
    expect(dismissals).toBe(2);
    expect(sent).toBe(0);
    for (const event of [down, up, enter, tab, shiftTab, escape])
      expect(event.defaultPrevented).toBe(true);
  });

  it('submits on Enter and lets Tab move focus when the open slash menu has no highlighted candidate', () => {
    const fixture = mount({
      value: '/nope',
      slashMenuOpen: true,
      slashMenuId: 'menu-list',
      slashActiveDescendant: null,
    });
    const sent: string[] = [];
    let picks = 0;
    let dismissals = 0;
    fixture.componentInstance.send.subscribe((value) => sent.push(value));
    fixture.componentInstance.slashPick.subscribe(() => picks++);
    fixture.componentInstance.slashDismiss.subscribe(() => dismissals++);

    const enter = keydown(fixture, { key: 'Enter' });
    expect(enter.defaultPrevented).toBe(true);
    expect(sent).toEqual(['/nope']);
    expect(picks).toBe(0);

    const tab = keydown(fixture, { key: 'Tab' });
    const shiftTab = keydown(fixture, { key: 'Tab', shiftKey: true });
    expect(tab.defaultPrevented).toBe(false);
    expect(shiftTab.defaultPrevented).toBe(false);
    expect(picks).toBe(0);
    expect(dismissals).toBe(0);
  });

  it('submits a multi-line draft on Enter and keeps Shift+Enter as a line break with an empty menu', () => {
    const fixture = mount({
      value: '/nope\nsecond line',
      slashMenuOpen: true,
      slashMenuId: 'menu-list',
      slashActiveDescendant: null,
    });
    const sent: string[] = [];
    fixture.componentInstance.send.subscribe((value) => sent.push(value));

    const shiftEnter = keydown(fixture, { key: 'Enter', shiftKey: true });
    expect(shiftEnter.defaultPrevented).toBe(false);
    expect(sent).toEqual([]);

    const enter = keydown(fixture, { key: 'Enter' });
    expect(enter.defaultPrevented).toBe(true);
    expect(sent).toEqual(['/nope\nsecond line']);
  });

  it('writes aria-controls, aria-expanded and aria-activedescendant on the textarea while the menu is open', () => {
    const fixture = mount({ slashMenuOpen: true, slashMenuId: 'menu-list', slashActiveDescendant: 'menu-list-option-1' });
    const textarea = textareaOf(fixture);
    expect(textarea.getAttribute('aria-controls')).toBe('menu-list');
    expect(textarea.getAttribute('aria-expanded')).toBe('true');
    expect(textarea.getAttribute('aria-activedescendant')).toBe('menu-list-option-1');
    fixture.componentRef.setInput('slashMenuOpen', false);
    fixture.detectChanges();
    expect(textarea.getAttribute('aria-controls')).toBeNull();
    expect(textarea.getAttribute('aria-expanded')).toBeNull();
    expect(textarea.getAttribute('aria-activedescendant')).toBeNull();
  });

  describe('@path integration', () => {
    it('imports the mention helpers from the files utils, not the files entry', () => {
      const source = readFileSync(
        join(process.cwd(), '../../plugins/chat/src/ui/components/composer/composer.component.ts'),
        'utf8'
      );

      expect(source).not.toMatch(/from\s+['"]@harness\/files['"]/);
      expect(source).toMatch(/from\s+['"]@decaf-ts\/harness-core\/ui\/common['"]/);
    });

    it('does not emit @ queries unless the host enables the picker', () => {
      const fixture = mount();
      const queries: (string | null)[] = [];
      fixture.componentInstance.atQuery.subscribe((value) => queries.push(value));

      typeInto(fixture, '@src');

      expect(queries).toEqual([]);
    });

    it('emits the active @ query and clears it when the token ends', () => {
      const fixture = mount({ atFileEnabled: true });
      const queries: (string | null)[] = [];
      fixture.componentInstance.atQuery.subscribe((value) => queries.push(value));

      typeInto(fixture, '@sr');
      typeInto(fixture, '@sr ');
      typeInto(fixture, 'plain');

      expect(queries).toEqual(['sr', null, null]);
    });

    it('routes navigation keys to the host while an @ token is active', () => {
      const fixture = mount({ atFileEnabled: true });
      const moves: number[] = [];
      const picks: number[] = [];
      const dismissals: number[] = [];
      const sent: string[] = [];
      fixture.componentInstance.atNavigate.subscribe((value) => moves.push(value));
      fixture.componentInstance.atPick.subscribe(() => picks.push(1));
      fixture.componentInstance.atDismiss.subscribe(() => dismissals.push(1));
      fixture.componentInstance.send.subscribe((value) => sent.push(value));

      typeInto(fixture, 'look @sr');

      const down = keydown(fixture, { key: 'ArrowDown' });
      const up = keydown(fixture, { key: 'ArrowUp' });
      const enter = keydown(fixture, { key: 'Enter' });
      const escape = keydown(fixture, { key: 'Escape' });

      expect(moves).toEqual([1, -1]);
      expect(picks).toEqual([1]);
      expect(dismissals).toEqual([1]);
      expect(sent).toEqual([]);
      expect(down.defaultPrevented).toBe(true);
      expect(up.defaultPrevented).toBe(true);
      expect(enter.defaultPrevented).toBe(true);
      expect(escape.defaultPrevented).toBe(true);
      expect(fixture.componentInstance.draft()).toBe('look @sr');
    });

    it('accepts file and directory references over the active token', async () => {
      const fixture = mount({ atFileEnabled: true });
      typeInto(fixture, 'look @sr');

      fixture.componentInstance.acceptAtFileReference('src/index.ts', 'file');
      await flush();
      fixture.detectChanges();
      expect(fixture.componentInstance.draft()).toBe('look @src/index.ts ');

      typeInto(fixture, 'look @sr');
      fixture.componentInstance.acceptAtFileReference('src', 'dir');
      await flush();
      fixture.detectChanges();
      expect(fixture.componentInstance.draft()).toBe('look @src/ ');
    });

    it('removes a referenced token by its range', () => {
      const fixture = mount({ value: 'hello @a.txt' });
      const changes: string[] = [];
      fixture.componentInstance.valueChange.subscribe((value) => changes.push(value));

      fixture.componentInstance.removeAtFileToken(6, 12);

      expect(fixture.componentInstance.draft()).toBe('hello ');
      expect(changes).toEqual(['hello ']);
    });

    it('removes a referenced token through the browser insertText command over its range', async () => {
      const fixture = mount({ value: 'hello @a.txt rest' });
      const original = document.execCommand;
      const selections: Array<[number, number]> = [];
      const exec = vi.fn((_command: string, _showUi: boolean, text?: string) => {
        const textarea = textareaOf(fixture);
        selections.push([textarea.selectionStart, textarea.selectionEnd]);
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const value = text ?? '';
        textarea.value = textarea.value.slice(0, start) + value + textarea.value.slice(end);
        textarea.setSelectionRange(start + value.length, start + value.length);
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      });
      Object.defineProperty(document, 'execCommand', { configurable: true, value: exec });
      try {
        fixture.componentInstance.removeAtFileToken(6, 12);
        await flush();
        fixture.detectChanges();

        expect(exec).toHaveBeenCalledWith('insertText', false, '');
        expect(selections).toEqual([[6, 12]]);
        expect(fixture.componentInstance.draft()).toBe('hello  rest');
      } finally {
        Object.defineProperty(document, 'execCommand', { configurable: true, value: original });
      }
    });

    it('inserts text at the current selection', () => {
      const fixture = mount({ value: 'ab' });
      const textarea = textareaOf(fixture);
      textarea.value = 'ab';
      textarea.setSelectionRange(1, 1);

      fixture.componentInstance.insertAtCursor('X');

      expect(fixture.componentInstance.draft()).toBe('aXb');
    });

    it('does not open a query for a protected pasted token', () => {
      const fixture = mount({ atFileEnabled: true });
      const queries: (string | null)[] = [];
      fixture.componentInstance.atQuery.subscribe((value) => queries.push(value));

      typeInto(fixture, 'look @\u2060src');

      expect(queries).toEqual([null]);
      expect(fixture.componentInstance.draft()).toBe('look @\u2060src');
    });
  });

  describe('mention highlight layer', () => {
    const known = [
      { relative: 'README.md', kind: 'file' as const },
      { relative: 'src/wiki', kind: 'dir' as const },
    ];

    it('draws the draft in a hidden layer and colours only known mentions', () => {
      const fixture = mount({ value: 'Explica @README.md e @missing.ts e @src/wiki/', knownPaths: known });
      const layer = element(fixture).querySelector<HTMLElement>('[data-testid="composer-mention-layer"]')!;
      expect(layer).not.toBeNull();
      expect(layer.getAttribute('aria-hidden')).toBe('true');
      expect(layer.textContent?.replace(/\u200b/g, '')).toBe('Explica @README.md e @missing.ts e @src/wiki/');
      const tokens = Array.from(layer.querySelectorAll<HTMLElement>('[data-mention-path]'));
      expect(tokens.map((token) => [token.dataset['mentionPath'], token.textContent])).toEqual([
        ['README.md', '@README.md'],
        ['src/wiki', '@src/wiki/'],
      ]);
      expect(tokens[0]!.className).toContain('text-[var(--dcf-harness-color-brand-primary-shade)]');
      expect(textareaOf(fixture).className).toContain('text-transparent!');
    });

    it('marks a known agent token in the draft and shows its name', async () => {
      const source = TestBed.inject(HARNESS_CHAT_AGENTS);
      const dispose = source.bind(async () => [{ callName: 'reviewer', name: 'Code Reviewer' }]);
      await source.load();
      try {
        const fixture = mount({ value: 'Ask @agent:reviewer and @agent:gone' });
        const layer = element(fixture).querySelector<HTMLElement>('[data-testid="composer-mention-layer"]')!;
        expect(layer).not.toBeNull();
        const agents = Array.from(layer.querySelectorAll<HTMLElement>('[data-mention-agent]'));
        expect(agents.map((token) => [token.dataset['mentionAgent'], token.dataset['agentName'], token.textContent])).toEqual([
          ['reviewer', 'Code Reviewer', '@agent:reviewer'],
        ]);
        expect(agents[0]!.className).toContain('text-[var(--dcf-harness-color-brand-primary-shade)]');
        expect(layer.textContent).toContain('@agent:gone');
      } finally {
        dispose();
      }
    });

    it('marks a known agent wherever the server calls it', async () => {
      const source = TestBed.inject(HARNESS_CHAT_AGENTS);
      const dispose = source.bind(async () => [{ callName: 'reviewer', name: 'Code Reviewer' }]);
      await source.load();
      try {
        const fixture = mount({ value: "Ask (@agent:reviewer), \"@agent:reviewer\", **@agent:reviewer** and @agent:reviewer's notes" });
        const layer = element(fixture).querySelector<HTMLElement>('[data-testid="composer-mention-layer"]')!;
        const agents = Array.from(layer.querySelectorAll<HTMLElement>('[data-mention-agent]'));
        expect(agents.map((token) => token.dataset['mentionAgent'])).toEqual([
          'reviewer',
          'reviewer',
          'reviewer',
          'reviewer',
        ]);
        expect(layer.textContent).toBe("Ask (@agent:reviewer), \"@agent:reviewer\", **@agent:reviewer** and @agent:reviewer's notes");
      } finally {
        dispose();
      }
    });

    it('keeps the native selection highlight visible over the transparent textarea', () => {
      const fixture = mount({ value: '@README.md', knownPaths: known });
      const textarea = textareaOf(fixture);

      expect(textarea.className).toContain('text-transparent!');
      expect(textarea.className).not.toMatch(/(^|\s)selection:text-/);
    });

    it('updates the layer while typing and keeps the textarea transparent text', () => {
      const fixture = mount({ knownPaths: known });
      typeInto(fixture, 'veja @README.md');
      const layer = element(fixture).querySelector<HTMLElement>('[data-testid="composer-mention-layer"]')!;
      expect(layer.textContent?.replace(/\u200b/g, '')).toBe('veja @README.md');
      expect(layer.querySelector('[data-mention-path="README.md"]')).not.toBeNull();
    });

    it('hides the layer and shows native text while an IME composition runs', () => {
      const fixture = mount({ value: 'hi @README.md', knownPaths: known });
      const textarea = textareaOf(fixture);
      const layer = element(fixture).querySelector<HTMLElement>('[data-testid="composer-mention-layer"]')!;
      textarea.dispatchEvent(new CompositionEvent('compositionstart'));
      fixture.detectChanges();
      expect(layer.classList.contains('hidden')).toBe(true);
      expect(textarea.className).not.toContain('text-transparent!');
      textarea.dispatchEvent(new CompositionEvent('compositionend'));
      fixture.detectChanges();
      expect(layer.classList.contains('hidden')).toBe(false);
      expect(textarea.className).toContain('text-transparent!');
    });

    it('leaves plain and unknown-mention drafts in the native textarea without a layer', () => {
      const plain = mount({ value: 'plain draft', knownPaths: known });
      expect(element(plain).querySelector('[data-testid="composer-mention-layer"]')).toBeNull();
      expect(textareaOf(plain).className).not.toContain('text-transparent!');

      const unknown = mount({ value: 'see @missing.ts', knownPaths: known });
      expect(element(unknown).querySelector('[data-testid="composer-mention-layer"]')).toBeNull();
      expect(textareaOf(unknown).className).not.toContain('text-transparent!');
    });

    it('opens a mention on a single click at its letters and keeps double-click selection native', () => {
      const fixture = mount({ value: '@README.md', knownPaths: known });
      const opened: string[] = [];
      fixture.componentInstance.mentionOpen.subscribe((path) => opened.push(path));
      const token = element(fixture).querySelector<HTMLElement>('[data-mention-path="README.md"]')!;
      const rect = { left: 0, top: 0, right: 80, bottom: 20, width: 80, height: 20, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      token.getClientRects = () => [rect] as unknown as DOMRectList;
      const textarea = textareaOf(fixture);
      textarea.setSelectionRange(0, 0);
      textarea.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 10, detail: 1, button: 0 }));
      expect(opened).toEqual(['README.md']);
      opened.length = 0;
      textarea.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 10, detail: 2, button: 0 }));
      expect(opened).toEqual([]);
    });

    it('does not open a mention when the click ends a text selection', () => {
      const fixture = mount({ value: '@README.md', knownPaths: known });
      const opened: string[] = [];
      fixture.componentInstance.mentionOpen.subscribe((path) => opened.push(path));
      const token = element(fixture).querySelector<HTMLElement>('[data-mention-path="README.md"]')!;
      const rect = { left: 0, top: 0, right: 80, bottom: 20, width: 80, height: 20, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      token.getClientRects = () => [rect] as unknown as DOMRectList;
      const textarea = textareaOf(fixture);
      textarea.setSelectionRange(0, 5);
      textarea.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 10, detail: 1, button: 0 }));

      expect(opened).toEqual([]);
    });

    it('does not emit mentionOpen for a folder, only for a file', () => {
      const fixture = mount({ value: '@src/wiki/', knownPaths: known });
      const opened: string[] = [];
      fixture.componentInstance.mentionOpen.subscribe((path) => opened.push(path));
      const token = element(fixture).querySelector<HTMLElement>('[data-mention-path="src/wiki"]')!;
      const rect = { left: 0, top: 0, right: 80, bottom: 20, width: 80, height: 20, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      token.getClientRects = () => [rect] as unknown as DOMRectList;
      const textarea = textareaOf(fixture);
      textarea.setSelectionRange(0, 0);
      textarea.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 10, detail: 1, button: 0 }));
      expect(opened).toEqual([]);
    });

    it('uses the brand-primary shade token for the draft mention link', () => {
      expect(chatComposerMentionTheme.mention).toContain('text-[var(--dcf-harness-color-brand-primary-shade)]');
    });

    it('accepts a picked reference through the browser insertText command', async () => {
      const fixture = mount({ atFileEnabled: true, knownPaths: known });
      typeInto(fixture, 'look @READ');
      const original = document.execCommand;
      const selections: Array<[number, number]> = [];
      const exec = vi.fn((command: string, _showUi: boolean, text?: string) => {
        const textarea = textareaOf(fixture);
        selections.push([textarea.selectionStart, textarea.selectionEnd]);
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const value = text ?? '';
        textarea.value = textarea.value.slice(0, start) + value + textarea.value.slice(end);
        textarea.setSelectionRange(start + value.length, start + value.length);
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      });
      Object.defineProperty(document, 'execCommand', { configurable: true, value: exec });
      try {
        fixture.componentInstance.acceptAtFileReference('README.md', 'file');
        await flush();
        fixture.detectChanges();

        expect(exec).toHaveBeenCalledTimes(1);
        expect(exec).toHaveBeenCalledWith('insertText', false, '@README.md ');
        expect(selections).toEqual([[5, 10]]);
        expect(textareaOf(fixture).value).toBe('look @README.md ');
        expect(fixture.componentInstance.draft()).toBe('look @README.md ');
      } finally {
        Object.defineProperty(document, 'execCommand', { configurable: true, value: original });
      }
    });

    it('leaves Ctrl+Z and Ctrl+Shift+Z to the browser history after a pick', async () => {
      const fixture = mount({ atFileEnabled: true, knownPaths: known });
      typeInto(fixture, 'look @READ');
      fixture.componentInstance.acceptAtFileReference('README.md', 'file');
      await flush();
      fixture.detectChanges();

      const undo = keydown(fixture, { key: 'z', ctrlKey: true });
      const redo = keydown(fixture, { key: 'z', ctrlKey: true, shiftKey: true });
      const redoAlias = keydown(fixture, { key: 'y', ctrlKey: true });

      expect(undo.defaultPrevented).toBe(false);
      expect(redo.defaultPrevented).toBe(false);
      expect(redoAlias.defaultPrevented).toBe(false);
    });

    it('accepts a quoted path with spaces', async () => {
      const fixture = mount({
        atFileEnabled: true,
        knownPaths: [{ relative: 'my docs', kind: 'dir' as const }],
      });
      typeInto(fixture, 'look @my');
      fixture.componentInstance.acceptAtFileReference('my docs', 'dir');
      await flush();
      fixture.detectChanges();
      expect(fixture.componentInstance.draft()).toBe('look @"my docs/" ');
      const token = element(fixture).querySelector<HTMLElement>('[data-testid="composer-mention-layer"] [data-mention-path="my docs"]');
      expect(token?.textContent).toBe('@"my docs/"');
    });

    it('quotes and colours a picked name that ends in punctuation', async () => {
      const fixture = mount({
        atFileEnabled: true,
        knownPaths: [{ relative: 'notes(1)', kind: 'file' as const }],
      });
      typeInto(fixture, 'look @notes');
      fixture.componentInstance.acceptAtFileReference('notes(1)', 'file');
      await flush();
      fixture.detectChanges();

      expect(fixture.componentInstance.draft()).toBe('look @"notes(1)" ');
      const token = element(fixture).querySelector<HTMLElement>(
        '[data-testid="composer-mention-layer"] [data-mention-path="notes(1)"]'
      );
      expect(token?.textContent).toBe('@"notes(1)"');
    });

    it('keeps the layer aligned with the textarea scroll by scrollTop, with no inline style', () => {
      const fixture = mount({ value: 'line1 @README.md\nline2\nline3', knownPaths: known });
      const textarea = textareaOf(fixture);
      const layer = element(fixture).querySelector<HTMLElement>('[data-testid="composer-mention-layer"]')!;
      Object.defineProperty(textarea, 'scrollTop', { configurable: true, value: 18 });
      textarea.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
      expect(layer.scrollTop).toBe(18);
      expect(layer.firstElementChild?.getAttribute('style')).toBeNull();
    });

    it('shares one grid box between the layer and the textarea, with no inline style', () => {
      const fixture = mount({ value: '@README.md', knownPaths: known });
      const root = element(fixture);
      const layer = root.querySelector<HTMLElement>('[data-testid="composer-mention-layer"]')!;
      const wrap = layer.parentElement!;
      expect(wrap.className).toContain('grid');
      expect(layer.className).toContain('col-start-1');
      expect(layer.className).toContain('row-start-1');
      expect(layer.className).toContain('overflow-hidden');
      expect(layer.className).toContain('[scrollbar-gutter:stable]');
      expect(layer.getAttribute('style')).toBeNull();
      expect(layer.firstElementChild?.getAttribute('style')).toBeNull();
      const field = layer.nextElementSibling!;
      expect(field.className).toContain('col-start-1');
      expect(field.className).toContain('row-start-1');
      expect(field.querySelector('ngx-decaf-text-area')).not.toBeNull();
      expect(textareaOf(fixture).className).toContain('[scrollbar-gutter:stable]');
    });
  });

  it('sends the other way with Ctrl or Cmd+Enter, only while a run is active', () => {
    const fixture = mount({ queueWhileRunning: true, running: true });
    const sent: string[] = [];
    fixture.componentInstance.send.subscribe((text) => sent.push(`send:${text}`));
    fixture.componentInstance.sendAlternate.subscribe((text) => sent.push(`other:${text}`));
    const enter = (keys: KeyboardEventInit): void => {
      typeInto(fixture, 'hi');
      element(fixture).querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, ...keys }));
      fixture.detectChanges();
    };
    enter({});
    enter({ ctrlKey: true });
    enter({ metaKey: true });
    fixture.componentRef.setInput('running', false);
    enter({ ctrlKey: true });
    expect(sent).toEqual(['send:hi', 'other:hi', 'other:hi', 'send:hi']);
  });
});
