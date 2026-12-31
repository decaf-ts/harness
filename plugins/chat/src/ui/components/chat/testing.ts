/**
 * @module harness-chat/ui/components/chat/testing
 * @description A chat on the screen with a host written for the tests of the chat plugin.
 * @summary Imported only by specs: it takes the `vi` of the running test, so it holds no test dependency.
 */
import { computed, ElementRef, signal, type Provider } from '@angular/core';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { NgxMediaService, NgxTranslateService } from '@decaf-ts/for-angular';
import type { vi as Vi } from 'vitest';
import { HarnessPreferencesService } from '@decaf-ts/harness-core/ui/common';
import { GENERAL_VALUES } from '@harness/testing/general-values';
import { AgentChatService, agentChatMessagesFromUI } from '../../services/AgentChatService';
import { AGENT_COMMAND_TRANSPORT } from '../../tokens/agent-chat.tokens';
import { AGENT_SKILL_TRANSPORT } from '../../tokens/agent-skill.tokens';
import { DcfHarnessChatComponent } from './chat.component';
import type { HarnessChatHost } from './host';

/** Host whose signals a test sets and whose actions are spies. */
export function fakeHost(fn: typeof Vi.fn) {
  return {
    sessionId: signal<string | null>(null),
    transcriptLoading: signal(false),
    composerBusy: signal(false),
    isOpen: signal(true),
    composerEndExpanded: signal(false),
    catalogScope: signal<string | null>(null),
    models: signal<any[]>([]),
    selectedModel: signal<any>(null),
    modelSeat: signal<'choose' | 'agent' | 'none'>('choose'),
    emptyText: signal<string | null>(null),
    selectedEffort: signal<string | null>(null),
    fastMode: signal(false),
    autoCompact: signal<'auto' | '200k' | '1m'>('auto'),
    favorites: signal<any[]>([]),
    contextReading: signal<{ used: number; window: number } | null>(null),
    noProvider: signal(false),
    queued: signal<{ id: string; text: string }[]>([]),
    turns: signal<any[]>([]),
    goal: signal<any | null>(null),
    approvalMode: signal<'agent' | 'edits' | 'auto' | 'full' | 'read-only'>('edits'),
    pendingApproval: signal<any>(null),
    pendingQuestion: signal<any>(null),
    approvalSecret: signal<'token' | 'pin' | null>(null),
    approvalPinLength: signal(4),
    sendMessage: fn(async () => undefined),
    adoptSession: fn(async (): Promise<string | null> => 'adopted'),
    keepDraft: fn(),
    draftChanged: fn(),
    selectModel: fn(),
    selectProvider: fn(),
    selectEffort: fn(),
    selectFastMode: fn(),
    selectAutoCompact: fn(),
    toggleFavorite: fn(),
    selectApprovalMode: fn(),
    answerApproval: fn(async () => true),
    submitApprovalSecret: fn(),
    answerQuestion: fn(async (): Promise<void> => undefined),
    rollbackToMessage: fn(async () => undefined),
    forkFromMessage: fn(async () => undefined),
    editGoal: fn(async () => undefined),
    pauseGoal: fn(async () => undefined),
    resumeGoal: fn(async () => undefined),
    clearGoal: fn(async () => undefined),
    refreshCommandTranscript: fn(async () => undefined),
    loadFileSettings: fn(async (): Promise<any> => null),
    loadFileIndex: fn(async (): Promise<any> => ({ files: [], truncated: false })),
    openProviders: fn(),
  };
}

/** Configures the test module and renders one chat bound to a {@link fakeHost}. */
export async function setupChat(options: { fn: typeof Vi.fn; host?: (host: ReturnType<typeof fakeHost>) => void; commands?: any[]; providers?: readonly Provider[] }) {
  const { fn } = options;
  const host = fakeHost(fn);
  options.host?.(host);
  const sdkMessages = signal<any[]>([]);
  const service = {
    messages: computed(() => agentChatMessagesFromUI(sdkMessages() as any)),
    running: signal(false),
    stopping: signal(false),
    error: signal<string | null>(null),
    sessionId: 'new-session',
    editMessage: fn(async () => undefined),
    cancel: fn(async () => undefined),
  };
  const transport = {
    list: fn(async () => options.commands ?? []),
    execute: fn(async (): Promise<any> => ({ commandId: 'c', result: { kind: 'success', text: '' } })),
    recordFeedback: fn(async () => ({ seq: 1 })),
    downloadExport: fn(async () => undefined),
    onCatalogChange: fn(() => () => undefined),
  };
  const skills: any[] = [];
  TestBed.configureTestingModule({
    imports: [DcfHarnessChatComponent, TranslateModule.forRoot()],
    providers: [
      { provide: AgentChatService, useValue: service },
      { provide: AGENT_COMMAND_TRANSPORT, useValue: transport },
      { provide: AGENT_SKILL_TRANSPORT, useValue: { catalog: fn(async () => [...skills]), source: fn() } },
      {
        provide: HarnessPreferencesService,
        useValue: {
          branding: signal({ heroHeadline: '', heroBadge: '' }),
          generalDefaults: GENERAL_VALUES,
          general: signal({ ...GENERAL_VALUES }),
          workspace: signal({ turnRailThreshold: 5 }),
        },
      },
      { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
      {
        provide: NgxMediaService,
        useValue: {
          isDarkModeSignal: signal(false),
          toggleClass: (element: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
            element.nativeElement.classList.toggle(name, enabled),
        },
      },
      ...(options.providers ?? []),
    ],
  });
  const fixtures: ComponentFixture<DcfHarnessChatComponent>[] = [];
  const create = () => {
    const created = TestBed.createComponent(DcfHarnessChatComponent);
    created.componentRef.setInput('host', host as unknown as HarnessChatHost);
    created.detectChanges();
    fixtures.push(created);
    return created;
  };
  const fixture = create();
  const root = () => fixture.nativeElement as HTMLElement;
  const textarea = () => root().querySelector('ngx-decaf-text-area textarea') as HTMLTextAreaElement;
  const flush = async () => {
    await fixture.whenStable();
    for (let index = 0; index < 4; index += 1) await Promise.resolve();
    fixture.detectChanges();
  };
  await flush();
  return {
    host,
    fixture,
    service,
    transport,
    skills,
    sdkMessages,
    create,
    root,
    textarea,
    flush,
    type(value: string): void {
      const input = textarea();
      input.value = value;
      input.setSelectionRange(value.length, value.length);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    },
    key(key: string): void {
      textarea().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    },
    destroy(): void {
      for (const created of fixtures) created.destroy();
      TestBed.resetTestingModule();
    },
  };
}
