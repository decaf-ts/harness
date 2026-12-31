import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ElementRef, isSignal, signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { provideTranslateService } from '@ngx-translate/core';
import { DcfHarnessComposerInsertService } from '@decaf-ts/harness-core/ui/common';

import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { DcfHarnessChatReferenceTextComponent } from './reference-text.component';
import {
  hasReferenceTokens,
  parseReferenceTokens,
  referenceBasename,
} from './reference-tokens';
import type { ReferenceChipToken } from './reference-tokens';
import { chatReferenceTextTheme } from './theme';
import { AGENT_SKILL_PREVIEW_OPENER, AGENT_SKILL_TRANSPORT } from '../../tokens/agent-skill.tokens';
import { HARNESS_CHAT_AGENTS, type HarnessChatAgentsSource } from '../../tokens/agent-mentions.tokens';
import type { SkillCatalogEntry, SkillTransport } from '@decaf-ts/harness/shared';

let dark = signal(false);

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessChatReferenceTextComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatReferenceTextComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfHarnessChatReferenceTextComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function chips(fixture: ComponentFixture<DcfHarnessChatReferenceTextComponent>): HTMLElement[] {
  return Array.from(element(fixture).querySelectorAll('[data-slot="chip"]')) as HTMLElement[];
}

function links(fixture: ComponentFixture<DcfHarnessChatReferenceTextComponent>): HTMLElement[] {
  return Array.from(element(fixture).querySelectorAll('[data-slot="link"]')) as HTMLElement[];
}

/**
 * Asserts one theme slot renders: scans the DOM for ONE element carrying every token of the
 * slot's class string, then asserts each token individually (theme contract rule).
 */
function expectSlotRendered(root: HTMLElement, classes: string, message: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const host = Array.from(root.querySelectorAll('*')).find((node) =>
    tokens.every((token) => node.classList.contains(token))
  );
  expect(host, `${message}: no element carries the full slot class list`).toBeTruthy();
  for (const token of tokens) {
    expect((host as HTMLElement).classList.contains(token), `${message}: missing "${token}"`).toBe(true);
  }
}

describe('chat reference text parser', () => {
  it('splits text and reference chips in document order', () => {
    expect(parseReferenceTokens('see @src/index.ts and /summarize')).toEqual([
      { kind: 'text', value: 'see ' },
      { kind: 'reference', reference: 'file', value: 'src/index.ts', label: 'index.ts', raw: '@src/index.ts' },
      { kind: 'text', value: ' and ' },
      { kind: 'reference', reference: 'skill', value: 'summarize', label: '/summarize', raw: '/summarize' },
    ]);
  });

  it('classifies a trailing slash as a folder reference', () => {
    expect(parseReferenceTokens('open @src/agent/ now')).toEqual([
      { kind: 'text', value: 'open ' },
      { kind: 'reference', reference: 'folder', value: 'src/agent', label: 'agent', raw: '@src/agent/' },
      { kind: 'text', value: ' now' },
    ]);
  });

  it('keeps email addresses and mid-path slashes as plain text', () => {
    const tokens = parseReferenceTokens('mail a@b.com or src/index.ts');

    expect(tokens).toEqual([{ kind: 'text', value: 'mail a@b.com or src/index.ts' }]);
    expect(hasReferenceTokens('mail a@b.com or src/index.ts')).toBe(false);
  });

  it('strips trailing punctuation from a mention and leaves it in the text run', () => {
    const tokens = parseReferenceTokens('see @src/index.ts, then');

    expect(tokens).toEqual([
      { kind: 'text', value: 'see ' },
      { kind: 'reference', reference: 'file', value: 'src/index.ts', label: 'index.ts', raw: '@src/index.ts' },
      { kind: 'text', value: ', then' },
    ]);
  });

  it('parses quoted paths with spaces and a trailing folder slash', () => {
    expect(parseReferenceTokens('read @"my docs/" and @"space file.md" now')).toEqual([
      { kind: 'text', value: 'read ' },
      { kind: 'reference', reference: 'folder', value: 'my docs', label: 'my docs', raw: '@"my docs/"' },
      { kind: 'text', value: ' and ' },
      { kind: 'reference', reference: 'file', value: 'space file.md', label: 'space file.md', raw: '@"space file.md"' },
      { kind: 'text', value: ' now' },
    ]);
  });

  it('keeps a quoted name that ends in punctuation exact', () => {
    expect(parseReferenceTokens('read @"notes(1)" now')).toEqual([
      { kind: 'text', value: 'read ' },
      { kind: 'reference', reference: 'file', value: 'notes(1)', label: 'notes(1)', raw: '@"notes(1)"' },
      { kind: 'text', value: ' now' },
    ]);
  });

  it('requires a start or whitespace before a quoted mention', () => {
    expect(parseReferenceTokens('replace "@" with @src/index.ts')).toEqual([
      { kind: 'text', value: 'replace "@" with ' },
      { kind: 'reference', reference: 'file', value: 'src/index.ts', label: 'index.ts', raw: '@src/index.ts' },
    ]);
  });

  it('parses a called agent wherever the server calls it', () => {
    expect(parseReferenceTokens('Ask (@agent:reviewer), "@agent:reviewer", **@agent:reviewer** and @agent:reviewer\'s notes')).toEqual([
      { kind: 'text', value: 'Ask (' },
      { kind: 'reference', reference: 'agent', value: 'reviewer', label: '@agent:reviewer', raw: '@agent:reviewer' },
      { kind: 'text', value: '), "' },
      { kind: 'reference', reference: 'agent', value: 'reviewer', label: '@agent:reviewer', raw: '@agent:reviewer' },
      { kind: 'text', value: '", **' },
      { kind: 'reference', reference: 'agent', value: 'reviewer', label: '@agent:reviewer', raw: '@agent:reviewer' },
      { kind: 'text', value: '** and ' },
      { kind: 'reference', reference: 'agent', value: 'reviewer', label: '@agent:reviewer', raw: '@agent:reviewer' },
      { kind: 'text', value: "'s notes" },
    ]);
  });

  it('returns no tokens for empty text', () => {
    expect(parseReferenceTokens('')).toEqual([]);
  });

  it('detects reference tokens and resolves path basenames', () => {
    expect(hasReferenceTokens('run /summarize')).toBe(true);
    expect(referenceBasename('src/agent/index.ts')).toBe('index.ts');
    expect(referenceBasename('index.ts')).toBe('index.ts');
    expect(referenceBasename('src/agent/')).toBe('');
  });
});

describe('DcfHarnessChatReferenceTextComponent', () => {
  beforeEach(() => {
    dark = signal(false);
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatReferenceTextComponent],
      providers: [
        provideTranslateService(),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: dark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, value: boolean) =>
              host.nativeElement.classList.toggle(name, value),
          },
        },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders file and folder mentions as typed coloured links and keeps skills as pills', () => {
    const fixture = mount({ text: 'Read @README.md and @src/agent/ then run /summarize' });
    const rendered = links(fixture);

    expect(rendered).toHaveLength(2);
    expect(rendered.map((link) => link.textContent?.trim())).toEqual(['@README.md', '@src/agent/']);
    expect(rendered.map((link) => link.getAttribute('data-reference-kind'))).toEqual(['file', 'folder']);
    expect(rendered.map((link) => link.getAttribute('title'))).toEqual(['@README.md', '@src/agent/']);
    for (const link of rendered) {
      const classes = link.className.split(/\s+/).filter(Boolean);
      expect(link.className).toContain('text-[var(--dcf-harness-color-brand-primary-shade)]');
      expect(classes).not.toContain('border');
      expect(
        classes.some(
          (name) =>
            name === 'font-mono' ||
            (name.startsWith('bg-') && name !== 'bg-transparent') ||
            name.startsWith('px-') ||
            name.startsWith('py-') ||
            name === 'rounded-md'
        )
      ).toBe(false);
      expect(link.querySelector('ngx-decaf-harness-chat-icon')).toBeNull();
    }
    const skill = chips(fixture);
    expect(skill).toHaveLength(1);
    expect(skill[0].getAttribute('data-reference-kind')).toBe('skill');
    expect(skill[0].textContent).toContain('/summarize');
    expect(skill[0].className).toContain('font-mono');
  });

  it('draws no icon on a file mention and keeps the skill icon', () => {
    const fixture = mount({ text: 'Read @README.md and @src/agent/ then run /summarize' });
    const icons = fixture.debugElement.queryAll(By.directive(DcfHarnessChatIconComponent));

    expect(icons.map((icon) => (icon.componentInstance as DcfHarnessChatIconComponent).name())).toEqual([
      'sparkles',
    ]);
  });

  it('opens a file mention by click and keyboard, and does not open a folder mention', () => {
    const insert = TestBed.inject(DcfHarnessComposerInsertService);
    const open = vi.fn();
    const dispose = insert.registerFileOpener(open);
    try {
      const fixture = mount({ text: 'see @README.md and @src/agent/' });
      const [file, folder] = links(fixture);

      expect(file.tagName).toBe('BUTTON');
      expect(file.getAttribute('type')).toBe('button');
      expect(file.tabIndex).toBe(0);
      file.click();
      expect(open).toHaveBeenCalledWith('README.md');
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      file.dispatchEvent(enter);
      expect(enter.defaultPrevented).toBe(true);
      expect(open).toHaveBeenCalledTimes(2);
      const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
      file.dispatchEvent(space);
      expect(space.defaultPrevented).toBe(true);
      expect(open).toHaveBeenCalledTimes(3);
      folder.click();
      expect(open).toHaveBeenCalledTimes(3);
      expect(folder.tagName).toBe('SPAN');
    } finally {
      dispose();
    }
  });

  it('shows a quoted path as typed and opens its file', () => {
    const insert = TestBed.inject(DcfHarnessComposerInsertService);
    const open = vi.fn();
    const dispose = insert.registerFileOpener(open);
    try {
      const fixture = mount({ text: 'read @"my docs/a.md" now' });
      const [link] = links(fixture);

      expect(link.textContent?.trim()).toBe('@"my docs/a.md"');
      expect(link.getAttribute('data-reference-kind')).toBe('file');
      link.click();
      expect(open).toHaveBeenCalledWith('my docs/a.md');
    } finally {
      dispose();
    }
  });

  it('lets a long mention path wrap and shows hover and focus states', () => {
    const fixture = mount({ text: `see @src/${'deeply/nested/'.repeat(12)}file.ts now` });
    const [link] = links(fixture);

    expect(link.className).toContain('wrap-anywhere');
    expect(link.className).not.toMatch(/(^|\s)(truncate|whitespace-nowrap)(\s|$)/);
    expect(link.className).toContain('hover:underline');
    expect(link.className).toMatch(/focus-visible:(underline|outline)/);
    expect(chatReferenceTextTheme.root).toContain('wrap-anywhere');
  });

  it('renders every theme slot through the DOM', () => {
    const fixture = mount({ text: 'Read @README.md and @src/agent/ then run /summarize' });
    const host = element(fixture);
    for (const slot of ['root', 'run', 'link', 'linkAction', 'chip', 'skill', 'label'] as const)
      expectSlotRendered(host, chatReferenceTextTheme[slot], slot);
  });

  it('C67 marks a known agent in the message and leaves an unknown one as text', async () => {
    const source: HarnessChatAgentsSource = {
      agents: signal([{ callName: 'reviewer', name: 'Code Reviewer', description: 'Reviews changes' }]).asReadonly(),
      loaded: signal(true).asReadonly(),
      load: vi.fn(async () => [{ callName: 'reviewer', name: 'Code Reviewer', description: 'Reviews changes' }]),
      bind: vi.fn(() => () => undefined),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatReferenceTextComponent],
      providers: [
        provideTranslateService(),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: dark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, value: boolean) =>
              host.nativeElement.classList.toggle(name, value),
          },
        },
        { provide: HARNESS_CHAT_AGENTS, useValue: source },
      ],
    });
    const fixture = mount({ text: 'Ask @agent:reviewer and @agent:gone.' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-reference-kind="agent"]')).not.toBeNull();
    });
    const host = element(fixture);
    const known = host.querySelector<HTMLElement>('[data-reference-kind="agent"]')!;
    expect(known.textContent?.trim()).toBe('Code Reviewer');
    expect(known.getAttribute('title')).toBe('@agent:reviewer');
    expect(known.getAttribute('data-agent-call-name')).toBe('reviewer');
    expect(host.querySelector('[data-agent-call-name="gone"]')).toBeNull();
    expect(host.textContent).toContain('@agent:gone');
    expect(host.textContent).toContain('Code Reviewer');
  });

  it('C67 marks a known agent wherever the server calls it', async () => {
    const source: HarnessChatAgentsSource = {
      agents: signal([{ callName: 'reviewer', name: 'Code Reviewer' }]).asReadonly(),
      loaded: signal(true).asReadonly(),
      load: vi.fn(async () => [{ callName: 'reviewer', name: 'Code Reviewer' }]),
      bind: vi.fn(() => () => undefined),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatReferenceTextComponent],
      providers: [
        provideTranslateService(),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: dark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, value: boolean) =>
              host.nativeElement.classList.toggle(name, value),
          },
        },
        { provide: HARNESS_CHAT_AGENTS, useValue: source },
      ],
    });
    const fixture = mount({
      text: 'See (@agent:reviewer), "@agent:reviewer", **@agent:reviewer** and @agent:reviewer\'s notes',
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element(fixture).querySelectorAll('[data-reference-kind="agent"]').length).toBe(4);
    });
    const host = element(fixture);
    const links = Array.from(host.querySelectorAll<HTMLElement>('[data-reference-kind="agent"]'));
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      'Code Reviewer',
      'Code Reviewer',
      'Code Reviewer',
      'Code Reviewer',
    ]);
    expect(links.every((link) => link.getAttribute('title') === '@agent:reviewer')).toBe(true);
    expect(host.textContent).toContain("See (Code Reviewer), \"Code Reviewer\", **Code Reviewer** and Code Reviewer's notes");
  });

  it('[C18] makes a known skill with a path a button that asks the opener for the preview', async () => {
    const catalog: SkillCatalogEntry[] = [
      {
        name: 'review-pr',
        description: 'Review a pull request',
        source: 'project',
        path: '/skills/review-pr/SKILL.md',
        invocation: { modelInvocable: true, userInvocable: true },
      },
      {
        name: 'no-path',
        description: 'Bundled without a path',
        source: 'bundled',
        invocation: { modelInvocable: true, userInvocable: true },
      },
    ];
    const transport: SkillTransport = {
      catalog: vi.fn(async () => catalog),
      source: vi.fn(async () => ({ name: 'review-pr', content: '', truncated: false })),
    };
    const opener = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatReferenceTextComponent],
      providers: [
        provideTranslateService(),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: dark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, value: boolean) =>
              host.nativeElement.classList.toggle(name, value),
          },
        },
        { provide: AGENT_SKILL_TRANSPORT, useValue: transport },
        { provide: AGENT_SKILL_PREVIEW_OPENER, useValue: opener },
      ],
    });
    const fixture = mount({
      text: 'run /review-pr and /no-path and /nope and /Review-pr and /review-pr.',
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element(fixture).querySelector('ngx-decaf-button[data-slot="chip"]')).not.toBeNull();
    });
    const host = element(fixture);
    const rendered = chips(fixture);
    const buttons = rendered.filter((chip) => chip.tagName === 'NGX-DECAF-BUTTON');

    expect(rendered).toHaveLength(5);
    expect(buttons).toHaveLength(1);
    expect(buttons[0].getAttribute('data-interactive')).toBe('true');
    expect(buttons[0].hasAttribute('title')).toBe(false);
    expect(buttons[0].classList.contains('dcf-tooltip-parent')).toBe(true);
    const control = buttons[0].querySelector('button') as HTMLButtonElement;
    expect(control).not.toBeNull();
    expect(control.getAttribute('aria-label')).toBe('/review-pr');
    buttons[0].dispatchEvent(new MouseEvent('mouseenter'));
    fixture.detectChanges();
    expect(buttons[0].querySelector('.dcf-tooltip')?.textContent).toBe('/review-pr');
    buttons[0].dispatchEvent(new MouseEvent('mouseleave'));
    fixture.detectChanges();
    expect(buttons[0].textContent).toContain('/review-pr');
    expect(transport.catalog).toHaveBeenCalled();
    expectSlotRendered(host, chatReferenceTextTheme.chipAction, 'chipAction');

    control.click();
    expect(opener).toHaveBeenCalledTimes(1);
    expect(opener).toHaveBeenCalledWith('review-pr');
    fixture.destroy();
  });

  it('[C18] keeps unknown names, skills without a path and apps without the tokens as plain labels', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatReferenceTextComponent],
      providers: [
        provideTranslateService(),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: dark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, value: boolean) =>
              host.nativeElement.classList.toggle(name, value),
          },
        },
        {
          provide: AGENT_SKILL_TRANSPORT,
          useValue: {
            catalog: vi.fn(async () => [
              {
                name: 'no-path',
                description: '',
                source: 'bundled',
                invocation: { modelInvocable: true, userInvocable: true },
              },
            ]),
            source: vi.fn(),
          } satisfies SkillTransport,
        },
        { provide: AGENT_SKILL_PREVIEW_OPENER, useValue: vi.fn() },
      ],
    });
    const fixture = mount({ text: 'run /no-path and /nope' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-slot="chip"]')).not.toBeNull();
    });
    expect(element(fixture).querySelector('button')).toBeNull();
    expect(element(fixture).querySelector('ngx-decaf-button')).toBeNull();
    expect(chips(fixture).every((chip) => chip.tagName === 'SPAN')).toBe(true);
    fixture.destroy();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatReferenceTextComponent],
      providers: [
        provideTranslateService(),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: dark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, value: boolean) =>
              host.nativeElement.classList.toggle(name, value),
          },
        },
      ],
    });
    const withoutTokens = mount({ text: 'run /review-pr' });
    expect(element(withoutTokens).querySelector('button')).toBeNull();
    expect(element(withoutTokens).querySelector('ngx-decaf-button')).toBeNull();
    expect(chips(withoutTokens)[0].tagName).toBe('SPAN');
    expect(chips(withoutTokens)[0].textContent).toContain('/review-pr');
    withoutTokens.destroy();
  });

  it('renders plain text as a single run with no chip', () => {
    const fixture = mount({ text: 'No references are mentioned here.' });

    expect(chips(fixture)).toHaveLength(0);
    const run = element(fixture).querySelector('[data-slot="run"]') as HTMLElement;
    expect(run.textContent).toBe('No references are mentioned here.');
  });

  it('renders nothing but the root element for empty text', () => {
    const fixture = mount({ text: '' });

    expect(chips(fixture)).toHaveLength(0);
    expect(element(fixture).querySelector('[data-slot="run"]')).toBeNull();
  });

  it('joins the theme root classes with the caller className in elementClass', () => {
    const fixture = mount({ className: 'caller-class' });
    const component = fixture.componentInstance;

    expect(component.elementClass()).toContain(chatReferenceTextTheme.root);
    expect(component.elementClass()).toContain('caller-class');
    expect(element(fixture).querySelector('.dcf-chat-reference-text')?.className).toContain('caller-class');
  });

  it('narrows a parsed token through asReference', () => {
    const fixture = mount({ text: 'Read @README.md' });
    const chip = fixture.componentInstance.tokens()[1] as ReferenceChipToken;

    expect(fixture.componentInstance.asReference(chip).raw).toBe('@README.md');
    expect(chip.reference).toBe('file');
  });

  it('exposes the IDecafComponent members as signals', () => {
    const component = mount().componentInstance as unknown as Record<string, unknown>;
    for (const name of ['text', 'className', 'uid', 'locale', 'refreshing', 'enableDarkMode'])
      expect(isSignal(component[name])).toBe(true);
  });

  it('receives the dark palette class and ignores it when enableDarkMode is false', () => {
    dark.set(true);
    expect((mount().nativeElement as HTMLElement).classList).toContain('dcf-palette-dark');
    expect((mount({ enableDarkMode: false }).nativeElement as HTMLElement).classList).not.toContain('dcf-palette-dark');
  });
});
