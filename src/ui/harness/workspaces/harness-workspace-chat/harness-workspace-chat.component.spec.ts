/**
 * @module harness-ui/workspaces/harness-workspace-chat/harness-workspace-chat.component.spec
 * @summary Message ids sent by Fork and Roll back of {@link HarnessWorkspaceChatComponent}: the durable
 * id of a live message, and the message id itself for a reopened one. Roll back retracts the first user
 * message that the session log, not the screen, holds after the reply.
 */
import { Component, ElementRef, computed, input, signal, type WritableSignal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { NgxMediaService, NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILTIN_COMMAND_DEFINITION_IDS } from '@decaf-ts/harness/shared';
import type { CommandDescriptor, SkillCatalogEntry } from '@decaf-ts/harness/shared';
import { WORKSPACE_FILES_CHAT } from '@decaf-ts/harness-files/ui';
import { AGENT_COMMAND_TRANSPORT, AGENT_SKILL_TRANSPORT, AgentChatService, DcfHarnessClientCommandsService, agentChatMessagesFromUI } from '@harness/agent';
import { HARNESS_CHAT_ENGINE } from '../chat-engine';
import { DcfHarnessCommandDirectoryService } from '@harness/agent';
import type { AgentChatMessageView } from '@harness/agent';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setActivePlugins } from '../../right-panel/harness-right-panel/plugin-activity';
import { registerWorkspaceBranchEntry } from '../workspace-branch.registry';
import { registerWorkspaceComposerMicEntry } from '../composer-mic.registry';
import { GENERAL_VALUES } from '../../testing/general-values';
import { HarnessPreferencesService } from '../../settings/harness-preferences.service';
import { DcfHarnessComposerInsertService } from '../composer-insert.service';
import { HARNESS_WORKSPACE_API } from '../workspace-api';
import { HARNESS_PROVIDERS_API } from '../../settings/harness-providers-api';
import { sessionTranscript } from '../harness-session-transcript';
import { WorkspaceService } from '../workspace.service';
import { CHAT_WIDTH_STORAGE_KEY, HarnessWorkspaceChatComponent } from './harness-workspace-chat.component';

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
}

function message(role: AgentChatMessageView['role'], id: string, durableId?: string): AgentChatMessageView {
  return { id, role, content: id, attachments: [], knowledgeSourceIds: [], createdAt: '', durableId };
}

describe('HarnessWorkspaceChatComponent message ids', () => {
  const page = {
    activeSessionId: signal('session-1'),
    pendingApproval: signal(null),
    init: vi.fn(() => Promise.resolve()),
    forkFromMessage: vi.fn(),
    rollbackToMessage: vi.fn(),
  };
  const messages = signal<AgentChatMessageView[]>([]);
  let component: MessageHandlers;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
        { provide: HARNESS_WORKSPACE_API, useValue: {} },
        { provide: HARNESS_PROVIDERS_API, useValue: {} },
        { provide: HarnessPreferencesService, useValue: { generalDefaults: GENERAL_VALUES, general: signal({ ...GENERAL_VALUES }) } },
        { provide: AGENT_COMMAND_TRANSPORT, useValue: COMMAND_TRANSPORT },
        { provide: WorkspaceService, useValue: page },
        {
          provide: AgentChatService,
          useValue: { messages, running: signal(false), error: signal(null), sessionId: 'session-1' },
        },
      ],
    });
    component = TestBed.runInInjectionContext(
      () => new HarnessWorkspaceChatComponent()
    ) as unknown as MessageHandlers;
  });

  it('sends the durable ids of live messages, across a stopped turn', () => {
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

  it('sends the message ids of a reopened session', () => {
    const reply = message('assistant', 'session-1:3');
    messages.set([message('user', 'user-1'), reply, message('user', 'user-2')]);

    component.handleFork(reply);
    component.handleRollback(reply);

    expect(page.forkFromMessage).toHaveBeenCalledWith('session-1', 'session-1:3');
    expect(page.rollbackToMessage).toHaveBeenCalledWith('session-1', 'session-1:3');
  });

  it('starts the workspace page data load even when the sidebar host is not mounted', () => {
    (component as unknown as HarnessWorkspaceChatComponent).ngOnInit();

    expect(page.init).toHaveBeenCalledTimes(1);
  });
});

describe('HarnessWorkspaceChatComponent roll back against the session log', () => {
  const messages = signal<AgentChatMessageView[]>([]);
  const error = signal<string | null>(null);
  const api = {
    history: vi.fn(),
    rewindSession: vi.fn(),
    listSessions: vi.fn().mockResolvedValue([]),
    branch: vi.fn().mockResolvedValue({ branch: null }),
    terminalInteractions: vi.fn().mockResolvedValue([]),
  };
  let component: MessageHandlers;

  /** Session log given as `[seq, 'user' | 'assistant', stored id]`, one turn per user message. */
  function log(...entries: [number, 'user' | 'assistant', string][]): void {
    api.history.mockResolvedValue(
      entries.map(([seq, role, id]) => ({
        id: `session-1:${seq}`,
        sessionId: 'session-1',
        seq,
        ts: seq,
        type: `${role}/message`,
        payload: role === 'user' ? { id, role, content: id } : { message: { role, content: id } },
      }))
    );
  }

  beforeEach(() => {
    api.history.mockReset();
    api.rewindSession.mockReset().mockResolvedValue({ childSessionId: '' });
    error.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HARNESS_PROVIDERS_API, useValue: api },
        { provide: HarnessPreferencesService, useValue: { generalDefaults: GENERAL_VALUES, general: signal({ ...GENERAL_VALUES }) } },
        { provide: AGENT_COMMAND_TRANSPORT, useValue: COMMAND_TRANSPORT },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: AgentChatService,
          useValue: { messages, running: signal(false), error, sessionId: 'session-1', reset: vi.fn(), configure: vi.fn(), transcript: () => null },
        },
        { provide: HARNESS_CHAT_ENGINE, useExisting: AgentChatService },
      ],
    });
    TestBed.inject(WorkspaceService).activeSessionId.set('session-1');
    component = TestBed.runInInjectionContext(
      () => new HarnessWorkspaceChatComponent()
    ) as unknown as MessageHandlers;
  });

  it('cuts before a failed turn that Retry took off the screen', async () => {
    log([3, 'user', 'user-f1'], [7, 'assistant', 'f1'], [13, 'user', 'user-failed'], [21, 'user', 'user-retried'], [25, 'user', 'user-f3']);
    const reply = message('assistant', 'run-1', 'session-1:7');
    messages.set([
      message('user', 'client-1', 'user-f1'),
      reply,
      message('user', 'client-3', 'user-retried'),
      message('error', 'run-3'),
      message('user', 'client-4', 'user-f3'),
    ]);

    component.handleRollback(reply);

    await vi.waitFor(() =>
      expect(api.rewindSession).toHaveBeenCalledWith('session-1', { retractedUserMessageId: 'user-failed' })
    );
  });

  it('cuts before a turn sent from another tab', async () => {
    log([3, 'user', 'user-a1'], [7, 'assistant', 'a1'], [13, 'user', 'user-b2'], [17, 'assistant', 'b2'], [23, 'user', 'user-a4'], [27, 'assistant', 'a4']);
    const reply = message('assistant', 'run-1', 'session-1:7');
    messages.set([
      message('user', 'client-1', 'user-a1'),
      reply,
      message('user', 'client-2', 'user-a4'),
      message('assistant', 'run-2', 'session-1:27'),
    ]);

    component.handleRollback(reply);

    await vi.waitFor(() =>
      expect(api.rewindSession).toHaveBeenCalledWith('session-1', { retractedUserMessageId: 'user-b2' })
    );
  });

  it('cuts after the turn of a stopped reply, which the log does not hold', async () => {
    log([3, 'user', 'user-1'], [7, 'assistant', 'one'], [13, 'user', 'user-stopped'], [21, 'user', 'user-other-tab'], [29, 'user', 'user-3']);
    const stopped = message('assistant', 'run-2');
    messages.set([
      message('user', 'client-1', 'user-1'),
      message('assistant', 'run-1', 'session-1:7'),
      message('user', 'client-2', 'user-stopped'),
      stopped,
      message('user', 'client-3', 'user-3'),
    ]);

    component.handleRollback(stopped);

    await vi.waitFor(() =>
      expect(api.rewindSession).toHaveBeenCalledWith('session-1', { retractedUserMessageId: 'user-other-tab' })
    );
  });

  it('reports an error and rewinds nothing when the log does not know the reply', async () => {
    log([3, 'user', 'user-1'], [13, 'user', 'user-2']);
    const reply = message('assistant', 'run-1');
    messages.set([message('user', 'client-1'), reply, message('user', 'client-2', 'user-2')]);

    component.handleRollback(reply);

    await vi.waitFor(() => expect(error()).toBeTruthy());
    expect(api.rewindSession).not.toHaveBeenCalled();
  });
});

/** Stand-in for the git branch selector of the footer seat. */
const seatRepo = signal(true);
@Component({
  selector: 'ngx-test-branch-seat',
  standalone: true,
  template: `@if (seatRepo()) { <span data-testid="test-branch-seat">{{ workspaceId() }}</span> }`,
})
class TestBranchSeatComponent {
  readonly workspaceId = input<string | undefined>(undefined);
  protected readonly seatRepo = seatRepo;
}

/** Stand-in for the voice mic button of the composer microphone seat. */
@Component({
  selector: 'ngx-test-mic-seat',
  standalone: true,
  template: `<span data-testid="test-mic-seat">mic-seat</span>`,
})
class TestMicSeatComponent {
  readonly sessionId = input<string | undefined>(undefined);
  readonly apiBaseUrl = input('');
  readonly apiToken = input<string | undefined>(undefined);
}

describe('HarnessWorkspaceChatComponent command plane', () => {
  const EN_JSON = JSON.parse(
    readFileSync(join(process.cwd(), 'src/assets/i18n/en.json'), 'utf8')
  ) as Record<string, any>;
  // The texts of the custom commands are in their plugin; the application loads them with its own.
  EN_JSON['settings'].commands = JSON.parse(
    readFileSync(join(process.cwd(), '../../plugins/commands/src/ui/i18n/en.json'), 'utf8')
  ).settings.commands;

  function lookup(key: string, params?: Record<string, unknown>): string {
    let value: any = EN_JSON;
    for (const segment of key.split('.')) {
      value = value?.[segment];
      if (value === undefined) break;
    }
    const text = typeof value === 'string' ? value : key;
    if (!params) return text;
    return text.replace(/\{(\w+)\}/g, (match, name: string) =>
      params[name] !== undefined ? String(params[name]) : match
    );
  }

  const builtin = (
    name: string,
    extra: Partial<CommandDescriptor> = {}
  ): CommandDescriptor => {
    const definitionId = (
      BUILTIN_COMMAND_DEFINITION_IDS as unknown as Record<string, string>
    )[name];
    return {
      id: definitionId,
      name,
      definitionId,
      enabled: true,
      available: true,
      ...extra,
    };
  };

  const CATALOGUE: CommandDescriptor[] = [
    builtin('compact', { description: 'Compact older conversation history' }),
    builtin('export', { description: 'Download this Session log as a ZIP archive' }),
    builtin('feedback', {
      description: 'Record feedback about this session',
      input: { hint: '<text>' },
    }),
    builtin('goal', {
      description: 'Set or view the goal for a long-running task',
      input: { hint: '[<objective>|clear|edit <objective>|pause|resume]', attachments: true },
    }),
    builtin('model', {
      description: 'Select the model for this conversation',
      input: { hint: '<model>' },
    }),
    builtin('permission', {
      description: 'Switch the permission preset (sandbox mode + approval policy)',
      input: { hint: '<preset>' },
    }),
    builtin('plan', {
      description: 'Enter or leave plan mode',
      input: { hint: '[on|off]' },
    }),
  ];

  const api = {
    listWorkspaces: vi.fn(),
    branch: vi.fn(),
    listSessions: vi.fn(),
    aiProviders: vi.fn(),
    history: vi.fn(),
    setSessionSettings: vi.fn(),
    isPluginEnabled: vi.fn(),
    filesSettings: vi.fn(),
    filesSearch: vi.fn(),
    costTotals: vi.fn(),
    aiBudget: vi.fn(),
    startEventStream: vi.fn(),
    rewindSession: vi.fn(),
    forkSession: vi.fn(),
    terminalInteractions: vi.fn(),
    answerTerminalInteraction: vi.fn(),
    cancelTerminalInteraction: vi.fn(),
    sessionPermission: vi.fn(),
    selectSessionPermission: vi.fn(),
    sessionApprovals: vi.fn(),
    respondApproval: vi.fn(),
    approvalAccess: vi.fn(),
  };

  const transport = {
    list: vi.fn(),
    execute: vi.fn(),
    recordFeedback: vi.fn(),
    downloadExport: vi.fn(),
    onCatalogChange: vi.fn(),
    expand: vi.fn(),
  };

  let skillCatalog: SkillCatalogEntry[] = [];

  const sdkMessages = signal<any[]>([]);
  const chat = {
    messages: computed(() => agentChatMessagesFromUI(sdkMessages() as any)),
    running: signal(false),
    error: signal<string | null>(null),
    sessionId: 'new-session',
    chat: {
      get messages(): any[] {
        return sdkMessages();
      },
      set messages(value: any[]) {
        sdkMessages.set(value);
      },
    },
    transcript(): { messages: any[] } {
      return this.chat;
    },
    configure: vi.fn(),
    reset: vi.fn(),
    send: vi.fn(async () => undefined),
    editMessage: vi.fn(),
    cancel: vi.fn(async () => undefined),
  };

  let fixture: ComponentFixture<HarnessWorkspaceChatComponent>;
  let page: WorkspaceService;
  let toastSuccess: ReturnType<typeof vi.spyOn>;
  let toastError: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    vi.clearAllMocks();
    transport.list.mockResolvedValue(CATALOGUE);
    transport.execute.mockResolvedValue({
      commandId: 'c1',
      result: { kind: 'success', text: 'Done' },
    });
    transport.recordFeedback.mockResolvedValue({ seq: 4 });
    transport.downloadExport.mockResolvedValue(undefined);
    transport.onCatalogChange.mockReturnValue(() => undefined);
    api.listWorkspaces.mockResolvedValue([]);
    api.listSessions.mockResolvedValue([]);
    api.aiProviders.mockResolvedValue([
      {
        id: 'mock',
        label: 'Mock',
        models: ['mock-model'],
        defaultModel: 'mock-model',
        active: true,
      },
    ]);
    api.history.mockResolvedValue([]);
    api.isPluginEnabled.mockResolvedValue(false);
    api.filesSettings.mockResolvedValue({ enabled: false });
    api.terminalInteractions.mockResolvedValue([]);
    api.answerTerminalInteraction.mockResolvedValue({});
    api.sessionPermission.mockResolvedValue({ mode: 'edits', enforced: true });
    api.selectSessionPermission.mockImplementation(async (_id: string, mode: string) => ({
      mode,
      enforced: true,
    }));
    api.sessionApprovals.mockResolvedValue([]);
    api.branch.mockResolvedValue({ branch: null });
    skillCatalog = [];
    sdkMessages.set([]);
    chat.running.set(false);
    chat.error.set(null);
    chat.sessionId = 'new-session';
    chat.configure.mockReset();
    TestBed.configureTestingModule({
      imports: [HarnessWorkspaceChatComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HARNESS_PROVIDERS_API, useValue: api },
        { provide: WORKSPACE_FILES_CHAT, useExisting: DcfHarnessComposerInsertService },
        { provide: AGENT_COMMAND_TRANSPORT, useValue: transport },
        {
          provide: AGENT_SKILL_TRANSPORT,
          useValue: {
            catalog: vi.fn(async () => skillCatalog),
            source: vi.fn(),
          },
        },
        { provide: AgentChatService, useValue: chat },
        { provide: HARNESS_CHAT_ENGINE, useExisting: AgentChatService },
        {
          provide: HarnessPreferencesService,
          useValue: {
            branding: signal({ heroHeadline: '', heroBadge: '' }),
            generalDefaults: GENERAL_VALUES, general: signal({ ...GENERAL_VALUES }),
            workspace: signal({ turnRailThreshold: 0 }),
          },
        },
        {
          provide: NgxTranslateService,
          useValue: { instant: (key: string, params?: Record<string, unknown>) => lookup(key, params) },
        },
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: signal(false),
            toggleClass: (elementRef: ElementRef<HTMLElement>, className: string, enabled: boolean) =>
              elementRef.nativeElement.classList.toggle(className, enabled),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', EN_JSON);
    translate.setDefaultLang('en');
    translate.use('en');
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    toastSuccess = vi.spyOn(getNgxToast(), 'success').mockResolvedValue(undefined as never);
    toastError = vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never);
    page = TestBed.inject(WorkspaceService);
    page.activeWorkspaceId.set('ws-1');
    page.activeSessionId.set(null);
    page.openTabs.set([]);
    fixture = TestBed.createComponent(HarnessWorkspaceChatComponent);
    fixture.detectChanges();
    await flushAll();
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  async function flushAll(): Promise<void> {
    await fixture.whenStable();
    for (let index = 0; index < 4; index += 1) await Promise.resolve();
    fixture.detectChanges();
  }

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function textarea(): HTMLTextAreaElement {
    return root().querySelector('ngx-decaf-text-area textarea') as HTMLTextAreaElement;
  }

  function typeInto(value: string): void {
    const input = textarea();
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function pressKey(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    textarea().dispatchEvent(event);
    fixture.detectChanges();
    return event;
  }

  function optionButton(name: string): HTMLButtonElement {
    return root().querySelector(
      `[data-testid="chat-slash-command-${name}"] button`
    ) as HTMLButtonElement;
  }

  function plusButton(): HTMLButtonElement {
    return root().querySelector(
      'ngx-decaf-button[data-action="command-menu"] button'
    ) as HTMLButtonElement;
  }

  function sendButton(): HTMLButtonElement {
    return root().querySelector(
      'ngx-decaf-button[data-action="send"] button'
    ) as HTMLButtonElement;
  }

  async function openMenuWithSlash(): Promise<void> {
    typeInto('/');
    await flushAll();
  }

  async function openMenuWithPlus(): Promise<void> {
    plusButton().click();
    await flushAll();
  }

  it('C43 add to chat inserts the mention at the composer caret', async () => {
    typeInto('hello world');
    await flushAll();
    const input = textarea();
    input.focus();
    input.setSelectionRange(6, 6);
    const receiver = TestBed.inject(WORKSPACE_FILES_CHAT);
    receiver.addReference('src/a.ts');
    await flushAll();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    const updated = textarea();
    expect(updated.value).toBe('hello @src/a.ts world');
    expect(updated.selectionStart).toBe(16);
  });

  it('shows the turn rail once the turns pass the configured threshold', () => {
    // jsdom has no layout: the 900px container query of the rail is not covered here.
    const preferences = TestBed.inject(HarnessPreferencesService);
    (preferences.workspace as WritableSignal<{ turnRailThreshold: number }>).set({ turnRailThreshold: 5 });
    const turns = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ id: `user-${index}`, role: 'user', parts: [{ type: 'text', text: `turn ${index}` }] }));
    const marks = () => root().querySelectorAll('[data-testid="chat-navigation-mark"]');
    sdkMessages.set(turns(5));
    fixture.detectChanges();
    expect(marks().length).toBe(0);
    sdkMessages.set(turns(6));
    fixture.detectChanges();
    expect(marks().length).toBe(6);
    // The rail measures itself against the chat root, which must stay a query container.
    const chatRoot = root().querySelector('[data-testid="workspace-chat"]') as HTMLElement;
    expect(chatRoot.classList).toContain('@container');
    expect(chatRoot.querySelector('[data-testid="chat-navigation"]')).not.toBeNull();
  });

  it('C11 slash at start and the plus button open the same menu', async () => {
    // one visible `+` in the composer; the attachment input's own stays hidden
    const plus = Array.from(root().querySelectorAll('[name="plus"]')).filter((icon) => !icon.closest('.hidden'));
    expect(plus).toHaveLength(1);
    expect(root().querySelector('ngx-decaf-chat-attachment-input')?.parentElement?.classList.contains('hidden')).toBe(true);
    typeInto('hello /');
    await flushAll();
    expect(root().querySelector('[data-testid="chat-slash-commands"]')).toBeNull();

    typeInto('');
    await flushAll();
    await openMenuWithSlash();
    const listbox = root().querySelector('[data-testid="chat-slash-commands"]');
    expect(listbox?.getAttribute('role')).toBe('listbox');
    const firstMenu = Array.from(root().querySelectorAll('[data-command-index]')).map((option) =>
      option.getAttribute('data-command')
    );
    expect(firstMenu).toEqual([
      'file',
      'goal',
      'plan',
      'feedback',
      'compact',
      'permission',
      'model',
      'export',
      'context',
    ]);
    pressKey('Escape');
    await flushAll();
    expect(root().querySelector('[data-testid="chat-slash-commands"]')).toBeNull();
    expect(document.activeElement).toBe(textarea());

    await openMenuWithPlus();
    const plusMenu = root().querySelector('[data-testid="chat-slash-commands"]');
    expect(plusMenu?.getAttribute('role')).toBe('listbox');
    expect(
      Array.from(root().querySelectorAll('[data-command-index]')).map((option) =>
        option.getAttribute('data-command')
      )
    ).toEqual(firstMenu);
    expect(transport.execute).not.toHaveBeenCalled();
    expect(chat.send).not.toHaveBeenCalled();
    expect(page.activeSessionId()).toBeNull();
  });

  it('C14 menu keys stay in the textarea and move the highlight with aria-activedescendant', async () => {
    await openMenuWithSlash();
    const input = textarea();
    input.focus();
    expect(input.getAttribute('aria-controls')).toBe('workspace-command-menu-listbox');
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(input.getAttribute('aria-activedescendant')).toBe('workspace-command-menu-option-0');
    expect(document.activeElement).toBe(input);
    pressKey('ArrowDown');
    await flushAll();
    expect(input.getAttribute('aria-activedescendant')).toBe('workspace-command-menu-option-1');
    pressKey('ArrowUp');
    pressKey('ArrowUp');
    await flushAll();
    expect(input.getAttribute('aria-activedescendant')).toBe('workspace-command-menu-option-8');
    pressKey('ArrowUp');
    await flushAll();
    pressKey('Tab');
    await flushAll();
    expect(root().querySelector('[data-testid="chat-slash-commands"]')).toBeNull();
    expect(root().querySelector('[data-testid="workspace-command-row"]')).toBeNull();
    expect(transport.execute).toHaveBeenCalledWith('new-session', { line: '/export' });
  });

  it('says that the selected model does not read an attached image', async () => {
    await flushAll();
    const notice = () => root().querySelector('[data-testid="workspace-vision-notice"]');
    (fixture.componentInstance as unknown as { handleFilesSelected(files: File[]): void }).handleFilesSelected([
      new File(['x'], 'a.png', { type: 'image/png' }),
    ]);
    fixture.detectChanges();
    expect(notice()).toBeNull();

    page.models.set([{ ...page.models()[0], vision: false, contextWindow: 32_000 }]);
    page.contextReading.set({ used: 10, window: 200_000 });
    page.activeSessionId.set('s1');
    await flushAll();
    expect(notice()).not.toBeNull();
    // The window of the selected model, not the one of the last run.
    const meter = fixture.debugElement.query(By.css('ngx-decaf-chat-context-meter'));
    expect(meter.componentInstance.window()).toBe(32_000);
  });

  it('C16 popup select filters and opens on the current value', async () => {
    const selectModel = vi.spyOn(page, 'selectModel');
    await openMenuWithSlash();
    optionButton('model').click();
    await flushAll();
    const popup = root().querySelector('[data-testid="harness-command-popup-select"]');
    expect(popup).not.toBeNull();
    const search = popup?.querySelector('ngx-decaf-input input') as HTMLInputElement;
    expect(document.activeElement).toBe(search);
    const modelOptions = Array.from(root().querySelectorAll('[data-testid="harness-command-popup-option"]'));
    expect(modelOptions.map((option) => option.getAttribute('data-option-id'))).toEqual(['mock/mock-model']);
    expect(modelOptions[0].getAttribute('aria-selected')).toBe('true');
    expect(modelOptions[0].querySelector('[data-slot="check"]')).not.toBeNull();

    search.value = 'zzz';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(root().querySelector('[data-testid="harness-command-popup-empty"]')?.textContent).toContain(
      'No matching options'
    );
    search.value = 'mock';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    (
      root().querySelector('[data-option-id="mock/mock-model"]') as HTMLElement
    ).click();
    await flushAll();
    expect(selectModel).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'mock-model', providerId: 'mock' })
    );
    expect(root().querySelector('[data-testid="harness-command-popup-select"]')).toBeNull();
    expect(textarea().value).toBe('/');
    selectModel.mockRestore();

    await openMenuWithPlus();
    optionButton('permission').click();
    await flushAll();
    const permissionOptions = Array.from(
      root().querySelectorAll('[data-testid="harness-command-popup-option"]')
    );
    expect(permissionOptions).toHaveLength(4);
    expect(permissionOptions[1].getAttribute('data-option-id')).toBe('edits');
    expect(permissionOptions[1].getAttribute('aria-selected')).toBe('true');
    (root().querySelector('[data-option-id="auto"]') as HTMLElement).click();
    await flushAll();
    expect(page.approvalMode()).toBe('auto');
    expect(textarea().value).toBe('/');
  });

  it('says that an approval widens one call, and whether it runs unconfined', async () => {
    api.sessionApprovals.mockResolvedValue([
      {
        id: 'wider',
        tool: 'shell',
        args: {
          argv: ['ls'],
          sandbox_permissions: 'danger-full-access',
          justification: 'no sandbox runner',
        },
        createdAt: 1,
      },
    ]);
    page.activeSessionId.set('source');
    const warning = () =>
      root().querySelector('[data-testid="workspace-approval-escalation"]');
    await vi.waitFor(async () => {
      await flushAll();
      expect(warning()).not.toBeNull();
    });
    expect(warning()?.getAttribute('role')).toBe('alert');
    expect(warning()?.textContent).toContain('without isolation');
    expect(warning()?.textContent).toContain('no sandbox runner');
  });

  it('warns the same way when the terminal plugin holds the approval', async () => {
    api.terminalInteractions.mockResolvedValue([
      {
        id: 'terminal-wider',
        sessionId: 'source',
        kind: 'approval',
        status: 'pending',
        payload: {
          toolName: 'shell',
          arguments: { argv: ['mkdir', 'x'], sandbox_permissions: 'danger-full-access', justification: 'needed' },
        },
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    page.activeSessionId.set('source');
    await vi.waitFor(async () => {
      await flushAll();
      expect(
        root().querySelector('[data-testid="workspace-approval-escalation"]')?.textContent
      ).toContain('without isolation');
    });
    expect(root().querySelector('[data-testid="workspace-approval-dock"]')?.textContent).toContain('mkdir');
  });

  describe('approval card', () => {
    const request = () => ({ id: 'a1', tool: 'shell', args: { command: 'ls' }, createdAt: 1 });
    const card = () => root().querySelector('ngx-decaf-terminal-approval') as HTMLElement;
    const rows = () => Array.from(card().querySelectorAll<HTMLElement>('[data-terminal-approval-option]'));
    beforeEach(async () => {
      api.respondApproval.mockReset().mockResolvedValue({});
      api.sessionApprovals.mockImplementation(async () => [request()]);
      page.activeSessionId.set('source');
      await vi.waitFor(async () => {
        await flushAll();
        expect(card()).not.toBeNull();
      });
    });

    it('shows the command and offers no "always allow", which the server cannot record', () => {
      expect(card().querySelector('[data-terminal-approval-command]')?.textContent).toContain('ls');
      expect(rows()).toHaveLength(2);
      expect(card().textContent).not.toContain('Always allow');
      expect(root().querySelector('ngx-decaf-chat-approval')).toBeNull();
    });

    it('decides on one click of Allow or Deny, with no Confirm button and nothing to type', async () => {
      const actions = Array.from(card().querySelectorAll('button')).find((entry) => entry.textContent?.trim() === 'Confirm')!;
      expect(actions.closest('.hidden')).not.toBeNull();
      rows()[0].click();
      await flushAll();
      expect(api.respondApproval).toHaveBeenCalledExactlyOnceWith('a1', { approved: true });
      expect(root().querySelector('[data-testid="workspace-approval-secret"]')).toBeNull();
    });

    it('denies on one click', async () => {
      rows()[1].click();
      await flushAll();
      expect(api.respondApproval).toHaveBeenCalledExactlyOnceWith('a1', { approved: false });
    });

    it('asks the PIN when the server wants it, and sends the decision again with it', async () => {
      api.respondApproval.mockRejectedValueOnce({ code: 401 });
      api.approvalAccess.mockResolvedValue({ secret: 'pin' });
      rows()[0].click();
      const box = () => root().querySelector<HTMLFormElement>('[data-testid="workspace-approval-secret"]');
      await vi.waitFor(async () => {
        await flushAll();
        expect(box()).not.toBeNull();
      });
      box()!.querySelector('input')!.value = '4821';
      box()!.dispatchEvent(new Event('submit', { cancelable: true }));
      await flushAll();
      expect(api.respondApproval).toHaveBeenLastCalledWith('a1', { approved: true }, { credential: { pin: '4821' } });
      expect(box()).toBeNull();
    });

    it('denies with the typed text as the reason, kept when a poll brings the same request again', async () => {
      const input = card().querySelector('[data-terminal-approval-input] input') as HTMLInputElement;
      input.value = 'use pnpm';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await flushAll();

      page.pendingApprovals.update((list) => list.map((entry) => ({ ...entry, payload: { ...entry.payload } })));
      await flushAll();
      expect(input.value).toBe('use pnpm');

      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await flushAll();
      expect(api.respondApproval).toHaveBeenCalledWith('a1', { approved: false, reason: 'use pnpm' });
    });
  });

  it('C17 File opens the picker and Plan toggles plan mode', async () => {
    await openMenuWithSlash();
    const fileInput = root().querySelector(
      'ngx-decaf-chat-attachment-input input[type="file"]'
    ) as HTMLInputElement;
    const clickFile = vi.spyOn(fileInput, 'click').mockImplementation(() => undefined);
    optionButton('file').click();
    await flushAll();
    expect(clickFile).toHaveBeenCalledTimes(1);
    expect(root().querySelector('[data-testid="chat-slash-commands"]')).toBeNull();
    clickFile.mockRestore();

    transport.execute.mockResolvedValueOnce({
      commandId: 'plan-1',
      result: { kind: 'success', text: 'Plan mode on' },
    });
    await openMenuWithPlus();
    optionButton('plan').click();
    await flushAll();
    expect(transport.execute).toHaveBeenCalledWith('new-session', { line: '/plan' });
    expect(toastSuccess).toHaveBeenCalledWith('Plan mode on');

    transport.execute.mockResolvedValueOnce({
      commandId: 'plan-2',
      result: { kind: 'success', text: 'Plan mode off' },
    });
    await openMenuWithPlus();
    optionButton('plan').click();
    await flushAll();
    expect(toastSuccess).toHaveBeenCalledWith('Plan mode off');
  });

  it('C18 leadingInput rows claim the draft and Send dispatches', async () => {
    await openMenuWithSlash();
    pressKey('ArrowDown');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    const chip = root().querySelector('[data-testid="harness-command-claim-chip"]');
    expect(chip).not.toBeNull();
    expect(chip?.textContent).toContain('/goal');
    expect(chip?.querySelector('[data-slot="hint"]')?.textContent).toContain('[<objective>');
    expect(textarea().value).toBe('');
    expect(root().querySelector('[data-testid="chat-slash-commands"]')).toBeNull();

    transport.execute.mockResolvedValueOnce({
      commandId: 'goal-1',
      result: { kind: 'success', text: 'Goal set.' },
    });
    typeInto('ship it');
    sendButton().click();
    await flushAll();
    expect(transport.execute).toHaveBeenCalledWith('new-session', { line: '/goal ship it' });
    expect(chat.send).not.toHaveBeenCalled();
    expect(root().querySelector('[data-testid="harness-command-claim-chip"]')).toBeNull();
    expect(textarea().value).toBe('');
    expect(page.activeSessionId()).toBe('new-session');
    expect(page.openTabs().some((tab) => tab.sessionId === 'new-session')).toBe(true);
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/workspace', 'ws-1'], {
      queryParams: { sessionId: 'new-session' },
    });

    transport.execute.mockResolvedValueOnce({
      commandId: 'goal-2',
      result: { kind: 'success', text: 'No goal is currently set' },
    });
    await openMenuWithPlus();
    typeInto('/goal ');
    await flushAll();
    const feedbackClaim = root().querySelector('[data-testid="harness-command-claim-chip"]');
    expect(feedbackClaim?.textContent).toContain('/goal');
    sendButton().click();
    await flushAll();
    expect(transport.execute).toHaveBeenLastCalledWith('new-session', { line: '/goal' });

    transport.execute.mockResolvedValueOnce({
      commandId: 'feedback-1',
      result: { kind: 'success', text: 'Feedback recorded for session new-session' },
    });
    typeInto('/feedback ');
    await flushAll();
    const chipFeedback = root().querySelector('[data-testid="harness-command-claim-chip"]');
    expect(chipFeedback?.textContent).toContain('/feedback');
    expect(chipFeedback?.querySelector('[data-slot="hint"]')?.textContent).toContain('<text>');
    typeInto('great feature');
    sendButton().click();
    await flushAll();
    expect(transport.execute).toHaveBeenLastCalledWith('new-session', {
      line: '/feedback great feature',
    });
  });

  it('C19 execute rows dispatch immediately', async () => {
    await openMenuWithSlash();
    optionButton('compact').click();
    await flushAll();
    expect(transport.execute).toHaveBeenCalledWith('new-session', { line: '/compact' });
    expect(textarea().value).toBe('');
    expect(root().querySelector('[data-testid="chat-slash-commands"]')).toBeNull();

    const history = [
      {
        id: 's:1',
        sessionId: 'new-session',
        seq: 1,
        ts: 1000,
        type: 'command/run',
        payload: { commandId: 'export-1', name: 'export' },
      },
      {
        id: 's:2',
        sessionId: 'new-session',
        seq: 2,
        ts: 1001,
        type: 'command/done',
        payload: { commandId: 'export-1', result: { kind: 'success', text: 'Export ready' } },
      },
    ];
    api.history.mockResolvedValue(history);
    transport.execute.mockResolvedValueOnce({
      commandId: 'export-1',
      result: { kind: 'success', text: 'Session log download requested: /sessions/new-session/export' },
    });
    await openMenuWithPlus();
    typeInto('/exp');
    await flushAll();
    optionButton('export').click();
    await flushAll();
    expect(transport.execute).toHaveBeenLastCalledWith('new-session', { line: '/export' });
    expect(textarea().value).toBe('');
  });

  it('C44 export downloads the archive', async () => {
    api.history.mockResolvedValue([
      {
        id: 's:1',
        sessionId: 'new-session',
        seq: 1,
        ts: 1000,
        type: 'command/run',
        payload: { commandId: 'export-1', name: 'export', definitionId: 'harness.command.export' },
      },
      {
        id: 's:2',
        sessionId: 'new-session',
        seq: 2,
        ts: 1001,
        type: 'command/done',
        payload: {
          commandId: 'export-1',
          result: { kind: 'success', text: 'Session log download requested' },
        },
      },
    ]);
    transport.execute.mockResolvedValueOnce({
      commandId: 'export-1',
      result: { kind: 'success', text: 'Session log download requested' },
    });
    await openMenuWithSlash();
    optionButton('export').click();
    await flushAll();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().querySelectorAll('[data-testid="workspace-command-row"]')).toHaveLength(1);
    });
    expect(transport.downloadExport).toHaveBeenCalledWith('new-session');
    expect(root().querySelector('[data-testid="workspace-command-row"]')?.textContent).toContain('/export');
  });

  it('C21 an error keeps the draft claim and attachments', async () => {
    await openMenuWithSlash();
    pressKey('ArrowDown');
    pressKey('Enter');
    await flushAll();
    typeInto('ship it');
    (
      fixture.componentInstance as unknown as { handleFilesSelected(files: File[]): void }
    ).handleFilesSelected([new File(['notes'], 'notes.txt', { type: 'text/plain' })]);
    fixture.detectChanges();
    expect(root().querySelector('ngx-decaf-chat-attachment-preview')).not.toBeNull();

    transport.execute.mockResolvedValueOnce({
      commandId: 'goal-err',
      result: { kind: 'error', text: 'goal failed' },
    });
    sendButton().click();
    await flushAll();
    expect(toastError).toHaveBeenCalledWith('goal failed');
    expect(textarea().value).toBe('ship it');
    expect(root().querySelector('[data-testid="harness-command-claim-chip"]')).not.toBeNull();
    expect(root().querySelector('ngx-decaf-chat-attachment-preview')?.textContent).toContain('notes.txt');

    transport.execute.mockRejectedValueOnce(new Error('network down'));
    sendButton().click();
    await flushAll();
    expect(toastError).toHaveBeenCalledWith('network down');
    expect(textarea().value).toBe('ship it');
    expect(root().querySelector('[data-testid="harness-command-claim-chip"]')).not.toBeNull();
    expect(root().querySelector('ngx-decaf-chat-attachment-preview')).not.toBeNull();
  });

  it('C22 undeclared attachments are refused before dispatch', async () => {
    (
      fixture.componentInstance as unknown as { handleFilesSelected(files: File[]): void }
    ).handleFilesSelected([new File(['notes'], 'notes.txt', { type: 'text/plain' })]);
    fixture.detectChanges();
    typeInto('/compact ');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(toastError).toHaveBeenCalledWith('This command does not accept attachments.');
    expect(transport.execute).not.toHaveBeenCalled();
    expect(textarea().value).toBe('/compact ');
    expect(root().querySelector('ngx-decaf-chat-attachment-preview')).not.toBeNull();
  });

  it('C23 a typed command line is dispatched not sent as a message', async () => {
    typeInto('/compact ');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(transport.execute).toHaveBeenCalledWith('new-session', { line: '/compact' });
    expect(chat.send).not.toHaveBeenCalled();
    expect(page.queued()).toHaveLength(0);
  });

  it('a custom command sends its expanded prompt as one chat message', async () => {
    transport.list.mockResolvedValue([
      ...CATALOGUE,
      {
        id: 'custom.review',
        name: 'review',
        definitionId: 'harness.command.custom',
        enabled: true,
        available: true,
      },
    ]);
    transport.expand.mockResolvedValue({ name: 'review', prompt: 'Run custom command /review.' });
    await TestBed.inject(DcfHarnessCommandDirectoryService).refresh();
    typeInto('/review src "a b"');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(transport.expand).toHaveBeenCalledWith('new-session', '/review src "a b"', 'custom.review');
    expect(transport.execute).not.toHaveBeenCalled();
    expect(chat.send).toHaveBeenCalledTimes(1);
    expect((chat.send.mock.calls[0] as unknown[])[0]).toBe('Run custom command /review.');
    await flushAll();
    expect(textarea().value).toBe('');
  });

  it('a picked Global command keeps its id over the Project one of the same name', async () => {
    transport.list.mockResolvedValue(
      (['global', 'project'] as const).map((scope) => ({
        id: scope === 'global' ? 'global:go' : 'project:w1:go',
        name: 'go',
        scope,
        definitionId: 'harness.command.custom',
        input: { hint: '<path>' },
        enabled: true,
        available: true,
      }))
    );
    transport.expand.mockResolvedValue({ name: 'go', prompt: 'expanded' });
    await TestBed.inject(DcfHarnessCommandDirectoryService).refresh();
    typeInto('/go');
    await flushAll();
    const options = [...root().querySelectorAll<HTMLElement>('[data-testid="chat-slash-command-go"]')];
    expect(options.map((option) => option.textContent?.includes('Project'))).toEqual([true, false]);
    options[1].querySelector('button')!.click();
    // typed at once, before any render: the claim must not wipe it
    typeInto('src');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(transport.expand).toHaveBeenCalledWith('new-session', '/go src', 'global:go');
  });

  it('keeps what is typed while a command is in flight and runs the next Enter after it', async () => {
    transport.list.mockResolvedValue([
      ...CATALOGUE,
      { id: 'global:review', name: 'review', definitionId: 'harness.command.custom', enabled: true, available: true },
    ]);
    let release!: (value: unknown) => void;
    transport.expand
      .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)))
      .mockResolvedValue({ name: 'review', prompt: 'second' });
    await TestBed.inject(DcfHarnessCommandDirectoryService).refresh();
    typeInto('/review one');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(textarea().value).toBe('');
    typeInto('/review two');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    typeInto('later');
    release({ name: 'review', prompt: 'first' });
    await flushAll();
    await flushAll();
    expect(transport.expand.mock.calls.map((call) => call[1])).toEqual(['/review one', '/review two']);
    expect(chat.send).toHaveBeenCalledTimes(2);
    expect(textarea().value).toBe('later');
  });

  it('a refused custom command toasts why and keeps the draft', async () => {
    transport.list.mockResolvedValue([
      ...CATALOGUE,
      { id: 'custom.other', name: 'other', definitionId: 'harness.command.custom', enabled: true, available: true },
    ]);
    transport.expand.mockRejectedValue(
      Object.assign(new Error('internal'), { detail: { code: 'projectScopeMismatch', params: {} } })
    );
    await TestBed.inject(DcfHarnessCommandDirectoryService).refresh();
    typeInto('/other x');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(toastError).toHaveBeenCalledWith('This command belongs to another project.');
    expect(textarea().value).toBe('/other x');
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('a client command opens its popup, applies a pick and shows a load error', async () => {
    const onSelect = vi.fn();
    const options = vi.fn(async () => [{ id: 'fast', label: 'Fast' }]);
    const dispose = TestBed.inject(DcfHarnessClientCommandsService).register({
      name: 'speed',
      ui: { kind: 'popupSelect', options, onSelect },
    });
    await flushAll();
    typeInto('/speed');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    root().querySelector<HTMLElement>('[data-testid="harness-command-popup-option"]')!.click();
    await flushAll();
    expect(onSelect).toHaveBeenCalledWith({ id: 'fast', label: 'Fast' }, { sessionId: null });
    expect(transport.execute).not.toHaveBeenCalled();

    options.mockRejectedValueOnce(new Error('Not available for this model'));
    typeInto('/speed');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(root().querySelector('[data-testid="harness-command-popup-empty"]')?.textContent).toContain(
      'Not available for this model'
    );
    dispose();
  });

  it('/context runs in the client and never reaches the server', async () => {
    typeInto('/context');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(toastError).toHaveBeenCalledWith(lookup('harness.commands.noContext'));
    expect(transport.execute).not.toHaveBeenCalled();
    expect(chat.send).not.toHaveBeenCalled();
    expect(textarea().value).toBe('');
  });

  it('C24 an unknown typed command is never downgraded to a prompt', async () => {
    typeInto('/nope ');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(toastError).toHaveBeenCalledWith('Unknown command: /nope');
    expect(textarea().value).toBe('/nope ');
    expect(transport.execute).not.toHaveBeenCalled();
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('F1 Enter submits an unknown command typed without a space while the open menu is empty', async () => {
    typeInto('/nope');
    await flushAll();
    expect(root().querySelector('[data-testid="chat-slash-empty"]')).not.toBeNull();
    pressKey('Enter');
    await flushAll();
    expect(toastError).toHaveBeenCalledWith('Unknown command: /nope');
    expect(textarea().value).toBe('/nope');
    expect(transport.execute).not.toHaveBeenCalled();
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('F1 Tab and Shift+Tab move focus when the open menu is empty', async () => {
    typeInto('/nope');
    await flushAll();
    textarea().focus();
    const tab = pressKey('Tab');
    const shiftTab = pressKey('Tab', { shiftKey: true });
    await flushAll();
    expect(tab.defaultPrevented).toBe(false);
    expect(shiftTab.defaultPrevented).toBe(false);
    expect(toastError).not.toHaveBeenCalled();
    expect(transport.execute).not.toHaveBeenCalled();
    expect(chat.send).not.toHaveBeenCalled();
    expect(root().querySelector('[data-testid="chat-slash-commands"]')).not.toBeNull();
  });

  it('F1 Enter dispatches a full command alias typed with an empty menu', async () => {
    typeInto('/compactar');
    await flushAll();
    expect(root().querySelector('[data-testid="chat-slash-empty"]')).not.toBeNull();
    pressKey('Enter');
    await flushAll();
    expect(transport.execute).toHaveBeenCalledWith('new-session', { line: '/compactar' });
    expect(chat.send).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it('F1 Enter submits a full non-user-invocable skill name with an empty menu', async () => {
    skillCatalog = [
      {
        name: 'only-model',
        description: 'Hidden from users',
        source: 'workspace',
        invocation: { modelInvocable: true, userInvocable: false },
      },
    ];
    await TestBed.inject(DcfHarnessCommandDirectoryService).load('new-session');
    typeInto('/only-model');
    await flushAll();
    expect(root().querySelector('[data-testid="chat-slash-empty"]')).not.toBeNull();
    pressKey('Enter');
    await flushAll();
    expect(toastError).toHaveBeenCalledWith('Unknown command: /only-model');
    expect(textarea().value).toBe('/only-model');
    expect(transport.execute).not.toHaveBeenCalled();
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('C15 the Skills section lists user-invocable skills and a skill row sends a message', async () => {
    skillCatalog = [
      { name: 'review-pr', description: 'Review a pull request', source: 'workspace', invocation: { modelInvocable: true, userInvocable: true } },
      { name: 'only-user', description: 'Manual checklist', source: 'workspace', invocation: { modelInvocable: false, userInvocable: true } },
      { name: 'only-model', description: 'Hidden from users', source: 'workspace', invocation: { modelInvocable: true, userInvocable: false } },
      { name: 'goal', description: 'Shadowed skill', source: 'workspace', invocation: { modelInvocable: true, userInvocable: true } },
    ];
    await TestBed.inject(DcfHarnessCommandDirectoryService).load('new-session');
    await openMenuWithSlash();
    const options = Array.from(root().querySelectorAll('[data-command-index]'));
    const names = options.map((option) => option.getAttribute('data-command'));
    expect(names).toContain('review-pr');
    expect(names).toContain('only-user');
    expect(names).not.toContain('only-model');
    expect(names.filter((name) => name === 'goal')).toHaveLength(1);
    expect(root().textContent).toContain('Skills');
    const onlyUser = optionButton('only-user');
    expect(onlyUser.textContent).toContain('[user only]');
    expect(onlyUser.textContent).toContain('Manual checklist');

    optionButton('review-pr').click();
    await flushAll();
    expect(textarea().value).toBe('/review-pr ');
    expect(transport.execute).not.toHaveBeenCalled();
    expect(chat.send).not.toHaveBeenCalled();

    sendButton().click();
    await flushAll();
    expect(chat.send).toHaveBeenCalledWith('/review-pr', [], expect.anything(), expect.anything());
    expect(transport.execute).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();

    typeInto('/review-pr now');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(chat.send).toHaveBeenNthCalledWith(2, '/review-pr now', [], expect.anything(), expect.anything());
    expect(transport.execute).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();

    typeInto('/goal ship it');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(transport.execute).toHaveBeenCalledWith('new-session', { line: '/goal ship it' });
  });

  it('C29 bare feedback opens the dialog and submits', async () => {
    await openMenuWithSlash();
    optionButton('feedback').click();
    await flushAll();
    expect(root().querySelector('[data-testid="modal-dialog"]')).not.toBeNull();
    const chips = root().querySelectorAll('[data-testid^="harness-feedback-category-"]');
    expect(chips).toHaveLength(7);
    (
      root().querySelector('[data-testid="harness-feedback-category-product-interaction"]') as HTMLElement
    ).click();
    fixture.detectChanges();
    (root().querySelector('[data-testid="harness-feedback-submit"] button') as HTMLElement).click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.recordFeedback).toHaveBeenCalledTimes(1);
    });
    expect(transport.recordFeedback).toHaveBeenCalledWith('new-session', {
      category: 'product-interaction',
    });
    expect(toastSuccess).toHaveBeenCalledWith('Thanks for your feedback');
    await flushAll();
    expect(root().querySelector('[data-testid="modal-dialog"]')).toBeNull();
    expect(sdkMessages()).toHaveLength(0);
    expect(transport.execute).not.toHaveBeenCalled();

    typeInto('/feedback');
    await flushAll();
    pressKey('Escape');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(root().querySelector('[data-testid="modal-dialog"]')).not.toBeNull();
    (root().querySelector('[data-testid="harness-feedback-submit"] button') as HTMLElement).click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.recordFeedback).toHaveBeenCalledTimes(2);
    });
    expect(transport.recordFeedback).toHaveBeenLastCalledWith('new-session', {});
    await flushAll();
    expect(root().querySelector('[data-testid="modal-dialog"]')).toBeNull();
    expect(sdkMessages()).toHaveLength(0);
  });

  it('C41 a new conversation lists commands and creates the session on dispatch', async () => {
    expect(transport.list).toHaveBeenCalledWith('new-session');
    expect(transport.execute).not.toHaveBeenCalled();
    await openMenuWithPlus();
    expect(transport.execute).not.toHaveBeenCalled();
    expect(page.activeSessionId()).toBeNull();
    optionButton('compact').click();
    await flushAll();
    expect(transport.execute).toHaveBeenCalledWith('new-session', { line: '/compact' });
    expect(page.activeSessionId()).toBe('new-session');
  });

  it('a pick made before the first message shows its chip and goes with that message', async () => {
    chat.configure.mockImplementation(({ sessionId }: { sessionId: string }) => (chat.sessionId = sessionId));
    await page.selectWorkspace('ws-2');
    const draft = page.draftSessionId() as string;
    const store = TestBed.inject(DcfHarnessComposerInsertService);
    // As the browser panel writes it: under the id it was given.
    store.writeReference(draft, { label: '1 element', text: 'BLOCK', rows: [], removeRow: () => undefined });
    await flushAll();
    expect(root().textContent).toContain('1 element');

    typeInto('look');
    pressKey('Enter');
    await flushAll();
    expect(chat.send).toHaveBeenCalledWith('look\n\nBLOCK', [], [], expect.anything());
    // The same id, so the panel keeps its page.
    expect(page.activeSessionId()).toBe(draft);
    expect(store.readReferences(draft)).toEqual([]);
  });

  it('C42 a command sent during a turn is dispatched not queued', async () => {
    chat.running.set(true);
    fixture.detectChanges();
    typeInto('/compact ');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(transport.execute).toHaveBeenCalledWith('new-session', { line: '/compact' });
    expect(page.queued()).toHaveLength(0);
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('C43 a finished command shows one transcript row', async () => {
    const events = [
      {
        id: 's:1',
        sessionId: 'new-session',
        seq: 1,
        ts: 1000,
        type: 'command/run',
        payload: {
          commandId: 'goal-1',
          name: 'goal',
          definitionId: 'harness.command.goal',
          rawInput: ' ship it',
        },
      },
      {
        id: 's:2',
        sessionId: 'new-session',
        seq: 2,
        ts: 1001,
        type: 'command/done',
        payload: { commandId: 'goal-1', result: { kind: 'success', text: 'Goal set.' } },
      },
    ];
    api.history.mockResolvedValue(events);
    transport.execute.mockResolvedValueOnce({
      commandId: 'goal-1',
      result: { kind: 'success', text: 'Goal set.' },
    });
    typeInto('/goal ship it');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().querySelectorAll('[data-testid="workspace-command-row"]')).toHaveLength(1);
    });
    const row = root().querySelector('[data-testid="workspace-command-row"]') as HTMLElement;
    expect(row.textContent).toContain('/goal');
    expect(row.textContent).toContain('ship it');
    expect(row.textContent).toContain('Goal set.');
    expect(row.querySelector('[data-slot="command-actions"]')).toBeNull();
    const reopened = sessionTranscript(events).messages as unknown as Array<Record<string, any>>;
    const reopenedCommand = reopened.find((message) => String(message['id']).startsWith('command:'));
    expect(reopenedCommand?.['id']).toBe('command:goal-1');
    expect(sdkMessages().some((message) => message['id'] === reopenedCommand?.['id'])).toBe(true);
  });

  it('[C88] keeps the chips of an unstarted conversation inside its workspace', () => {
    const store = new DcfHarnessComposerInsertService();
    const chip = { label: 'a', text: 'a', rows: [], removeRow: () => undefined };
    store.draftScope.set('ws');
    store.writeReference('', chip);
    store.draftScope.set('ws2');
    expect(store.readReferences('')).toHaveLength(0);
    store.draftScope.set('ws');
    store.adopt('s1');
    expect(store.readReferences('')).toHaveLength(0);
    expect(store.readReference('s1')).toBe(chip);
  });

  it('C43 a linked compaction event shows its counts and a linked feedback shows its description', async () => {
    api.history.mockResolvedValue([
      {
        id: 's:1',
        sessionId: 'new-session',
        seq: 1,
        ts: 1000,
        type: 'command/run',
        payload: { commandId: 'compact-1', name: 'compact', definitionId: 'harness.command.compact' },
      },
      {
        id: 's:2',
        sessionId: 'new-session',
        seq: 2,
        ts: 1001,
        type: 'session/compacted',
        payload: { coveredMessageCount: 4, tokensBefore: 1000, tokensAfter: 800 },
      },
      {
        id: 's:3',
        sessionId: 'new-session',
        seq: 3,
        ts: 1002,
        type: 'command/done',
        payload: {
          commandId: 'compact-1',
          result: { kind: 'success', text: 'Compacted 4 history items (~200 tokens).', sourceEventSeq: 2 },
        },
      },
    ]);
    transport.execute.mockResolvedValueOnce({
      commandId: 'compact-1',
      result: { kind: 'success', text: 'Compacted 4 history items (~200 tokens).', sourceEventSeq: 2 },
    });
    typeInto('/compact ');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().querySelectorAll('[data-testid="workspace-command-row"]')).toHaveLength(1);
    });
    expect(root().querySelector('[data-testid="workspace-command-row"]')?.textContent).toContain(
      'Compacted 4 history items (~200 tokens)'
    );

    api.history.mockResolvedValue([
      {
        id: 's:4',
        sessionId: 'new-session',
        seq: 4,
        ts: 2000,
        type: 'command/run',
        payload: { commandId: 'feedback-1', name: 'feedback' },
      },
      {
        id: 's:5',
        sessionId: 'new-session',
        seq: 5,
        ts: 2001,
        type: 'feedback/record',
        payload: { source: 'command', description: 'key [REDACTED]' },
      },
      {
        id: 's:6',
        sessionId: 'new-session',
        seq: 6,
        ts: 2002,
        type: 'command/done',
        payload: {
          commandId: 'feedback-1',
          result: { kind: 'success', text: 'Feedback recorded for session new-session', sourceEventSeq: 5 },
        },
      },
    ]);
    transport.execute.mockResolvedValueOnce({
      commandId: 'feedback-1',
      result: { kind: 'success', text: 'Feedback recorded for session new-session', sourceEventSeq: 5 },
    });
    typeInto('/feedback key sk-abc');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().querySelectorAll('[data-testid="workspace-command-row"]')).toHaveLength(2);
    });
    const rows = Array.from(root().querySelectorAll('[data-testid="workspace-command-row"]'));
    expect(rows[1].textContent).toContain('key [REDACTED]');
    expect(rows[1].textContent).not.toContain('Feedback recorded for session');
  });

  it('C33 the footer shows the branch seat with git on, the label with git off and nothing without a repository', async () => {
    seatRepo.set(true);
    const dispose = registerWorkspaceBranchEntry({
      id: 'test.branch',
      pluginId: 'git',
      component: TestBranchSeatComponent,
      hostInputs: ['workspaceId'],
    });
    try {
      page.workspaces.set([{ workspaceId: 'ws-1', title: 'one', path: '/w' }]);
      page.branch.set('main');
      setActivePlugins(['git']);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="test-branch-seat"]')?.textContent?.trim()).toBe('ws-1');
      expect(root().querySelector('[data-testid="workspace-footer-branch"]')).toBeNull();

      page.activeSessionId.set('session-running');
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="test-branch-seat"]')).not.toBeNull();

      setActivePlugins(['files']);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="test-branch-seat"]')).toBeNull();
      expect(root().querySelector('[data-testid="workspace-footer-branch"]')?.textContent).toContain('main');

      setActivePlugins(['git']);
      seatRepo.set(false);
      page.branch.set(null);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="test-branch-seat"]')).toBeNull();
      expect(root().querySelector('[data-testid="workspace-footer-branch"]')).toBeNull();
    } finally {
      dispose();
      seatRepo.set(true);
      setActivePlugins(null);
      page.branch.set(null);
      page.workspaces.set([]);
      page.activeSessionId.set(null);
    }
  });

  it('C33 the composer mic seat replaces the disabled button while its plugin is on, and leaves the button otherwise', () => {
    // With no entry, and with the entry of a plugin that is off, the always-disabled button stays.
    expect(root().querySelector('[data-testid="chat-mic-button"]')).not.toBeNull();
    const dispose = registerWorkspaceComposerMicEntry({
      id: 'test.mic',
      pluginId: 'voice',
      component: TestMicSeatComponent,
      hostInputs: ['sessionId', 'apiBaseUrl', 'apiToken'],
    });
    try {
      setActivePlugins(['files']);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="test-mic-seat"]')).toBeNull();
      expect(root().querySelector('[data-testid="chat-mic-button"]')).not.toBeNull();

      setActivePlugins(['voice']);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="test-mic-seat"]')?.textContent?.trim()).toBe('mic-seat');
      expect(root().querySelector('[data-testid="chat-mic-button"]')).toBeNull();

      setActivePlugins([]);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="test-mic-seat"]')).toBeNull();
      expect(root().querySelector('[data-testid="chat-mic-button"]')).not.toBeNull();
    } finally {
      dispose();
      setActivePlugins(null);
    }
  });

  it('drags the column width from either side, remembers it and keeps it in a narrow region', () => {
    localStorage.removeItem(CHAT_WIDTH_STORAGE_KEY);
    const component = fixture.componentInstance as unknown as { regionWidth: { set(width: number): void } };
    const chatRoot = () => root().querySelector('[data-testid="workspace-chat"]') as HTMLElement;
    const handles = () => [...root().querySelectorAll<HTMLElement>('[data-testid="shell-resize-handle"]')];
    const variable = () => chatRoot().style.getPropertyValue('--dcf-chat-width');
    const region = (width: number) => {
      component.regionWidth.set(width);
      fixture.detectChanges();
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
    fixture.detectChanges();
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
    const second = TestBed.createComponent(HarnessWorkspaceChatComponent);
    second.detectChanges();
    const chatRoot = (second.nativeElement as HTMLElement).querySelector('[data-testid="workspace-chat"]') as HTMLElement;
    expect(chatRoot.style.getPropertyValue('--dcf-chat-width')).toBe(expected);
    second.destroy();
    localStorage.removeItem(CHAT_WIDTH_STORAGE_KEY);
  });
});

describe('HarnessWorkspaceChatComponent composer reference', () => {
  const page = {
    activeSessionId: signal('session-1'),
    pendingApproval: signal(null),
    sendMessage: vi.fn(async (_text: string, _attachments: unknown[]) => undefined),
  };
  const reference = { label: '1 element', text: 'BLOCK', rows: [], removeRow: () => undefined };
  let store: DcfHarnessComposerInsertService;
  let component: HarnessWorkspaceChatComponent;

  beforeEach(() => {
    vi.clearAllMocks();
    page.activeSessionId.set('session-1');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
        { provide: HARNESS_WORKSPACE_API, useValue: {} },
        { provide: HARNESS_PROVIDERS_API, useValue: {} },
        { provide: HarnessPreferencesService, useValue: { generalDefaults: GENERAL_VALUES, general: signal({ ...GENERAL_VALUES }) } },
        { provide: AGENT_COMMAND_TRANSPORT, useValue: COMMAND_TRANSPORT },
        { provide: WorkspaceService, useValue: page },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: AgentChatService,
          useValue: { messages: signal([]), running: signal(false), error: signal(null), sessionId: 'session-1' },
        },
      ],
    });
    store = TestBed.inject(DcfHarnessComposerInsertService);
    store.writeReference('session-1', reference);
    component = TestBed.runInInjectionContext(() => new HarnessWorkspaceChatComponent());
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
