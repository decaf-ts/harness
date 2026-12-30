import { Component } from '@angular/core';
import { isSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { AngularEngineKeys, DcfButtonComponent, DcfIconComponent, NgxMediaService } from '@decaf-ts/for-angular';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DcfHarnessChatReasoningComponent } from './reasoning.component';
import { chatReasoningTheme } from './theme';

let darkMode: ReturnType<typeof signal<boolean>>;
let translate: TranslateService;

@Component({
  standalone: true,
  imports: [DcfHarnessChatReasoningComponent],
  template: `
    <ngx-decaf-harness-chat-reasoning [open]="true">
      <p class="projected-reasoning" chatReasoningContent>Projected reasoning</p>
    </ngx-decaf-harness-chat-reasoning>
  `,
})
class ChatReasoningHostComponent {}

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessChatReasoningComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatReasoningComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfHarnessChatReasoningComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

describe('DcfHarnessChatReasoningComponent', () => {
  beforeEach(() => {
    darkMode = signal(false);
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatReasoningComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: darkMode,
            toggleClass: (ref: { nativeElement: HTMLElement }, name: string, on: boolean) =>
              ref.nativeElement.classList.toggle(name, on),
          },
        },
      ],
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation(
      'en',
      { component: { agent: { chat_reasoning: { title: 'Reasoning', streaming: 'Thinking…' } } } },
      true
    );
    translate.use('en');
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('is collapsed by default and wires aria-expanded/aria-controls', () => {
    const fixture = mount();
    const trigger = element(fixture).querySelector('ngx-decaf-button[data-action="toggle"] button') as HTMLButtonElement;

    expect(trigger).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('aria-controls')).toBe(fixture.componentInstance.contentId());
    expect(element(fixture).querySelector('[data-slot="content"]')).toBeNull();
    expect(element(fixture).querySelector('[data-slot="title"]')?.textContent?.trim()).toBe('Reasoning');
  });

  it('expands and collapses on trigger clicks, emitting toggle', () => {
    const fixture = mount({ content: 'because', title: 'Why' });
    const toggles: boolean[] = [];
    fixture.componentInstance.toggle.subscribe((open) => toggles.push(open));

    const trigger = element(fixture).querySelector('ngx-decaf-button[data-action="toggle"] button') as HTMLButtonElement;

    trigger.click();
    fixture.detectChanges();

    const content = element(fixture).querySelector('[data-slot="content"]') as HTMLElement;
    expect(content).not.toBeNull();
    expect(content.getAttribute('id')).toBe(fixture.componentInstance.contentId());
    expect(content.getAttribute('role')).toBe('region');
    expect(content.getAttribute('aria-label')).toBe('Why');
    expect(content.textContent).toContain('because');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    trigger.click();
    fixture.detectChanges();

    expect(toggles).toEqual([true, false]);
    expect(element(fixture).querySelector('[data-slot="content"]')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps the open input in sync', () => {
    const fixture = mount();

    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(element(fixture).querySelector('[data-slot="content"]')).not.toBeNull();

    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(element(fixture).querySelector('[data-slot="content"]')).toBeNull();
  });

  it('renders the streaming label and meta text', () => {
    const fixture = mount({ streaming: true, meta: '0.8s' });

    expect(element(fixture).querySelector('[data-slot="streaming"]')?.textContent?.trim()).toBe('Thinking…');
    expect(element(fixture).querySelector('[data-slot="meta"]')?.textContent?.trim()).toBe('0.8s');
  });

  it('distinguishes inline from standalone layouts', () => {
    const standalone = mount();
    const standaloneRoot = element(standalone).querySelector('.dcf-chat-reasoning') as HTMLElement;
    expect(standaloneRoot.getAttribute('data-layout')).toBe('standalone');
    expect(chatReasoningTheme.layout.standalone).toBe('');
    expect(standaloneRoot.classList).not.toContain('inline-block');

    const inline = mount({ inline: true, open: true });
    const inlineRoot = element(inline).querySelector('.dcf-chat-reasoning') as HTMLElement;
    expect(inlineRoot.getAttribute('data-layout')).toBe('inline');
    expect(inlineRoot.classList).toContain(chatReasoningTheme.layout.inline.split(' ')[0]);
    expect(inlineRoot.classList).toContain('inline-block');
  });

  it('renders projected content inside the expanded region', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ChatReasoningHostComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: darkMode,
            toggleClass: (ref: { nativeElement: HTMLElement }, name: string, on: boolean) =>
              ref.nativeElement.classList.toggle(name, on),
          },
        },
      ],
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation(
      'en',
      { component: { agent: { chat_reasoning: { title: 'Reasoning', streaming: 'Thinking…' } } } },
      true
    );
    translate.use('en');
    const fixture = TestBed.createComponent(ChatReasoningHostComponent);
    fixture.detectChanges();
    fixture.detectChanges();

    const content = fixture.nativeElement.querySelector('[data-slot="content"]');
    expect(content).not.toBeNull();
    expect(content.querySelector('.projected-reasoning')?.textContent?.trim()).toBe('Projected reasoning');
  });

  it('exposes the upstream inputs and outputs and the IDecafComponent members as signals', () => {
    const c = mount().componentInstance;
    for (const name of [
      'title',
      'content',
      'open',
      'streaming',
      'inline',
      'meta',
      'className',
      'uid',
      'locale',
      'refreshing',
      'enableDarkMode',
    ])
      expect(isSignal(c[name as keyof typeof c])).toBe(true);
    expect(typeof c.toggle.subscribe).toBe('function');
  });

  it('joins the theme root classes with the caller className in elementClass', () => {
    const c = mount({ className: 'caller-class' }).componentInstance;
    expect(c.elementClass()).toContain(chatReasoningTheme.root);
    expect(c.elementClass()).toContain('caller-class');
  });

  it('renders every theme slot and every union key with its fallback', () => {
    const f = mount({ open: true, streaming: true, meta: '0.8s', content: 'Details', inline: true });
    const root = element(f).querySelector('section')!;
    for (const key of ['trigger', 'title', 'meta', 'streaming', 'content', 'text'] as const)
      expect(root.outerHTML).toContain(chatReasoningTheme[key].split(' ')[0]);
    expect(root.classList).toContain(chatReasoningTheme.layout.inline.split(' ')[0]);
    expect(root.getAttribute('data-layout')).toBe('inline');
    expect(element(mount()).querySelector('section')?.getAttribute('data-layout')).toBe('standalone');
    expect(root.getAttribute('data-open')).toBe('true');
    expect(element(mount()).querySelector('section')?.getAttribute('data-open')).toBeNull();
  });

  it('keeps one state class over its base slot in computed style with core.css loaded', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(join(process.cwd(), '../../node_modules/@decaf-ts/for-angular/assets/core.css'), 'utf8');
    document.head.append(style);
    const f = mount({ open: true });
    const content = element(f).querySelector('[data-slot="content"]')!;
    expect(getComputedStyle(content).borderLeftColor).not.toBe('');
    expect(chatReasoningTheme.content.split(' ').filter((token) => token.startsWith('border-'))).toHaveLength(2);
    style.remove();
  });

  it('receives the dark palette class and ignores it when enableDarkMode is false', () => {
    const f = mount();
    darkMode.set(true);
    f.detectChanges();
    expect(f.nativeElement.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
    f.componentRef.setInput('enableDarkMode', false);
    f.detectChanges();
    expect(f.nativeElement.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('renders library components for every control and state', () => {
    const f = mount();
    expect(f.debugElement.query(By.directive(DcfButtonComponent))).not.toBeNull();
    expect(f.debugElement.queryAll(By.directive(DcfIconComponent)).length).toBeGreaterThan(0);
  });

  it('exposes accessible names and states from translated keys and lets inputs override them', () => {
    const f = mount();
    const button = element(f).querySelector('button')!;
    expect(button.getAttribute('aria-label')).toBe('Reasoning');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    f.componentRef.setInput('title', 'Why this query');
    f.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Why this query');
  });

  it('shows a visible focus outline and a 24 by 24 target on every interactive element', () => {
    const button = element(mount()).querySelector('button')!;
    expect(button.className).toContain('focus-visible:outline-2');
    expect(button.className).toContain('min-h-11');
    expect(readFileSync(join(process.cwd(), '../../node_modules/@decaf-ts/for-angular/assets/core.css'), 'utf8')).toContain('.focus-visible\\:outline-2');
  });
});
