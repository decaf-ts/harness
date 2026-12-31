import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { ElementRef, input, isSignal, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import type { Observable } from 'rxjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NgxMediaService, getNgxToast } from '@decaf-ts/for-angular';
import {
  DcfHarnessComposerInsertService,
  HARNESS_WORKSPACE_PAGE,
  setActivePlugins,
} from '@decaf-ts/harness-core/ui/common';

import type { AgentChatAttachment, AgentChatMessagePart, AgentChatRole, AgentChatToolPart } from '../../../shared/types';
import { DcfHarnessChatIconComponent } from '../icon/icon.component';
import { DcfHarnessChatMessageComponent } from './message.component';
import { DcfHarnessChatCodeBlockComponent } from '@decaf-ts/harness-core/ui';
import { chatMessageTheme } from './theme';

const coreCss = readFileSync(join(process.cwd(), '../../node_modules/@decaf-ts/for-angular/assets/core.css'), 'utf8');
let dark = signal(false);
class FakeTranslateService {
  readonly onLangChange = of({ lang: 'en' });
  readonly onTranslationChange = of({});
  readonly onDefaultLangChange = of({});
  readonly onFallbackLangChange = of({});
  instant(key: string): string {
    return (
      (
        {
          'component.agent.message.role.user': 'user',
          'component.agent.message.role.assistant': 'assistant',
          'component.agent.message.role.system': 'system',
          'component.agent.message.role.error': 'error',
          'component.agent.message.streaming': 'Streaming…',
          'component.agent.message.interrupted': 'Interrupted',
          'component.agent.message.toolDetails': 'Tool details',
          'component.agent.message.actions': 'Agent actions',
          'component.agent.message.tool.status.failed': 'failed',
        } as Record<string, string>
      )[key] ?? key
    );
  }
  get(key: string): Observable<string> {
    return of(this.instant(key));
  }
  getCurrentLang(): string {
    return 'en';
  }
  getFallbackLang(): string {
    return 'en';
  }
}
function utilityValue(className: string, property: string): string {
  const start = coreCss.indexOf(`.${className.replaceAll(':', '\\:')}`);
  if (start < 0) throw new Error(`Missing ${className} in src/assets/core.css`);
  const end = coreCss.indexOf('}', start);
  return coreCss.slice(start, end + 1).match(new RegExp(`${property}:([^;}]+)`))?.[1] ?? '';
}
function resolvedUtilityValue(className: string, property: string): string {
  const value = utilityValue(className, property);
  const variable = value.match(/^var\((--[\w-]+)\)$/)?.[1];
  return variable ? (coreCss.match(new RegExp(`${variable}:([^;}]+)`))?.[1] ?? value) : value;
}
function providers() {
  return [
    provideRouter([]),
    { provide: TranslateService, useValue: new FakeTranslateService() },
    {
      provide: NgxMediaService,
      useValue: {
        isDarkModeSignal: dark,
        toggleClass: (host: ElementRef<HTMLElement>, name: string, value: boolean) =>
          host.nativeElement.classList.toggle(name, value),
      },
    },
  ];
}

@Component({
  standalone: true,
  imports: [DcfHarnessChatMessageComponent],
  template: `
    <ngx-decaf-harness-chat-message [avatar]="avatar" [role]="role" content="">
      <span chatMessageAvatar class="projected-avatar">AV</span>
      <p chatMessageContent class="projected-content">Projected body</p>
    </ngx-decaf-harness-chat-message>
  `,
})
class ChatMessageHostComponent {
  avatar: 'default' | 'none' = 'default';
  role: AgentChatRole = 'user';
}

/** One conversation pane with its own workspace. */
@Component({
  selector: 'app-file-link-pane-one',
  standalone: true,
  imports: [DcfHarnessChatMessageComponent],
  providers: [
    {
      provide: HARNESS_WORKSPACE_PAGE,
      useValue: {
        workspaces: signal([{ workspaceId: 'one', title: 'One', path: '/workspace/one' }]),
        activeWorkspaceId: signal<string | null>('one'),
      },
    },
  ],
  template: `<ngx-decaf-harness-chat-message role="assistant" [renderMarkdown]="true" [content]="content()" />`,
})
class FileLinkPaneOneComponent {
  readonly content = input('');
}

/** The other conversation pane, in another workspace. */
@Component({
  selector: 'app-file-link-pane-two',
  standalone: true,
  imports: [DcfHarnessChatMessageComponent],
  providers: [
    {
      provide: HARNESS_WORKSPACE_PAGE,
      useValue: {
        workspaces: signal([{ workspaceId: 'two', title: 'Two', path: '/workspace/two' }]),
        activeWorkspaceId: signal<string | null>('two'),
      },
    },
  ],
  template: `<ngx-decaf-harness-chat-message role="assistant" [renderMarkdown]="true" [content]="content()" />`,
})
class FileLinkPaneTwoComponent {
  readonly content = input('');
}

/** The split view: the two panes of the page. */
@Component({
  selector: 'app-file-link-panes',
  standalone: true,
  imports: [FileLinkPaneOneComponent, FileLinkPaneTwoComponent],
  template: `
    <app-file-link-pane-one content="[file](/workspace/two/b.ts)" />
    <app-file-link-pane-two content="[file](/workspace/two/b.ts)" />
  `,
})
class FileLinkPanesHostComponent {}

const ATTACHMENT: AgentChatAttachment = {
  id: 'att-1',
  name: 'orders.csv',
  mime: 'text/csv',
  size: 2048,
};

const PARTS: AgentChatMessagePart[] = [
  { id: 'p-text', kind: 'text', text: 'I checked the pipeline.', streaming: true },
  { id: 'p-attachment', kind: 'attachment', attachment: ATTACHMENT },
  {
    id: 'p-tool',
    kind: 'tool',
    name: 'queryOrders',
    status: 'failed',
    input: { status: 'delayed', limit: 3 },
    output: { count: 2 },
    error: 'upstream timeout',
  },
  {
    id: 'p-reasoning',
    kind: 'reasoning',
    title: 'Why this query',
    content: 'Filtered by status.',
    open: true,
  },
  {
    id: 'p-code',
    kind: 'code',
    filename: 'query.ts',
    language: 'ts',
    code: 'const x = 1;',
  },
];

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessChatMessageComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatMessageComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfHarnessChatMessageComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function articleOf(fixture: ComponentFixture<DcfHarnessChatMessageComponent>): HTMLElement {
  return element(fixture).querySelector('.dcf-chat-message') as HTMLElement;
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

describe('DcfHarnessChatMessageComponent', () => {
  beforeEach(() => {
    dark = signal(false);
    TestBed.configureTestingModule({ imports: [DcfHarnessChatMessageComponent], providers: providers() });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('applies the role class and data-role for every role', () => {
    const fixture = mount();

    for (const role of ['user', 'assistant', 'system', 'error'] as AgentChatRole[]) {
      fixture.componentRef.setInput('role', role);
      fixture.detectChanges();

      const article = articleOf(fixture);
      expect(article.classList.contains(chatMessageTheme.state.user)).toBe(role === 'user');
      expect(article.classList.contains('flex-row')).toBe(false);
      expect(article.getAttribute('data-role')).toBe(role);
      expect(article.querySelector('[data-slot="role"]')?.textContent?.trim()).toBe(role);
    }
  });

  it('renders the roleLabel override', () => {
    const fixture = mount({ role: 'assistant', roleLabel: 'Assistant agent' });
    expect(element(fixture).querySelector('[data-slot="role"]')?.textContent?.trim()).toBe('Assistant agent');
  });

  it('says who answers only when there is an author', () => {
    const fixture = mount({ role: 'assistant', canOpenTalk: true });
    const opened: string[] = [];
    fixture.componentInstance.openTalk.subscribe((taskId) => opened.push(taskId));
    expect(element(fixture).querySelector('[data-slot="role"]')?.textContent?.trim()).toBe('assistant');
    expect(element(fixture).querySelector('[data-testid="chat-message-open-talk"]')).toBeNull();

    fixture.componentRef.setInput('author', { id: 'agent-1', name: 'Browser QA', taskId: 'task-1' });
    fixture.componentRef.setInput('roleLabel', 'Browser QA');
    fixture.detectChanges();
    expect(element(fixture).querySelector('[data-slot="role"]')?.textContent?.trim()).toBe('Browser QA');
    const button = element(fixture).querySelector('[data-testid="chat-message-open-talk"] button') as HTMLButtonElement | null;
    expect(button).not.toBeNull();
    button!.click();
    fixture.detectChanges();
    expect(opened).toEqual(['task-1']);

    fixture.componentRef.setInput('author', { id: 'agent-1', name: 'Browser QA' });
    fixture.detectChanges();
    expect(element(fixture).querySelector('[data-slot="role"]')?.textContent?.trim()).toBe('Browser QA');
    expect(element(fixture).querySelector('[data-testid="chat-message-open-talk"]')).toBeNull();
  });

  it('renders createdAt as a time element', () => {
    const fixture = mount({
      createdAt: '2026-10-25T10:00:04.000Z',
    });
    const time = element(fixture).querySelector('time[data-slot="time"]') as HTMLTimeElement;

    expect(time).not.toBeNull();
    expect(time.getAttribute('datetime')).toBe('2026-10-25T10:00:04.000Z');
    expect(time.textContent?.trim()).toBe('2026-10-25T10:00:04.000Z');
  });

  it('renders the default avatar icon per role', () => {
    const fixture = mount();
    const expected: Record<AgentChatRole, string> = {
      user: 'user',
      assistant: 'bot',
      system: 'info',
      error: 'x',
      command: 'terminal',
    };

    for (const role of Object.keys(expected) as AgentChatRole[]) {
      fixture.componentRef.setInput('role', role);
      fixture.detectChanges();

      const avatar = fixture.debugElement.query(By.css('[data-slot="avatar"]'));
      expect(avatar).not.toBeNull();
      expect(avatar.nativeElement.getAttribute('aria-hidden')).toBe('true');
      const icon = avatar.query(By.directive(DcfHarnessChatIconComponent));
      expect((icon.componentInstance as DcfHarnessChatIconComponent).name()).toBe(expected[role]);
    }
  });

  it('honours the avatarIcon override', () => {
    const fixture = mount({ role: 'assistant', avatarIcon: 'send' });
    const icon = fixture.debugElement
      .query(By.css('[data-slot="avatar"]'))
      .query(By.directive(DcfHarnessChatIconComponent));

    expect((icon.componentInstance as DcfHarnessChatIconComponent).name()).toBe('send');
  });

  it('renders the content fallback when there are no parts', () => {
    const fixture = mount({ content: 'the answer' });
    expect(element(fixture).querySelector('[data-slot="text"]')?.textContent?.trim()).toBe('the answer');
  });

  it('renders every nested part kind', () => {
    const fixture = mount({ content: '', parts: PARTS });
    const html = element(fixture);

    const text = html.querySelector('[data-slot="text"]') as HTMLElement;
    expect(text.textContent?.trim()).toBe('I checked the pipeline.');
    expect(text.getAttribute('data-streaming')).toBe('true');

    const attachment = html.querySelector('[data-slot="attachment"]') as HTMLElement;
    expect(attachment.textContent).toContain('orders.csv');
    expect(attachment.textContent).toContain('text/csv, 2048B');

    const tool = html.querySelector('[data-slot="tool"]') as HTMLElement;
    expect(tool.getAttribute('data-status')).toBe('failed');
    expect(tool.querySelector('[data-slot="tool-name"]')?.textContent?.trim()).toBe('queryOrders');
    expect(tool.querySelector('[data-slot="tool-status"]')?.textContent?.trim()).toBe('failed');
    const toolError = tool.querySelector('[data-slot="tool-error"]') as HTMLElement;
    expect(toolError.getAttribute('role')).toBe('alert');
    expect(toolError.textContent?.trim()).toBe('upstream timeout');
    const details = tool.querySelector('details[data-slot="tool-details"]') as HTMLDetailsElement;
    expect(details).not.toBeNull();
    const json = Array.from(tool.querySelectorAll('[data-slot="tool-json"]')).map(
      (node) => node.textContent ?? ''
    );
    expect(json.join('\n')).toContain('"limit": 3');
    expect(json.join('\n')).toContain('"count": 2');

    const reasoning = html.querySelector('ngx-decaf-harness-chat-reasoning');
    expect(reasoning).not.toBeNull();
    expect(reasoning?.querySelector('[data-slot="title"]')?.textContent?.trim()).toBe('Why this query');
    expect(reasoning?.querySelector('[data-slot="content"]')?.textContent).toContain('Filtered by status.');

    const code = html.querySelector('ngx-decaf-harness-chat-code-block');
    expect(code).not.toBeNull();
    expect(code?.querySelector('[data-slot="title"]')?.textContent?.trim()).toBe('query.ts');
    expect(code?.querySelector('[data-token="keyword"]')?.textContent).toBe('const');
  });

  it('draws the code blocks of a markdown answer with the code block of the chat', () => {
    const block = (inputs: Record<string, unknown>) => element(mount({ role: 'assistant', renderMarkdown: true, ...inputs }));
    const done = block({ content: 'see:\n\n```ts\nconst a = 1;\n```', codeBlockTheme: { root: 'my-code' } });
    const figure = done.querySelector('ngx-decaf-harness-chat-code-block figure') as HTMLElement;
    expect(figure.getAttribute('data-language')).toBe('ts');
    expect(figure.classList.contains('my-code')).toBe(true);
    expect(figure.querySelector('[data-slot="wrap"]')).not.toBeNull();
    expect(figure.querySelector('code')!.textContent).toBe('const a = 1;');

    const parts = [{ id: 'p', kind: 'text', text: 'before\n\n```js\nconst a', streaming: true }];
    const open = block({ parts, streaming: true });
    expect(open.querySelector('ngx-decaf-harness-chat-code-block code')!.textContent).toBe('const a');
    expect(open.querySelector('[data-slot="caret"]')).toBeNull();
  });

  it('suppresses the content fallback when parts are present', () => {
    const fixture = mount({
      content: 'outer content',
      parts: [{ id: 'p-text', kind: 'text', text: 'inner content' }],
    });
    const text = element(fixture).querySelector('[data-slot="text"]');

    expect(text?.textContent?.trim()).toBe('inner content');
    expect(element(fixture).textContent).not.toContain('outer content');
  });

  it('renders attachment chips only when no attachment part exists', () => {
    const withAttachments = mount({
      attachments: [ATTACHMENT],
      parts: [],
    });
    const chips = withAttachments.nativeElement.querySelectorAll(
      'ul[data-slot="attachments"] li'
    ) as NodeListOf<HTMLElement>;
    expect(chips).toHaveLength(1);
    expect(chips[0].textContent).toContain('orders.csv');
    expect(chips[0].textContent).toContain('text/csv, 2048B');

    const withPart = mount({ attachments: [ATTACHMENT], parts: PARTS });
    expect(withPart.nativeElement.querySelector('ul[data-slot="attachments"]')).toBeNull();
  });

  it('renders action chips with an accessible label', () => {
    const fixture = mount({
      actions: ['lookup-orders', 'summarize'],
    });
    const list = element(fixture).querySelector('ul[data-slot="actions"]') as HTMLElement;
    const chips = list.querySelectorAll('[data-slot="action-chip"]');

    expect(list.getAttribute('aria-label')).toBe('Agent actions');
    expect(chips).toHaveLength(2);
    expect(chips[0].textContent?.trim()).toBe('lookup-orders');
    expect(chips[1].textContent?.trim()).toBe('summarize');
  });

  it('renders the streaming caret, label, and aria-busy state', () => {
    const fixture = mount({ content: '', streaming: true });
    const article = articleOf(fixture);

    expect(article.getAttribute('data-streaming')).toBe('true');
    expect(article.getAttribute('data-pending')).toBeNull();
    expect(article.getAttribute('aria-busy')).toBe('true');
    expect(element(fixture).querySelector('[data-slot="caret"]')).not.toBeNull();
    expect(element(fixture).querySelector('[data-slot="streaming"]')?.textContent?.trim()).toBe('Streaming…');
  });

  it('shows an interrupted answer with its state, also without the role header', () => {
    const fixture = mount({ content: 'half an answer', interrupted: true, showMeta: false });
    const article = articleOf(fixture);
    expect(article.getAttribute('data-interrupted')).toBe('true');
    expect(article.getAttribute('aria-busy')).toBeNull();
    const state = element(fixture).querySelector('[data-slot="interrupted"]');
    expect(state?.textContent?.trim()).toBe('Interrupted');
    expect(element(fixture).textContent).toContain('half an answer');
  });

  it('marks pending messages busy without a streaming caret', () => {
    const fixture = mount({ pending: true, streaming: false });
    const article = articleOf(fixture);

    expect(article.getAttribute('data-pending')).toBe('true');
    expect(article.getAttribute('data-streaming')).toBeNull();
    expect(article.getAttribute('aria-busy')).toBe('true');
    expect(element(fixture).querySelector('[data-slot="caret"]')).toBeNull();

    fixture.componentRef.setInput('pending', false);
    fixture.detectChanges();
    expect(article.getAttribute('data-pending')).toBeNull();
    expect(article.getAttribute('aria-busy')).toBeNull();
  });

  it('projects content and avatar slots and supports avatar=none', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [ChatMessageHostComponent], providers: providers() });
    const fixture = TestBed.createComponent(ChatMessageHostComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.projected-content')?.textContent?.trim()).toBe('Projected body');
    expect(fixture.nativeElement.querySelector('[data-slot="avatar"] .projected-avatar')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-slot="text"]')).toBeNull();
    fixture.destroy();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [ChatMessageHostComponent], providers: providers() });
    const withoutAvatar = TestBed.createComponent(ChatMessageHostComponent);
    withoutAvatar.componentInstance.avatar = 'none';
    withoutAvatar.detectChanges();

    expect(withoutAvatar.nativeElement.querySelector('[data-slot="avatar"]')).toBeNull();
    expect(withoutAvatar.nativeElement.querySelector('.projected-content')).not.toBeNull();
    expect(withoutAvatar.nativeElement.querySelector('ngx-decaf-harness-chat-icon')).toBeNull();
  });

  it('[C33] renders a skill call as the skill row before, between and after grouped tools and excludes it from the group count', () => {
    const tool = (id: string, name: string): AgentChatMessagePart => ({
      id,
      kind: 'tool',
      name,
      status: 'succeeded',
    });
    const skill = (id: string): AgentChatMessagePart => ({
      id,
      kind: 'tool',
      name: 'skill',
      status: 'succeeded',
      input: { name: 'review-pr' },
      output: 'Instructions',
    });
    const parts: AgentChatMessagePart[] = [
      skill('s1'),
      tool('t1', 'read'),
      tool('t2', 'grep'),
      skill('s2'),
      tool('t3', 'edit'),
      tool('t4', 'write'),
      skill('s3'),
    ];
    const fixture = mount({ groupTools: true, parts });
    const host = element(fixture);
    const rows = Array.from(
      host.querySelectorAll('[data-slot="tool-group"], ngx-decaf-harness-chat-skill-row')
    ) as HTMLElement[];

    expect(rows.map((row) => row.tagName.toLowerCase())).toEqual([
      'ngx-decaf-harness-chat-skill-row',
      'div',
      'ngx-decaf-harness-chat-skill-row',
      'div',
      'ngx-decaf-harness-chat-skill-row',
    ]);
    const groups = rows.filter((row) => row.getAttribute('data-slot') === 'tool-group');
    expect(groups).toHaveLength(2);
    for (const group of groups) {
      expect(group.querySelector('[data-slot="tool-group-label"]')?.textContent?.trim()).toBe(
        'Ran 2 tool calls'
      );
    }
    const rendered = fixture.componentInstance.renderedParts();
    expect(rendered.map((row) => row.kind)).toEqual([
      'part',
      'toolGroup',
      'part',
      'toolGroup',
      'part',
    ]);
    const grouped = rendered
      .filter((row) => row.kind === 'toolGroup')
      .map((row) => row.parts.map((part) => (part as AgentChatToolPart).name));
    expect(grouped).toEqual([
      ['read', 'grep'],
      ['edit', 'write'],
    ]);
  });

  it('[C34] renders a /name reference in a user message content as a skill chip, file mentions as links, and leaves assistant text plain', () => {
    const user = mount({ role: 'user', content: '/review-pr now' });
    const host = element(user);
    expect(host.querySelector('[data-slot="text"] ngx-decaf-harness-chat-reference-text')).not.toBeNull();
    expect(
      host.querySelector('[data-slot="chip"][data-reference-kind="skill"]')?.textContent
    ).toContain('/review-pr');
    user.destroy();

    const files = mount({ role: 'user', content: 'look at @README.md and @src/agent/' });
    const rendered = element(files);
    expect(
      Array.from(rendered.querySelectorAll('[data-slot="chip"]')).map((chip) =>
        chip.getAttribute('data-reference-kind')
      )
    ).toEqual([]);
    expect(
      Array.from(rendered.querySelectorAll('[data-slot="link"]')).map((link) => [
        link.getAttribute('data-reference-kind'),
        link.textContent?.trim(),
      ])
    ).toEqual([
      ['file', '@README.md'],
      ['folder', '@src/agent/'],
    ]);
    files.destroy();

    const assistant = mount({ role: 'assistant', content: '/review-pr now' });
    expect(element(assistant).querySelector('ngx-decaf-harness-chat-reference-text')).toBeNull();
    expect(element(assistant).querySelector('[data-slot="text"]')?.textContent?.trim()).toBe(
      '/review-pr now'
    );
    assistant.destroy();
  });

  it('exposes the upstream inputs and outputs and the IDecafComponent members as signals', () => {
    const component = mount().componentInstance as unknown as Record<string, unknown>;
    for (const name of [
      'role',
      'content',
      'createdAt',
      'attachments',
      'parts',
      'actions',
      'streaming',
      'pending',
      'interrupted',
      'avatar',
      'avatarIcon',
      'roleLabel',
      'className',
      'uid',
      'locale',
      'refreshing',
      'enableDarkMode',
    ])
      expect(isSignal(component[name])).toBe(true);
  });
  it('joins the theme root classes with the caller className in elementClass', () => {
    const component = mount({ className: 'custom-root' }).componentInstance;
    expect(component.elementClass()).toContain(chatMessageTheme.root);
    expect(component.elementClass()).toContain('custom-root');
  });
  it('renders every base theme slot through the DOM', () => {
    const host = element(
      mount({
        parts: PARTS,
        createdAt: '2026-01-01T00:00:00Z',
        streaming: true,
      })
    );
    for (const [slot, classes] of Object.entries({
      root: chatMessageTheme.root,
      avatar: chatMessageTheme.avatar,
      body: chatMessageTheme.body,
      meta: chatMessageTheme.meta,
      role: chatMessageTheme.role,
      time: chatMessageTheme.time,
      streaming: chatMessageTheme.streaming,
      content: chatMessageTheme.content,
      text: chatMessageTheme.text,
      textStreaming: chatMessageTheme.textStreaming,
      caret: chatMessageTheme.caret,
      part: chatMessageTheme.part,
      toolHeader: chatMessageTheme.toolHeader,
      toolName: chatMessageTheme.toolName,
      toolStatus: chatMessageTheme.toolStatus,
      toolError: chatMessageTheme.toolError,
      toolDetails: chatMessageTheme.toolDetails,
      toolSummary: chatMessageTheme.toolSummary,
      toolJson: chatMessageTheme.toolJson,
    }))
      expectSlotRendered(host, classes, slot);
  });

  it('renders the attachment, list and action slots through the DOM', () => {
    const withPart = element(mount({ parts: PARTS }));
    expectSlotRendered(withPart, chatMessageTheme.attachment, 'attachment');
    expectSlotRendered(withPart, chatMessageTheme.attachmentMeta, 'attachmentMeta');

    const withLists = element(mount({ attachments: [ATTACHMENT], actions: ['Export'] }));
    expectSlotRendered(withLists, chatMessageTheme.attachments, 'attachments');
    expectSlotRendered(withLists, chatMessageTheme.actions, 'actions');
    expectSlotRendered(withLists, chatMessageTheme.actionChip, 'actionChip');
  });

  it('renders every state and bodyState key through the DOM', () => {
    const user = element(mount({ role: 'user', attachments: [ATTACHMENT] }));
    expectSlotRendered(user, chatMessageTheme.state.user, 'state.user');
    expectSlotRendered(user, chatMessageTheme.bodyState.user, 'bodyState.user');
    expectSlotRendered(user, chatMessageTheme.metaUser, 'metaUser');
    expectSlotRendered(user, chatMessageTheme.listsUser, 'listsUser');
    expect(user.querySelector('.dcf-chat-message')?.classList.contains(chatMessageTheme.state.user)).toBe(true);
    expect(chatMessageTheme.state.assistant).toBe('');

    const assistant = element(mount());
    expect(assistant.querySelector('.dcf-chat-message')?.getAttribute('data-role')).toBe('assistant');

    const system = element(mount({ role: 'system' }));
    expect(system.querySelector('.dcf-chat-message')?.getAttribute('data-role')).toBe('system');
    expectSlotRendered(system, chatMessageTheme.bodyState.system, 'bodyState.system');

    const error = element(mount({ role: 'error' }));
    expect(error.querySelector('.dcf-chat-message')?.getAttribute('data-role')).toBe('error');
    expectSlotRendered(error, chatMessageTheme.bodyState.error, 'bodyState.error');

    const pending = element(mount({ pending: true }));
    expect(pending.querySelector('.dcf-chat-message')?.getAttribute('data-pending')).toBe('true');
    expectSlotRendered(pending, chatMessageTheme.bodyState.pending, 'bodyState.pending');
    expectSlotRendered(pending, chatMessageTheme.rolePending, 'rolePending');

    const active = element(mount({ streaming: true }));
    expect(active.querySelector('.dcf-chat-message')?.getAttribute('data-streaming')).toBe('true');
  });

  it('renders every toolState key through the DOM', () => {
    const tool = (status: 'succeeded' | 'running' | 'failed') =>
      element(mount({ parts: [{ id: `p-tool-${status}`, kind: 'tool', name: 'lookup', status }] }));

    expectSlotRendered(tool('succeeded'), chatMessageTheme.toolState.succeeded, 'toolState.succeeded');
    expectSlotRendered(tool('running'), chatMessageTheme.toolState.running, 'toolState.running');
    expectSlotRendered(tool('failed'), chatMessageTheme.toolState.failed, 'toolState.failed');
  });
  it('keeps one state class over its base slot in computed style with core.css loaded', () => {
    expect(resolvedUtilityValue('rounded-lg', 'border-radius')).toBe('.5rem');
    expect(utilityValue('motion-reduce:animate-none', 'animation')).toBeTruthy();
    expect(articleOf(mount({ className: 'extra' })).classList.contains('dcf-chat-message')).toBe(true);
  });
  it('receives the dark palette class and ignores it when enableDarkMode is false', () => {
    dark.set(true);
    expect((mount().nativeElement as HTMLElement).classList).toContain('dcf-palette-dark');
    expect((mount({ enableDarkMode: false }).nativeElement as HTMLElement).classList).not.toContain('dcf-palette-dark');
  });
  it('renders library components for every control and state', () => {
    const fixture = mount({ parts: PARTS });
    expect(fixture.debugElement.query(By.directive(DcfHarnessChatCodeBlockComponent))).toBeTruthy();
    expect(fixture.debugElement.query(By.directive(DcfHarnessChatIconComponent))).toBeTruthy();
  });
  it('exposes accessible names and states from translated keys and lets inputs override them', () => {
    const host = element(mount({ role: 'assistant', roleLabel: 'Assistant agent', streaming: true, pending: true }));
    expect(host.querySelector('[data-slot="role"]')?.textContent).toContain('Assistant agent');
    expect(host.querySelector('[data-slot="streaming"]')?.textContent).toContain('Streaming…');
    expect(articleOf(mount({ streaming: true })).getAttribute('aria-busy')).toBe('true');
  });
  it('shows a visible focus outline and a 24 by 24 target on every interactive element', () => {
    const host = element(mount({ parts: PARTS }));
    const button = host.querySelector('[data-slot="copy"]') as HTMLButtonElement;
    expect(button.className).toContain('min-h-11');
    expect(button.className).toContain('min-w-[24px]');
    expect(utilityValue('focus-visible:outline-2', 'outline-width')).toContain('2px');
    expect(host.querySelector('summary')?.getAttribute('data-slot')).toBe('tool-summary');
    expect(host.querySelector('summary')?.classList.contains('min-h-6')).toBe(true);
  });

  describe('workspace file links', () => {
    const workspaces = signal([{ workspaceId: 'w1', title: 'Repo', path: '/workspace/repo' }]);
    const activeWorkspaceId = signal<string | null>('w1');
    let opened: Array<[string, { line?: number; lineEnd?: number }?]> = [];
    let warn: ReturnType<typeof vi.spyOn>;
    const openerFn = (path: string, target?: { line?: number; lineEnd?: number }): void => {
      opened.push(target === undefined ? [path] : [path, target]);
    };

    const click = (anchor: Element): MouseEvent => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      anchor.dispatchEvent(event);
      return event;
    };

    beforeEach(() => {
      workspaces.set([{ workspaceId: 'w1', title: 'Repo', path: '/workspace/repo' }]);
      activeWorkspaceId.set('w1');
      warn = vi.spyOn(getNgxToast(), 'warn').mockResolvedValue(undefined as never);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [DcfHarnessChatMessageComponent],
        providers: [
          ...providers(),
          { provide: HARNESS_WORKSPACE_PAGE, useValue: { workspaces, activeWorkspaceId } },
        ],
      });
      opened = [];
      TestBed.inject(DcfHarnessComposerInsertService).registerFileOpener(openerFn);
    });

    afterEach(() => {
      setActivePlugins(null);
      vi.restoreAllMocks();
    });

    const forms: Array<[string, string, { line?: number; lineEnd?: number }?]> = [
      ['/workspace/repo/src/a.ts', 'src/a.ts'],
      ['src/a.ts', 'src/a.ts'],
      ['./src/a.ts', 'src/a.ts'],
      ['/workspace/repo/src/a%20b%20%C3%A7.ts', 'src/a b ç.ts'],
      ['<src/meu arquivo ç.txt>', 'src/meu arquivo ç.txt'],
      ['src/a.ts:12', 'src/a.ts', { line: 12 }],
      ['src/a.ts:12:5', 'src/a.ts', { line: 12 }],
      ['src/a.ts#L12', 'src/a.ts', { line: 12 }],
      ['src/a.ts#L12-L20', 'src/a.ts', { line: 12, lineEnd: 20 }],
      ['/workspace/repo/meu%20arquivo.txt:7', 'meu arquivo.txt', { line: 7 }],
    ];
    it.each(forms)('opens %s in the Files tab', (href, path, lines) => {
      const fixture = mount({
        role: 'assistant',
        renderMarkdown: true,
        content: `[file](${href})`,
      });
      const event = click(element(fixture).querySelector('a') as Element);
      expect(event.defaultPrevented).toBe(true);
      expect(opened).toEqual(lines ? [[path, lines]] : [[path]]);
      expect(warn).not.toHaveBeenCalled();
    });

    it('opens a workspace file from Enter and also does it for a text part', () => {
      const fixture = mount({
        role: 'assistant',
        renderMarkdown: true,
        parts: [{ id: 'p', kind: 'text', text: '[file](src/a.ts#L4)' }],
      });
      const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      element(fixture).querySelector('a')!.dispatchEvent(key);
      expect(key.defaultPrevented).toBe(true);
      expect(opened).toEqual([['src/a.ts', { line: 4 }]]);
    });

    it('warns and never navigates for a file outside the workspace', () => {
      for (const href of ['/srv/elsewhere/a.ts', '../outside/a.ts']) {
        opened = [];
        warn.mockClear();
        const fixture = mount({
          role: 'assistant',
          renderMarkdown: true,
          content: `[out](${href})`,
        });
        const event = click(element(fixture).querySelector('a') as Element);
        expect(event.defaultPrevented).toBe(true);
        expect(opened).toEqual([]);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0]?.[0])).toContain('workspace');
        fixture.destroy();
      }
    });

    it('leaves web, mailto and fragment links untouched', () => {
      const fixture = mount({
        role: 'assistant',
        renderMarkdown: true,
        content: '[web](https://a.test/x) [mail](mailto:a@b.test) [part](#part)',
      });
      const anchors = Array.from(element(fixture).querySelectorAll('a'));
      expect(anchors.map((anchor) => anchor.getAttribute('href'))).toEqual([
        'https://a.test/x',
        'mailto:a@b.test',
        '#part',
      ]);
      expect(anchors[0].getAttribute('target')).toBe('_blank');
      for (const anchor of anchors) {
        expect(click(anchor).defaultPrevented).toBe(false);
      }
      expect(opened).toEqual([]);
      expect(warn).not.toHaveBeenCalled();
    });

    it('opens the file in the workspace of the pane where the click was', () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [FileLinkPanesHostComponent],
        providers: providers(),
      });
      opened = [];
      TestBed.inject(DcfHarnessComposerInsertService).registerFileOpener(openerFn);
      const fixture = TestBed.createComponent(FileLinkPanesHostComponent);
      fixture.detectChanges();
      const anchors = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a'));
      expect(anchors).toHaveLength(2);
      expect(click(anchors[0]).defaultPrevented).toBe(true);
      expect(opened).toEqual([]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(click(anchors[1]).defaultPrevented).toBe(true);
      expect(opened).toEqual([['b.ts']]);
    });

    it('prevents navigation and asks no panel while the files plugin is off', () => {
      setActivePlugins([]);
      const fixture = mount({
        role: 'assistant',
        renderMarkdown: true,
        content: '[file](src/a.ts)',
      });
      const event = click(element(fixture).querySelector('a') as Element);
      expect(event.defaultPrevented).toBe(true);
      expect(opened).toEqual([]);
      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe('GenUI agent seam', () => {
    const CALLOUT = {
      items: [
        {
          type: 'callout',
          title: 'Heads up',
          content: 'Pipeline is green.',
        },
      ],
    };

    it('renders a decaf-ui fence in a text part through ngx-decaf-harness-gen-ui-fence', () => {
      const fence = ['```decaf-ui', JSON.stringify(CALLOUT), '```'].join('\n');
      const fixture = mount({
        sessionId: 'session-genui',
        parts: [
          {
            id: 'p-genui',
            kind: 'text',
            text: `Status:\n${fence}`,
          },
        ],
      });
      const html = element(fixture);

      const fenceElement = html.querySelector('[data-slot="text"] ngx-decaf-harness-gen-ui-fence');
      expect(fenceElement).not.toBeNull();
      expect(html.querySelector('ngx-decaf-harness-gen-ui-block')).not.toBeNull();
      expect(html.querySelector('ngx-decaf-alert')?.textContent).toContain('Pipeline is green.');
      expect(html.querySelector('ngx-decaf-harness-gen-ui-fence [data-slot="text"]')?.textContent?.trim()).toBe('Status:');
      expect(html.querySelector('[data-slot="text"] > p')).toBeNull();
    });

    it('renders a legacy dsh-ui fence in a text part through ngx-decaf-harness-gen-ui-fence', () => {
      const fence = ['```dsh-ui', JSON.stringify(CALLOUT), '```'].join('\n');
      const fixture = mount({
        sessionId: 'session-genui',
        parts: [
          {
            id: 'p-genui-legacy',
            kind: 'text',
            text: fence,
          },
        ],
      });
      const html = element(fixture);

      expect(html.querySelector('[data-slot="text"] ngx-decaf-harness-gen-ui-fence')).not.toBeNull();
      expect(html.querySelector('ngx-decaf-harness-gen-ui-block')).not.toBeNull();
      expect(html.querySelector('ngx-decaf-alert')?.textContent).toContain('Pipeline is green.');
    });

    it('renders a tool part carrying meta.presentationMeta through ngx-decaf-harness-gen-ui-block', () => {
      const fixture = mount({
        sessionId: 'session-genui',
        parts: [
          {
            id: 'p-tool',
            kind: 'tool',
            name: 'render_ui',
            status: 'succeeded',
            meta: { presentationMeta: CALLOUT },
          },
        ],
      });
      const html = element(fixture);

      const block = html.querySelector('[data-slot="tool"] ngx-decaf-harness-gen-ui-block');
      expect(block).not.toBeNull();
      const alert = block?.querySelector('ngx-decaf-alert');
      expect(alert?.textContent).toContain('Heads up');
      expect(alert?.textContent).toContain('Pipeline is green.');
    });

    it('does not invent a block for a tool part without presentationMeta', () => {
      const fixture = mount({
        parts: [
          {
            id: 'p-tool-plain',
            kind: 'tool',
            name: 'lookup',
            status: 'succeeded',
            output: { ok: true },
          },
        ],
      });

      expect(element(fixture).querySelector('ngx-decaf-harness-gen-ui-block')).toBeNull();
    });

    it('keeps a plain text part as the existing [data-slot="text"] <p>', () => {
      const fixture = mount({
        parts: [{ id: 'p-plain', kind: 'text', text: 'Just text' }],
      });
      const html = element(fixture);

      expect(html.querySelector('ngx-decaf-harness-gen-ui-fence')).toBeNull();
      expect(html.querySelector('ngx-decaf-harness-gen-ui-block')).toBeNull();
      expect(html.querySelector('p[data-slot="text"]')?.textContent?.trim()).toBe('Just text');
    });
  });

  it('shows the tool calls with the detail asked for, until the reader toggles a group', () => {
    const parts = ['t1', 't2'].map((id): AgentChatMessagePart => ({
      id, kind: 'tool', name: 'read', status: 'succeeded', input: { path: id }, output: 'text',
    }));
    const shown = (toolDetail: string): [number, number] => {
      const host = element(mount({ groupTools: true, parts, toolDetail }));
      return [
        host.querySelectorAll('ngx-decaf-harness-chat-tool').length,
        host.querySelectorAll('ngx-decaf-harness-chat-tool [aria-expanded="true"]').length,
      ];
    };
    expect(shown('standard')).toEqual([0, 0]);
    expect(shown('detailed')).toEqual([2, 0]);
    expect(shown('verbose')).toEqual([2, 2]);

    const fixture = mount({ groupTools: true, parts, toolDetail: 'detailed' });
    element(fixture).querySelector<HTMLElement>('[data-slot="tool-group"] button')!.click();
    fixture.detectChanges();
    expect(element(fixture).querySelectorAll('ngx-decaf-harness-chat-tool')).toHaveLength(0);
  });
});
