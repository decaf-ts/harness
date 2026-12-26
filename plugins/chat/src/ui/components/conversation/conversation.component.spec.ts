import { Component, Input } from '@angular/core';
import { ElementRef, isSignal, signal } from '@angular/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';
import { Subject, of } from 'rxjs';
import { AngularEngineKeys, DcfButtonComponent, DcfIconComponent, NgxMediaService } from '@decaf-ts/for-angular';

import type { AgentChatMessageView, AgentChatTranscriptDownload } from '../../../shared/types';
import { DcfHarnessChatConversationComponent } from './conversation.component';
import { chatConversationTheme } from './theme';
import { hasUtility } from '../../../../../../src/ui/harness/testing/app-css';

const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');

/** Replaces one static of `URL` without depending on its current descriptor being writable. */
function stubUrl(name: 'createObjectURL' | 'revokeObjectURL', value: unknown): void {
  Object.defineProperty(URL, name, { configurable: true, writable: true, value });
}

interface ResizeObserverRecord {
  callback: ResizeObserverCallback;
  targets: Element[];
  disconnected: boolean;
}

const resizeObservers: ResizeObserverRecord[] = [];
const originalResizeObserver = (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;

class ResizeObserverStub {
  private readonly record: ResizeObserverRecord;

  constructor(callback: ResizeObserverCallback) {
    this.record = { callback, targets: [], disconnected: false };
    resizeObservers.push(this.record);
  }

  observe(target: Element): void {
    this.record.targets.push(target);
  }

  unobserve(): void {}

  disconnect(): void {
    this.record.disconnected = true;
  }
}

function triggerResize(): void {
  for (const observer of resizeObservers) {
    if (observer.disconnected) continue;
    observer.callback([], observer as unknown as ResizeObserver);
  }
}

interface ScrollMetrics {
  height: number;
  top: number;
  client?: number;
}

function defineScroll(element: HTMLElement, metrics: ScrollMetrics, clientHeight = 200): void {
  Object.defineProperty(element, 'scrollHeight', {
    get: () => metrics.height,
    configurable: true,
  });
  Object.defineProperty(element, 'clientHeight', {
    get: () => metrics.client ?? clientHeight,
    configurable: true,
  });
  Object.defineProperty(element, 'scrollTop', {
    get: () => metrics.top,
    set: (value: number) => {
      metrics.top = value;
    },
    configurable: true,
  });
}

/** Sizes of a scroll box; `top` is where it is scrolled to. */
interface ScrollLayout {
  content: number;
  client: number;
  top: number;
}

/** Scrolls like a browser: the range counts the box that holds it, and reading a size limits `top` to the range. */
function layoutScroll(transcript: HTMLElement, layout: ScrollLayout): void {
  const hold = transcript.querySelector('[data-slot="hold"]') as HTMLElement | null;
  const height = (): number => {
    const held = /100% \+ ([\d.]+)px/.exec(hold?.style.height ?? '');
    return Math.max(layout.client, layout.content, held ? layout.client + Number(held[1]) : 0);
  };
  const limit = (top: number): number => (layout.top = Math.min(Math.max(0, top), height() - layout.client));
  const size = (read: () => number) => ({
    get: () => {
      limit(layout.top);
      return read();
    },
    configurable: true,
  });
  Object.defineProperty(transcript, 'scrollHeight', size(height));
  Object.defineProperty(transcript, 'clientHeight', size(() => layout.client));
  Object.defineProperty(transcript, 'scrollTop', { ...size(() => layout.top), set: limit });
}

/** Mounts a conversation of two messages at the end of a scroll box of 1000 px seen through 200 px. */
function mountAtEnd(): {
  fixture: ComponentFixture<DcfHarnessChatConversationComponent>;
  transcript: HTMLElement;
  layout: ScrollLayout;
} {
  const fixture = mount();
  const transcript = transcriptOf(fixture);
  const layout: ScrollLayout = { content: 1000, client: 200, top: 0 };
  layoutScroll(transcript, layout);
  fixture.componentRef.setInput('sessionId', 'session-a');
  fixture.componentRef.setInput('messages', [message('u-1'), message('a-1', 'assistant', 'Reply')]);
  fixture.detectChanges();
  fixture.detectChanges();
  expect(layout.top).toBe(800);
  return { fixture, transcript, layout };
}

@Component({
  standalone: true,
  imports: [DcfHarnessChatConversationComponent],
  template: `
    <ngx-decaf-harness-chat-conversation [messages]="messages" [emptyMessage]="emptyMessage">
      <p class="custom-empty" chatConversationEmpty>Custom empty slot</p>
    </ngx-decaf-harness-chat-conversation>
  `,
})
class ChatConversationHostComponent {
  @Input() messages: AgentChatMessageView[] = [];
  emptyMessage: string | null = null;
}

function message(id: string, role: AgentChatMessageView['role'] = 'user', content = 'Hello'): AgentChatMessageView {
  return {
    id,
    role,
    content,
    attachments: [],
    knowledgeSourceIds: [],
    createdAt: '2026-10-25T10:00:00.000Z',
  };
}

function mount(): ComponentFixture<DcfHarnessChatConversationComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatConversationComponent);
  fixture.detectChanges();
  return fixture;
}

function providers(): unknown[] {
  const strings: Record<string, string> = {
    'component.agent.conversation.aria': 'Conversation',
    'component.agent.conversation.empty': 'Start the conversation by sending a message.',
    'component.agent.conversation.scroll_to_bottom': 'Scroll to the newest message',
    'component.agent.conversation.jump_to_latest': 'Jump to latest',
    'component.agent.conversation.new_messages_jump_to_latest': 'New messages, jump to latest',
    'component.agent.conversation.answering_jump_to_latest': 'The assistant is answering, jump to latest',
    'component.agent.conversation.download': 'Download transcript',
  };
  return [
    {
      provide: TranslateService,
      useValue: {
        currentLang: 'en',
        onLangChange: new Subject(),
        onTranslationChange: new Subject(),
        onDefaultLangChange: new Subject(),
        onFallbackLangChange: new Subject(),
        get: (key: string) => of(strings[key] ?? key),
        instant: (key: string) => strings[key] ?? key,
      },
    },
    {
      provide: NgxMediaService,
      useValue: {
        isDarkModeSignal: signal(false),
        toggleClass: (element: ElementRef<HTMLElement>, className: string, enabled: boolean) =>
          element.nativeElement.classList.toggle(className, enabled),
      },
    },
  ];
}

function element(fixture: ComponentFixture<DcfHarnessChatConversationComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function transcriptOf(fixture: ComponentFixture<DcfHarnessChatConversationComponent>): HTMLElement {
  return element(fixture).querySelector('[data-slot="transcript"]') as HTMLElement;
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

describe('DcfHarnessChatConversationComponent', () => {
  beforeEach(() => {
    resizeObservers.length = 0;
    (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver =
      ResizeObserverStub as unknown as typeof ResizeObserver;
    TestBed.configureTestingModule({ imports: [DcfHarnessChatConversationComponent], providers: providers() });
  });

  afterEach(() => {
    if (originalCreateObjectURL) Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (originalRevokeObjectURL) Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
    if (originalResizeObserver) {
      (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver = originalResizeObserver;
    } else {
      delete (globalThis as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    }
    TestBed.resetTestingModule();
  });

  it('renders an aria-live log and reflects the running state in aria-busy', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);

    expect(transcript.getAttribute('role')).toBe('log');
    expect(transcript.getAttribute('aria-live')).toBe('polite');
    expect(transcript.getAttribute('aria-relevant')).toBe('additions');
    expect(transcript.getAttribute('aria-busy')).not.toBe('true');

    fixture.componentRef.setInput('running', true);
    fixture.detectChanges(false);
    expect(transcript.getAttribute('aria-busy')).toBe('true');
  });

  it('renders the default empty message when there are no messages', () => {
    const fixture = mount();

    expect(element(fixture).querySelector('[data-slot="empty"]')).not.toBeNull();
    expect(element(fixture).querySelector('[data-slot="empty-message"]')?.textContent?.trim()).toBe(
      'Start the conversation by sending a message.'
    );
  });

  it('honours the emptyMessage override', () => {
    const fixture = mount();
    fixture.componentRef.setInput('emptyMessage', 'Nothing here yet');
    fixture.detectChanges();

    expect(element(fixture).querySelector('[data-slot="empty-message"]')?.textContent?.trim()).toBe(
      'Nothing here yet'
    );
  });

  it('suppresses the default empty text with showEmptyMessage=false', () => {
    const fixture = mount();
    fixture.componentRef.setInput('showEmptyMessage', false);
    fixture.detectChanges();

    expect(element(fixture).querySelector('[data-slot="empty"]')).not.toBeNull();
    expect(element(fixture).querySelector('[data-slot="empty-message"]')).toBeNull();
  });

  it('projects a custom empty slot and hides the empty state once messages exist', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [ChatConversationHostComponent], providers: providers() });
    const fixture = TestBed.createComponent(ChatConversationHostComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.custom-empty')?.textContent?.trim()).toBe('Custom empty slot');

    fixture.componentRef.setInput('messages', [message('m-1')]);
    fixture.detectChanges(false);

    expect(fixture.nativeElement.querySelector('[data-slot="empty"]')).toBeNull();
  });

  it('autoscrolls the transcript when messages arrive', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    let scrollTop = 0;
    Object.defineProperty(transcript, 'scrollHeight', {
      value: 640,
      configurable: true,
    });
    Object.defineProperty(transcript, 'clientHeight', {
      value: 200,
      configurable: true,
    });
    Object.defineProperty(transcript, 'scrollTop', {
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value;
      },
      configurable: true,
    });

    fixture.componentRef.setInput('messages', [message('m-1')]);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(scrollTop).toBe(640);
  });

  it('shows the scroll-to-bottom button when scrolled up and scrolls down on click', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 1000, top: 1000 };
    defineScroll(transcript, metrics);
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    metrics.top = 100;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();

    const button = element(fixture).querySelector('[data-slot="scroll"]') as HTMLButtonElement;
    expect(button).not.toBeNull();
    expect(button.getAttribute('aria-label')).toBe('Scroll to the newest message');

    // Reduced motion lands at once.
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    button.click();
    fixture.detectChanges();

    expect(metrics.top).toBe(1000);
    expect(element(fixture).querySelector('[data-slot="scroll"]')).toBeNull();
  });

  it('glides to the end from one screen away, and the wheel stops it', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback));
    vi.stubGlobal('cancelAnimationFrame', () => frames.splice(0));
    const { fixture, transcript, layout } = mountAtEnd();
    const conversation = fixture.componentInstance;
    layout.content = 5000;
    layout.top = 0;

    conversation.glideToBottom();
    expect(layout.top).toBe(4600);
    frames.shift()!(0);
    layout.content = 5200;
    frames.shift()!(150);
    expect(layout.top).toBeGreaterThan(4900);
    frames.shift()!(300);
    expect(layout.top).toBe(5000);
    expect(conversation.scrolledUp()).toBe(false);

    layout.top = 0;
    conversation.glideToBottom();
    transcript.dispatchEvent(new Event('wheel'));
    expect(frames).toHaveLength(0);
    expect(conversation.scrolledUp()).toBe(true);
    vi.unstubAllGlobals();
  });

  it('emits a markdown transcript with the configured filename and title', () => {
    const fixture = mount();
    fixture.componentRef.setInput('messages', [
      message('m-1', 'user', 'Hello'),
      message('m-2', 'assistant', 'Hi there'),
    ]);
    fixture.componentRef.setInput('downloadFilename', 'session.md');
    fixture.componentRef.setInput('downloadTitle', 'Session');
    fixture.detectChanges();

    const downloads: AgentChatTranscriptDownload[] = [];
    fixture.componentInstance.download.subscribe((event) => downloads.push(event));

    fixture.componentInstance.handleDownloadTranscript();

    expect(downloads).toHaveLength(1);
    expect(downloads[0].filename).toBe('session.md');
    expect(downloads[0].markdown).toContain('# Session');
    expect(downloads[0].markdown).toContain('## User');
    expect(downloads[0].markdown).toContain('Hello');
    expect(downloads[0].markdown).toContain('## Assistant');
    expect(downloads[0].markdown).toContain('Hi there');
  });

  it('prefers downloadText over the generated transcript', () => {
    const fixture = mount();
    fixture.componentRef.setInput('messages', [message('m-1')]);
    fixture.componentRef.setInput('downloadText', 'custom transcript');
    fixture.detectChanges();

    const downloads: AgentChatTranscriptDownload[] = [];
    fixture.componentInstance.download.subscribe((event) => downloads.push(event));

    fixture.componentInstance.handleDownloadTranscript();

    expect(downloads[0].markdown).toBe('custom transcript');
  });

  it('creates and revokes an object URL when the browser supports it', () => {
    const createObjectURL = vi.fn(() => 'blob:mock');
    const revokeObjectURL = vi.fn();
    stubUrl('createObjectURL', createObjectURL);
    stubUrl('revokeObjectURL', revokeObjectURL);
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    const fixture = mount();
    fixture.componentRef.setInput('messages', [message('m-1')]);
    fixture.componentRef.setInput('downloadFilename', 'session.md');
    fixture.detectChanges();

    fixture.componentInstance.handleDownloadTranscript();

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect((createObjectURL.mock.calls[0] as unknown as [Blob])[0]).toBeInstanceOf(Blob);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock');
    expect(anchorClick).toHaveBeenCalledTimes(1);

    anchorClick.mockRestore();
  });

  it('hides the download toolbar when downloadEnabled is false', () => {
    const fixture = mount();
    fixture.componentRef.setInput('downloadEnabled', false);
    fixture.detectChanges();

    expect(element(fixture).querySelector('[data-slot="toolbar"]')).toBeNull();
    expect(element(fixture).querySelector('[data-slot="download"]')).toBeNull();
  });

  it('exposes the upstream inputs and outputs and the IDecafComponent members as signals', () => {
    const component = mount().componentInstance;
    for (const name of [
      'messages',
      'running',
      'autoscroll',
      'downloadFilename',
      'downloadTitle',
      'downloadText',
      'downloadEnabled',
      'emptyMessage',
      'showEmptyMessage',
      'scrollThreshold',
      'className',
      'uid',
      'locale',
      'refreshing',
      'enableDarkMode',
    ])
      expect(isSignal(component[name as keyof typeof component])).toBe(true);
    expect(typeof component.download.subscribe).toBe('function');
  });

  it('joins the theme root classes with the caller className in elementClass', () => {
    const fixture = mount();
    fixture.componentRef.setInput('className', 'caller-class');
    fixture.detectChanges();
    expect(fixture.componentInstance.elementClass()).toContain(chatConversationTheme.root);
    expect(fixture.componentInstance.elementClass()).toContain('caller-class');
    expect(element(fixture).querySelector('section')?.className).toContain('caller-class');
  });

  it('renders every theme slot by name through the DOM', () => {
    const fixture = mount();
    const host = element(fixture);
    for (const slot of ['root', 'transcript', 'content', 'empty', 'emptyMessage', 'toolbar', 'download'] as const) {
      expectSlotRendered(host, chatConversationTheme[slot], slot);
    }
    fixture.componentInstance.scrolledUp.set(true);
    fixture.componentInstance.unread.set(true);
    fixture.detectChanges();
    for (const slot of ['scroll', 'scrollHost', 'scrollIcon', 'scrollArrow', 'scrollDots', 'unreadDot'] as const) {
      expectSlotRendered(host, chatConversationTheme[slot], slot);
    }
  });

  it('keeps one state class over its base slot in computed style with core.css loaded', () => {
    const core = readFileSync(join(process.cwd(), '../../node_modules/@decaf-ts/for-angular/assets/core.css'), 'utf8');
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    expect(transcript.className).toContain('focus-visible:outline-2');
    expect(core).toContain('.focus-visible\\:outline-2');
    expect(chatConversationTheme.root).toContain('bg-[var(--dcf-harness-bg)]');
    expect(hasUtility('bg-[var(--dcf-harness-bg)]')).toBe(true);
    expect(chatConversationTheme.transcript).toContain('motion-reduce:scroll-auto');
  });

  it('receives the dark palette class and ignores it when enableDarkMode is false', async () => {
    const fixture = mount();
    const media = TestBed.inject(NgxMediaService) as unknown as {
      isDarkModeSignal: ReturnType<typeof signal<boolean>>;
    };
    media.isDarkModeSignal.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('renders library components for every control and state', () => {
    const fixture = mount();
    fixture.componentInstance.scrolledUp.set(true);
    fixture.detectChanges();
    expect(fixture.debugElement.queryAll(By.directive(DcfButtonComponent))).toHaveLength(2);
    expect(fixture.debugElement.queryAll(By.directive(DcfIconComponent))).toHaveLength(3);
  });

  it('exposes accessible names and states from translated keys and lets inputs override them', () => {
    const fixture = mount();
    expect(element(fixture).querySelector('section')?.getAttribute('aria-label')).toBe('Conversation');
    expect(element(fixture).querySelector('[data-slot="empty-message"]')?.textContent?.trim()).toBe(
      'Start the conversation by sending a message.'
    );
    fixture.componentRef.setInput('emptyMessage', 'Caller message');
    fixture.detectChanges();
    expect(element(fixture).querySelector('[data-slot="empty-message"]')?.textContent?.trim()).toBe(
      'Caller message'
    );
    fixture.componentInstance.scrolledUp.set(true);
    fixture.detectChanges();
    expect(
      (element(fixture).querySelector('[data-slot="scroll"]') as HTMLButtonElement).getAttribute('aria-label')
    ).toBe('Scroll to the newest message');
  });

  it('shows a visible focus outline and a 24 by 24 target on every interactive element', () => {
    const fixture = mount();
    fixture.componentInstance.scrolledUp.set(true);
    fixture.detectChanges();
    const controls = Array.from(element(fixture).querySelectorAll<HTMLButtonElement>('button'));
    expect(controls).toHaveLength(2);
    for (const control of controls) {
      expect(control.className).toContain('focus-visible:outline-2');
      expect(control.getAttribute('aria-label') || control.textContent?.trim()).toBeTruthy();
      expect(control.className).toContain('min-h-11');
      expect(control.className).toContain('min-w-11');
    }
  });

  it('stays at the end when the content grows after render while following', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics);

    fixture.componentRef.setInput('messages', [message('m-1'), message('m-2', 'assistant', 'Reply')]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(metrics.top).toBe(500);
    expect(transcript.getAttribute('data-slot')).toBe('transcript');
    expect(resizeObservers.length).toBeGreaterThan(0);
    expect(resizeObservers[0].targets.map((target) => target.getAttribute('data-slot'))).toEqual([
      'content',
      'transcript',
    ]);

    metrics.height = 800;
    triggerResize();
    expect(metrics.top).toBe(800);
    expect(fixture.componentInstance.unread()).toBe(false);
  });

  it('keeps following when content grows by more than the threshold between frames', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics);
    fixture.componentRef.setInput('messages', [message('m-1')]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(metrics.top).toBe(500);

    metrics.height = 800;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(fixture.componentInstance.scrolledUp()).toBe(false);

    triggerResize();
    expect(metrics.top).toBe(800);
    expect(fixture.componentInstance.unread()).toBe(false);
  });

  it('re-pins to the end when the transcript box gets shorter while following', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0, client: 200 };
    defineScroll(transcript, metrics);
    fixture.componentRef.setInput('messages', [message('m-1')]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(metrics.top).toBe(500);

    metrics.client = 120;
    triggerResize();
    expect(metrics.top).toBe(500);
  });

  it('leaves a scrolled-up transcript in place on late layout growth without marking unread', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics);
    fixture.componentRef.setInput('messages', [message('m-1')]);
    fixture.detectChanges();
    fixture.detectChanges();

    metrics.top = 50;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    metrics.height = 800;
    triggerResize();
    fixture.detectChanges();

    expect(metrics.top).toBe(50);
    expect(fixture.componentInstance.scrolledUp()).toBe(true);
    expect(fixture.componentInstance.unread()).toBe(false);
    expect(element(fixture).querySelector('[data-slot="unread"]')).toBeNull();
  });

  it('does not mark unread when only streaming or pending flags or non-text parts change', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics);
    const streaming: AgentChatMessageView = {
      ...message('a-1', 'assistant', 'Hello'),
      streaming: true,
      pending: true,
    };
    fixture.componentRef.setInput('messages', [message('u-1'), streaming]);
    fixture.detectChanges();
    fixture.detectChanges();

    metrics.top = 50;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();

    fixture.componentRef.setInput('messages', [
      message('u-1'),
      {
        ...streaming,
        streaming: false,
        pending: false,
        parts: [{ kind: 'tool', name: 'shell', output: 'ok' } as never],
      },
    ]);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(fixture.componentInstance.unread()).toBe(false);
    expect(metrics.top).toBe(50);
  });

  it('marks unread when an assistant message arrives or grows while scrolled up and clears it at the end', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics);
    fixture.componentRef.setInput('messages', [message('u-1', 'user', 'Question')]);
    fixture.detectChanges();
    fixture.detectChanges();

    metrics.top = 50;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();

    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'First'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(metrics.top).toBe(50);
    expect(fixture.componentInstance.unread()).toBe(true);
    const button = element(fixture).querySelector('[data-slot="scroll"]') as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).toBe('New messages, jump to latest');
    expect(element(fixture).querySelector('[data-slot="unread"]')).not.toBeNull();

    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'First, growing'),
    ]);
    fixture.detectChanges();
    expect(fixture.componentInstance.unread()).toBe(true);

    metrics.top = 500;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(fixture.componentInstance.unread()).toBe(false);
    expect(fixture.componentInstance.scrolledUp()).toBe(false);
    expect(element(fixture).querySelector('[data-slot="scroll"]')).toBeNull();
  });

  it('does not mark unread when a history session opens and resets when the session changes', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics);

    fixture.componentRef.setInput('messages', [
      message('a-u-1', 'user', 'Old question'),
      message('a-a-1', 'assistant', 'Old reply'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(fixture.componentInstance.unread()).toBe(false);
    expect(metrics.top).toBe(500);

    metrics.top = 50;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    fixture.componentRef.setInput('messages', [
      message('a-u-1', 'user', 'Old question'),
      message('a-a-1', 'assistant', 'Old reply'),
      message('a-a-2', 'assistant', 'Unread growth'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(fixture.componentInstance.unread()).toBe(true);

    metrics.height = 700;
    fixture.componentRef.setInput('messages', [
      message('b-u-1', 'user', 'Other session'),
      message('b-a-1', 'assistant', 'Other reply'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(fixture.componentInstance.unread()).toBe(false);
    expect(fixture.componentInstance.scrolledUp()).toBe(false);
    expect(metrics.top).toBe(700);
    expect(element(fixture).querySelector('[data-slot="scroll"]')).toBeNull();
  });

  it('keeps a scrolled-up reader in place for a followed-turn user message and resumes on the send action', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics);
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'One'),
      message('a-1', 'assistant', 'Answer'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();

    metrics.top = 40;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(fixture.componentInstance.scrolledUp()).toBe(true);

    metrics.height = 650;
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'One'),
      message('a-1', 'assistant', 'Answer'),
      message('u-2', 'user', 'Two'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(fixture.componentInstance.scrolledUp()).toBe(true);
    expect(fixture.componentInstance.unread()).toBe(false);
    expect(metrics.top).toBe(40);

    fixture.componentInstance.followLatest();
    fixture.detectChanges();
    fixture.detectChanges();

    expect(fixture.componentInstance.scrolledUp()).toBe(false);
    expect(fixture.componentInstance.unread()).toBe(false);
    expect(metrics.top).toBe(650);
    expect(element(fixture).querySelector('[data-slot="scroll"]')).toBeNull();
  });

  it('swaps the arrow for pulsing dots while running and shows the unread mark once finished', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics);
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'Partial'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();

    metrics.top = 40;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    const arrow = (): HTMLElement => element(fixture).querySelector('[data-slot="scroll-arrow"]') as HTMLElement;
    const dots = (): HTMLElement => element(fixture).querySelector('[data-slot="scroll-dots"]') as HTMLElement;
    const glyphClass = (host: HTMLElement): string => Array.from(host.querySelectorAll('span')).map((node) => node.className).join(' ');
    const button = (): HTMLButtonElement =>
      element(fixture).querySelector('[data-slot="scroll"]') as HTMLButtonElement;

    expect(arrow().querySelector('.tabler-icon-chevron-down')).not.toBeNull();
    expect(dots().querySelector('.tabler-icon-dots')).not.toBeNull();
    expect(chatConversationTheme.scrollIcon).toContain('relative');
    expect(chatConversationTheme.scrollArrow).toContain('absolute inset-0');
    expect(chatConversationTheme.scrollDots).toContain('absolute inset-0');
    expect(glyphClass(arrow())).toContain('opacity-100');
    expect(glyphClass(dots())).toContain('opacity-0');
    expect(glyphClass(dots())).not.toContain('animate-pulse');
    expect(button().getAttribute('aria-label')).toBe('Scroll to the newest message');

    fixture.componentRef.setInput('running', true);
    fixture.detectChanges();
    expect(glyphClass(arrow())).toContain('opacity-0');
    expect(glyphClass(dots())).toContain('opacity-100');
    expect(glyphClass(dots())).toContain('animate-pulse');
    expect(glyphClass(dots())).toContain('motion-reduce:animate-none');
    expect(glyphClass(dots())).toContain('text-[var(--dcf-harness-color-brand-primary)]');
    expect(button().getAttribute('aria-label')).toBe('The assistant is answering, jump to latest');
    expect(element(fixture).querySelector('[data-slot="unread"]')).toBeNull();

    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'Finished reply'),
    ]);
    fixture.componentRef.setInput('running', false);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(glyphClass(arrow())).toContain('opacity-100');
    expect(glyphClass(dots())).toContain('opacity-0');
    expect(glyphClass(dots())).not.toContain('animate-pulse');
    expect(button().getAttribute('aria-label')).toBe('New messages, jump to latest');
    expect(element(fixture).querySelector('[data-slot="unread"]')).not.toBeNull();

    // Reduced motion lands at once.
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    button().click();
    fixture.detectChanges();
    expect(metrics.top).toBe(500);
    expect(fixture.componentInstance.unread()).toBe(false);
    expect(element(fixture).querySelector('[data-slot="scroll"]')).toBeNull();
  });

  it('places the jump button at the right edge inside the conversation width', () => {
    const fixture = mount();
    fixture.componentInstance.scrolledUp.set(true);
    fixture.detectChanges();
    const host = (element(fixture).querySelector('[data-slot="scroll"]') as HTMLElement).closest(
      'ngx-decaf-button'
    ) as HTMLElement;
    expect(host.className).toContain('justify-end');
    expect(chatConversationTheme.scrollHost).not.toContain('justify-center');
    expect(chatConversationTheme.scroll).toContain('min-h-11');
    expect(chatConversationTheme.scroll).toContain('min-w-11');
  });

  it('stops following on a one pixel upward reader move and never pulls the reader back', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics, 0);
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'Reply'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(metrics.top).toBe(500);

    metrics.top -= 1;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(fixture.componentInstance.scrolledUp()).toBe(true);

    metrics.height = 800;
    triggerResize();
    fixture.detectChanges();
    expect(metrics.top).toBe(499);
    expect(fixture.componentInstance.scrolledUp()).toBe(true);
  });

  it('escapes streaming growth on an upward keyboard scroll without being pinned back', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics, 0);
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'Par'),
    ]);
    fixture.componentRef.setInput('running', true);
    fixture.detectChanges();
    fixture.detectChanges();

    transcript.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }));
    metrics.top -= 50;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(fixture.componentInstance.scrolledUp()).toBe(true);

    for (let step = 1; step <= 5; step += 1) {
      metrics.height = 500 + step * 30;
      fixture.componentRef.setInput('messages', [
        message('u-1', 'user', 'Question'),
        message('a-1', 'assistant', `Par${'t'.repeat(step)}`),
      ]);
      triggerResize();
      fixture.detectChanges();
      expect(metrics.top).toBe(450);
      expect(fixture.componentInstance.scrolledUp()).toBe(true);
    }
    expect(fixture.componentInstance.unread()).toBe(true);
  });

  it('treats the End key in the conversation as the jump button while the answer streams', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const layout: ScrollLayout = { content: 1000, client: 200, top: 0 };
    layoutScroll(transcript, layout);
    fixture.componentRef.setInput('sessionId', 'session-a');
    fixture.componentRef.setInput('running', true);
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'Par'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(layout.top).toBe(800);

    layout.top = 100;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(fixture.componentInstance.scrolledUp()).toBe(true);

    const end = new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true });
    transcript.dispatchEvent(end);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(end.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.scrolledUp()).toBe(false);
    expect(layout.top).toBe(800);

    layout.content = 1200;
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'Partway'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(layout.top).toBe(1000);
    expect(fixture.componentInstance.scrolledUp()).toBe(false);
  });

  it('leaves the End key to a field inside the conversation and ignores it with a modifier', () => {
    const { transcript, layout } = mountAtEnd();
    const input = document.createElement('input');
    transcript.querySelector('[data-slot="content"]')!.appendChild(input);

    const inField = new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true });
    input.dispatchEvent(inField);
    const shifted = new KeyboardEvent('keydown', { key: 'End', shiftKey: true, bubbles: true, cancelable: true });
    transcript.dispatchEvent(shifted);

    expect(inField.defaultPrevented).toBe(false);
    expect(shifted.defaultPrevented).toBe(false);
    expect(layout.top).toBe(800);
  });

  it('stops following on a touch drag toward the top, even within the end threshold', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 1000, top: 0 };
    defineScroll(transcript, metrics);
    fixture.componentRef.setInput('messages', [message('u-1', 'user', 'Question')]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(metrics.top).toBe(1000);
    const touch = (type: string, y: number): TouchEvent => {
      const event = new Event(type, { bubbles: true }) as TouchEvent;
      Object.defineProperty(event, 'touches', { value: [{ clientY: y }] });
      return event;
    };
    transcript.dispatchEvent(touch('touchstart', 100));
    transcript.dispatchEvent(touch('touchmove', 120));
    metrics.top = 760;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(fixture.componentInstance.scrolledUp()).toBe(true);
  });

  it('does not treat content that shrinks and grows again in one frame as an upward scroll', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics);
    fixture.componentRef.setInput('messages', [message('u-1', 'user', 'Question')]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(metrics.top).toBe(500);

    metrics.height = 450;
    metrics.top = 400;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    metrics.height = 500;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    triggerResize();
    fixture.detectChanges();

    expect(fixture.componentInstance.scrolledUp()).toBe(false);
    expect(fixture.componentInstance.unread()).toBe(false);
    expect(metrics.top).toBe(500);
  });

  it('ignores scroll input that does not move the transcript', async () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics, 0);
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'Reply'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(metrics.top).toBe(500);

    const content = element(fixture).querySelector('[data-slot="content"]') as HTMLElement;
    const nested = document.createElement('div');
    content.appendChild(nested);
    transcript.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true }));
    nested.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true }));
    transcript.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true }));
    transcript.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    transcript.dispatchEvent(new Event('touchstart', { bubbles: true }));
    transcript.dispatchEvent(new Event('touchmove', { bubbles: true }));
    transcript.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.scrolledUp()).toBe(false);
    expect(fixture.componentInstance.unread()).toBe(false);
    await new Promise((resolveFrame) => requestAnimationFrame(() => resolveFrame(undefined)));

    metrics.height = 800;
    triggerResize();
    fixture.detectChanges();
    expect(metrics.top).toBe(800);
    expect(fixture.componentInstance.scrolledUp()).toBe(false);
  });

  it('samples the reader position before pinning on growth when the scroll event has not arrived', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics, 0);
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'Partial'),
    ]);
    fixture.componentRef.setInput('running', true);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(metrics.top).toBe(500);

    // The reader moved up; the scroll event of that move has not been read yet.
    metrics.top = 380;
    metrics.height = 800;
    triggerResize();
    fixture.detectChanges();
    expect(fixture.componentInstance.scrolledUp()).toBe(true);
    expect(metrics.top).toBe(380);
  });

  it('does not pull back a reader who moves during a layout change with no grace delay', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics, 0);
    fixture.componentRef.setInput('messages', [message('u-1', 'user', 'Question')]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(metrics.top).toBe(500);

    metrics.height = 800;
    triggerResize();
    expect(metrics.top).toBe(800);
    // No wait: a reader move right after a layout change still stops following.
    metrics.top = 700;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(fixture.componentInstance.scrolledUp()).toBe(true);

    metrics.height = 1000;
    triggerResize();
    expect(metrics.top).toBe(700);
    expect(fixture.componentInstance.scrolledUp()).toBe(true);
  });

  it('keeps the content wrapper growing with its content instead of filling the transcript box', () => {
    const fixture = mount();
    const content = element(fixture).querySelector('[data-slot="content"]') as HTMLElement;
    expect(chatConversationTheme.content).toContain('flex-[1_0_auto]');
    expect(chatConversationTheme.content.split(/\s+/)).not.toContain('min-h-full');
    expect(chatConversationTheme.content.split(/\s+/)).not.toContain('flex-1');
    expect(content.className).toContain('flex-[1_0_auto]');
    expect(content.className.split(/\s+/)).not.toContain('min-h-full');
  });

  it('keeps unread and position when durable ids replace live ids in the same session', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics);
    fixture.componentRef.setInput('sessionId', 'session-a');
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('live-a', 'assistant', 'Reply'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();

    metrics.top = 50;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('live-a', 'assistant', 'Reply more'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(fixture.componentInstance.scrolledUp()).toBe(true);
    expect(fixture.componentInstance.unread()).toBe(true);

    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('durable-a', 'assistant', 'Reply more'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(fixture.componentInstance.scrolledUp()).toBe(true);
    expect(fixture.componentInstance.unread()).toBe(true);
    expect(metrics.top).toBe(50);
  });

  it('resets follow and unread when the session id changes', () => {
    const fixture = mount();
    const transcript = transcriptOf(fixture);
    const metrics: ScrollMetrics = { height: 500, top: 0 };
    defineScroll(transcript, metrics);
    fixture.componentRef.setInput('sessionId', 'session-a');
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'Reply'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();
    metrics.top = 40;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    fixture.componentRef.setInput('messages', [
      message('u-1', 'user', 'Question'),
      message('a-1', 'assistant', 'Reply more'),
    ]);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(fixture.componentInstance.unread()).toBe(true);

    fixture.componentRef.setInput('sessionId', 'session-b');
    fixture.detectChanges();
    fixture.detectChanges();

    expect(fixture.componentInstance.scrolledUp()).toBe(false);
    expect(fixture.componentInstance.unread()).toBe(false);
    expect(metrics.top).toBe(500);
  });

  it('opens another session at the end whatever position the former one left', () => {
    const { fixture, layout } = mountAtEnd();

    layout.content = 700;
    layout.top = 60;
    fixture.componentRef.setInput('sessionId', 'session-b');
    fixture.componentRef.setInput('messages', [message('b-1'), message('b-2', 'assistant', 'Other')]);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(layout.top).toBe(500);
    expect(fixture.componentInstance.scrolledUp()).toBe(false);
  });

  it.each([
    ['content that shrinks and grows back', { content: 700 }],
    ['a transcript box that grows and shrinks back', { client: 320 }],
  ])('keeps following through %s with a layout in between', (_name, change) => {
    const { fixture, transcript, layout } = mountAtEnd();
    const before = { content: layout.content, client: layout.client };

    Object.assign(layout, change);
    expect(transcript.scrollTop).toBe(800);
    Object.assign(layout, before);
    transcript.dispatchEvent(new Event('scroll'));
    expect(fixture.componentInstance.scrolledUp()).toBe(false);

    layout.content = 1100;
    triggerResize();
    expect(layout.top).toBe(900);
  });

  it('leaves no empty room below content that stays shorter', () => {
    const { fixture, transcript, layout } = mountAtEnd();

    layout.content = 700;
    triggerResize();

    expect(transcript.scrollHeight).toBe(700);
    expect(layout.top).toBe(500);
    expect(fixture.componentInstance.scrolledUp()).toBe(false);
  });

  it('holds the scroll range and turns scroll anchoring off only while following', () => {
    const { fixture, transcript, layout } = mountAtEnd();
    expect(transcript.classList.contains('[overflow-anchor:none]')).toBe(true);
    // The box is positioned against the transcript, or it would not widen its range.
    expect(transcript.classList.contains('relative')).toBe(true);

    layout.top = 799;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(transcript.classList.contains('[overflow-anchor:none]')).toBe(false);
    layout.content = 700;
    expect(transcript.scrollHeight).toBe(700);

    fixture.componentInstance.scrollToBottom();
    fixture.detectChanges();
    expect(transcript.classList.contains('[overflow-anchor:none]')).toBe(true);
  });

  it('neither scrolls nor holds the range once autoscroll is turned off', () => {
    const { fixture, transcript, layout } = mountAtEnd();
    fixture.componentRef.setInput('autoscroll', false);
    fixture.detectChanges();

    layout.content = 1100;
    triggerResize();
    expect(layout.top).toBe(800);
    fixture.componentInstance.scrollToBottom();
    layout.content = 700;
    expect(transcript.scrollHeight).toBe(700);
  });

  it('does not resume when scroll anchoring moves a reader who is near the end', () => {
    const { fixture, transcript, layout } = mountAtEnd();
    layout.top = 790;
    transcript.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();

    // A chart above grows 30 px and the browser moves the position with it.
    layout.content = 1030;
    layout.top = 820;
    triggerResize();
    transcript.dispatchEvent(new Event('scroll'));

    expect(fixture.componentInstance.scrolledUp()).toBe(true);
    expect(layout.top).toBe(820);
  });

  it('resumes on a downward move only within the threshold of the end', () => {
    const { fixture, transcript, layout } = mountAtEnd();
    const moveTo = (top: number): void => {
      layout.top = top;
      transcript.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
    };
    moveTo(300);
    moveTo(800 - 49);
    expect(fixture.componentInstance.scrolledUp()).toBe(true);
    layout.content = 1001;
    triggerResize();
    expect(layout.top).toBe(751);

    moveTo(801 - 48);
    expect(fixture.componentInstance.scrolledUp()).toBe(false);
    layout.content = 1100;
    triggerResize();
    expect(layout.top).toBe(900);
  });

  it('follows new content in the frame of an input that moved nothing', () => {
    const { transcript, layout } = mountAtEnd();
    transcript.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true }));

    layout.content = 1100;
    triggerResize();

    expect(layout.top).toBe(900);
  });

  it('decides from the landing whether a scroll to a position follows', () => {
    const { fixture, transcript, layout } = mountAtEnd();
    const component = fixture.componentInstance;
    const scrollTo = vi.fn();
    Object.defineProperty(transcript, 'scrollTo', { value: scrollTo, configurable: true });

    // A mark below the last screen: the end is already there, nothing moves and following goes on.
    component.scrollToPosition(950, 'smooth');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 800, behavior: 'smooth' });
    expect(component.scrolledUp()).toBe(false);

    // A small step back still follows, and its scroll event is not a move of the reader.
    scrollTo.mockImplementationOnce(({ top }: ScrollToOptions) => (layout.top = top ?? 0));
    component.scrollToPosition(770, 'smooth');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 770, behavior: 'instant' });
    transcript.dispatchEvent(new Event('scroll'));
    expect(component.scrolledUp()).toBe(false);
    layout.content = 1100;
    triggerResize();
    expect(layout.top).toBe(900);

    // Far from the end it stops before the scroll starts: content growing meanwhile does not pin.
    scrollTo.mockImplementationOnce(() => {
      layout.content = 1200;
      triggerResize();
    });
    component.scrollToPosition(100, 'smooth');
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 100, behavior: 'smooth' });
    expect(component.scrolledUp()).toBe(true);
    expect(layout.top).toBe(900);

    component.unread.set(true);
    component.scrollToPosition(980, 'smooth');
    expect(component.scrolledUp()).toBe(false);
    expect(component.unread()).toBe(false);
  });
});
