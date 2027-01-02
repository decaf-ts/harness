/**
 * @module harness-workspaces/ui/components/chat/chat.component.spec
 * @summary The chat as the Workspace page binds it: the page data load, Roll back against the session log, the
 * command plane against the real {@link WorkspaceService}, and the footer and composer parts of the page.
 */
import { NgComponentOutlet } from '@angular/common';
import { Component, ElementRef, EnvironmentInjector, computed, createEnvironmentInjector, inject, input, signal, type WritableSignal } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { TranslateModule, TranslateService, provideTranslateParser } from '@ngx-translate/core';
import { I18nParser, NgxMediaService, NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUILTIN_COMMAND_DEFINITION_IDS } from '@decaf-ts/harness/shared';
import type { CommandDescriptor, SkillCatalogEntry } from '@decaf-ts/harness/shared';
import { WORKSPACE_FILES_CHAT } from '@decaf-ts/harness-files/ui';
import { AGENT_COMMAND_TRANSPORT, AGENT_SKILL_TRANSPORT, AgentChatService, DcfHarnessClientCommandsService, agentChatMessagesFromUI, DcfHarnessChatComponent } from '@decaf-ts/harness-chat/ui';
import { HARNESS_CHAT_ENGINE } from '@decaf-ts/harness-chat/ui/shell';
import { DcfHarnessCommandDirectoryService } from '@decaf-ts/harness-chat/ui';
import type { AgentChatMessageView } from '@decaf-ts/harness-chat/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setActivePlugins, HARNESS_WORKSPACE_PAGE, HarnessUiApi } from '@decaf-ts/harness-core/ui/common';
import type { TaskView } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_UPDATES } from '@decaf-ts/harness-core/ui/shell';
import { registerWorkspaceBranchEntry } from '../../services/workspace-branch.registry';
import { registerWorkspaceWorktreeEntry } from '../../services/workspace-worktree.registry';
import { registerWorkspaceConversationEntry } from './conversation.registry';
import { agentProfileView, taskView } from '@harness/testing/harness-fixtures';
import { registerWorkspaceComposerMicEntry, workspaceComposerMicExpanded } from '@decaf-ts/harness-core/ui/common';
import { GENERAL_VALUES } from '@harness/testing/general-values';
import { loadStoredDraft, markDraftAttachmentsUnloaded, saveDraft, workspaceDraftStorageKey } from '../../helpers/workspace-draft-state';
import { HarnessPreferencesService } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessComposerInsertService } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_WORKSPACE_API } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_PROVIDERS_API } from '@decaf-ts/harness-core/ui/common';
import { sessionTranscript } from '../../helpers/harness-session-transcript';
import { WorkspaceService } from '../../services/workspace.service';
import { DcfHarnessPanesService } from '../../services/panes.service';
import { DcfHarnessConversationService } from '../../services/conversation.service';
import { HARNESS_PANE } from '../../helpers/workspace-pane';
import { DcfHarnessWorkspacesChatComponent } from './chat.component';
import { harnessWorkspaceChatTheme } from './theme';
import { DcfHarnessVoiceMicButtonComponent } from '../../../../../voice/src/ui/components/mic-button/mic-button.component';
import { fakeBrowser } from '../../../../../voice/src/ui/helpers/fakes';
import { VOICE_SETTINGS_TRANSPORT, VOICE_TRANSPORT } from '../../../../../voice/src/ui/transport/voice.client';
import { DEFAULT_VOICE_SETTINGS } from '../../../../../voice/src/shared/models/VoiceSettings';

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

describe('DcfHarnessWorkspacesChatComponent page load', () => {
  const page = {
    activeSessionId: signal('session-1'),
    pendingApproval: signal(null),
    newSessionIsolating: signal(false),
    init: vi.fn(() => Promise.resolve()),
  };
  let component: DcfHarnessWorkspacesChatComponent;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: {} },
        { provide: HarnessUiApi, useValue: {} },
        { provide: HarnessPreferencesService, useValue: { generalDefaults: GENERAL_VALUES, general: signal({ ...GENERAL_VALUES }) } },
        { provide: WorkspaceService, useValue: page },
        { provide: AgentChatService, useValue: { running: signal(false) } },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: vi.fn(async () => []), providerDefault: vi.fn(async () => null), lastUsedModels: vi.fn(async () => ({ workspaces: {}, providers: {} })) } },
        { provide: HARNESS_CHAT_ENGINE, useValue: { running: signal(false), error: signal(null), sessionId: undefined, reset: vi.fn(), configure: vi.fn(), transcript: () => null, send: vi.fn(), cancel: vi.fn() } },
        { provide: DcfHarnessConversationService, useFactory: () => inject(DcfHarnessPanesService).focused() },
      ],
    });
    component = TestBed.runInInjectionContext(() => new DcfHarnessWorkspacesChatComponent());
  });

  it('starts the workspace page data load even when the sidebar host is not mounted', () => {
    component.ngOnInit();

    expect(page.init).toHaveBeenCalledTimes(1);
  });
});

describe('DcfHarnessWorkspacesChatComponent roll back against the session log', () => {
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
        { provide: HarnessUiApi, useValue: {} },
        { provide: HarnessPreferencesService, useValue: { generalDefaults: GENERAL_VALUES, general: signal({ ...GENERAL_VALUES }) } },
        { provide: AGENT_COMMAND_TRANSPORT, useValue: COMMAND_TRANSPORT },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: AgentChatService,
          useValue: { messages, running: signal(false), error, sessionId: 'session-1', reset: vi.fn(), configure: vi.fn(), transcript: () => null },
        },
        { provide: HARNESS_CHAT_ENGINE, useExisting: AgentChatService },
        { provide: DcfHarnessConversationService, useFactory: () => inject(DcfHarnessPanesService).focused() },
      ],
    });
    TestBed.inject(DcfHarnessPanesService).focused().activeSessionId.set('session-1');
    component = TestBed.runInInjectionContext(() => {
      // The chat of the page, bound to the host the binding builds.
      const binding = new DcfHarnessWorkspacesChatComponent();
      return Object.assign(new DcfHarnessChatComponent(), { host: () => binding.chatHost });
    }) as unknown as MessageHandlers;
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
    void component.handleRewindConfirm();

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
    void component.handleRewindConfirm();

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
    void component.handleRewindConfirm();

    await vi.waitFor(() =>
      expect(api.rewindSession).toHaveBeenCalledWith('session-1', { retractedUserMessageId: 'user-other-tab' })
    );
  });

  it('reports an error and rewinds nothing when the log does not know the reply', async () => {
    log([3, 'user', 'user-1'], [13, 'user', 'user-2']);
    const reply = message('assistant', 'run-1');
    messages.set([message('user', 'client-1'), reply, message('user', 'client-2', 'user-2')]);

    component.handleRollback(reply);
    void component.handleRewindConfirm();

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
  readonly focused = input<boolean | undefined>(undefined);
}

/** Stand-in for the git worktree checkbox of the new-conversation row. */
@Component({
  selector: 'ngx-test-worktree-seat',
  standalone: true,
  template: `<span data-testid="test-worktree-seat">worktree-seat</span>`,
})
class TestWorktreeSeatComponent {}

/** Seat of another plugin that reads the page of the chat it is drawn in and its own plugin updates. */
@Component({
  selector: 'ngx-test-page-seat',
  standalone: true,
  template: `<span data-testid="test-page-seat">{{ page.activeSessionId() ?? 'none' }}|{{ updatesName() }}</span>`,
})
class TestPageSeatComponent {
  protected readonly page = inject(HARNESS_WORKSPACE_PAGE);
  private readonly updates = inject(HARNESS_UPDATES) as { name?: string };
  protected updatesName(): string {
    return this.updates?.name ?? '';
  }
}

/** Draws a workspace chat in the environment injector it is given, as a pane does. */
@Component({
  selector: 'ngx-test-chat-outlet',
  standalone: true,
  imports: [NgComponentOutlet],
  template: `<ng-container *ngComponentOutlet="component; environmentInjector: env()" />`,
})
class ChatOutletHostComponent {
  readonly component = DcfHarnessWorkspacesChatComponent;
  readonly env = input.required<EnvironmentInjector>();
}

/** Slot screen of the conversation window: draws the session id it receives. */
@Component({
  selector: 'ngx-test-talk-conversation',
  standalone: true,
  template: `<p data-testid="test-talk-conversation">{{ sessionId() }}</p>`,
})
class TestTalkConversationComponent {
  readonly sessionId = input<string | undefined>(undefined);
}

describe('DcfHarnessWorkspacesChatComponent command plane', () => {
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
    nextCallCost: vi.fn(),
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
  const uiApi = {
    task: vi.fn(),
    agents: vi.fn(),
  };
  /** Fake of `HarnessUiApi`: every method that is not a reading throws. */
  const readOnlyUiApi = new Proxy(uiApi, {
    get(target, property, receiver) {
      if (property in target || typeof property === 'symbol' || property === 'then' || property === 'toJSON' || property === 'ngOnDestroy') {
        return Reflect.get(target, property, receiver);
      }
      return () => {
        throw new Error(`${String(property)} is not a reading`);
      };
    },
  });

  function talkTask(overrides: Record<string, unknown> = {}): TaskView {
    return {
      ...taskView({ id: 'task-1', title: 'Ask the reviewer', status: 'in_progress' }),
      kind: 'talk',
      agentProfileId: 'agent-1',
      sessionId: 'talk-session-1',
      ...overrides,
    } as unknown as TaskView;
  }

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
    stopping: signal(false),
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

  let fixture: ComponentFixture<DcfHarnessWorkspacesChatComponent>;
  let page: WorkspaceService;
  let conversation: ReturnType<DcfHarnessPanesService['focused']>;
  let toastSuccess: ReturnType<typeof vi.spyOn>;
  let toastError: ReturnType<typeof vi.spyOn>;
  let disposeTalkSlot: (() => void) | undefined;

  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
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
    api.nextCallCost.mockResolvedValue({ known: false });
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
    uiApi.task.mockReset();
    uiApi.agents.mockReset();
    uiApi.task.mockReturnValue(of(talkTask()));
    uiApi.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Code Reviewer' })]));
    skillCatalog = [];
    sdkMessages.set([]);
    chat.running.set(false);
    chat.error.set(null);
    chat.sessionId = 'new-session';
    chat.configure.mockReset();
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesChatComponent, TranslateModule.forRoot({ parser: provideTranslateParser(I18nParser) })],
      providers: [
        provideRouter([]),
        { provide: HARNESS_WORKSPACE_API, useValue: api },
        { provide: HARNESS_PROVIDERS_API, useValue: api },
        { provide: HarnessUiApi, useValue: readOnlyUiApi },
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
        { provide: HARNESS_WORKSPACE_PAGE, useExisting: WorkspaceService },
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
    conversation = TestBed.inject(DcfHarnessPanesService).focused();
    conversation.activeWorkspaceId.set('ws-1');
    conversation.activeSessionId.set(null);
    page.openTabs.set([]);
    disposeTalkSlot = registerWorkspaceConversationEntry({
      id: 'test.talk',
      pluginId: 'agents',
      loadComponent: async () => TestTalkConversationComponent,
      injector: TestBed.inject(EnvironmentInjector),
      hostInputs: ['sessionId'],
    });
    fixture = TestBed.createComponent(DcfHarnessWorkspacesChatComponent);
    fixture.detectChanges();
    await flushAll();
  });

  afterEach(() => {
    disposeTalkSlot?.();
    disposeTalkSlot = undefined;
    fixture?.destroy();
    localStorage.clear();
    // A typed approval token is kept for the tab: without this it reaches the specs that run after in this worker.
    sessionStorage.clear();
    delete (globalThis as Record<string, unknown>)['HARNESS_APPROVAL_TOKEN'];
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  async function flushAll(): Promise<void> {
    await fixture.whenStable();
    for (let index = 0; index < 12; index += 1) await Promise.resolve();
    fixture.detectChanges();
  }

  function chatInstance(): DcfHarnessChatComponent {
    return fixture.debugElement.query(By.directive(DcfHarnessChatComponent)).componentInstance;
  }

  /** Renders a talk row, opens its card and clicks its conversation action; returns the focused action. */
  async function openTalkFromRow(taskId = 'task-1'): Promise<HTMLButtonElement> {
    sdkMessages.set([
      {
        id: 'assistant-talk',
        role: 'assistant',
        parts: [
          {
            type: 'tool-task_talk',
            toolName: 'task_talk',
            toolCallId: 'call-1',
            state: 'output-available',
            input: { agent: 'reviewer', message: 'Check the diff' },
            output: JSON.stringify({ asked: 'Code Reviewer', taskId, note: 'The answer arrives by itself.' }),
          },
        ],
      },
    ]);
    await flushAll();
    const trigger = root().querySelector<HTMLElement>('ngx-decaf-harness-chat-tool [data-slot="trigger"]');
    expect(trigger).not.toBeNull();
    trigger!.click();
    await flushAll();
    const button = root().querySelector<HTMLButtonElement>('[data-testid="chat-tool-open-talk"] button');
    expect(button).not.toBeNull();
    button!.focus();
    button!.click();
    await flushAll();
    return button!;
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

  it('two workspace chats repeat no id', async () => {
    page.workspaces.set([{ workspaceId: 'ws-1', title: 'One', path: '/one' } as never]);
    conversation.approvalSecret.set('token');
    const second = TestBed.createComponent(DcfHarnessWorkspacesChatComponent);
    second.detectChanges();
    await flushAll();
    const roots = [root(), second.nativeElement as HTMLElement];
    for (const element of roots) {
      element.querySelector<HTMLElement>('[data-testid="workspace-composer-workspace-trigger"] button')!.click();
      const area = element.querySelector<HTMLTextAreaElement>('ngx-decaf-text-area textarea')!;
      area.value = '/';
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }
    second.detectChanges();
    await flushAll();
    second.detectChanges();

    for (const element of roots) {
      expect(element.querySelector('[data-testid="workspace-composer-workspace-menu"]')).not.toBeNull();
      expect(element.querySelector('[data-testid="chat-slash-commands"]')).not.toBeNull();
      expect(element.querySelector('[data-testid="workspace-approval-secret"] input')).not.toBeNull();
      const trigger = element.querySelector('[data-testid="workspace-composer-workspace-trigger"] button');
      const controlled = trigger!.getAttribute('aria-controls')!;
      expect(element.querySelector(`[id="${controlled}"]`)).not.toBeNull();
    }
    const ids = [...document.querySelectorAll('[id]')].map((node) => node.id);
    expect(ids).toEqual([...new Set(ids)]);
    const uids = roots.map((element) =>
      element.querySelector('ngx-decaf-harness-chat-mic-button [data-uid]')!.getAttribute('data-uid')
    );
    expect(uids[0]).not.toBe(uids[1]);
    second.destroy();
  });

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
    expect(root().querySelector('ngx-decaf-harness-chat-attachment-input')?.parentElement?.classList.contains('hidden')).toBe(true);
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
    const listId = input.getAttribute('aria-controls')!;
    const optionId = (index: number): string => listId.replace(/-listbox$/, `-option-${index}`);
    expect(root().querySelector(`[id="${listId}"]`)).not.toBeNull();
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(input.getAttribute('aria-activedescendant')).toBe(optionId(0));
    expect(document.activeElement).toBe(input);
    pressKey('ArrowDown');
    await flushAll();
    expect(input.getAttribute('aria-activedescendant')).toBe(optionId(1));
    pressKey('ArrowUp');
    pressKey('ArrowUp');
    await flushAll();
    expect(input.getAttribute('aria-activedescendant')).toBe(optionId(8));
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
    (chatInstance() as unknown as { handleFilesSelected(files: File[]): void }).handleFilesSelected([
      new File(['x'], 'a.png', { type: 'image/png' }),
    ]);
    fixture.detectChanges();
    expect(notice()).toBeNull();

    page.models.set([{ ...page.models()[0], vision: false, contextWindow: 32_000 }]);
    conversation.contextReading.set({ used: 10, window: 200_000 });
    conversation.activeSessionId.set('s1');
    await flushAll();
    expect(notice()).not.toBeNull();
    // The window of the selected model, not the one of the last run.
    const meter = fixture.debugElement.query(By.css('ngx-decaf-harness-chat-context-meter'));
    expect(meter.componentInstance.window()).toBe(32_000);
  });

  it('C16 popup select filters and opens on the current value', async () => {
    const selectModel = vi.spyOn(conversation, 'selectModel');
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
    expect(conversation.approvalMode()).toBe('auto');
    expect(textarea().value).toBe('/');
  });

  it('C41 a new conversation takes the mode of the project over the general one', async () => {
    const preferences = TestBed.inject(HarnessPreferencesService) as unknown as {
      general: WritableSignal<Record<string, unknown>>;
    };
    const setMode = vi.spyOn(conversation, 'setNewSessionMode');
    preferences.general.set({ ...GENERAL_VALUES, sessionPermission: 'full' });
    fixture.detectChanges();
    await flushAll();
    setMode.mockClear();

    page.projectDefaults.set({ approvalMode: 'auto' });
    fixture.detectChanges();
    await flushAll();
    expect(setMode).toHaveBeenCalledWith('auto');

    setMode.mockClear();
    page.projectDefaults.set(null);
    fixture.detectChanges();
    await flushAll();
    expect(setMode).toHaveBeenCalledWith('full');
    setMode.mockRestore();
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
    conversation.activeSessionId.set('source');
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
    conversation.activeSessionId.set('source');
    await vi.waitFor(async () => {
      await flushAll();
      expect(
        root().querySelector('[data-testid="workspace-approval-escalation"]')?.textContent
      ).toContain('without isolation');
    });
    expect(root().querySelector('[data-testid="workspace-approval-dock"]')?.textContent).toContain('mkdir');
  });

  it('draws the question the agent is waiting for and sends the answer to the terminal route', async () => {
    api.terminalInteractions.mockResolvedValue([
      { id: 'q1', sessionId: 'source', kind: 'question', status: 'pending', payload: { questions: [{ question: 'Which?', options: [{ label: 'this' }] }] }, createdAt: 1, updatedAt: 1 },
    ]);
    conversation.activeSessionId.set('source');
    const card = () => root().querySelector('ngx-decaf-terminal-question')!;
    await vi.waitFor(async () => {
      await flushAll();
      expect(card()).not.toBeNull();
    });
    api.terminalInteractions.mockResolvedValue([]);
    card().querySelector<HTMLElement>('[data-terminal-question-option] button')!.click();
    await flushAll();
    card().querySelector<HTMLElement>('button[type="submit"]')!.click();
    await flushAll();
    expect(api.answerTerminalInteraction).toHaveBeenCalledExactlyOnceWith('q1', { answers: [{ selected: ['this'] }] }, undefined, { quiet: true });
    expect(card()).toBeNull();
  });

  describe('approval card', () => {
    const request = () => ({ id: 'a1', tool: 'shell', args: { command: 'ls' }, createdAt: 1 });
    const card = () => root().querySelector('ngx-decaf-terminal-approval') as HTMLElement;
    const rows = () => Array.from(card().querySelectorAll<HTMLElement>('[data-terminal-approval-option]'));
    beforeEach(async () => {
      api.respondApproval.mockReset().mockResolvedValue({});
      api.sessionApprovals.mockImplementation(async () => [request()]);
      conversation.activeSessionId.set('source');
      await vi.waitFor(async () => {
        await flushAll();
        expect(card()).not.toBeNull();
      });
    });

    it('shows the command and offers no "always allow", which the server cannot record', () => {
      expect(card().querySelector('[data-terminal-approval-command]')?.textContent).toContain('ls');
      expect(rows()).toHaveLength(2);
      expect(card().textContent).not.toContain('Always allow');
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
      const typed = box()!.querySelector('input')!;
      typed.value = '4821';
      typed.dispatchEvent(new Event('input', { bubbles: true }));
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

      conversation.pendingApprovals.update((list) => list.map((entry) => ({ ...entry, payload: { ...entry.payload } })));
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
      'ngx-decaf-harness-chat-attachment-input input[type="file"]'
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
      chatInstance() as unknown as { handleFilesSelected(files: File[]): void }
    ).handleFilesSelected([new File(['notes'], 'notes.txt', { type: 'text/plain' })]);
    fixture.detectChanges();
    expect(root().querySelector('ngx-decaf-harness-chat-attachment-preview')).not.toBeNull();

    transport.execute.mockResolvedValueOnce({
      commandId: 'goal-err',
      result: { kind: 'error', text: 'goal failed' },
    });
    sendButton().click();
    await flushAll();
    expect(toastError).toHaveBeenCalledWith('goal failed');
    expect(textarea().value).toBe('ship it');
    expect(root().querySelector('[data-testid="harness-command-claim-chip"]')).not.toBeNull();
    expect(root().querySelector('ngx-decaf-harness-chat-attachment-preview')?.textContent).toContain('notes.txt');

    transport.execute.mockRejectedValueOnce(new Error('network down'));
    sendButton().click();
    await flushAll();
    expect(toastError).toHaveBeenCalledWith('network down');
    expect(textarea().value).toBe('ship it');
    expect(root().querySelector('[data-testid="harness-command-claim-chip"]')).not.toBeNull();
    expect(root().querySelector('ngx-decaf-harness-chat-attachment-preview')).not.toBeNull();
  });

  it('C22 undeclared attachments are refused before dispatch', async () => {
    (
      chatInstance() as unknown as { handleFilesSelected(files: File[]): void }
    ).handleFilesSelected([new File(['notes'], 'notes.txt', { type: 'text/plain' })]);
    fixture.detectChanges();
    typeInto('/compact ');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(toastError).toHaveBeenCalledWith('This command does not accept attachments.');
    expect(transport.execute).not.toHaveBeenCalled();
    expect(textarea().value).toBe('/compact ');
    expect(root().querySelector('ngx-decaf-harness-chat-attachment-preview')).not.toBeNull();
  });

  it('C23 a typed command line is dispatched not sent as a message', async () => {
    typeInto('/compact ');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(transport.execute).toHaveBeenCalledWith('new-session', { line: '/compact' });
    expect(chat.send).not.toHaveBeenCalled();
    expect(conversation.queued()).toHaveLength(0);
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
    expect(toastError.mock.calls).toEqual([]);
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

  describe('with the pages of two workspaces, one kept behind', () => {
    let address: string;
    let first: ComponentFixture<DcfHarnessWorkspacesChatComponent>;
    let second: ComponentFixture<DcfHarnessWorkspacesChatComponent> | undefined;

    const build = (at: string) => {
      address = at;
      fixture = TestBed.createComponent(DcfHarnessWorkspacesChatComponent);
      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();
      return fixture;
    };
    /** Opens a workspace: the page on screen draws it, or a page of its own does. */
    const open = async (id: string, page_?: ComponentFixture<DcfHarnessWorkspacesChatComponent>) => {
      await page.selectWorkspace(id);
      address = `/workspace/${id}`;
      if (page_) fixture = page_;
      else second = build(address);
      await flushAll();
    };

    beforeEach(async () => {
      second = undefined;
      fixture.destroy();
      address = '/workspace/ws-1';
      vi.spyOn(TestBed.inject(Router), 'url', 'get').mockImplementation(() => address);
      conversation.activeWorkspaceId.set('ws-9');
      await page.selectWorkspace('ws-1');
      first = build('/workspace/ws-1');
      await flushAll();
    });

    afterEach(() => {
      first.destroy();
      second?.destroy();
    });

    it('puts a dictated text at the caret of a page that comes back, and spares the draft of the other', async () => {
      const store = TestBed.inject(DcfHarnessComposerInsertService);
      await open('ws-2');
      typeInto('a long draft of the other workspace');
      await open('ws-1', first);
      typeInto('ab');
      textarea().setSelectionRange(1, 1);
      const at = store.captureInsertion();
      expect(at).toMatchObject({ start: 1, draft: 'ab' });
      expect(store.insert('DICTATED ', at!)).toBe(true);
      await applyInsert();
      expect(textarea().value).toBe('aDICTATED b');
      expect(store.request()).toBeNull();
      await open('ws-2', second);
      await vi.waitFor(() => expect(textarea().value).toBe('a long draft of the other workspace'));
    });

    it('writes a text without a point once, after the kept draft, and never in the page behind', async () => {
      const store = TestBed.inject(DcfHarnessComposerInsertService);
      typeInto('kept');
      await open('ws-2');
      await page.selectWorkspace('ws-1');
      store.insert(' more');
      second!.detectChanges();
      fixture = first;
      address = '/workspace/ws-1';
      await applyInsert();
      await vi.waitFor(() => expect(textarea().value).toContain(' more'));
      expect(textarea().value.replace(' more', '')).toBe('kept');
      expect(store.request()).toBeNull();
      await open('ws-2', second);
      expect(textarea().value).toBe('');
    });

    it('keeps an inserted text while the composer is busy, and writes it after', async () => {
      const store = TestBed.inject(DcfHarnessComposerInsertService);
      conversation.newSessionIsolating.set(true);
      await flushAll();
      store.insert('later');
      await applyInsert();
      expect(store.request()).not.toBeNull();
      conversation.newSessionIsolating.set(false);
      await flushAll();
      await applyInsert();
      expect(textarea().value).toBe('later');
    });

    it('does not send the text of one conversation to the one being read', async () => {
      typeInto('for the first');
      const send = vi.spyOn(conversation, 'sendMessage');
      let finish!: (events: unknown[]) => void;
      api.history.mockReturnValueOnce(new Promise<unknown[]>((resolve) => (finish = resolve)));
      const opening = page.openSession('other', 'Other', 'ws-2');
      await vi.waitFor(() => expect(page.activeSessionId()).toBe('other'));
      await flushAll();
      expect(textarea().disabled).toBe(true);
      await chatInstance().handleSend('for the first');
      expect(send).not.toHaveBeenCalled();
      finish([]);
      await opening;
      await page.selectWorkspace('ws-1');
      await flushAll();
      expect(textarea().disabled).toBe(false);
      await vi.waitFor(() => expect(textarea().value).toBe('for the first'));
    });

    it('leaves a kept draft to the page behind while the page of a worktree waits', async () => {
      first.destroy();
      conversation.newSessionIsolating.set(true);
      conversation.keepDraft(conversation.conversationId()!, { text: 'leaving', attachments: [] });
      const other = build('/workspace/ws-1');
      try {
        await flushAll();
        expect(textarea().value).toBe('');
        conversation.newSessionIsolating.set(false);
        await flushAll();
        await vi.waitFor(() => expect(textarea().value).toBe('leaving'));
      } finally {
        other.destroy();
      }
    });
  });

  it('keeps the draft letter by letter over several trips to another page', async () => {
    typeInto('hello');
    const events = TestBed.inject(Router).events as unknown as { next(event: unknown): void };
    const { NavigationEnd, NavigationStart } = await import('@angular/router');
    for (let trip = 0; trip < 3; trip += 1) {
      for (const url of ['/settings', '/workspace/ws-1']) {
        events.next(new NavigationStart(trip, url));
        events.next(new NavigationEnd(trip, url, url));
      }
    }
    expect(chatInstance().readDraft().text).toBe('hello');
    await flushAll();
    expect(textarea().value).toBe('hello');
    expect(chatInstance().readDraft().text).toBe('hello');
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

  describe('a command whose conversation was left', () => {
    const leave = async () => {
      chat.sessionId = 'other';
      conversation.activeSessionId.set('other');
      await flushAll();
    };

    beforeEach(async () => {
      conversation.activeSessionId.set('new-session');
      await flushAll();
    });

    it('gives its text back to its own conversation when it fails', async () => {
      let refuse!: (error: Error) => void;
      transport.execute.mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
      typeInto('/compact the first part');
      pressKey('Enter');
      await vi.waitFor(() => expect(transport.execute).toHaveBeenCalled());
      const keep = vi.spyOn(conversation, 'keepDraft');
      await leave();
      refuse(new Error('no model'));
      await flushAll();
      expect(toastError).toHaveBeenCalledWith('no model');
      expect(textarea().value).toBe('');
      expect(keep).toHaveBeenCalledWith('new-session', { text: '/compact the first part', attachments: [] });
      chat.sessionId = 'new-session';
      conversation.activeSessionId.set('new-session');
      await flushAll();
      await vi.waitFor(() => expect(textarea().value).toBe('/compact the first part'));
    });

    it('does not run a waiting line in the conversation opened meanwhile', async () => {
      let finish!: (value: unknown) => void;
      transport.execute.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
      typeInto('/compact one');
      pressKey('Enter');
      await vi.waitFor(() => expect(transport.execute).toHaveBeenCalled());
      typeInto('/plan on');
      pressKey('Enter');
      const keep = vi.spyOn(conversation, 'keepDraft');
      const adopt = vi.spyOn(conversation, 'adoptSession');
      await leave();
      finish({ commandId: 'c1', result: { kind: 'success' } });
      await flushAll();
      expect(transport.execute).toHaveBeenCalledTimes(1);
      // The conversation on screen is not started by a line that is not its own.
      expect(adopt).not.toHaveBeenCalled();
      expect(keep).toHaveBeenCalledWith('new-session', { text: '/plan on', attachments: [] });
    });

    it('does not send the prompt of a custom command to the conversation opened while it was expanded', async () => {
      transport.list.mockResolvedValue([...CATALOGUE, { id: 'c:mine', name: 'mine', definitionId: 'harness.command.custom', enabled: true, available: true }]);
      await TestBed.inject(DcfHarnessCommandDirectoryService).refresh();
      let finish!: (value: { prompt: string }) => void;
      transport.expand.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
      const send = vi.spyOn(conversation, 'sendMessage');
      typeInto('/mine now');
      await flushAll();
      pressKey('Enter');
      await vi.waitFor(() => expect(transport.expand).toHaveBeenCalled());
      await leave();
      finish({ prompt: 'expanded' });
      await flushAll();
      expect(send).not.toHaveBeenCalled();
    });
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
    expect(root().querySelector('[data-testid="dialog-dialog"]')).not.toBeNull();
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
    expect(root().querySelector('[data-testid="dialog-dialog"]')).toBeNull();
    expect(sdkMessages()).toHaveLength(0);
    expect(transport.execute).not.toHaveBeenCalled();

    typeInto('/feedback');
    await flushAll();
    pressKey('Escape');
    await flushAll();
    pressKey('Enter');
    await flushAll();
    expect(root().querySelector('[data-testid="dialog-dialog"]')).not.toBeNull();
    (root().querySelector('[data-testid="harness-feedback-submit"] button') as HTMLElement).click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(transport.recordFeedback).toHaveBeenCalledTimes(2);
    });
    expect(transport.recordFeedback).toHaveBeenLastCalledWith('new-session', {});
    await flushAll();
    expect(root().querySelector('[data-testid="dialog-dialog"]')).toBeNull();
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
    expect(toastError.mock.calls).toEqual([]);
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
    expect(conversation.queued()).toHaveLength(0);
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

  it('C32 the workspace binding fills the footer and the composer', async () => {
    page.workspaces.set([{ workspaceId: 'ws-1', title: 'one', path: '/w' }]);
    conversation.branch.set('main');
    page.noProvider.set(true);
    sdkMessages.set([{ id: 'user-1', role: 'user', parts: [{ type: 'text', text: 'Started' }] }]);
    const turn = {
      turnId: 't1',
      startedAt: 1,
      status: 'completed',
      steps: 1,
      entries: [],
      usage: { inputTokens: 1200, outputTokens: 30 },
    };
    Object.defineProperty(conversation, 'turns', { value: signal([turn]) });
    const second = TestBed.createComponent(DcfHarnessWorkspacesChatComponent);
    second.detectChanges();
    const view = second.nativeElement as HTMLElement;
    const text = (id: string) => view.querySelector(`[data-testid="${id}"]`)?.textContent?.trim();
    expect(text('workspace-footer-folder')).toBe('one');
    expect(text('workspace-footer-branch')).toBe('main');
    expect(text('workspace-footer-turns')).toContain('1');
    expect(text('workspace-footer-input')).toContain('1.2');
    expect(text('workspace-footer-output')).toContain('30');
    const labelOf = (id: string) =>
      Array.from(view.querySelector(`[data-testid="${id}"]`)?.children ?? [])
        .find((child) => child.tagName === 'SPAN' && child.getAttribute('aria-hidden') !== 'true')
        ?.textContent?.trim();
    const titleOf = (id: string) => view.querySelector(`[data-testid="${id}"]`)?.getAttribute('title');
    expect(labelOf('workspace-footer-turns')).toBe('Turns: 1');
    expect(titleOf('workspace-footer-turns')).toBe('Turns: 1');
    expect(labelOf('workspace-footer-input')).toBe('Input: 1.2K');
    expect(titleOf('workspace-footer-input')).toBe('Input tokens: 1.2K');
    expect(labelOf('workspace-footer-output')).toBe('Output: 30');
    expect(titleOf('workspace-footer-output')).toBe('Output tokens: 30');
    expect(view.querySelector('[data-testid="workspace-composer-row"]')).toBeNull();
    const composer = view.querySelector('[data-testid="chat-composer"] [data-role="end"]') as HTMLElement;
    expect(composer.querySelector('ngx-decaf-harness-workspace-approval-selector')).not.toBeNull();
    expect(composer.querySelector('[data-testid="chat-mic-button"]')).not.toBeNull();
    expect(text('workspace-no-provider')).toContain(lookup('harness.workspace.no_provider'));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    (view.querySelector('[data-testid="workspace-no-provider-settings"] button') as HTMLElement).click();
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/settings/providers');
    second.destroy();
    sdkMessages.set([]);
    page.workspaces.set([]);
    conversation.branch.set(null);
    page.noProvider.set(false);
  });

  it('says about how much the next message costs, reads again when a turn ends or the model changes, and says nothing when it is not known', async () => {
    page.workspaces.set([{ workspaceId: 'ws-1', title: 'one', path: '/w' }]);
    sdkMessages.set([{ id: 'user-1', role: 'user', parts: [{ type: 'text', text: 'Started' }] }]);
    conversation.activeSessionId.set('session-1');
    conversation.selectedModel.set({ id: 'mock-model', name: 'Mock', providerId: 'mock' });
    api.nextCallCost.mockResolvedValue({ known: false });
    await flushAll();
    expect(api.nextCallCost).toHaveBeenCalledWith('session-1', 'mock', 'mock-model');
    expect(root().querySelector('[data-testid="workspace-footer-estimate"]')).toBeNull();

    api.nextCallCost.mockClear().mockResolvedValue({ known: true, amount: 0.5, currency: 'USD' });
    chat.running.set(true);
    await flushAll();
    chat.running.set(false);
    await flushAll();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="workspace-footer-estimate"]')).not.toBeNull();
    });
    const estimate = root().querySelector('[data-testid="workspace-footer-estimate"]');
    expect(estimate?.textContent).toContain('Next message: about');
    expect(estimate?.textContent).toContain('0.50');
    expect(api.nextCallCost).toHaveBeenCalledTimes(1);

    api.nextCallCost.mockClear().mockResolvedValue({ known: true, amount: 1.25, currency: 'USD' });
    conversation.selectedModel.set({ id: 'other-model', name: 'Other', providerId: 'mock' });
    await flushAll();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="workspace-footer-estimate"]')?.textContent).toContain('1.25');
    });
    expect(api.nextCallCost).toHaveBeenCalledWith('session-1', 'mock', 'other-model');

    api.nextCallCost.mockClear().mockResolvedValue({ known: false });
    conversation.selectedModel.set({ id: 'third-model', name: 'Third', providerId: 'mock' });
    await flushAll();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="workspace-footer-estimate"]')).toBeNull();
    });
  });

  it('C34 the footer keeps brief counter labels in English and Portuguese and the full text in the title', () => {
    const load = (lang: string) =>
      JSON.parse(readFileSync(join(process.cwd(), `src/assets/i18n/${lang}.json`), 'utf8')).harness.workspace.footer;
    const en = load('en');
    const pt = load('pt');
    for (const footer of [en, pt]) {
      expect(Object.keys(footer).sort()).toEqual(['branch', 'estimate', 'input', 'inputTitle', 'output', 'outputTitle', 'turns']);
      for (const id of ['turns', 'input', 'output']) {
        expect(footer[id]).toMatch(/^[^:]+: \{count\}$/);
        expect(footer[id].toLowerCase()).not.toContain('token');
      }
      for (const id of ['input', 'output']) {
        expect(footer[id + 'Title'].toLowerCase()).toContain('token');
        expect(footer[id + 'Title'].length).toBeGreaterThan(footer[id].length);
        expect(footer[id + 'Title']).toContain('{count}');
      }
      expect(footer.input).not.toBe(footer.output);
      expect(footer.inputTitle).not.toBe(footer.outputTitle);
    }
    expect(en.input).not.toBe(pt.input);
    expect(en.output).not.toBe(pt.output);
    expect(en.inputTitle).not.toBe(pt.inputTitle);
  });

  it('C35 hides the footer counter labels below the measured one-line width', () => {
    // Same container-query bound on both slots: below it the values show and the labels stay for screen readers.
    const bound = (value: string) => /@max-\[(\d+)px\]:/.exec(value)?.[1];
    expect(bound(harnessWorkspaceChatTheme.footerCounterLabel)).toBe('723');
    expect(bound(harnessWorkspaceChatTheme.footerCounterValue)).toBe('723');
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
      conversation.branch.set('main');
      sdkMessages.set([{ id: 'user-1', role: 'user', parts: [{ type: 'text', text: 'Started' }] }]);
      setActivePlugins(['git']);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="test-branch-seat"]')?.textContent?.trim()).toBe('ws-1');
      const seatClasses = fixture.componentInstance.theme.footerSeat.split(/\s+/).filter(Boolean);
      const seatWrapper = Array.from(root().querySelectorAll('[data-testid="workspace-footer"] > span')).find((el) =>
        seatClasses.every((name) => el.classList.contains(name))
      );
      expect(seatWrapper?.querySelector('[data-testid="test-branch-seat"]')).not.toBeNull();
      expect(root().querySelector('[data-testid="workspace-footer-branch"]')).toBeNull();

      conversation.activeSessionId.set('session-running');
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="test-branch-seat"]')).not.toBeNull();

      setActivePlugins(['files']);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="test-branch-seat"]')).toBeNull();
      expect(root().querySelector('[data-testid="workspace-footer-branch"]')?.textContent).toContain('main');

      setActivePlugins(['git']);
      seatRepo.set(false);
      conversation.branch.set(null);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="test-branch-seat"]')).toBeNull();
      expect(root().querySelector('[data-testid="workspace-footer-branch"]')).toBeNull();
    } finally {
      dispose();
      seatRepo.set(true);
      setActivePlugins(null);
      sdkMessages.set([]);
      conversation.branch.set(null);
      page.workspaces.set([]);
      conversation.activeSessionId.set(null);
    }
  });

  it('draws the new-conversation row with the workspace selector, the branch seat and the worktree seat, and no footer', () => {
    const disposeBranch = registerWorkspaceBranchEntry({
      id: 'test.branch',
      pluginId: 'git',
      component: TestBranchSeatComponent,
      hostInputs: ['workspaceId'],
    });
    const disposeWorktree = registerWorkspaceWorktreeEntry({
      id: 'test.worktree',
      pluginId: 'git',
      component: TestWorktreeSeatComponent,
    });
    try {
      page.workspaces.set([{ workspaceId: 'ws-1', title: 'one', path: '/w' }]);
      setActivePlugins(['git']);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="workspace-composer-row"]')).not.toBeNull();
      expect(root().querySelector('[data-testid="workspace-composer-workspace-trigger"]')?.textContent).toContain('one');
      expect(root().querySelector('[data-testid="workspace-composer-workspace-trigger"] button')?.getAttribute('aria-label')).toContain('one');
      expect(root().querySelector('[data-testid="test-branch-seat"]')?.textContent?.trim()).toBe('ws-1');
      expect(root().querySelector('[data-testid="test-worktree-seat"]')).not.toBeNull();
      expect(root().querySelector('[data-testid="workspace-footer"]')).toBeNull();
    } finally {
      disposeBranch();
      disposeWorktree();
      setActivePlugins(null);
      page.workspaces.set([]);
    }
  });

  describe('workspace selector above the composer', () => {
    const workspaces = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        workspaceId: `ws-${index + 1}`,
        title: `Workspace ${index + 1}`,
        path: `/w/${index + 1}`,
      }));
    const trigger = (): HTMLButtonElement =>
      root().querySelector('[data-testid="workspace-composer-workspace-trigger"] button') as HTMLButtonElement;
    const field = (): HTMLInputElement | null =>
      root().querySelector('[data-testid="workspace-composer-workspace-search"]');
    const option = (id: string): HTMLButtonElement | null =>
      root().querySelector(`[data-testid="workspace-composer-workspace-option-${id}"]`);
    const settle = async (): Promise<void> => {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
      await flushAll();
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    };
    const openMenu = async (): Promise<void> => {
      trigger().click();
      await settle();
    };
    const type = async (text: string): Promise<void> => {
      const input = field()!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      await settle();
    };
    const key = async (name: string): Promise<void> => {
      field()!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
      await settle();
    };

    afterEach(() => {
      page.workspaces.set([]);
      conversation.activeWorkspaceId.set('ws-1');
    });

    it('shows no field for six workspaces or fewer and filters above six', async () => {
      page.workspaces.set(workspaces(6));
      fixture.detectChanges();
      await openMenu();
      expect(field()).toBeNull();
      expect(root().querySelectorAll('[data-testid^="workspace-composer-workspace-option-"]')).toHaveLength(6);
      trigger().click();
      await settle();

      page.workspaces.set(workspaces(7));
      fixture.detectChanges();
      await openMenu();
      const input = field();
      expect(input).not.toBeNull();
      expect(document.activeElement).toBe(input);
      expect(input!.getAttribute('placeholder')).toBe(lookup('harness.workspaces.list.searchPlaceholder'));
      const panelId = trigger().getAttribute('aria-controls')!;
      expect(root().querySelector(`[id="${panelId}"]`)?.getAttribute('role')).toBe('dialog');
      expect(root().querySelectorAll('[data-testid^="workspace-composer-workspace-option-"]')).toHaveLength(7);
    });

    it('ignores case, chooses by mouse and gives the focus back to the trigger', async () => {
      page.workspaces.set(workspaces(7));
      fixture.detectChanges();
      await openMenu();
      await type('WORKSPACE 3');
      expect(root().querySelectorAll('[data-testid^="workspace-composer-workspace-option-"]')).toHaveLength(1);
      const chosen = option('ws-3');
      expect(chosen?.getAttribute('role')).toBe('option');
      expect(chosen?.getAttribute('aria-selected')).toBe('false');
      chosen!.click();
      await vi.waitFor(() => expect(page.activeWorkspaceId()).toBe('ws-3'));
      await settle();
      expect(document.activeElement).toBe(trigger());
      expect(root().querySelector('[data-testid="workspace-composer-workspace-menu"]')).toBeNull();
    });

    it('moves with the arrows, chooses with Enter, closes with Escape and says when nothing matches', async () => {
      page.workspaces.set(workspaces(7));
      conversation.activeWorkspaceId.set('ws-2');
      fixture.detectChanges();
      await openMenu();
      const input = field()!;
      expect(document.activeElement).toBe(input);
      const current = option('ws-2')!;
      expect(current.getAttribute('aria-selected')).toBe('true');
      expect(input.getAttribute('aria-activedescendant')).toBe(current.id);

      await type('nothing here');
      expect(option('ws-1')).toBeNull();
      expect(
        root().querySelector('[data-testid="workspace-composer-workspace-menu"] [role="status"]')?.textContent
      ).toContain(lookup('harness.menu.empty'));

      await type('workspace');
      expect(field()!.getAttribute('aria-activedescendant')).toBe(option('ws-1')!.id);
      await key('ArrowDown');
      expect(field()!.getAttribute('aria-activedescendant')).toBe(option('ws-2')!.id);
      await key('ArrowDown');
      expect(field()!.getAttribute('aria-activedescendant')).toBe(option('ws-3')!.id);
      await key('Enter');
      await vi.waitFor(() => expect(page.activeWorkspaceId()).toBe('ws-3'));
      await settle();
      expect(document.activeElement).toBe(trigger());

      await openMenu();
      await key('Escape');
      expect(root().querySelector('[data-testid="workspace-composer-workspace-menu"]')).toBeNull();
      expect(document.activeElement).toBe(trigger());
      expect(page.activeWorkspaceId()).toBe('ws-3');
    });

    it('opens upwards with the box of the branch selector', async () => {
      page.workspaces.set(workspaces(7));
      fixture.detectChanges();
      await openMenu();
      const panelId = trigger().getAttribute('aria-controls')!;
      const menu = root().querySelector(`[id="${panelId}"]`) as HTMLElement;
      for (const token of [
        'bottom-full',
        'mb-1',
        'w-80',
        'border-[var(--dcf-harness-color-border-overlay)]',
        '[box-shadow:var(--dcf-harness-shadow-popover)]',
      ]) {
        expect(menu.classList.contains(token), token).toBe(true);
      }
      expect(menu.classList.contains('top-full')).toBe(false);
      expect(option('ws-1')!.classList.contains('h-8')).toBe(true);
      expect(menu.querySelector('[data-testid="workspace-composer-workspace-search"]')).not.toBeNull();
    });

    it('opens with the current workspace marked and in view', async () => {
      const scrolled: { id: string; options?: ScrollIntoViewOptions }[] = [];
      const proto = Element.prototype as Element & { scrollIntoView?: (options?: ScrollIntoViewOptions) => void };
      const original = proto.scrollIntoView;
      proto.scrollIntoView = function (this: Element, options?: ScrollIntoViewOptions) {
        scrolled.push({ id: this.id, options });
      };
      try {
        page.workspaces.set(workspaces(7));
        conversation.activeWorkspaceId.set('ws-6');
        fixture.detectChanges();
        await openMenu();
        const marked = option('ws-6')!;
        expect(marked.getAttribute('aria-selected')).toBe('true');
        expect(field()!.getAttribute('aria-activedescendant')).toBe(marked.id);
        expect(scrolled).toContainEqual({ id: marked.id, options: { block: 'nearest' } });
      } finally {
        if (original) proto.scrollIntoView = original;
        else Reflect.deleteProperty(proto, 'scrollIntoView');
      }
    });
  });

  it('keeps only the workspace in the new-conversation row while the git plugin is off', () => {
    const disposeBranch = registerWorkspaceBranchEntry({
      id: 'test.branch',
      pluginId: 'git',
      component: TestBranchSeatComponent,
      hostInputs: ['workspaceId'],
    });
    const disposeWorktree = registerWorkspaceWorktreeEntry({
      id: 'test.worktree',
      pluginId: 'git',
      component: TestWorktreeSeatComponent,
    });
    try {
      page.workspaces.set([{ workspaceId: 'ws-1', title: 'one', path: '/w' }]);
      conversation.branch.set('main');
      setActivePlugins(['files']);
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="workspace-composer-workspace-trigger"]')?.textContent).toContain('one');
      expect(root().querySelector('[data-testid="test-branch-seat"]')).toBeNull();
      expect(root().querySelector('[data-testid="test-worktree-seat"]')).toBeNull();
      expect(root().querySelector('[data-testid="workspace-footer-branch"]')).toBeNull();
    } finally {
      disposeBranch();
      disposeWorktree();
      setActivePlugins(null);
      conversation.branch.set(null);
      page.workspaces.set([]);
    }
  });

  it('says that the worktree is being created and shows why it failed', () => {
    conversation.newSessionIsolating.set(true);
    fixture.detectChanges();
    expect(root().querySelector('[data-testid="workspace-worktree-status"]')?.textContent).toContain('Creating worktree…');

    conversation.newSessionIsolating.set(false);
    conversation.newSessionIsolationError.set('no disk space');
    fixture.detectChanges();
    expect(root().querySelector('[data-testid="workspace-worktree-status"]')).toBeNull();
    expect(root().querySelector('[data-testid="workspace-worktree-error"]')?.textContent).toContain('no disk space');
    conversation.newSessionIsolationError.set(null);
  });

  it('passes the page transcript loading state to the chat host while history is read', async () => {
    let finish!: (value: unknown[]) => void;
    const history = new Promise<unknown[]>((resolve) => {
      finish = resolve;
    });
    api.history.mockReturnValueOnce(history);
    const pending = page.openSession('source', 'Conversation', 'ws-1');
    await vi.waitFor(() => expect(conversation.transcriptLoading()).toBe(true));
    expect(fixture.componentInstance.chatHost.transcriptLoading()).toBe(true);
    finish([]);
    await pending;
    await flushAll();
    expect(conversation.transcriptLoading()).toBe(false);
    expect(fixture.componentInstance.chatHost.transcriptLoading()).toBe(false);
  });

  it('focuses the composer when a worktree move asks for it', async () => {
    const composer = TestBed.inject(DcfHarnessComposerInsertService);
    composer.requestFocus();
    await flushAll();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement).toBe(textarea());
  });

  it('focuses the composer after the worktree creation ends', async () => {
    const input = textarea();
    input.focus();
    conversation.newSessionIsolating.set(true);
    await flushAll();
    input.blur();
    conversation.newSessionIsolating.set(false);
    await flushAll();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement).toBe(input);
  });

  it.each(['isolation', 'move'])('leaves the focus where the user is typing when the %s ends', async (end) => {
    const search = document.createElement('input');
    document.body.appendChild(search);
    try {
      textarea().focus();
      if (end === 'isolation') {
        conversation.newSessionIsolating.set(true);
        await flushAll();
      }
      search.focus();
      if (end === 'isolation') conversation.newSessionIsolating.set(false);
      else TestBed.inject(DcfHarnessComposerInsertService).requestFocus();
      await flushAll();
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(document.activeElement).toBe(search);
    } finally {
      search.remove();
    }
  });

  it('leaves the focus alone when the page is built again while the worktree opens', async () => {
    conversation.newSessionIsolating.set(true);
    fixture.destroy();
    fixture = TestBed.createComponent(DcfHarnessWorkspacesChatComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await flushAll();
    conversation.newSessionIsolating.set(false);
    await flushAll();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps what is written with its conversation, and draws it again after a navigation empties the field', async () => {
    api.history.mockResolvedValue([]);
    conversation.activeWorkspaceId.set('ws-1');
    await page.openSession('one', 'One', 'ws-1');
    await flushAll();
    typeInto('for one');
    await page.openSession('two', 'Two', 'ws-1');
    await flushAll();
    expect(textarea().value).toBe('');
    typeInto('for two');
    const router = TestBed.inject(Router);
    const events = router.events as unknown as { next(event: unknown): void };
    const { NavigationError, NavigationStart } = await import('@angular/router');
    events.next(new NavigationStart(90, '/workspace/ws-9'));
    await flushAll();
    expect(textarea().value).toBe('');
    events.next(new NavigationError(90, '/workspace/ws-9', new Error('no')));
    await flushAll();
    await vi.waitFor(() => expect(textarea().value).toBe('for two'));
    await page.openSession('one', 'One', 'ws-1');
    await flushAll();
    await vi.waitFor(() => expect(textarea().value).toBe('for one'));
  });

  it('carries a chosen command as the line it stands for', async () => {
    typeInto('fix the tests');
    const chat = fixture.debugElement.query(By.directive(DcfHarnessChatComponent)).componentInstance as unknown as {
      slash: { claim: WritableSignal<unknown> };
    };
    chat.slash.claim.set({ name: 'goal', token: '/goal', title: 'Goal', row: { name: 'goal' } });
    conversation.activeWorkspaceId.set('ws-1');
    await page.selectWorkspace('ws-2', true);
    fixture.destroy();
    fixture = TestBed.createComponent(DcfHarnessWorkspacesChatComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await flushAll();
    await vi.waitFor(async () => {
      await flushAll();
      expect(textarea().value).toBe('fix the tests');
      expect(root().querySelector('[data-testid="harness-command-claim-chip"]')).not.toBeNull();
    });
    expect(chatInstance().readDraft()).toMatchObject({ text: '/goal fix the tests', command: '/goal' });
  });

  it('shows no new-conversation row while the history of a conversation is read', async () => {
    page.workspaces.set([{ workspaceId: 'ws-1', title: 'one', path: '/w' }]);
    fixture.detectChanges();
    const row = () => root().querySelector('[data-testid="workspace-composer-row"]');
    expect(row()).not.toBeNull();
    let finish!: (value: unknown[]) => void;
    api.history.mockReturnValueOnce(new Promise<unknown[]>((resolve) => (finish = resolve)));
    const pending = page.openSession('source', 'Conversation', 'ws-1');
    await vi.waitFor(() => expect(conversation.transcriptLoading()).toBe(true));
    fixture.detectChanges();
    expect(row()).toBeNull();
    finish([]);
    await pending;
    await flushAll();
    expect(row()).not.toBeNull();
    page.workspaces.set([]);
  });

  it('carries the draft to the workspace picked in the row, and back, with the first page kept behind', async () => {
    page.workspaces.set([
      { workspaceId: 'ws-1', title: 'one', path: '/w' },
      { workspaceId: 'ws-2', title: 'two', path: '/x' },
    ]);
    fixture.destroy();
    let address = '/workspace/ws-1';
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockImplementation(() => address);
    const build = () => {
      fixture = TestBed.createComponent(DcfHarnessWorkspacesChatComponent);
      document.body.appendChild(fixture.nativeElement);
      fixture.detectChanges();
      return fixture;
    };
    const pick = async (id: string) => {
      (root().querySelector('[data-testid="workspace-composer-workspace-trigger"] button') as HTMLElement).click();
      fixture.detectChanges();
      const option = root().querySelector(`[data-testid="workspace-composer-workspace-option-${id}"]`) as HTMLElement;
      ((option.querySelector('button, a, [role="menuitem"]') as HTMLElement | null) ?? option).click();
      await vi.waitFor(() => expect(page.activeWorkspaceId()).toBe(id));
      await flushAll();
    };
    conversation.activeWorkspaceId.set('ws-3');
    await page.selectWorkspace('ws-1');
    const first = build();
    await flushAll();
    typeInto('two\nlines');
    const chat = first.debugElement.query(By.directive(DcfHarnessChatComponent)).componentInstance as unknown as {
      handleFilesSelected(files: File[]): void;
    };
    chat.handleFilesSelected([new File(['x'], 'notes.txt', { type: 'text/plain' })]);
    await flushAll();
    const chips = () => root().querySelector('[data-testid="composer-chips"]')?.textContent;
    await pick('ws-2');

    address = '/workspace/ws-2';
    const second = build();
    await flushAll();
    await vi.waitFor(() => expect(textarea().value).toBe('two\nlines'));
    expect(chips()).toContain('notes.txt');

    // Picking the first one again shows the page the router kept.
    typeInto('changed');
    await pick('ws-1');
    fixture = first;
    await flushAll();
    await vi.waitFor(() => expect(textarea().value).toBe('changed'));
    expect(chips()).toContain('notes.txt');
    second.destroy();
    page.workspaces.set([]);
  });

  it('gives the microphone seat the focus, and the row only to the chat that has it', async () => {
    const dispose = registerWorkspaceComposerMicEntry({
      id: 'test.mic',
      pluginId: 'voice',
      component: TestMicSeatComponent,
      hostInputs: ['focused'],
    });
    const router = TestBed.inject(Router);
    Object.defineProperty(router, 'url', { configurable: true, get: () => '/workspace/ws-1' });
    const page1 = TestBed.createComponent(DcfHarnessWorkspacesChatComponent);
    try {
      setActivePlugins(['voice']);
      const element = page1.nativeElement as HTMLElement;
      const seat = () => page1.debugElement.query(By.directive(TestMicSeatComponent)).componentInstance as TestMicSeatComponent;
      const selectorHidden = () =>
        element.querySelector('ngx-decaf-harness-workspace-approval-selector')!.classList.contains('hidden');
      workspaceComposerMicExpanded.set(true);
      page1.detectChanges();
      await flushAll();
      page1.detectChanges();
      expect(seat().focused()).toBe(true);
      expect(selectorHidden()).toBe(true);

      // Another workspace is open: this page is behind it.
      conversation.activeWorkspaceId.set('ws-2');
      page1.detectChanges();
      expect(seat().focused()).toBe(false);
      expect(selectorHidden()).toBe(false);
    } finally {
      workspaceComposerMicExpanded.set(false);
      page1.destroy();
      setActivePlugins(null);
      dispose();
    }
  });

  it('C16 the composer shows the voice microphone, or the disabled button without it (C33)', () => {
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

  /** Puts a draft in the composer with the given selection. */
  function draftWithSelection(value: string, start: number, end = start): void {
    typeInto(value);
    textarea().setSelectionRange(start, end);
  }

  /** Lets the insertion effect and the caret restore run. */
  async function applyInsert(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    await flushAll();
  }

  it('C5 puts the text where the caret was', async () => {
    const store = TestBed.inject(DcfHarnessComposerInsertService);
    const send = vi.spyOn(chatInstance(), 'handleSend');
    draftWithSelection('abc', 1);
    const caret = store.captureInsertion()!;
    textarea().setSelectionRange(3, 3);

    expect(store.insert('x', caret)).toBe(true);
    await applyInsert();
    expect(textarea().value).toBe('axbc');
    expect([textarea().selectionStart, textarea().selectionEnd]).toEqual([2, 2]);

    draftWithSelection('hello world', 0, 5);
    store.insert('bye', store.captureInsertion()!);
    await applyInsert();
    expect(textarea().value).toBe('bye world');
    expect(send).not.toHaveBeenCalled();
    expect(store.request()).toBeNull();
  });

  it('C6 loses no typed letter', async () => {
    const store = TestBed.inject(DcfHarnessComposerInsertService);
    draftWithSelection('abc', 0, 2);
    const caret = store.captureInsertion()!;
    draftWithSelection('abcd', 4);

    store.insert('x', caret);
    await applyInsert();
    expect(textarea().value).toBe('abcdx');
  });

  it('C7 keeps the text of another conversation', async () => {
    const store = TestBed.inject(DcfHarnessComposerInsertService);
    conversation.activeSessionId.set('session-a');
    await flushAll();
    draftWithSelection('abc', 1);
    const caret = store.captureInsertion()!;
    conversation.activeSessionId.set('session-b');
    await flushAll();
    const before = textarea().value;

    expect(store.insert('x', caret)).toBe(false);
    await applyInsert();
    expect(textarea().value).toBe(before);
    conversation.activeSessionId.set('session-a');
    await flushAll();
    expect(textarea().value).not.toContain('x');

    // "Insert here": the kept text goes to the conversation that is open.
    conversation.activeSessionId.set('session-b');
    await flushAll();
    draftWithSelection('', 0);
    expect(store.insert('x')).toBe(true);
    await applyInsert();
    expect(textarea().value).toBe('x');
  });

  it('C1 the capture row takes the place of the controls', async () => {
    const dispose = registerWorkspaceComposerMicEntry({ id: 'test.mic', component: TestMicSeatComponent });
    const hidden = (selector: string): boolean => root().querySelector(selector)!.closest('.hidden, .hidden\\!') !== null;
    const grows = (): boolean[] =>
      ['[data-role="end"]', '[chatcomposerend]'].map((selector) => root().querySelector(selector)!.classList.contains('flex-1'));
    const plus = '[data-testid="workspace-composer-plus"]';
    const approval = 'ngx-decaf-harness-workspace-approval-selector';
    try {
      workspaceComposerMicExpanded.set(true);
      await flushAll();
      const seat = root().querySelector('[data-testid="test-mic-seat"]');
      expect([hidden(plus), hidden(approval), hidden('[data-action="send"] button')]).toEqual([true, true, false]);
      expect(hidden('[data-testid="test-mic-seat"]')).toBe(false);
      expect(grows()).toEqual([true, true]);

      workspaceComposerMicExpanded.set(false);
      await flushAll();
      expect([hidden(plus), hidden(approval), hidden('[data-action="send"] button')]).toEqual([false, false, false]);
      expect(root().querySelector('[data-testid="test-mic-seat"]')).toBe(seat);
      expect(grows()).toEqual([false, false]);
    } finally {
      workspaceComposerMicExpanded.set(false);
      dispose();
    }
  });
  it('C17 keeps the stop button of the agent', async () => {
    const dispose = registerWorkspaceComposerMicEntry({ id: 'test.mic', component: TestMicSeatComponent });
    try {
      chat.cancel.mockClear();
      workspaceComposerMicExpanded.set(true);
      chat.running.set(true);
      await flushAll();
      const stop = root().querySelector<HTMLButtonElement>('[data-action="stop"] button')!;
      expect(stop.closest('.hidden, .hidden\\!')).toBeNull();
      stop.click();
      await flushAll();
      expect(chat.cancel).toHaveBeenCalledTimes(1);
    } finally {
      chat.running.set(false);
      workspaceComposerMicExpanded.set(false);
      dispose();
    }
  });
  describe('with the voice mic button in the seat', () => {
    let release: () => void;
    let hold: Promise<void> | undefined;
    let dispose: () => void;
    const settle = async (): Promise<void> => {
      for (let turn = 0; turn < 5; turn += 1) await applyInsert();
    };
    const bar = () => root().querySelector('[data-testid="voice-capture-bar"]');
    /** Presses the shortcut with the keyboard where it is. */
    const f8 = async (): Promise<void> => {
      for (const type of ['keydown', 'keyup']) {
        (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, code: 'F8' }));
      }
      await settle();
    };
    const press = async (testid: string): Promise<void> => {
      const button = root().querySelector<HTMLButtonElement>(`[data-testid="${testid}"] button`)!;
      button.focus();
      button.click();
      await settle();
    };
    const holdText = (): void => {
      hold = new Promise<void>((resolve) => (release = resolve));
    };

    let browser: ReturnType<typeof fakeBrowser>;

    beforeEach(async () => {
      hold = undefined;
      browser = fakeBrowser();
      const server = {
        status: async () => ({
          enabled: true,
          backend: 'parakeet',
          resolved: 'parakeet',
          engines: [{ id: 'parakeet', usable: true }],
          limits: { silenceSeconds: 0, noiseGate: 0.01 },
          shortcut: 'F8',
          shortcutMode: 'toggle',
        }),
        settings: async () => ({ ...DEFAULT_VOICE_SETTINGS, silenceSeconds: 0 }),
        transcribe: async () => {
          await hold;
          return { text: 'x', engine: 'parakeet' };
        },
      };
      const injector = createEnvironmentInjector(
        [{ provide: VOICE_TRANSPORT, useValue: server }, { provide: VOICE_SETTINGS_TRANSPORT, useValue: server }],
        TestBed.inject(EnvironmentInjector)
      );
      dispose = registerWorkspaceComposerMicEntry({ id: 'voice.mic', component: DcfHarnessVoiceMicButtonComponent, injector });
      document.body.appendChild(fixture.nativeElement);
      await settle();
    });

    afterEach(() => {
      dispose();
      vi.unstubAllGlobals();
      workspaceComposerMicExpanded.set(false);
      fixture.nativeElement.remove();
    });

    it('leaves the keyboard in the field through a dictation started by the key', async () => {
      holdText();
      draftWithSelection('abc', 3);
      textarea().focus();
      await f8();
      expect(bar()).not.toBeNull();
      expect(document.activeElement).toBe(textarea());
      // A letter typed during the recording reaches the draft.
      draftWithSelection('abcd', 4);
      await f8();
      expect(bar()).toBeNull();
      expect(document.activeElement).toBe(textarea());
      release();
      await settle();
      expect(textarea().value).toBe('abcdx');
    });

    it('moves the keyboard to the control that replaces the pressed one', async () => {
      holdText();
      await press('chat-mic-button');
      expect(document.activeElement?.closest('[data-testid="voice-capture-stop"]')).not.toBeNull();
      await press('voice-capture-stop');
      expect(document.activeElement?.closest('[data-testid="voice-mic-busy"]')).not.toBeNull();
      release();
      await settle();
    });

    it('M10 keeps the send button in the capture row', async () => {
      conversation.contextReading.set({ used: 10, window: 200_000 });
      conversation.activeSessionId.set('s1');
      await flushAll();
      const hidden = (selector: string): boolean => root().querySelector(selector)!.closest('.hidden, .hidden\\!') !== null;
      const others = [
        '[data-testid="workspace-composer-plus"]',
        'ngx-decaf-harness-workspace-approval-selector',
        'ngx-decaf-harness-chat-model-selector',
        'ngx-decaf-harness-chat-context-meter',
      ];
      holdText();
      await press('chat-mic-button');
      expect(others.map(hidden)).toEqual([true, true, true, true]);
      expect(bar()!.querySelectorAll('line')).toHaveLength(80);
      expect(bar()!.querySelector('[data-testid="voice-capture-cancel"]')).not.toBeNull();
      expect(bar()!.querySelector('[data-testid="voice-capture-stop"]')).not.toBeNull();
      expect(hidden('[data-action="send"] button')).toBe(false);
      await press('voice-capture-stop');
      expect(others.map(hidden)).toEqual([false, false, false, false]);
      release();
      await settle();
    });

    it('M14 cancels only a recording', async () => {
      const store = TestBed.inject(DcfHarnessComposerInsertService);
      store.nameDraft('ws-1', 'draft-1');
      conversation.activeSessionId.set(null);
      await flushAll();
      await press('chat-mic-button');
      // The first message of an unstarted conversation gives it its id: the same conversation.
      conversation.activeSessionId.set('draft-1');
      await settle();
      expect(bar()).not.toBeNull();
      conversation.activeSessionId.set('session-b');
      await settle();
      expect(bar()).toBeNull();
      expect(root().querySelector('[data-testid="voice-mic-busy"]')).toBeNull();
      expect(browser.tracks.length).toBeGreaterThan(0);
      expect(browser.tracks.every((track) => track.stop.mock.calls.length > 0)).toBe(true);
    });

    it('M13 writes at the caret and does not send', async () => {
      const send = vi.spyOn(chatInstance(), 'handleSend');
      holdText();
      draftWithSelection('abcd', 2);
      await press('chat-mic-button');
      await press('voice-capture-stop');
      release();
      await settle();
      expect(textarea().value).toBe('abxcd');
      expect(send).not.toHaveBeenCalled();
    });

    it('writes a kept text once, also in the next chat', async () => {
      conversation.activeSessionId.set('session-a');
      await flushAll();
      draftWithSelection('', 0);
      holdText();
      await press('chat-mic-button');
      await press('voice-capture-stop');
      conversation.activeSessionId.set('session-b');
      await flushAll();
      release();
      await settle();
      await press('voice-mic-insert');
      expect(textarea().value).toBe('x');

      fixture.destroy();
      conversation.activeSessionId.set('session-c');
      fixture = TestBed.createComponent(DcfHarnessWorkspacesChatComponent);
      document.body.appendChild(fixture.nativeElement);
      await settle();
      expect(textarea().value).toBe('');
    });
  });


  it('restores the unsent text of a conversation after a reload, with its mentions coloured', async () => {
    fixture.destroy();
    localStorage.clear();
    saveDraft(localStorage, 'ws-2', '', 'see @src/a.ts and @missing.ts');
    api.isPluginEnabled.mockResolvedValue(true);
    api.filesSettings.mockResolvedValue({ enabled: true });
    api.filesSearch.mockResolvedValue({
      files: [{ relative: 'src/a.ts', kind: 'file', name: 'a.ts' }],
      truncated: false,
    });
    conversation.activeWorkspaceId.set('ws-9');
    await page.selectWorkspace('ws-2');
    fixture = TestBed.createComponent(DcfHarnessWorkspacesChatComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await flushAll();
    await vi.waitFor(async () => {
      await flushAll();
      expect(textarea().value).toBe('see @src/a.ts and @missing.ts');
    });
    await vi.waitFor(async () => {
      await flushAll();
      expect(
        root().querySelector('[data-testid="composer-mention-layer"] [data-mention-path="src/a.ts"]')
      ).not.toBeNull();
    });
    expect(
      root().querySelector('[data-testid="composer-mention-layer"] [data-mention-path="missing.ts"]')
    ).toBeNull();
  });

  it('restores a stored slash command as a chip and runs it as a command after a reload', async () => {
    saveDraft(localStorage, 'ws-2', '', '/goal ship it');
    await page.selectWorkspace('ws-2');
    await flushAll();
    await vi.waitFor(async () => {
      await flushAll();
      expect(textarea().value).toBe('ship it');
      expect(root().querySelector('[data-testid="harness-command-claim-chip"]')?.textContent).toContain('/goal');
    });
    pressKey('Enter');
    await flushAll();
    await vi.waitFor(() =>
      expect(transport.execute).toHaveBeenCalledWith('new-session', { line: '/goal ship it' })
    );
    expect(chat.send).not.toHaveBeenCalled();
    await flushAll();
    expect(textarea().value).toBe('');
  });

  it('removing a restored command chip stores its arguments as plain text', async () => {
    saveDraft(localStorage, 'ws-2', '', '/goal ship it', Date.now(), '/goal');
    await page.selectWorkspace('ws-2');
    await flushAll();
    await vi.waitFor(async () => {
      await flushAll();
      expect(textarea().value).toBe('ship it');
      expect(root().querySelector('[data-testid="harness-command-claim-chip"]')).not.toBeNull();
    });
    root().querySelector<HTMLButtonElement>('[data-testid="harness-command-claim-remove"]')!.click();
    await flushAll();
    expect(root().querySelector('[data-testid="harness-command-claim-chip"]')).toBeNull();
    expect(textarea().value).toBe('ship it');
    window.dispatchEvent(new Event('pagehide'));
    expect(loadStoredDraft(localStorage, 'ws-2', '')).toEqual({ text: 'ship it' });
  });

  it('removing a restored bare command chip stores nothing', async () => {
    saveDraft(localStorage, 'ws-2', '', '/goal', Date.now(), '/goal');
    await page.selectWorkspace('ws-2');
    await flushAll();
    await vi.waitFor(async () => {
      await flushAll();
      expect(root().querySelector('[data-testid="harness-command-claim-chip"]')).not.toBeNull();
      expect(textarea().value).toBe('');
    });
    root().querySelector<HTMLButtonElement>('[data-testid="harness-command-claim-remove"]')!.click();
    await flushAll();
    expect(root().querySelector('[data-testid="harness-command-claim-chip"]')).toBeNull();
    expect(textarea().value).toBe('');
    window.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem(workspaceDraftStorageKey('ws-2', ''))).toBeNull();
  });

  it('says that draft attachments were lost after a reload, and restores the text', async () => {
    saveDraft(localStorage, 'ws-2', '', 'text with a file');
    markDraftAttachmentsUnloaded(localStorage, 'ws-2', '');
    await page.selectWorkspace('ws-2');
    await flushAll();
    await vi.waitFor(async () => {
      await flushAll();
      expect(textarea().value).toBe('text with a file');
    });
    expect(toastError).toHaveBeenCalledWith(
      'Some draft attachments are no longer available; add them again'
    );
    expect(root().querySelector('ngx-decaf-harness-chat-attachment-preview')).toBeNull();
  });

  it('never stores the answer to a secret question or the approval secret', async () => {
    conversation.pendingQuestions.set([
      {
        id: 'q-secret',
        sessionId: 'new-session',
        kind: 'question',
        status: 'pending',
        payload: { questions: [{ question: 'Deploy token?', secret: true }] },
        createdAt: 1,
        updatedAt: 1,
      } as never,
    ]);
    await flushAll();
    const secretAnswer = root().querySelector<HTMLInputElement>(
      '[data-testid="workspace-question-dock"] input[type="password"]'
    );
    expect(secretAnswer).not.toBeNull();
    secretAnswer!.value = 'secret-question-answer';
    secretAnswer!.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 350));

    conversation.pendingQuestions.set([]);
    conversation.approvalSecret.set('token');
    await flushAll();
    const approvalInput = root().querySelector<HTMLInputElement>('[data-testid="workspace-approval-secret"] input');
    expect(approvalInput).not.toBeNull();
    approvalInput!.value = 'approval-secret-value';
    approvalInput!.dispatchEvent(new Event('input', { bubbles: true }));
    root().querySelector<HTMLFormElement>('[data-testid="workspace-approval-secret"]')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flushAll();
    await new Promise((resolve) => setTimeout(resolve, 350));

    const stored: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)!;
      stored.push(`${key}=${localStorage.getItem(key)}`);
    }
    expect(stored.join('\n')).not.toContain('secret-question-answer');
    expect(stored.join('\n')).not.toContain('approval-secret-value');
  });

  it('keeps the typed text of the composer in its own conversation', async () => {
    typeInto('for source only');
    window.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem('dcf-harness-workspace-draft:ws-1:')).toContain('for source only');
    fixture.destroy();
    conversation.activeWorkspaceId.set('ws-9');
    await page.selectWorkspace('ws-2');
    fixture = TestBed.createComponent(DcfHarnessWorkspacesChatComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await flushAll();
    expect(textarea().value).toBe('');
  });

  it('a seat of another plugin receives the conversation of its pane', async () => {
    const pluginUpdates = { name: 'plugin-updates' };
    const pluginInjector = createEnvironmentInjector(
      [{ provide: HARNESS_UPDATES, useValue: pluginUpdates }],
      TestBed.inject(EnvironmentInjector)
    );
    const pane = { goTo: vi.fn(async () => undefined), workspaceChanged: vi.fn() };
    const secondInjector = createEnvironmentInjector(
      [
        { provide: HARNESS_CHAT_ENGINE, useValue: chat },
        { provide: HARNESS_PANE, useValue: pane },
        DcfHarnessConversationService,
      ],
      TestBed.inject(EnvironmentInjector)
    );
    const secondConversation = secondInjector.get(DcfHarnessConversationService);
    const dispose = registerWorkspaceWorktreeEntry({
      id: 'test.page-seat',
      pluginId: 'git',
      component: TestPageSeatComponent,
      injector: pluginInjector,
    });
    const host = TestBed.createComponent(ChatOutletHostComponent);
    try {
      secondConversation.activeWorkspaceId.set('ws-1');
      secondConversation.activeSessionId.set('seat-b');
      conversation.activeSessionId.set('seat-a');
      setActivePlugins(['git']);
      host.componentRef.setInput('env', secondInjector);
      host.detectChanges();
      fixture.detectChanges();
      await flushAll();
      await host.whenStable();
      host.detectChanges();

      const seatOf = (element: HTMLElement): string | null | undefined =>
        element.querySelector('[data-testid="test-page-seat"]')?.textContent?.trim();
      expect(seatOf(fixture.nativeElement as HTMLElement)).toBe('seat-a|plugin-updates');
      expect(seatOf(host.nativeElement as HTMLElement)).toBe('seat-b|plugin-updates');
      expect(TestBed.inject(HARNESS_WORKSPACE_PAGE).activeSessionId()).toBe('seat-a');
    } finally {
      host.destroy();
      dispose();
      setActivePlugins(null);
      secondInjector.destroy();
      pluginInjector.destroy();
      conversation.activeSessionId.set(null);
    }
  });

  it('opens the conversation of the asked agent', async () => {
    await openTalkFromRow('task-1');
    await vi.waitFor(async () => {
      await flushAll();
      expect(root().querySelector('[data-testid="test-talk-conversation"]')?.textContent?.trim()).toBe('talk-session-1');
    });
    const window = root().querySelector<HTMLElement>('[data-testid="workspace-talk-window"]');
    expect(window).not.toBeNull();
    expect(window!.querySelector('[data-testid="dialog-dialog"] h2')?.textContent?.trim()).toBe('Code Reviewer');
    expect(window!.querySelector('[data-testid="dialog-footer"]')).toBeNull();
    expect(window!.getAttribute('data-kind')).toBe('talk');
    expect(uiApi.task).toHaveBeenCalledExactlyOnceWith('task-1');
  });

  it('the window only reads', async () => {
    fixture.componentInstance.chatHost.openTalk!('task-1');
    await vi.waitFor(async () => {
      await flushAll();
      expect(root().querySelector('[data-testid="test-talk-conversation"]')?.textContent?.trim()).toBe('talk-session-1');
    });
    const window = root().querySelector<HTMLElement>('[data-testid="workspace-talk-window"]')!;
    expect(window.querySelectorAll('textarea, input, select, [contenteditable="true"]')).toHaveLength(0);
    expect(uiApi.task).toHaveBeenCalledTimes(1);
    expect(uiApi.agents).toHaveBeenCalledTimes(1);
  });

  it('says that it cannot be read', async () => {
    uiApi.task.mockReset();
    uiApi.task.mockReturnValueOnce(throwError(() => Object.assign(new Error('not found'), { status: 404 })));
    uiApi.task.mockReturnValueOnce(throwError(() => new Error('offline')));
    uiApi.task.mockReturnValue(of(talkTask()));
    fixture.componentInstance.chatHost.openTalk!('task-1');
    await vi.waitFor(async () => {
      await flushAll();
      expect(root().querySelector('[data-testid="workspace-talk-error"]')?.textContent).toContain(
        'This conversation cannot be read.'
      );
    });
    const retry = () => root().querySelector<HTMLElement>('[data-testid="workspace-talk-error"] button')!;
    retry().click();
    await vi.waitFor(async () => {
      await flushAll();
      expect(root().querySelector('[data-testid="workspace-talk-error"]')?.textContent).toContain(
        'This conversation cannot be read.'
      );
    });
    retry().click();
    await vi.waitFor(async () => {
      await flushAll();
      expect(root().querySelector('[data-testid="test-talk-conversation"]')?.textContent?.trim()).toBe('talk-session-1');
    });
    expect(root().querySelector('[data-testid="workspace-talk-error"]')).toBeNull();
    expect(uiApi.task).toHaveBeenCalledTimes(3);
  });

  it('another conversation closes the window', async () => {
    await openTalkFromRow('task-1');
    await vi.waitFor(async () => {
      await flushAll();
      expect(root().querySelector('[data-testid="test-talk-conversation"]')).not.toBeNull();
    });
    conversation.activeSessionId.set('another');
    await vi.waitFor(async () => {
      await flushAll();
      expect(root().querySelector('[data-testid="workspace-talk-window"] [data-testid="dialog-dialog"]')).toBeNull();
    });
    expect(root().querySelector('[data-testid="test-talk-conversation"]')).toBeNull();
  });

  it('Escape gives the focus back', async () => {
    const opener = await openTalkFromRow('task-1');
    await vi.waitFor(async () => {
      await flushAll();
      expect(root().querySelector('[data-testid="test-talk-conversation"]')).not.toBeNull();
    });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await vi.waitFor(async () => {
      await flushAll();
      expect(root().querySelector('[data-testid="workspace-talk-window"] [data-testid="dialog-dialog"]')).toBeNull();
      expect(document.activeElement).toBe(opener);
    });
  });

});
