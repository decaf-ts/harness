/**
 * @module harness-chat/ui/components/chat/chat.component.spec
 * @summary The chat alone, with a host written in the test: what it renders, what every gesture asks the
 * host to do, the approvals, the secret form, the column width and the message ids of Fork and Roll back.
 */
import { ElementRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { getNgxToast, NgxTranslateService } from '@decaf-ts/for-angular';
import { TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';
import { DcfHarnessComposerInsertService, HarnessPreferencesService } from '@decaf-ts/harness-core/ui/common';
import { sessionTranscript } from '@decaf-ts/harness-workspaces/ui/shell';
import { projectSessionTurns } from '@decaf-ts/harness/shared';
import { GENERAL_VALUES } from '@harness/testing/general-values';
import { AGENT_COMMAND_TRANSPORT } from '../../tokens/agent-chat.tokens';
import { AgentChatService } from '../../services/AgentChatService';
import type { AgentChatMessageView } from '../../../shared/types';
import { DcfHarnessChatMessageActionsComponent } from '../message-actions/message-actions.component';
import { DcfHarnessChatConversationComponent } from '../conversation/conversation.component';
import { DcfHarnessChatModelSelectorComponent } from '../model-selector/model-selector.component';
import { CHAT_WIDTH_STORAGE_KEY, DcfHarnessChatComponent } from './chat.component';
import { harnessWorkspaceChatTheme } from './theme';
import { setupChat } from './testing';

const COMMAND_TRANSPORT = {
  list: vi.fn(async () => []),
  execute: vi.fn(),
  recordFeedback: vi.fn(),
  downloadExport: vi.fn(),
  onCatalogChange: vi.fn(() => () => undefined),
};

/** Handlers the template binds to the message actions. */
interface MessageHandlers {
  handleFork(message: AgentChatMessageView): void;
  handleRollback(message: AgentChatMessageView): void;
  handleRewindConfirm(): Promise<void>;
}

function message(role: AgentChatMessageView['role'], id: string, durableId?: string): AgentChatMessageView {
  return { id, role, content: id, attachments: [], knowledgeSourceIds: [], createdAt: '', durableId };
}

describe('DcfHarnessChatComponent message ids', () => {
  const page = {
    activeSessionId: signal('session-1'),
    pendingApproval: signal(null),
    forkFromMessage: vi.fn(),
    rollbackToMessage: vi.fn(),
  };
  const messages = signal<AgentChatMessageView[]>([]);
  let component: MessageHandlers;

  beforeEach(() => {
    vi.clearAllMocks();
    page.rollbackToMessage.mockReset().mockResolvedValue('child');
    page.activeSessionId.set('session-1');
    TestBed.configureTestingModule({
      providers: [
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
        { provide: HarnessPreferencesService, useValue: { generalDefaults: GENERAL_VALUES, general: signal({ ...GENERAL_VALUES }) } },
        { provide: AGENT_COMMAND_TRANSPORT, useValue: COMMAND_TRANSPORT },
        {
          provide: AgentChatService,
          useValue: { messages, running: signal(false), error: signal(null), sessionId: 'session-1' },
        },
      ],
    });
    component = TestBed.runInInjectionContext(() =>
      Object.assign(new DcfHarnessChatComponent(), { host: () => ({ ...page, sessionId: page.activeSessionId }) })
    ) as unknown as MessageHandlers;
  });

  it('sends the durable ids of live messages, across a stopped turn', async () => {
    const [first, last] = [message('assistant', 'run-1', 'event-3'), message('assistant', 'run-3', 'event-20')];
    messages.set([
      message('user', 'client-1', 'user-1'),
      first,
      message('user', 'client-2', 'user-2'),
      message('error', 'run-2'),
      message('user', 'client-3', 'user-3'),
      last,
    ]);

    component.handleFork(last);
    component.handleRollback(first);
    await component.handleRewindConfirm();

    expect(page.forkFromMessage).toHaveBeenCalledWith('session-1', 'event-20');
    expect(page.rollbackToMessage).toHaveBeenCalledWith('session-1', 'event-3');
  });

  it('forks a stopped live reply, which the server never stored, at the message that opened its turn', () => {
    const stopped = message('assistant', 'run-2');
    messages.set([
      message('user', 'client-1', 'user-1'),
      message('assistant', 'run-1', 'event-3'),
      message('user', 'client-2', 'user-2'),
      stopped,
    ]);

    component.handleFork(stopped);

    expect(page.forkFromMessage).toHaveBeenCalledWith('session-1', 'user-2');
  });

  it('sends the message ids of a reopened session', async () => {
    const reply = message('assistant', 'session-1:3');
    messages.set([message('user', 'user-1'), reply, message('user', 'user-2')]);

    component.handleFork(reply);
    component.handleRollback(reply);
    await component.handleRewindConfirm();

    expect(page.forkFromMessage).toHaveBeenCalledWith('session-1', 'session-1:3');
    expect(page.rollbackToMessage).toHaveBeenCalledWith('session-1', 'session-1:3');
  });
});

describe('DcfHarnessChatComponent with any host', () => {
  let chat: Awaited<ReturnType<typeof setupChat>>;

  beforeEach(async () => {
    localStorage.removeItem(CHAT_WIDTH_STORAGE_KEY);
    chat = await setupChat({ fn: vi.fn });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', JSON.parse(readFileSync(join(process.cwd(), 'src/assets/i18n/en.json'), 'utf8')));
    translate.use('en');
  });

  afterEach(() => chat.destroy());

  const createChat = () => chat.create();
  const root = () => chat.root();
  const conversation = () =>
    chat.fixture.debugElement.query(By.directive(DcfHarnessChatConversationComponent))
      .componentInstance as DcfHarnessChatConversationComponent;

  it('C26 the chat renders and sends with any host', async () => {
    chat.sdkMessages.set([
      { id: 'u', role: 'user', parts: [{ type: 'text', text: 'question' }] },
      { id: 'a', role: 'assistant', parts: [{ type: 'text', text: 'answer' }] },
    ]);
    await chat.flush();
    const messages = root().querySelectorAll('ngx-decaf-harness-chat-message');
    expect(messages).toHaveLength(2);
    expect(root().textContent).toContain('question');
    expect(root().textContent).toContain('answer');
    chat.type('hello');
    chat.key('Enter');
    await chat.flush();
    expect(chat.host.sendMessage).toHaveBeenCalledTimes(1);
    expect(chat.host.sendMessage).toHaveBeenCalledWith('hello', [], false);
  });

  it('a host without openTalk draws no action', async () => {
    chat.sdkMessages.set([
      {
        id: 'a1',
        role: 'assistant',
        parts: [
          {
            type: 'tool-task_talk',
            toolName: 'task_talk',
            toolCallId: 'call-1',
            state: 'output-available',
            input: { agent: 'reviewer', message: 'Check the diff' },
            output: JSON.stringify({ asked: 'Code Reviewer', taskId: 'task-1', note: 'The answer arrives by itself.' }),
          },
        ],
      },
    ]);
    await chat.flush();
    const trigger = root().querySelector<HTMLButtonElement>('[data-slot="trigger"]')!;
    trigger.click();
    await chat.flush();
    expect(root().querySelector('[data-testid="chat-tool-open-talk"]')).toBeNull();

    const openTalk = vi.fn();
    chat.fixture.componentRef.setInput('host', { ...chat.host, openTalk });
    await chat.flush();
    const button = root().querySelector<HTMLElement>('[data-testid="chat-tool-open-talk"] button')!;
    expect(button).not.toBeNull();
    button.click();
    await chat.flush();
    expect(openTalk).toHaveBeenCalledExactlyOnceWith('task-1');
  });

  it('clears the composer after the first message of a new conversation gives it its id, and after the second', async () => {
    chat.host.sessionId.set(null);
    chat.service.sessionId = 'new-session';
    chat.host.sendMessage.mockImplementation(async () => {
      chat.host.sessionId.set('new-session');
    });
    chat.type('first message');
    chat.key('Enter');
    await chat.flush();
    expect(chat.host.sendMessage).toHaveBeenLastCalledWith('first message', [], false);
    expect(chat.textarea().value).toBe('');

    chat.type('second message');
    (root().querySelector('[data-action="send"] button') as HTMLButtonElement).click();
    await chat.flush();
    expect(chat.host.sendMessage).toHaveBeenLastCalledWith('second message', [], false);
    expect(chat.textarea().value).toBe('');
  });

  it('draws the page goal above the composer and delegates its verbs', async () => {
    expect(root().querySelector('[data-testid="workspace-goal-bar"]')).toBeNull();
    chat.host.goal.set({
      id: 'g1',
      revision: 1,
      objective: 'Ship the redesign',
      phase: 'active',
      maxGoalRounds: 4,
      roundsStarted: 0,
      createdAt: 1,
      updatedAt: 1,
      activation: 'armed',
    });
    await chat.flush();
    const bar = root().querySelector('[data-testid="workspace-goal-bar"]')!;
    const composer = root().querySelector('[data-testid="workspace-composer-card"]')!;
    expect(bar.textContent).toContain('Ongoing Goal');
    expect(bar.textContent).toContain('Ship the redesign');
    expect(bar.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const button = (name: string) =>
      [...bar.querySelectorAll('button')].find((entry) => entry.getAttribute('aria-label') === name);
    button('Pause goal')!.click();
    await chat.flush();
    expect(chat.host.pauseGoal).toHaveBeenCalledTimes(1);
    button('Edit goal')!.click();
    await chat.flush();
    const editor = root().querySelector<HTMLTextAreaElement>('ngx-decaf-harness-chat-goal-bar ngx-decaf-text-area textarea')!;
    editor.value = 'Ship v2';
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    await chat.flush();
    button('Save goal')!.click();
    await chat.flush();
    expect(chat.host.editGoal).toHaveBeenCalledWith('Ship v2');
    button('Clear goal')!.click();
    await chat.flush();
    expect(chat.host.clearGoal).toHaveBeenCalledTimes(1);
  });

  it('stacks every box above the composer in the shared dock, hidden goal included', async () => {
    const stack = root().querySelector('[data-testid="workspace-composer-dock"]')!;
    const goalDock = root().querySelector('[data-testid="workspace-goal-dock"]')!;
    const composer = root().querySelector('[data-testid="workspace-composer-card"]')!;
    expect(stack.contains(composer)).toBe(false);
    expect(stack.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(goalDock.classList.contains('hidden')).toBe(true);
    chat.host.goal.set({
      id: 'g1',
      revision: 1,
      objective: 'Ship the redesign',
      phase: 'active',
      maxGoalRounds: 4,
      roundsStarted: 0,
      createdAt: 1,
      updatedAt: 1,
      activation: 'armed',
    });
    chat.host.approvalSecret.set('token');
    chat.host.pendingQuestion.set({
      id: 'q1',
      sessionId: 's',
      kind: 'question',
      status: 'pending',
      payload: { questions: [{ question: 'Which colour?', options: [{ label: 'red' }] }] },
      createdAt: 1,
      updatedAt: 1,
    });
    await chat.flush();
    await chat.flush();
    expect(goalDock.classList.contains('hidden')).toBe(false);
    const docks = [...stack.children] as HTMLElement[];
    expect(docks).toHaveLength(3);
    expect(docks[0]).toBe(root().querySelector('[data-testid="workspace-question-dock"]'));
    expect(docks[1]).toBe(root().querySelector('[data-testid="workspace-approval-secret"]')!.parentElement);
    expect(docks[2]).toBe(goalDock);
    for (const dock of docks) {
      for (const token of harnessWorkspaceChatTheme.dockBox.split(' ')) {
        expect(dock.classList.contains(token)).toBe(true);
      }
    }
    const form = root().querySelector<HTMLFormElement>('[data-testid="workspace-approval-secret"]')!;
    expect(form.querySelector('button')!.classList.contains('ml-auto')).toBe(true);
  });

  it('shows goal and schedule messages as collapsible trigger notices, not user text', async () => {
    const events = [
      { id: 's:1', sessionId: 's', seq: 1, type: 'turn/start', ts: 1, payload: { turnId: 't1', inputId: 'goal-round-goal-1-1' } },
      { id: 's:2', sessionId: 's', seq: 2, type: 'user/message', ts: 2, payload: {
        id: 'goal-round-goal-1-1',
        role: 'user',
        content: '<goal_round>\nObjective: visible only when expanded\n</goal_round>',
        source: { kind: 'goal', goalId: 'goal-1', revision: 1, round: 1 },
      } },
      { id: 's:3', sessionId: 's', seq: 3, type: 'assistant/message', ts: 3, payload: {
        message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: 'Round done.' }] },
      } },
      { id: 's:4', sessionId: 's', seq: 4, type: 'turn/end', ts: 4, payload: { turnId: 't1', status: 'done' } },
      { id: 's:5', sessionId: 's', seq: 5, type: 'turn/start', ts: 5, payload: { turnId: 't2', inputId: 'schedule-message-s-1-100' } },
      { id: 's:6', sessionId: 's', seq: 6, type: 'user/message', ts: 6, payload: {
        id: 'schedule-message-s-1-100',
        role: 'user',
        content: '<scheduled_task>\nTitle: "Daily"\n</scheduled_task>',
        source: { kind: 'schedule', scheduleId: 's-1', occurrenceAt: 100 },
      } },
      { id: 's:7', sessionId: 's', seq: 7, type: 'assistant/message', ts: 7, payload: {
        message: { id: 'a2', role: 'assistant', content: [{ type: 'text', text: 'Scheduled done.' }] },
      } },
      { id: 's:8', sessionId: 's', seq: 8, type: 'turn/end', ts: 8, payload: { turnId: 't2', status: 'done' } },
      { id: 's:9', sessionId: 's', seq: 9, type: 'user/message', ts: 9, payload: {
        id: 'u-1', role: 'user', content: 'Human message', source: { kind: 'user' },
      } },
    ];
    chat.sdkMessages.set(sessionTranscript(events as any).messages as any);
    await chat.flush();
    const triggers = [...root().querySelectorAll<HTMLElement>('[data-testid="workspace-turn-trigger"]')];
    expect(triggers).toHaveLength(2);
    expect(triggers[0].textContent).toContain('Continuing goal');
    expect(triggers[1].textContent).toContain('Automation task');
    expect(root().textContent).not.toContain('visible only when expanded');
    expect(root().textContent).not.toContain('<scheduled_task>');
    expect(root().textContent).toContain('Human message');
    expect(root().querySelectorAll('ngx-decaf-harness-chat-message')).toHaveLength(3);

    const button = triggers[0].querySelector<HTMLButtonElement>('button')!;
    const controls = button.getAttribute('aria-controls')!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(controls).toBeTruthy();
    expect(root().querySelector(`[id="${controls}"]`)).toBeNull();
    button.click();
    await chat.flush();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const body = root().querySelector<HTMLElement>(`[id="${controls}"]`);
    expect(body).not.toBeNull();
    expect(body!.textContent).toContain('This notification triggered this response.');
    expect(body!.textContent).toContain('visible only when expanded');
    expect(triggers[1].querySelector('button')!.getAttribute('aria-expanded')).toBe('false');
  });

  it('draws a queued mention as the same coloured link and opens its file', async () => {
    const insert = TestBed.inject(DcfHarnessComposerInsertService);
    const open = vi.fn();
    const dispose = insert.registerFileOpener(open);
    try {
      chat.host.queued.set([{ id: 'q1', text: 'see @README.md and @src/wiki/' }]);
      await chat.flush();
      const bubble = root().querySelector('[data-testid="workspace-queued-message"]')!;
      const rendered = Array.from(bubble.querySelectorAll<HTMLElement>('[data-slot="link"]'));

      expect(rendered.map((link) => link.textContent?.trim())).toEqual(['@README.md', '@src/wiki/']);
      rendered[0]!.click();
      expect(open).toHaveBeenCalledWith('README.md');
    } finally {
      dispose();
    }
  });

  describe('Stop', () => {
    const stop = () => root().querySelector('[data-action="stop"] button') as HTMLButtonElement;
    const escape = (target: Element = chat.textarea(), init: KeyboardEventInit = {}) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init }));

    it('says that it is stopping, and takes no second click', async () => {
      chat.service.running.set(true);
      await chat.flush();
      stop().click();
      expect(chat.service.cancel).toHaveBeenCalledTimes(1);
      chat.service.stopping.set(true);
      await chat.flush();
      expect(root().querySelector('ngx-decaf-harness-chat-thinking-message')?.textContent).toContain('Stopping…');
      expect(root().querySelector('[data-action="stop"]')?.getAttribute('data-stopping')).toBe('true');
      stop().click();
      expect(chat.service.cancel).toHaveBeenCalledTimes(1);
    });

    it('is Escape twice inside the chat, for the same turn', async () => {
      escape();
      escape();
      expect(chat.service.cancel).not.toHaveBeenCalled();
      chat.service.running.set(true);
      await chat.flush();
      escape();
      expect(chat.service.cancel).not.toHaveBeenCalled();
      escape();
      expect(chat.service.cancel).toHaveBeenCalledTimes(1);
      // Two presses are used up: a third one begins again.
      escape();
      expect(chat.service.cancel).toHaveBeenCalledTimes(1);
      escape(chat.textarea(), { repeat: true });
      expect(chat.service.cancel).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['another key between', () => { escape(); chat.key('a'); escape(); }],
      ['a modifier', () => { escape(); escape(chat.textarea(), { shiftKey: true }); }],
      ['another turn', () => { escape(); chat.host.turns.set([{ turnId: 'next', usage: {}, entries: [] }]); escape(); }],
      ['a press that closed something', () => {
        const close = (event: Event) => event.preventDefault();
        chat.textarea().addEventListener('keydown', close);
        escape(); escape();
        chat.textarea().removeEventListener('keydown', close);
      }],
      ['a dialog', () => {
        const dialog = document.createElement('div');
        dialog.setAttribute('role', 'dialog');
        root().firstElementChild!.append(dialog);
        escape(dialog); escape(dialog);
        dialog.remove();
      }],
      ['a question that waits', () => { chat.host.pendingQuestion.set({ id: 'q', kind: 'question', payload: { questions: [] } }); escape(); escape(); }],
      ['too slow', () => {
        escape();
        const late = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
        Object.defineProperty(late, 'timeStamp', { value: late.timeStamp + 600 });
        chat.textarea().dispatchEvent(late);
      }],
    ])('does not stop with %s', async (_name, press) => {
      chat.service.running.set(true);
      await chat.flush();
      press();
      expect(chat.service.cancel).not.toHaveBeenCalled();
    });
  });

  it('resumes following after a composer send', async () => {
    const follow = vi.spyOn(conversation(), 'followLatest');
    chat.type('hello');
    chat.key('Enter');
    await chat.flush();
    expect(chat.host.sendMessage).toHaveBeenCalledTimes(1);
    expect(follow).toHaveBeenCalledTimes(1);
  });

  it('binds the host session id to the conversation and resets follow when it changes', async () => {
    chat.host.sessionId.set('session-a');
    chat.sdkMessages.set([
      { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'question' }] },
      { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'answer' }] },
    ]);
    await chat.flush();
    const view = conversation();
    expect(view.sessionId()).toBe('session-a');
    view.scrolledUp.set(true);
    view.unread.set(true);

    chat.host.sessionId.set('session-b');
    await chat.flush();
    expect(view.sessionId()).toBe('session-b');
    expect(view.scrolledUp()).toBe(false);
    expect(view.unread()).toBe(false);
  });

  it.each([
    ['stops following on a mark far from the end', -600, 200, true],
    ['keeps following on a mark whose jump lands at the end', 200, 800, false],
  ])('navigation rail: %s', async (_name, markTop, landing, scrolledUp) => {
    chat.host.sessionId.set('session-a');
    chat.sdkMessages.set([
      { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'question' }] },
      { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'answer' }] },
    ]);
    await chat.flush();
    const view = conversation();
    const transcript = root().querySelector('[data-slot="transcript"]') as HTMLElement;
    Object.defineProperty(transcript, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(transcript, 'clientHeight', { value: 200, configurable: true });
    view.scrollToBottom();
    transcript.scrollTop = 800;
    const scrollTo = vi.fn();
    Object.defineProperty(transcript, 'scrollTo', { value: scrollTo, configurable: true });
    const anchor = document.createElement('div');
    anchor.setAttribute('data-nav-id', 'u1');
    root().insertBefore(anchor, root().firstChild);
    vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue({ top: markTop } as DOMRect);
    vi.spyOn(transcript, 'getBoundingClientRect').mockReturnValue({ top: 0 } as DOMRect);

    (chat.fixture.componentInstance as unknown as { handleNavigateToMessage(id: string): void })
      .handleNavigateToMessage('u1');

    expect(view.scrolledUp()).toBe(scrolledUp);
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ top: landing }));
    anchor.remove();
  });

  it('C27 approval answers: allow, deny with text, text kept across a poll', async () => {
    const request = () => ({ id: 'a1', sessionId: 's', kind: 'approval', status: 'pending', payload: { toolName: 'shell', arguments: { command: 'ls' } }, createdAt: 1, updatedAt: 1 });
    chat.host.pendingApproval.set(request());
    await chat.flush();
    const rows = () => Array.from(root().querySelectorAll<HTMLElement>('[data-terminal-approval-option]'));
    rows()[0].click();
    await chat.flush();
    expect(chat.host.answerApproval).toHaveBeenCalledExactlyOnceWith('a1', true, undefined);

    chat.host.answerApproval.mockClear();
    chat.host.pendingApproval.set(null);
    await chat.flush();
    chat.host.pendingApproval.set(request());
    await chat.flush();
    const input = root().querySelector('[data-terminal-approval-input] input') as HTMLInputElement;
    input.value = 'use pnpm';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await chat.flush();
    chat.host.pendingApproval.set(request());
    await chat.flush();
    expect(input.value).toBe('use pnpm');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await chat.flush();
    expect(chat.host.answerApproval).toHaveBeenCalledExactlyOnceWith('a1', false, 'use pnpm');
  });

  it.each(['token', 'pin'] as const)('C28 the secret form saves through the host: %s', async (secret) => {
    chat.host.approvalSecret.set(secret);
    await chat.flush();
    const form = root().querySelector<HTMLFormElement>('[data-testid="workspace-approval-secret"]')!;
    expect(form.querySelector(secret === 'pin' ? 'ngx-decaf-harness-pin' : 'label')).toBeTruthy();
    const input = form.querySelector('input')!;
    input.value = '1234';
    if (secret === 'pin') input.dispatchEvent(new Event('input', { bubbles: true }));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(chat.host.submitApprovalSecret).toHaveBeenCalledExactlyOnceWith('1234');
  });

  it('takes a PIN of unknown length in a plain box', async () => {
    chat.host.approvalPinLength.set(0);
    chat.host.approvalSecret.set('pin');
    await chat.flush();
    const form = root().querySelector<HTMLFormElement>('[data-testid="workspace-approval-secret"]')!;
    expect(form.querySelector('ngx-decaf-pin')).toBeNull();
    const input = form.querySelector('input')!;
    input.value = 'an old long PIN';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(chat.host.submitApprovalSecret).toHaveBeenCalledExactlyOnceWith('an old long PIN');
  });

  it('C29 every choice of the user calls its host action once', async () => {
    chat.sdkMessages.set([
      { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'one' }] },
      { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'two' }] },
      { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'three' }] },
    ]);
    chat.host.sessionId.set('s1');
    await chat.flush();
    const selector = chat.fixture.debugElement.query(By.directive(DcfHarnessChatModelSelectorComponent)).componentInstance;
    const model = { id: 'm', name: 'M', providerId: 'p' };
    const favorite = { providerId: 'p', modelId: 'm' };
    const actions = chat.fixture.debugElement
      .queryAll(By.directive(DcfHarnessChatMessageActionsComponent))
      .map((entry) => entry.componentInstance)
      .find((entry) => entry.role() === 'assistant');
    const table: Array<[() => void, keyof typeof chat.host, unknown[]]> = [
      [() => selector.modelChange.emit(model), 'selectModel', [model]],
      [() => selector.providerPickEvent.emit('p'), 'selectProvider', ['p']],
      [() => selector.effortChange.emit(undefined), 'selectEffort', [null]],
      [() => selector.fastModeChange.emit(true), 'selectFastMode', [true]],
      [() => selector.autoCompactChange.emit('1m'), 'selectAutoCompact', ['1m']],
      [() => selector.favoriteToggleEvent.emit(favorite), 'toggleFavorite', [favorite]],
      [
        () => {
          actions.rollback.emit('a1');
          chat.fixture.detectChanges();
          root().querySelector<HTMLElement>('[data-testid="rewind-dialog-confirm"] button')!.click();
        },
        'rollbackToMessage',
        ['s1', 'a1'],
      ],
      [() => actions.fork.emit('a1'), 'forkFromMessage', ['s1', 'a1']],
    ];
    for (const [gesture, action, args] of table) {
      gesture();
      await chat.flush();
      expect(chat.host[action], action).toHaveBeenCalledExactlyOnceWith(...args);
    }
  });

  describe('asks before a rewind', () => {
    const toast = vi.fn();
    const get = (id: string) => root().querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const button = (id: string) => get(`rewind-dialog-${id}`)!.querySelector('button')!;
    const question = () => get('rewind-dialog-facts');
    const conversation = [
      { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'one' }] },
      { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'two' }] },
      { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'three' }] },
    ];
    /** Emits the click of "Roll back to here" of one reply. */
    const ask = async (index = 0) => {
      chat.fixture.debugElement
        .queryAll(By.directive(DcfHarnessChatMessageActionsComponent))
        .map((entry) => entry.componentInstance)
        .filter((entry) => entry.role() === 'assistant')
        [index].rollback.emit('');
      await chat.flush();
    };

    beforeEach(async () => {
      chat.sdkMessages.set(conversation);
      chat.host.sessionId.set('s1');
      vi.spyOn(getNgxToast(), 'error').mockImplementation(toast as never);
      toast.mockClear();
      await chat.flush();
    });

    afterEach(() => vi.restoreAllMocks());

    it.each<[string, () => void]>([
      ['Cancel', () => button('cancel').click()],
      ['the close button', () => get('dialog-close')!.querySelector('button')!.click()],
      ['Escape', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))],
      ['a click on the mask', () => get('dialog-dialog')!.parentElement!.click()],
    ])('does nothing when the question closes with %s', async (_name, close) => {
      await ask();
      expect(question()).not.toBeNull();
      expect(chat.host.rollbackToMessage).not.toHaveBeenCalled();
      close();
      await chat.flush();
      expect(question()).toBeNull();
      expect(chat.host.rollbackToMessage).not.toHaveBeenCalled();
      // Asked again: the refusal leaves nothing locked.
      await ask();
      expect(question()).not.toBeNull();
    });

    it('rewinds once, busy until it ends, however many clicks come', async () => {
      let finish!: (value: undefined) => void;
      chat.host.rollbackToMessage.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      await ask();
      await ask();
      expect(root().querySelectorAll('[data-testid="rewind-dialog-facts"]')).toHaveLength(1);
      const confirm = button('confirm');
      confirm.click();
      confirm.click();
      await chat.flush();
      expect([button('confirm').disabled, button('cancel').disabled]).toEqual([true, true]);
      expect(get('rewind-dialog-confirm')!.querySelector('ngx-decaf-spinner')).not.toBeNull();
      // It stays open while it runs, so it does not look cancelled, and nothing else is asked.
      get('dialog-close')!.querySelector('button')!.click();
      await chat.flush();
      await ask();
      expect(root().querySelectorAll('[data-testid="rewind-dialog-facts"]')).toHaveLength(1);
      finish(undefined);
      await chat.flush();
      expect(chat.host.rollbackToMessage).toHaveBeenCalledExactlyOnceWith('s1', 'a1');
      expect(question()).toBeNull();
      await ask();
      expect(question()).not.toBeNull();
    });

    it('closes the question when the rewind ends', async () => {
      await ask();
      button('confirm').click();
      await chat.flush();
      expect(question()).toBeNull();
      expect(toast).not.toHaveBeenCalled();
    });

    it('asks with the same text for a normal reply and for one stopped after a stored tool step', async () => {
      // The id came with the tool step; the text that followed was stopped and never stored.
      const stopped = {
        id: 'a2',
        role: 'assistant',
        metadata: { durableId: 'event-7' },
        parts: [
          { type: 'dynamic-tool', toolName: 'shell', toolCallId: 't1', state: 'output-available', input: {}, output: 'ok' },
          { type: 'text', text: 'half a sen' },
        ],
      };
      chat.sdkMessages.set([...conversation, stopped, { id: 'u3', role: 'user', parts: [{ type: 'text', text: 'four' }] }]);
      await chat.flush();
      const texts: string[] = [];
      for (const [index, reply] of ['two', 'half a sen'].entries()) {
        await ask(index);
        expect(get('rewind-dialog-reply')!.textContent).toBe(reply);
        texts.push(question()!.textContent!);
        button('cancel').click();
        await chat.flush();
      }
      expect(texts[0]).toContain('Everything saved up to this reply');
      expect(texts[1]).toBe(texts[0]);
    });

    it.each<[string, () => void]>([
      ['another session opened', () => chat.host.sessionId.set('s2')],
      ['the reply is gone', () => chat.sdkMessages.set(conversation.slice(0, 1))],
      ['a turn started', () => chat.service.running.set(true)],
    ])('rewinds nothing when the conversation changed while it asked: %s', async (_name, change) => {
      await ask();
      change();
      await chat.flush();
      button('confirm').click();
      await chat.flush();
      expect(chat.host.rollbackToMessage).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledExactlyOnceWith('rewind.confirm.changed');
      expect(question()).toBeNull();
    });

    it('says why a rewind failed, and can be asked again', async () => {
      chat.host.rollbackToMessage.mockRejectedValueOnce(new Error('offline'));
      await ask();
      button('confirm').click();
      await chat.flush();
      expect(toast).toHaveBeenCalledExactlyOnceWith('offline');
      expect(question()).toBeNull();
      await ask();
      button('confirm').click();
      await chat.flush();
      expect(chat.host.rollbackToMessage).toHaveBeenCalledTimes(2);
    });

    it('does not ask while a turn runs, for a reply nothing follows, nor for a fork', async () => {
      chat.service.running.set(true);
      await ask();
      expect(question()).toBeNull();
      chat.service.running.set(false);
      chat.sdkMessages.set(conversation.slice(0, 2));
      await chat.flush();
      await ask();
      expect(question()).toBeNull();
      const actions = chat.fixture.debugElement
        .queryAll(By.directive(DcfHarnessChatMessageActionsComponent))
        .find((entry) => entry.componentInstance.role() === 'assistant')!.componentInstance;
      actions.fork.emit('a1');
      await chat.flush();
      expect(question()).toBeNull();
      expect(chat.host.forkFromMessage).toHaveBeenCalledTimes(1);
    });
  });

  describe('question of the agent', () => {
    const toast = vi.fn();
    const ONE = { question: 'Which colour?', header: 'Colour', options: [{ label: 'blue', description: 'cold' }, { label: 'red' }] };
    const MANY = { question: 'Which files?', multiSelect: true, options: [{ label: 'a.ts' }, { label: 'b.ts' }, { label: 'c.ts' }] };
    const FREE = { question: 'Which name?' };
    const asked = (id: string, questions: unknown[], createdAt = 1) => ({
      id, sessionId: 's', kind: 'question', status: 'pending', payload: { questions }, createdAt, updatedAt: createdAt,
    });
    const approval = (createdAt: number) => ({
      id: 'ap', sessionId: 's', kind: 'approval', status: 'pending', payload: { toolName: 'shell', arguments: { command: 'ls' } }, createdAt, updatedAt: createdAt,
    });
    const card = () => root().querySelector<HTMLElement>('ngx-decaf-terminal-question');
    const rows = () => [...card()!.querySelectorAll<HTMLElement>('[data-terminal-question-option]')];
    const pick = async (index: number) => {
      const row = rows()[index];
      (row.querySelector('button') ?? row).click();
      await chat.flush();
    };
    const type = async (index: number, value: string) => {
      const input = card()!.querySelectorAll<HTMLInputElement>('[data-terminal-question-input] input')[index];
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await chat.flush();
      return input;
    };
    const submit = () => card()!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const dismiss = () => [...card()!.querySelectorAll('button')].find((entry) => /dismiss/i.test(entry.textContent!))!;
    const show = async (value: unknown) => {
      chat.host.pendingQuestion.set(value);
      await chat.flush();
    };

    beforeEach(() => {
      vi.spyOn(getNgxToast(), 'error').mockImplementation(toast as never);
      toast.mockClear();
    });

    afterEach(() => vi.restoreAllMocks());

    it('draws it in the dock of the approvals and sends the choice', async () => {
      await show(asked('q1', [ONE]));
      const dock = root().querySelector('[data-testid="workspace-question-dock"]')!;
      for (const token of harnessWorkspaceChatTheme.dockBox.split(' ')) {
        expect(dock.classList.contains(token)).toBe(true);
      }
      expect(dock.classList.contains('backdrop-blur-sm')).toBe(false);
      expect(card()!.textContent).toContain('Which colour?');
      expect(card()!.textContent).toContain('cold');
      await pick(1);
      expect(chat.host.answerQuestion).not.toHaveBeenCalled();
      submit().click();
      await chat.flush();
      expect(chat.host.answerQuestion).toHaveBeenCalledExactlyOnceWith('q1', { answers: [{ selected: ['red'] }] });
      expect(document.activeElement).toBe(chat.textarea());
    });

    it('sends several questions at once, in order: one choice, many choices and a typed answer', async () => {
      await show(asked('q1', [ONE, MANY, FREE]));
      await pick(0);
      await pick(2);
      await pick(4);
      submit().click();
      await chat.flush();
      // One question has no answer yet.
      expect(chat.host.answerQuestion).not.toHaveBeenCalled();
      expect(card()!.querySelector('[data-terminal-question-error]')).not.toBeNull();
      await type(2, ' orion ');
      submit().click();
      await chat.flush();
      expect(chat.host.answerQuestion).toHaveBeenCalledExactlyOnceWith('q1', {
        answers: [{ selected: ['blue'] }, { selected: ['a.ts', 'c.ts'] }, { selected: [], custom: 'orion' }],
      });
    });

    it('sends the typed text instead of an option, on Enter, kept when a poll brings the same question', async () => {
      await show(asked('q1', [ONE]));
      const input = await type(0, 'green');
      await show(asked('q1', [ONE]));
      expect(input.value).toBe('green');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await chat.flush();
      expect(chat.host.answerQuestion).toHaveBeenCalledExactlyOnceWith('q1', { answers: [{ selected: [], custom: 'green' }] });
    });

    it('cancels without an answer', async () => {
      await show(asked('q1', [ONE]));
      dismiss().click();
      await chat.flush();
      expect(chat.host.answerQuestion).toHaveBeenCalledExactlyOnceWith('q1', null);
    });

    it('answers once: the card is off while the answer is on its way', async () => {
      let finish!: () => void;
      chat.host.answerQuestion.mockReturnValue(new Promise((resolve) => (finish = () => resolve())));
      await show(asked('q1', [ONE]));
      await pick(0);
      submit().click();
      submit().click();
      await chat.flush();
      expect(submit().disabled).toBe(true);
      dismiss().click();
      finish();
      await chat.flush();
      expect(chat.host.answerQuestion).toHaveBeenCalledTimes(1);
      expect(submit().disabled).toBe(false);
    });

    it('does not spend the second click of a double click on the next question', async () => {
      const press = (detail: number) => {
        dismiss().dispatchEvent(new MouseEvent('mousedown', { bubbles: true, detail }));
        dismiss().click();
      };
      chat.host.answerQuestion.mockImplementation(async () => chat.host.pendingQuestion.set(asked('q2', [FREE], 2)));
      await show(asked('q1', [ONE]));
      press(1);
      await chat.flush();
      expect(card()!.textContent).toContain('Which name?');
      press(2);
      await chat.flush();
      expect(chat.host.answerQuestion).toHaveBeenCalledExactlyOnceWith('q1', null);
      press(1);
      await chat.flush();
      expect(chat.host.answerQuestion).toHaveBeenLastCalledWith('q2', null);
    });

    it('says why an answer was refused and keeps what was chosen', async () => {
      chat.host.answerQuestion.mockRejectedValueOnce(new Error('offline'));
      await show(asked('q1', [ONE]));
      await type(0, 'green');
      submit().click();
      await chat.flush();
      expect(toast).toHaveBeenCalledExactlyOnceWith('offline');
      expect(card()!.querySelector<HTMLInputElement>('[data-terminal-question-input] input')!.value).toBe('green');
      submit().click();
      await chat.flush();
      expect(chat.host.answerQuestion).toHaveBeenCalledTimes(2);
    });

    it('shows a question that was already waiting when the chat opens', async () => {
      await show(asked('q1', [ONE]));
      const again = chat.create();
      await again.whenStable();
      again.detectChanges();
      expect(again.nativeElement.querySelector('ngx-decaf-terminal-question')?.textContent).toContain('Which colour?');
    });

    it('shows one request at a time, the oldest first, and an approval first on a tie', async () => {
      const approvalCard = () => root().querySelector('ngx-decaf-terminal-approval');
      const shown = () => [!!approvalCard(), !!card()];
      await show(asked('q1', [ONE], 5));
      chat.host.pendingApproval.set(approval(4));
      await chat.flush();
      expect(shown()).toEqual([true, false]);
      chat.host.pendingApproval.set(approval(5));
      await chat.flush();
      expect(shown()).toEqual([true, false]);
      chat.host.pendingApproval.set(approval(6));
      await chat.flush();
      expect(shown()).toEqual([false, true]);
      await show(null);
      expect(shown()).toEqual([true, false]);
    });

    it.each([[undefined], ['text'], [[]]])('draws no card for a question with nothing to ask: %j', async (questions) => {
      await show(asked('q1', questions as unknown[]));
      expect(card()).toBeNull();
    });
  });

  describe('failed turn', () => {
    const user = (id: string, text: string) => ({ id, role: 'user', parts: [{ type: 'text', text }] });
    const failure = (id: string, text: string, ...before: object[]) => ({
      id,
      role: 'assistant',
      parts: [...before, { type: 'data-error', data: { message: text } }],
    });
    const turn = (inputId: string, status: string, text?: string, error?: string) => ({
      turnId: `turn-${inputId}`,
      inputId,
      status,
      startedAt: 0,
      ...(error ? { error: { message: error } } : {}),
      usage: {},
      steps: 0,
      entries: [{ kind: 'input', seq: 1, title: 'Input', text: text ?? inputId }],
    });
    const log = (...entries: [string, Record<string, unknown>][]): any[] =>
      entries.map(([type, payload], seq) => ({ id: `s:${seq}`, sessionId: 's', seq, ts: 1000 + seq, type, payload }));
    const cards = () => [...root().querySelectorAll<HTMLElement>('[data-testid="workspace-error-turn"]')];
    const reasons = () => cards().map((card) => card.querySelector('[data-slot="error-message"]')!.textContent);
    const alerts = () => root().querySelectorAll('[role="alert"]');
    const retry = (index: number) =>
      cards()[index].querySelector<HTMLButtonElement>('[data-testid="workspace-error-retry"] button')!.click();
    const show = async (messages: object[], turns: object[] = []) => {
      chat.sdkMessages.set(messages);
      chat.host.turns.set(turns);
      await chat.flush();
    };

    it('has one card, one Retry and one alert, before any text', async () => {
      chat.service.error.set('Provider down');
      await show([user('u1', 'first'), failure('e1', 'Provider down')], [turn('u1', 'failed', 'first', 'Provider down')]);

      expect(reasons()).toEqual(['Provider down']);
      expect(alerts()).toHaveLength(1);
      expect(root().querySelectorAll('[data-testid$="retry"]')).toHaveLength(1);
      const reason = cards()[0].querySelector('pre')!;
      expect(reason.getAttribute('tabindex')).toBe('0');
      expect(reason.className).toContain('max-h-52');
      retry(0);
      expect(chat.service.editMessage).toHaveBeenCalledExactlyOnceWith('u1', 'first');
    });

    it('keeps the text the reply had when it failed', async () => {
      await show([user('u1', 'first'), failure('e1', 'Cut', { type: 'text', text: 'Half an answer', state: 'done' })]);

      const messages = root().querySelectorAll('ngx-decaf-harness-chat-message');
      expect(messages).toHaveLength(2);
      expect(messages[1].textContent).toContain('Half an answer');
      expect(messages[1].textContent).not.toContain('Cut');
      expect(messages[1].compareDocumentPosition(cards()[0])).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(reasons()).toEqual(['Cut']);
    });

    it('is not a cancelled turn, which keeps its text', async () => {
      await show(
        [user('u1', 'first'), failure('e1', 'agent.chat.status.cancelled', { type: 'text', text: 'Half', state: 'done' })],
        [turn('u1', 'stopped', 'first')]
      );

      expect(cards()).toHaveLength(0);
      expect(alerts()).toHaveLength(0);
      expect(root().querySelector('[data-role="assistant"]')!.textContent).toContain('Half');
    });

    it('repeats the message of its own turn, and keeps the later turns on the screen', async () => {
      const file = { id: 'f1', name: 'notes.txt', mime: 'text/plain', size: 3 };
      const first = { ...user('u1', 'first'), metadata: { attachments: [file] } };
      await show([first, failure('e1', 'One'), user('u2', 'second'), failure('e2', 'Two')], [
        turn('u1', 'failed', 'first', 'One'),
        turn('u2', 'failed', 'second', 'Two'),
      ]);

      expect(reasons()).toEqual(['One', 'Two']);
      retry(0);
      expect(chat.host.sendMessage).toHaveBeenCalledExactlyOnceWith('first', [file]);
      expect(chat.service.editMessage).not.toHaveBeenCalled();
      retry(1);
      expect(chat.service.editMessage).toHaveBeenCalledExactlyOnceWith('u2', 'second');
    });

    it('resumes following after Retry for an older and the last failed turn', async () => {
      await show(
        [user('u1', 'first'), failure('e1', 'One'), user('u2', 'second'), failure('e2', 'Two')],
        [turn('u1', 'failed', 'first', 'One'), turn('u2', 'failed', 'second', 'Two')]
      );
      const follow = vi.spyOn(conversation(), 'followLatest');
      retry(0);
      await chat.flush();
      expect(follow).toHaveBeenCalledTimes(1);
      retry(1);
      await chat.flush();
      expect(follow).toHaveBeenCalledTimes(2);
    });

    it('is told when only the session log knows it, and stays the same card when the transcript has it', async () => {
      const turns = [turn('u1', 'failed', 'first', 'Lost'), turn('u2', 'completed', 'second')];
      const second = [user('u2', 'second'), { id: 'a2', role: 'assistant', parts: [{ type: 'text', text: 'done' }] }];
      await show([user('u1', 'first'), ...second], turns);

      expect(reasons()).toEqual(['Lost']);
      const [card] = cards();
      await show([user('u1', 'first'), failure('e1', 'Lost'), ...second], turns);
      expect(cards()).toEqual([card]);
      retry(0);
      expect(chat.host.sendMessage).toHaveBeenCalledExactlyOnceWith('first', []);
    });

    it('waits for the row of the running turn, and does not blame a retried one for the old failure', async () => {
      chat.service.running.set(true);
      await show([user('u1', 'first')], [turn('u1', 'failed', 'first', 'Lost')]);
      expect(cards()).toHaveLength(0);
      chat.service.running.set(false);
      await chat.flush();
      expect(reasons()).toEqual(['Lost']);

      const again = { ...user('client-2', 'first'), metadata: { durableId: 'u2' } };
      await show(
        [again, { id: 'a2', role: 'assistant', parts: [{ type: 'text', text: 'done' }] }],
        [turn('u1', 'failed', 'first', 'Lost'), turn('u2', 'completed', 'first')]
      );
      expect(cards()).toHaveLength(0);
      expect(root().querySelector('[data-testid="turn-label"]')!.textContent).toContain('Completed');
    });

    it('belongs to the message that opened it when a schedule writes one during the turn', async () => {
      const events = log(
        ['turn/start', { turnId: 't1', inputId: 'u1' }],
        ['user/message', { id: 'u1', content: 'first' }],
        ['user/message', { id: 'schedule-1', content: 'scheduled' }],
        ['turn/end', { turnId: 't1', status: 'failed', error: { message: 'Lost' } }]
      );
      const { messages } = sessionTranscript(events);
      const turns = projectSessionTurns(events, { sessionId: 's' });
      for (const shown of [messages, messages.slice(0, 2)]) {
        chat.host.sendMessage.mockClear();
        await show(shown, turns);
        expect(reasons()).toEqual(['Lost']);
        retry(0);
        expect(chat.host.sendMessage).toHaveBeenCalledExactlyOnceWith('first', []);
      }

      // The same turn, live: the scheduled message goes before the reply being written.
      const live = { ...failure('run', 'Lost'), metadata: { inputId: 'u1' } };
      await show([...messages.slice(0, 2), live], turns);
      expect(reasons()).toEqual(['Lost']);
      chat.service.running.set(true);
      await show([...messages.slice(0, 2), { id: 'run', role: 'assistant', parts: [], metadata: { inputId: 'u1' } }], turns);
      expect(cards()).toHaveLength(0);
    });

    it('has no Retry when its message was never stored, and none for the message before it', async () => {
      const events = log(
        ['turn/start', { turnId: 't1', inputId: 'u1' }],
        ['user/message', { id: 'u1', content: 'first' }],
        ['turn/end', { turnId: 't1', status: 'done' }],
        ['turn/start', { turnId: 't2', inputId: 'u2' }],
        ['turn/end', { turnId: 't2', status: 'failed', error: { message: 'Lost' } }]
      );
      await show(sessionTranscript(events).messages, projectSessionTurns(events, { sessionId: 's' }));

      expect(reasons()).toEqual(['Lost']);
      expect(root().querySelector('[data-testid="workspace-error-retry"]')).toBeNull();
    });

    it('is not a turn the user stopped, whose end came after the stream closed', async () => {
      const events = log(
        ['turn/start', { turnId: 't1', inputId: 'u1' }],
        ['user/message', { id: 'u1', content: 'first' }],
        ['turn/start', { turnId: 't2', inputId: 'u2' }],
        ['user/message', { id: 'u2', content: 'second' }]
      );
      const turns = projectSessionTurns(events, { sessionId: 's' });
      expect(turns[0].status).toBe('failed');
      const stopped = { ...user('client-1', 'first'), metadata: { durableId: 'u1', cancelled: true } };
      await show([stopped, { ...user('client-2', 'second'), metadata: { durableId: 'u2' } }], turns);

      expect(cards()).toHaveLength(0);
      expect(root().querySelector('[data-testid="turn-label"]')!.textContent).toContain('Stopped');
    });

    it('says that a message stopped while it waited was stopped, also after a reload', async () => {
      const events = log(
        ['user/message', { id: 'u1', content: 'never ran', stopped: true }],
        ['turn/start', { turnId: 't2', inputId: 'u2' }],
        ['user/message', { id: 'u2', content: 'second' }],
        ['turn/end', { turnId: 't2', status: 'done' }]
      );
      await show(sessionTranscript(events).messages, projectSessionTurns(events, { sessionId: 's' }));

      const labels = [...root().querySelectorAll('[data-testid="turn-label"]')].map((label) => label.textContent!.trim());
      expect(labels).toHaveLength(2);
      expect(labels[0]).toBe('Stopped');
      expect(labels[1]).not.toBe('Stopped');
      expect(cards()).toHaveLength(0);
    });

    it('does not hide that its Retry was refused', async () => {
      await show([user('u1', 'first'), failure('e1', 'One')]);
      chat.service.editMessage.mockRejectedValueOnce(new Error('Retry refused'));
      retry(0);
      await chat.flush();

      expect(root().querySelector('[data-testid="workspace-chat-error"]')!.textContent).toBe('Retry refused');
    });

    it('says so when it has no reason', async () => {
      const key = 'harness.workspace.turn.error_unknown';
      await show([
        user('u1', 'first'),
        failure('e1', ''),
        user('u2', 'second'),
        failure('e2', 'agent.chat.status.failed'),
      ]);
      // The translate double of the setup answers with the key.
      expect(reasons()).toEqual([key, key]);
      expect(TestBed.inject(TranslateService).instant(key)).toBe('The turn ended without a result.');
    });

    it('is not told again by the banner after a command, which still tells another error', async () => {
      const command = {
        id: 'c1',
        role: 'assistant',
        parts: [{ type: 'data-command', data: { commandId: 'c1', name: 'help', status: 'success' } }],
      };
      const banner = () => root().querySelector('[data-testid="workspace-chat-error"]');
      chat.service.error.set('Down');
      await show([user('u1', 'first'), failure('e1', 'Down'), command]);
      expect(banner()).toBeNull();
      expect(alerts()).toHaveLength(1);
      chat.service.error.set('Another');
      await chat.flush();
      expect(banner()!.textContent).toBe('Another');
    });
  });

  it('shows the missing provider with its link, and projects nothing of its own in the page places', async () => {
    chat.host.noProvider.set(true);
    await chat.flush();
    (root().querySelector('[data-testid="workspace-no-provider-settings"] button') as HTMLElement).click();
    expect(chat.host.openProviders).toHaveBeenCalledTimes(1);
    expect(root().querySelector('[data-testid="workspace-footer"]')).toBeNull();
    expect(root().querySelector('[data-testid="chat-mic-button"]')).toBeNull();
  });

  it('C33 the chat width is kept and restored: drags the column width from either side, remembers it and keeps it in a narrow region', () => {
    localStorage.removeItem(CHAT_WIDTH_STORAGE_KEY);
    const component = chat.fixture.componentInstance as unknown as { regionWidth: { set(width: number): void } };
    const chatRoot = () => root().querySelector('[data-testid="workspace-chat"]') as HTMLElement;
    const handles = () => [...root().querySelectorAll<HTMLElement>('[data-testid="shell-resize-handle"]')];
    const variable = () => chatRoot().style.getPropertyValue('--dcf-chat-width');
    const region = (width: number) => {
      component.regionWidth.set(width);
      chat.fixture.detectChanges();
    };

    region(700);
    expect(handles()).toEqual([]);

    region(1200);
    expect(handles().map((handle) => handle.dataset['edge'])).toEqual(['start', 'end']);
    expect(handles()[1].getAttribute('aria-label')).toBe('Resize conversation width');
    expect(handles()[1].getAttribute('aria-valuenow')).toBe('768');
    expect(variable()).toBe('');

    // a press without movement stores nothing
    for (const type of ['pointerdown', 'pointerup']) {
      handles()[1].dispatchEvent(Object.assign(new MouseEvent(type, { button: 0 }), { pointerId: 1 }));
    }
    expect(localStorage.getItem(CHAT_WIDTH_STORAGE_KEY)).toBeNull();

    handles()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    chat.fixture.detectChanges();
    expect(variable()).toBe('784px');
    expect(localStorage.getItem(CHAT_WIDTH_STORAGE_KEY)).toBe('784');

    region(800);
    expect(handles()).toEqual([]);
    expect(variable()).toBe('768px');
    expect(localStorage.getItem(CHAT_WIDTH_STORAGE_KEY)).toBe('784');
    localStorage.removeItem(CHAT_WIDTH_STORAGE_KEY);
  });

  it('C29 the column fits a narrow chat and keeps the saved width', () => {
    localStorage.setItem(CHAT_WIDTH_STORAGE_KEY, '900');
    const component = chat.fixture.componentInstance as unknown as { regionWidth: { set(width: number): void }; widthPreference: { set(width: number): void } };
    component.widthPreference.set(900);
    const chatRoot = () => root().querySelector('[data-testid="workspace-chat"]') as HTMLElement;
    const handles = () => [...root().querySelectorAll<HTMLElement>('[data-testid="shell-resize-handle"]')];
    const variable = () => chatRoot().style.getPropertyValue('--dcf-chat-width');
    const region = (width: number) => {
      component.regionWidth.set(width);
      chat.fixture.detectChanges();
    };
    region(600);
    expect(handles()).toEqual([]);
    expect(variable()).toBe('768px');
    region(1000);
    expect(handles().length).toBeGreaterThan(0);
    expect(variable()).toBe('900px');
    expect(localStorage.getItem(CHAT_WIDTH_STORAGE_KEY)).toBe('900');
    localStorage.removeItem(CHAT_WIDTH_STORAGE_KEY);
  });

  it('centres the greeting and the composer on an empty conversation, and moves the composer on the first message', async () => {
    const chatRoot = () => root().querySelector('[data-testid="workspace-chat"]') as HTMLElement;
    expect(chatRoot().getAttribute('data-empty')).toBe('true');
    expect(root().querySelector('ngx-decaf-harness-chat-greeting')).not.toBeNull();
    const input = chat.textarea();
    input.focus();
    expect(document.activeElement).toBe(input);

    chat.sdkMessages.set([{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'hello' }] }]);
    await chat.flush();
    expect(chatRoot().getAttribute('data-empty')).toBeNull();
    expect(root().querySelector('ngx-decaf-harness-chat-greeting')).toBeNull();
    const composer = root().querySelector('[data-testid="workspace-composer"]') as HTMLElement;
    expect(composer.className).toContain('dcf-chat-composer-settle');
    expect(document.activeElement).toBe(chat.textarea());
  });

  it('does not flash the empty layout while a session transcript is loaded', async () => {
    chat.host.transcriptLoading.set(true);
    await chat.flush();
    expect((root().querySelector('[data-testid="workspace-chat"]') as HTMLElement).getAttribute('data-empty')).toBeNull();
    expect(root().querySelector('ngx-decaf-harness-chat-greeting')).toBeNull();

    chat.sdkMessages.set([{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'history' }] }]);
    chat.host.transcriptLoading.set(false);
    await chat.flush();
    expect((root().querySelector('[data-testid="workspace-chat"]') as HTMLElement).getAttribute('data-empty')).toBeNull();
    expect(root().querySelector('ngx-decaf-harness-chat-greeting')).toBeNull();
    expect(root().textContent).toContain('history');
  });

  it('blocks a second send while the host prepares the first message', async () => {
    chat.host.composerBusy.set(true);
    await chat.flush();
    const send = root().querySelector('[data-action="send"] button') as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    chat.type('hello');
    chat.key('Enter');
    await chat.flush();
    expect(chat.host.sendMessage).not.toHaveBeenCalled();
  });

  it('follows the hero headline and badge preferences at once, with the translated default when empty', async () => {
    const preferences = TestBed.inject(HarnessPreferencesService) as unknown as {
      branding: ReturnType<typeof signal<{ heroHeadline: string; heroBadge: string }>>;
    };
    preferences.branding.set({ heroHeadline: 'Ship it', heroBadge: 'Beta' });
    await chat.flush();
    expect(root().querySelector('ngx-decaf-harness-chat-greeting')?.textContent).toContain('Ship it');
    expect(root().querySelector('ngx-decaf-harness-chat-greeting')?.textContent).toContain('Beta');

    preferences.branding.set({ heroHeadline: '', heroBadge: '' });
    await chat.flush();
    expect(root().querySelector('ngx-decaf-harness-chat-greeting')?.textContent).toContain('What do you want to work on?');
  });

  it.each([
    ['900', '900px'],
    ['abc', ''],
  ])('reads the stored width %s', (stored, expected) => {
    localStorage.setItem(CHAT_WIDTH_STORAGE_KEY, stored);
    const second = createChat();
    const chatRoot = (second.nativeElement as HTMLElement).querySelector('[data-testid="workspace-chat"]') as HTMLElement;
    expect(chatRoot.style.getPropertyValue('--dcf-chat-width')).toBe(expected);
    second.destroy();
    localStorage.removeItem(CHAT_WIDTH_STORAGE_KEY);
  });

  it('focuses the message box after an attachment is removed', async () => {
    const instance = chat.fixture.componentInstance as unknown as { handleFilesSelected(files: File[]): void };
    instance.handleFilesSelected([new File(['notes'], 'notes.txt', { type: 'text/plain' })]);
    chat.fixture.detectChanges();
    const remove = root().querySelector<HTMLButtonElement>('ngx-decaf-harness-chat-attachment-preview [data-action="remove"] button');
    expect(remove).not.toBeNull();
    remove!.click();
    chat.fixture.detectChanges();
    expect(root().querySelector('ngx-decaf-harness-chat-attachment-preview')).toBeNull();
    expect(document.activeElement).toBe(chat.textarea());
  });
  it('the model of an agent cannot be changed', async () => {
    chat.host.modelSeat.set('agent');
    chat.host.models.set([{ id: 'm1', name: 'Model 1', providerId: 'p1' }]);
    chat.host.selectedModel.set({ id: 'm1', name: 'Model 1', providerId: 'p1' });
    await chat.flush();
    const selector = () =>
      chat.fixture.debugElement.query(By.directive(DcfHarnessChatModelSelectorComponent))
        .componentInstance as DcfHarnessChatModelSelectorComponent;
    expect(selector().disabled()).toBe(true);

    chat.host.modelSeat.set('choose');
    await chat.flush();
    expect(selector().disabled()).toBe(false);
  });

  it('a host without modelSeat is as before', async () => {
    delete (chat.host as unknown as Record<string, unknown>)['modelSeat'];
    chat.host.models.set([{ id: 'm1', name: 'Model 1', providerId: 'p1' }]);
    chat.host.selectedModel.set({ id: 'm1', name: 'Model 1', providerId: 'p1' });
    await chat.flush();
    const selector = chat.fixture.debugElement.query(By.directive(DcfHarnessChatModelSelectorComponent))
      .componentInstance as DcfHarnessChatModelSelectorComponent;
    expect(selector.disabled()).toBe(false);
  });

  it('a room has no model to choose', async () => {
    chat.host.models.set([{ id: 'm1', name: 'Model 1', providerId: 'p1' }]);
    chat.host.selectedModel.set({ id: 'm1', name: 'Model 1', providerId: 'p1' });
    chat.host.modelSeat.set('none');
    await chat.flush();
    expect(chat.fixture.debugElement.query(By.directive(DcfHarnessChatModelSelectorComponent))).toBeNull();

    chat.host.modelSeat.set('choose');
    await chat.flush();
    expect(chat.fixture.debugElement.query(By.directive(DcfHarnessChatModelSelectorComponent))).not.toBeNull();
  });

  it('an empty room says how to bring an agent', async () => {
    await chat.flush();
    expect(root().querySelector('ngx-decaf-harness-chat-greeting')?.textContent).toContain(
      'What do you want to work on?'
    );

    chat.host.emptyText.set('harness.workspace.room.empty');
    await chat.flush();
    expect(root().querySelector('ngx-decaf-harness-chat-greeting')?.textContent).toContain(
      'Name an agent with @ to bring it into the room.'
    );

    chat.host.emptyText.set(null);
    await chat.flush();
    expect(root().querySelector('ngx-decaf-harness-chat-greeting')?.textContent).toContain(
      'What do you want to work on?'
    );
  });

  it('a plain answer keeps no name over it, and an answer of a room says who wrote it', async () => {
    chat.sdkMessages.set([
      { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'hello' }] },
      { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'plain answer' }] },
      {
        id: 'a2',
        role: 'assistant',
        parts: [{ type: 'text', text: 'room answer' }],
        metadata: { author: { id: 'agent-1', name: 'Browser QA', taskId: 'task-1' } },
      },
    ]);
    await chat.flush();
    const rendered = root().querySelectorAll('ngx-decaf-harness-chat-message');
    expect(rendered).toHaveLength(3);
    expect(rendered[1].querySelector('[data-slot="meta"]')).toBeNull();
    expect(rendered[1].querySelector('[data-slot="avatar"]')).toBeNull();
    expect(rendered[2].querySelector('[data-slot="meta"]')?.textContent).toContain('Browser QA');
    expect(rendered[2].querySelector('[data-slot="avatar"]')).not.toBeNull();
  });
});

describe('DcfHarnessChatComponent composer reference', () => {
  const page = {
    activeSessionId: signal('session-1'),
    pendingApproval: signal(null),
    sendMessage: vi.fn(async (_text: string, _attachments: unknown[]) => undefined),
  };
  const reference = { label: '1 element', text: 'BLOCK', rows: [], removeRow: () => undefined };
  let store: DcfHarnessComposerInsertService;
  let component: DcfHarnessChatComponent;

  beforeEach(() => {
    vi.clearAllMocks();
    page.activeSessionId.set('session-1');
    TestBed.configureTestingModule({
      providers: [
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
        { provide: HarnessPreferencesService, useValue: { generalDefaults: GENERAL_VALUES, general: signal({ ...GENERAL_VALUES }) } },
        { provide: AGENT_COMMAND_TRANSPORT, useValue: COMMAND_TRANSPORT },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: AgentChatService,
          useValue: { messages: signal([]), running: signal(false), error: signal(null), sessionId: 'session-1' },
        },
      ],
    });
    store = TestBed.inject(DcfHarnessComposerInsertService);
    store.writeReference('session-1', reference);
    component = TestBed.runInInjectionContext(() =>
      Object.assign(new DcfHarnessChatComponent(), {
        host: () => ({
          ...page,
          sessionId: page.activeSessionId,
          transcriptLoading: signal(false),
          composerBusy: signal(false),
        }),
      })
    );
  });

  it('sends the block after the draft, or alone, and then drops the chip', async () => {
    await component.handleSend('look at this');
    expect(page.sendMessage).toHaveBeenLastCalledWith('look at this\n\nBLOCK', [], false);
    expect(store.readReference('session-1')).toBeUndefined();

    store.writeReference('session-1', reference);
    await component.handleSend('');
    expect(page.sendMessage).toHaveBeenLastCalledWith('BLOCK', [], false);
  });

  it('keeps the chip when the send fails', async () => {
    page.sendMessage.mockRejectedValueOnce(new Error('down'));
    const shown = vi.spyOn(component as unknown as { showCommandError(text: string): void }, 'showCommandError');
    shown.mockImplementation(() => undefined);
    await component.handleSend('look');
    expect(shown).toHaveBeenCalledWith('down');
    expect(store.readReference('session-1')).toBe(reference);
  });

  it('keeps the chip in its own conversation', async () => {
    page.activeSessionId.set('session-2');
    await component.handleSend('other');
    expect(page.sendMessage).toHaveBeenLastCalledWith('other', [], false);
    expect(store.readReference('session-1')).toBe(reference);
  });
});
