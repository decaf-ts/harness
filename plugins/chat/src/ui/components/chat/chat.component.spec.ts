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
import { DcfHarnessComposerInsertService, HarnessPreferencesService } from '@harness/ui';
import { GENERAL_VALUES } from '../../../../../../src/ui/harness/testing/general-values';
import { AGENT_COMMAND_TRANSPORT } from '../../tokens/agent-chat.tokens';
import { AgentChatService } from '../../services/AgentChatService';
import { CHAT_CONFIRM_MODAL } from '../../helpers/confirm-rewind';
import type { AgentChatMessageView } from '../../../shared/types';
import { DcfHarnessChatMessageActionsComponent } from '../message-actions/message-actions.component';
import { DcfHarnessChatModelSelectorComponent } from '../model-selector/model-selector.component';
import { CHAT_WIDTH_STORAGE_KEY, DcfHarnessChatComponent } from './chat.component';
import { fakeConfirmModal, setupChat } from './testing';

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
  handleRollback(message: AgentChatMessageView): Promise<void>;
}

function message(role: AgentChatMessageView['role'], id: string, durableId?: string): AgentChatMessageView {
  return { id, role, content: id, attachments: [], knowledgeSourceIds: [], createdAt: '', durableId };
}

describe('DcfHarnessChatComponent message ids', () => {
  const page = {
    activeSessionId: signal('session-1'),
    catalogScope: signal(null),
    pendingApproval: signal(null),
    forkFromMessage: vi.fn(),
    rollbackToMessage: vi.fn(),
  };
  const messages = signal<AgentChatMessageView[]>([]);
  const running = signal(false);
  const confirm = vi.fn(async (_title: string, _message: string): Promise<string | undefined> => 'confirm');
  let component: MessageHandlers;

  beforeEach(() => {
    vi.clearAllMocks();
    confirm.mockReset().mockResolvedValue('confirm');
    page.rollbackToMessage.mockReset().mockResolvedValue('child');
    page.activeSessionId.set('session-1');
    running.set(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
        { provide: HarnessPreferencesService, useValue: { generalDefaults: GENERAL_VALUES, general: signal({ ...GENERAL_VALUES }) } },
        { provide: AGENT_COMMAND_TRANSPORT, useValue: COMMAND_TRANSPORT },
        { provide: CHAT_CONFIRM_MODAL, useValue: fakeConfirmModal(confirm) },
        {
          provide: AgentChatService,
          useValue: { messages, running, error: signal(null), sessionId: 'session-1' },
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
    await component.handleRollback(first);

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
    await component.handleRollback(reply);

    expect(page.forkFromMessage).toHaveBeenCalledWith('session-1', 'session-1:3');
    expect(page.rollbackToMessage).toHaveBeenCalledWith('session-1', 'session-1:3');
  });

  describe('asks before a rewind', () => {
    const reply = message('assistant', 'session-1:3');

    const toast = vi.fn();

    beforeEach(() => {
      messages.set([message('user', 'user-1'), reply, message('user', 'user-2')]);
      vi.spyOn(getNgxToast(), 'error').mockImplementation(toast as never);
    });

    afterEach(() => vi.restoreAllMocks());

    it.each(['cancel', 'backdrop', undefined])('does nothing when the question closes with %s', async (role) => {
      confirm.mockResolvedValue(role);
      await component.handleRollback(reply);
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(page.rollbackToMessage).not.toHaveBeenCalled();
      // Asked again: the refusal leaves nothing locked.
      await component.handleRollback(reply);
      expect(confirm).toHaveBeenCalledTimes(2);
    });

    it('asks once and rewinds once, however many clicks come while it asks or rewinds', async () => {
      let answer!: (role: string) => void;
      let finish!: (value: unknown) => void;
      confirm.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      page.rollbackToMessage.mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const first = component.handleRollback(reply);
      await component.handleRollback(reply);
      expect(page.rollbackToMessage).not.toHaveBeenCalled();
      answer('confirm');
      await vi.waitFor(() => expect(page.rollbackToMessage).toHaveBeenCalledTimes(1));
      await component.handleRollback(reply);
      finish('child');
      await first;
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(page.rollbackToMessage).toHaveBeenCalledTimes(1);
    });

    it('quotes a stored reply, and says that a stopped one is not kept', async () => {
      const live = message('assistant', 'run-1', 'event-3');
      const stopped = message('assistant', 'run-2');
      messages.set([message('user', 'c1', 'user-1'), live, message('user', 'c2', 'user-2'), stopped, message('user', 'c3', 'user-3')]);
      await component.handleRollback(live);
      await component.handleRollback(stopped);
      const [first, second] = confirm.mock.calls.map(([, question]) => question);
      expect(first).toContain('run-1</blockquote>');
      expect(first).toContain('rewind.confirm.forkAt.value');
      expect(second).not.toContain('blockquote');
      expect(second).toContain('rewind.confirm.forkAt.stopped');
      expect(second).not.toContain('rewind.confirm.forkAt.value');
      expect(page.rollbackToMessage).toHaveBeenLastCalledWith('session-1', 'user-2');
    });

    it('quotes a reply of a reopened session, whose id is the stored one', async () => {
      await component.handleRollback(reply);
      expect(confirm.mock.calls[0][1]).toContain('session-1:3</blockquote>');
    });

    it('does not ask while a turn runs', async () => {
      running.set(true);
      await component.handleRollback(reply);
      expect(confirm).not.toHaveBeenCalled();
    });

    it.each<[string, () => void]>([
      ['another session opened', () => page.activeSessionId.set('session-2')],
      ['the reply is gone', () => messages.set([message('user', 'user-1')])],
      ['a turn started', () => running.set(true)],
    ])('rewinds nothing when the conversation changed while it asked: %s', async (_name, change) => {
      confirm.mockImplementation(async () => {
        change();
        return 'confirm';
      });
      await component.handleRollback(reply);
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(page.rollbackToMessage).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledExactlyOnceWith('rewind.confirm.changed');
    });

    it('can be asked again after a rewind that failed', async () => {
      page.rollbackToMessage.mockRejectedValueOnce(new Error('offline'));
      await component.handleRollback(reply);
      expect(toast).toHaveBeenCalledExactlyOnceWith('offline');
      await component.handleRollback(reply);
      expect(page.rollbackToMessage).toHaveBeenCalledTimes(2);
    });

    it('does not ask for a reply nothing follows, nor for a fork', async () => {
      const last = message('assistant', 'session-1:9');
      messages.update((current) => [...current, last]);
      await component.handleRollback(last);
      component.handleFork(reply);
      expect(confirm).not.toHaveBeenCalled();
      expect(page.forkFromMessage).toHaveBeenCalledTimes(1);
    });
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
    expect(form.querySelector('label')?.textContent).toBeTruthy();
    form.querySelector('input')!.value = 'secret';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(chat.host.submitApprovalSecret).toHaveBeenCalledExactlyOnceWith('secret');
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
      [() => actions.rollback.emit('a1'), 'rollbackToMessage', ['s1', 'a1']],
      [() => actions.fork.emit('a1'), 'forkFromMessage', ['s1', 'a1']],
    ];
    for (const [gesture, action, args] of table) {
      gesture();
      await chat.flush();
      expect(chat.host[action], action).toHaveBeenCalledExactlyOnceWith(...args);
    }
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
        host: () => ({ ...page, sessionId: page.activeSessionId }),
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
