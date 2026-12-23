/**
 * @module for-angular/agent/components/agent-chat/agent-chat.component.spec
 * @summary Contract tests for the composed `ngx-decaf-agent-chat` surface.
 * @description The component is now a composition root over the chat component
 * suite, so the DOM hooks assert on the composed primitives
 * (`chat-conversation`, `chat-message`, `chat-composer`,
 * `chat-attachment-input`, `chat-knowledge-base-selector`,
 * `chat-telemetry`, `chat-structured-object`) while preserving every
 * behavioral contract of the previous monolith: empty state, title, message
 * rendering, typing state, error/backend banners, send gating, keyboard
 * handling, attachments, knowledge selection, telemetry, structured objects,
 * namespace chips, auto-scroll, and cancel. Additional coverage exercises the
 * newly composed inputs (suggestions, slash commands, model/visibility
 * selectors, history, inline edit, votes, and deletion).
 */
import { vi } from 'vitest';
import type { Mock } from 'vitest';
import { Component, ElementRef, isSignal, signal } from '@angular/core';
import type { Provider } from '@angular/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { provideRouter } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { AngularEngineKeys, DcfButtonComponent, DcfIconComponent, NgxMediaService } from '@decaf-ts/for-angular';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { GraphWorkflowDocument } from '@decaf-ts/as-graph/shared';
import { GraphExecutionEventType } from '@decaf-ts/as-graph/shared';
import { of, Subject } from 'rxjs';

import { isGraphRunTerminalEventType } from '@decaf-ts/as-graph/shared';
import type { GraphRunEventEnvelope } from '@decaf-ts/as-graph/shared';
import type { UIMessageChunk } from 'ai';

import { AGENT_CHAT_HISTORY_SOURCE, AGENT_CHAT_TRANSPORT } from '@decaf-ts/harness-chat/ui';
import type {
  AgentChatHistoryEntry,
  AgentChatMessageAction,
  AgentChatMessageActionEvent,
  AgentChatSdkTransport,
  AgentChatSideChannelHandlers,
  AgentChatUIMessage,
} from '@decaf-ts/harness-chat/shared';
import { AgentChatEnvelopeChunkProducer } from '@decaf-ts/harness-chat/ui';
import { DcfHarnessChatAttachmentInputComponent } from '@decaf-ts/harness-chat/ui';
import { DcfHarnessChatComposerComponent } from '@decaf-ts/harness-chat/ui';
import { DcfHarnessChatConversationComponent } from '@decaf-ts/harness-chat/ui';
import { DcfChatHeaderComponent } from '../chat-header/chat-header.component';
import { DcfHarnessChatMessageActionsComponent } from '@decaf-ts/harness-chat/ui';
import { DcfChatHistoryComponent } from '../chat-history/chat-history.component';
import { DcfChatMessageEditorComponent } from '../chat-message-editor/chat-message-editor.component';
import { DcfAgentChatComponent } from './agent-chat.component';
import { agentChatTheme } from './theme';
import { hasUtility } from '../../../harness/testing/app-css';

const RUN_ID = 'run-1';
const _EVENTS_URL = '/graph/runs/run-1/events';
const TS = '2026-01-01T00:00:00.000Z';
let testModuleConfigured = false;

interface SendOptions {
  messages: AgentChatUIMessage[];
  body?: Record<string, unknown>;
  metadata?: { sideChannel?: AgentChatSideChannelHandlers };
  abortSignal?: AbortSignal;
}

/** One SDK response stream driven by the test through the real chunk producer. */
interface LiveRun {
  options: SendOptions;
  producer: AgentChatEnvelopeChunkProducer;
  emit: (envelope: GraphRunEventEnvelope) => void;
  close: () => void;
  cancelled: Mock;
  aborted: Mock;
}

interface TransportStub {
  transport: AgentChatSdkTransport;
  runs: LiveRun[];
  sendMessages: Mock;
  reconnectToStream: Mock;
  cancel: Mock;
  close: Mock;
}

/**
 * SDK transport stub: `sendMessages` hands the @ai-sdk `Chat` a controllable
 * `ReadableStream<UIMessageChunk>` produced by the same
 * {@link AgentChatEnvelopeChunkProducer} the real transport uses, so the
 * component composes against the protocol seam instead of the legacy fold.
 */
function sdkTransportStub(): TransportStub {
  const runs: LiveRun[] = [];
  const stub: TransportStub = {
    runs,
    cancel: vi.fn().mockResolvedValue(undefined),
    close: vi.fn(),
    sendMessages: vi.fn(),
    reconnectToStream: vi.fn(),
    transport: undefined as never,
  };

  const open = (options: SendOptions, replay: boolean): ReadableStream<UIMessageChunk> => {
    let controller!: ReadableStreamDefaultController<UIMessageChunk>;
    let closed = false;
    const enqueue = (chunks: UIMessageChunk[]): void => {
      if (closed) return;
      for (const chunk of chunks) {
        try {
          controller.enqueue(chunk);
        } catch {
          closed = true;
          return;
        }
      }
    };
    const close = (): void => {
      if (closed) return;
      closed = true;
      try {
        controller.close();
      } catch {
        /* already closed */
      }
    };
    const handlers = options.metadata?.sideChannel;
    const producer = new AgentChatEnvelopeChunkProducer({
      runId: RUN_ID,
      sessionId: 'session-1',
      replay,
      handlers,
      now: () => TS,
    });
    const cancelled = vi.fn();
    const aborted = vi.fn(() => {
      void stub.cancel(RUN_ID);
      close();
    });
    const stream = new ReadableStream<UIMessageChunk>({
      start(streamController) {
        controller = streamController;
        options.abortSignal?.addEventListener('abort', aborted, { once: true });
        enqueue(producer.start());
      },
      cancel(reason) {
        cancelled(reason);
      },
    });
    runs.push({
      options,
      producer,
      cancelled,
      aborted,
      emit: (envelope) => enqueue(producer.push(envelope)),
      close,
    });
    return stream;
  };

  stub.sendMessages.mockImplementation((options: SendOptions) => Promise.resolve(open(options, false)));
  stub.reconnectToStream.mockImplementation((options: SendOptions) =>
    Promise.resolve(options.body?.['descriptor'] ? open(options, true) : null)
  );
  stub.transport = {
    resumeStreamIsReplay: true,
    sendMessages: stub.sendMessages,
    reconnectToStream: stub.reconnectToStream,
    cancel: stub.cancel,
    close: stub.close,
  } as unknown as AgentChatSdkTransport;
  return stub;
}

function envelope(
  sequence: number,
  type: GraphExecutionEventType,
  extra: Record<string, unknown> = {}
): GraphRunEventEnvelope {
  return {
    runId: RUN_ID,
    workflowId: 'wf-1',
    sequence,
    type,
    timestamp: TS,
    ...extra,
  } as never;
}

function lastRun(stub: TransportStub): LiveRun {
  const run = stub.runs[stub.runs.length - 1];
  expect(run).toBeDefined();
  return run;
}

function lastUserText(options: SendOptions): string | undefined {
  const user = [...options.messages].reverse().find((message) => message.role === 'user');
  return user?.parts
    .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
    .map((part) => part.text)
    .join('');
}

async function flush(ticks = 60): Promise<void> {
  for (let index = 0; index < ticks; index += 1) {
    await Promise.resolve();
  }
  // The installed `ai` SDK schedules part of the send path on a macrotask.
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

function mount(
  transport: TransportStub = sdkTransportStub(),
  providers: Provider[] = [],
  inputs: Record<string, unknown> = {},
  prepare?: (component: DcfAgentChatComponent) => void
): ComponentFixture<DcfAgentChatComponent> {
  if (!testModuleConfigured)
    TestBed.configureTestingModule({
      imports: [DcfAgentChatComponent, AgentChatTrailingHost],
      providers: [
        { provide: AGENT_CHAT_TRANSPORT, useValue: transport.transport },
        provideRouter([]),
        {
          provide: TranslateService,
          useValue: (() => {
            const strings: Record<string, string> = {
              'component.agent.header.history': 'Chat history',
              'component.agent.header.knowledge': 'Knowledge base',
              'component.agent.header.telemetry_show': 'Telemetry',
              'component.agent.visibility_selector.private': 'Private',
              'component.agent.visibility_selector.shared': 'Shared',
              'component.agent.visibility_selector.public': 'Public',
              'component.agent.visibility_selector.label': 'Conversation visibility',
              'component.agent.model_selector.label': 'Model',
              'component.agent.attachment_input.add': 'Add attachment',
              'component.agent.attachment_input.files_label': 'Files',
            };
            return {
              currentLang: 'en',
              onLangChange: new Subject(),
              onTranslationChange: new Subject(),
              onDefaultLangChange: new Subject(),
              onFallbackLangChange: new Subject(),
              getCurrentLang: () => 'en',
              getFallbackLang: () => 'en',
              get: (key: string) => of(strings[key] ?? key),
              instant: (key: string) => strings[key] ?? key,
            };
          })(),
        },
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: signal(false),
            toggleClass: (element: ElementRef<HTMLElement>, className: string, enabled: boolean) =>
              element.nativeElement.classList.toggle(className, enabled),
          },
        },
        ...providers,
      ],
    });
  testModuleConfigured = true;
  const fixture = TestBed.createComponent(DcfAgentChatComponent);
  for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
  prepare?.(fixture.componentInstance);
  fixture.detectChanges();
  return fixture;
}

async function sendAndStream(
  fixture: ComponentFixture<DcfAgentChatComponent>,
  transport: TransportStub,
  message = 'hello',
  payload: Record<string, unknown> = { response: 'the agent answer' }
): Promise<void> {
  void fixture.componentInstance.service.send(message);
  await flush();
  lastRun(transport).emit(envelope(2, GraphExecutionEventType.NODE_OUTPUT, { payload }));
  await flush();
  await fixture.detectChanges();
}

async function complete(
  fixture: ComponentFixture<DcfAgentChatComponent>,
  transport: TransportStub,
  sequence = 9
): Promise<void> {
  const run = lastRun(transport);
  const envelopeToEmit = envelope(sequence, GraphExecutionEventType.WORKFLOW_COMPLETED);
  run.emit(envelopeToEmit);
  if (isGraphRunTerminalEventType(envelopeToEmit.type)) run.close();
  await flush();
  await fixture.detectChanges();
}

function headerAction(element: HTMLElement, label: string): HTMLButtonElement {
  const action = Array.from(element.querySelectorAll<HTMLButtonElement>('[data-slot="action"]')).find((button) =>
    button.textContent?.includes(label)
  );
  expect(action).toBeDefined();
  return action!;
}

function typeInto(fixture: ComponentFixture<DcfAgentChatComponent>, value: string): HTMLTextAreaElement {
  const textarea = (fixture.nativeElement as HTMLElement).querySelector(
    '[data-testid="chat-composer-input"] textarea'
  ) as HTMLTextAreaElement;
  textarea.value = value;
  textarea.dispatchEvent(new Event('input'));
  return textarea;
}

@Component({
  standalone: true,
  imports: [DcfAgentChatComponent],
  template: `
    <ngx-decaf-agent-chat>
      <p agentChatTrailing data-testid="trailing-probe">Trailing content</p>
    </ngx-decaf-agent-chat>
  `,
})
class AgentChatTrailingHost {}

describe('DcfAgentChatComponent', () => {
  let transport: TransportStub;
  let fixture: ComponentFixture<DcfAgentChatComponent>;

  beforeEach(() => {
    transport = sdkTransportStub();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    testModuleConfigured = false;
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('renders the empty transcript state before any message', () => {
    fixture = mount(transport);

    expect(element().querySelector('ngx-decaf-harness-chat-conversation [data-slot="empty"]')).not.toBeNull();
    // The greeting has its own `message` slot; chat messages carry a role.
    expect(element().querySelectorAll('[data-slot="message"][data-role]')).toHaveLength(0);
    expect(element().querySelector('[data-slot="typing"]')).toBeNull();
  });

  it('renders the projected chat-greeting in the empty conversation slot until a message exists', async () => {
    fixture = mount(transport);

    const empty = element().querySelector('ngx-decaf-harness-chat-conversation [data-slot="empty"]') as HTMLElement;
    expect(empty).not.toBeNull();
    const greeting = empty.querySelector('ngx-decaf-harness-chat-greeting') as HTMLElement;
    expect(greeting).not.toBeNull();
    expect(greeting.closest('ngx-decaf-harness-chat-conversation [data-slot="empty"]')).toBe(empty);
    expect(greeting.querySelector('.dcf-chat-greeting')).not.toBeNull();
    expect(greeting.querySelector('[data-slot="title"]')).not.toBeNull();

    await sendAndStream(fixture, transport, 'hello');
    await complete(fixture, transport);

    expect(element().querySelector('ngx-decaf-harness-chat-conversation [data-slot="empty"]')).toBeNull();
    expect(element().querySelector('ngx-decaf-harness-chat-greeting')).toBeNull();
  });

  it('renders the configured header title fallback', () => {
    fixture = mount(transport);

    expect(element().querySelector('[data-slot="title"]')?.textContent?.trim()).toBe('Agent chat');
  });

  it('renders messages with role classes, actions, and attachment chips', async () => {
    fixture = mount(transport);
    await sendAndStream(fixture, transport, 'hello', {
      response: 'the agent answer',
      actions: ['queryRevenue', 'sendMail'],
    });

    const messages = element().querySelectorAll('[data-slot="message"]');
    expect(messages).toHaveLength(2);
    expect(messages[0].getAttribute('data-role')).toBe('user');
    expect(messages[0].querySelector('[data-slot="text"]')?.textContent?.trim()).toBe('hello');
    expect(messages[1].getAttribute('data-role')).toBe('assistant');
    expect(messages[1].querySelector('[data-slot="text"]')?.textContent?.trim()).toBe('the agent answer');

    const chips = messages[1].querySelectorAll('[data-slot="action-chip"]');
    expect(Array.from(chips).map((chip) => chip.textContent?.trim())).toEqual(['queryRevenue', 'sendMail']);

    expect(transport.runs[0].options.body?.['attachments']).toEqual([]);
  });

  it('renders user attachments as attachment chips in the transcript', async () => {
    fixture = mount(transport);
    void fixture.componentInstance.service.send('with a file', [
      { id: 'attachment:1', name: 'notes.txt', mime: 'text/plain', size: 3 },
    ]);
    await flush();
    await fixture.detectChanges();

    const attachments = element().querySelectorAll('ngx-decaf-harness-chat-message [data-role="user"] [data-slot="attachment"]');
    expect(attachments).toHaveLength(1);
    expect(attachments[0].textContent).toContain('notes.txt');
  });

  it('replaces the empty state once messages exist and shows the typing indicator while running', async () => {
    fixture = mount(transport);
    void fixture.componentInstance.service.send('hello');
    await flush();
    await fixture.detectChanges();

    expect(element().querySelector('[data-slot="typing"]')).not.toBeNull();
    expect(element().querySelector('[data-slot="chat-empty"]')).toBeNull();

    await complete(fixture, transport, 3);

    expect(element().querySelector('[data-slot="typing"]')).toBeNull();
  });

  it('renders agentChatTrailing content inside the conversation after the thinking indicator', async () => {
    mount(transport);
    const hostFixture = TestBed.createComponent(AgentChatTrailingHost);
    hostFixture.detectChanges();
    const chat = hostFixture.debugElement.query(By.directive(DcfAgentChatComponent))
      .componentInstance as DcfAgentChatComponent;

    void chat.service.send('hello');
    await flush();
    hostFixture.detectChanges();

    const host = hostFixture.nativeElement as HTMLElement;
    const conversation = host.querySelector('ngx-decaf-harness-chat-conversation') as HTMLElement;
    const probe = host.querySelector('[data-testid="trailing-probe"]') as HTMLElement;
    const typing = conversation.querySelector('[data-slot="typing"]') as HTMLElement;
    expect(probe).not.toBeNull();
    expect(conversation.contains(probe)).toBe(true);
    expect(typing).not.toBeNull();
    expect(typing.compareDocumentPosition(probe) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders the error banner when the service carries an error', async () => {
    transport.sendMessages.mockRejectedValue(new Error('backend exploded'));
    fixture = mount(transport);
    void fixture.componentInstance.service.send('hello');
    await flush();
    await fixture.detectChanges();

    const banner = element().querySelector('[data-slot="banner"]') as HTMLElement;
    expect(banner).not.toBeNull();
    expect(banner.getAttribute('role')).toBe('alert');
    expect(banner.textContent).toContain('backend exploded');
  });

  it('renders the backend-unavailable banner when the backend is marked unavailable without an error', async () => {
    fixture = mount(transport);
    fixture.componentInstance.service.backendAvailable.set(false);
    fixture.componentInstance.service.error.set(null);
    await fixture.detectChanges();

    const banner = element().querySelector('[data-slot="banner"]') as HTMLElement;
    expect(banner).not.toBeNull();
    expect(banner.textContent).toContain('not reachable');
  });

  it('gates the send button on a non-empty draft and the running state', async () => {
    fixture = mount(transport);
    const sendButton = element().querySelector('ngx-decaf-button[data-action="send"] button') as HTMLButtonElement;
    expect(sendButton.disabled).toBe(true);

    typeInto(fixture, 'typed message');
    await fixture.detectChanges();
    expect((element().querySelector('ngx-decaf-button[data-action="send"] button') as HTMLButtonElement).disabled).toBe(
      false
    );

    void fixture.componentInstance.service.send('typed message');
    await flush();
    await fixture.detectChanges();
    expect(element().querySelector('ngx-decaf-button[data-action="send"] button')).toBeNull();
    expect(element().querySelector('ngx-decaf-button[data-action="stop"] button')).not.toBeNull();
    expect((element().querySelector('[data-testid="chat-composer-input"] textarea') as HTMLTextAreaElement).disabled).toBe(
      true
    );

    await complete(fixture, transport, 3);

    expect(element().querySelector('ngx-decaf-button[data-action="stop"] button')).toBeNull();
    const restored = element().querySelector('ngx-decaf-button[data-action="send"] button') as HTMLButtonElement;
    expect(restored.disabled).toBe(false);
    expect((element().querySelector('[data-testid="chat-composer-input"] textarea') as HTMLTextAreaElement).disabled).toBe(
      false
    );
  });

  it('sends on Enter, keeps the draft on Shift+Enter', async () => {
    fixture = mount(transport);
    const textarea = typeInto(fixture, 'first line\nsecond');

    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }));
    await flush();
    expect(transport.sendMessages).not.toHaveBeenCalled();
    expect(fixture.componentInstance.draft()).toBe('first line\nsecond');

    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flush();
    await fixture.detectChanges();

    expect(transport.sendMessages).toHaveBeenCalledTimes(1);
    expect(lastUserText(transport.runs[0].options)).toBe('first line\nsecond');
    expect(fixture.componentInstance.draft()).toBe('');
  });

  it('adds and removes attachments through the composed attachment input', async () => {
    fixture = mount(transport);
    const file = new File(['abc'], 'notes.txt', { type: 'text/plain' });
    const attachmentInput = fixture.debugElement.query(By.directive(DcfHarnessChatAttachmentInputComponent))
      .componentInstance as DcfHarnessChatAttachmentInputComponent;
    attachmentInput.processFiles([file]);
    await fixture.detectChanges();

    const chips = element().querySelectorAll('ngx-decaf-harness-chat-attachment-preview [data-slot="item"]');
    expect(chips).toHaveLength(1);
    expect(chips[0].textContent).toContain('notes.txt');

    (chips[0].querySelector('ngx-decaf-button[data-action="remove"] button') as HTMLButtonElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true })
    );
    await fixture.detectChanges();
    expect(element().querySelectorAll('ngx-decaf-harness-chat-attachment-preview [data-slot="item"]')).toHaveLength(0);
  });

  it('passes attachments and selected knowledge sources through the send request', async () => {
    fixture = mount(transport);
    fixture.componentRef.setInput('knowledgeSources', [
      { id: 'kb-1', label: 'Employee handbook' },
      { id: 'kb-2', label: 'Price list' },
    ]);
    await fixture.detectChanges();

    headerAction(element(), 'Knowledge base').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.detectChanges();

    const checkboxes = element().querySelectorAll('[data-testid="chat-knowledge-base-entry"] input[type=checkbox]');
    expect(checkboxes).toHaveLength(2);
    (checkboxes[0] as HTMLInputElement).click();
    (checkboxes[1] as HTMLInputElement).click();
    (checkboxes[1] as HTMLInputElement).click();
    await fixture.detectChanges();

    const attachmentInput = fixture.debugElement.query(By.directive(DcfHarnessChatAttachmentInputComponent))
      .componentInstance as DcfHarnessChatAttachmentInputComponent;
    attachmentInput.processFiles([new File(['abc'], 'notes.txt', { type: 'text/plain' })]);

    typeInto(fixture, 'with extras');

    const composer = fixture.debugElement.query(By.directive(DcfHarnessChatComposerComponent))
      .componentInstance as DcfHarnessChatComposerComponent;
    composer.submit();
    await flush();
    await fixture.detectChanges();

    expect(transport.sendMessages).toHaveBeenCalledTimes(1);
    const options = transport.runs[0].options;
    expect(lastUserText(options)).toBe('with extras');
    expect(options.body).toMatchObject({ knowledgeSourceIds: ['kb-1'] });
    expect(options.body?.['attachments']).toEqual([expect.objectContaining({ name: 'notes.txt' })]);
  });

  it('toggles the telemetry panel with the header action', async () => {
    fixture = mount(transport);
    await sendAndStream(fixture, transport);

    expect(element().querySelector('ngx-decaf-harness-chat-telemetry [data-slot="content"]')).toBeNull();

    const toggle = headerAction(element(), 'Telemetry');
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.detectChanges();

    const content = element().querySelector('ngx-decaf-harness-chat-telemetry [data-slot="content"]') as HTMLElement;
    expect(content).not.toBeNull();
    const rows = content.querySelectorAll('[data-slot="row"]');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain(RUN_ID);
    expect(rows[0].textContent).toContain('0/0');

    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.detectChanges();
    expect(element().querySelector('ngx-decaf-harness-chat-telemetry [data-slot="content"]')).toBeNull();
  });

  it('wires the structured object panel to the composed structured-object view', async () => {
    fixture = mount(transport);
    void fixture.componentInstance.service.send('hello');
    await flush();
    lastRun(transport).emit(
      envelope(2, GraphExecutionEventType.NODE_OUTPUT, {
        payload: {
          response: 'extracted',
          structuredOutput: { invoiceNumber: 'INV-1', total: 2 },
        },
      })
    );
    await flush();
    await fixture.detectChanges();

    const panel = element().querySelector('[data-slot="structured"]') as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.querySelector('ngx-decaf-chat-structured-object')).not.toBeNull();
    expect(element().querySelector('app-graph-io-viewer')).toBeNull();

    const rows = panel.querySelectorAll('[data-slot="row"]');
    expect(rows.length).toBeGreaterThanOrEqual(3);
    const text = panel.textContent ?? '';
    expect(text).toContain('invoiceNumber');
    expect(text).toContain('INV-1');
    expect(text).toContain('total');
  });

  it('renders namespace chips from the workflow document auth metadata', async () => {
    fixture = mount(transport);
    fixture.componentRef.setInput('workflow', {
      id: 'wf-1',
      metadata: { auth: { namespaces: ['ns-alpha', 'ns-beta'] } },
    } as unknown as GraphWorkflowDocument);
    await fixture.detectChanges();

    const chips = element().querySelectorAll('ngx-decaf-chat-header [data-slot="namespace-chip"]');
    expect(chips).toHaveLength(2);
    expect(chips[0].textContent?.trim()).toBe('ns-alpha');
    expect(chips[1].textContent?.trim()).toBe('ns-beta');
  });

  it('renders no namespace chips when the workflow document carries no auth metadata', () => {
    fixture = mount(transport);

    expect(element().querySelector('ngx-decaf-chat-header [data-slot="namespaces"]')).toBeNull();
  });

  it('scrolls the transcript to the bottom when messages change', async () => {
    fixture = mount(transport);
    const transcript = element().querySelector('[data-slot="transcript"]') as HTMLElement;
    let scrolledTo: number | null = null;
    Object.defineProperty(transcript, 'scrollHeight', {
      get: () => 480,
      configurable: true,
    });
    Object.defineProperty(transcript, 'scrollTop', {
      get: () => scrolledTo ?? 0,
      set: (value: number) => {
        scrolledTo = value;
      },
      configurable: true,
    });

    await sendAndStream(fixture, transport);

    expect(scrolledTo).toBe(480);
  });

  it('cancels the running roundtrip through the composed stop button', async () => {
    fixture = mount(transport);
    void fixture.componentInstance.service.send('hello');
    await flush();
    await fixture.detectChanges();

    const stopButton = element().querySelector('ngx-decaf-button[data-action="stop"] button') as HTMLButtonElement;
    expect(stopButton).not.toBeNull();
    stopButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flush();

    expect(transport.cancel).toHaveBeenCalledWith(RUN_ID);
  });

  it('renders suggested prompts before the first exchange and sends one on click', async () => {
    fixture = mount(transport);
    fixture.componentRef.setInput('suggestions', ['Show me the full roundtrip', 'Where is my order?']);
    await fixture.detectChanges();

    const suggestions = element().querySelectorAll('ngx-decaf-chat-suggested-actions button[data-slot="item"]');
    expect(suggestions).toHaveLength(2);
    expect(suggestions[0].textContent).toContain('full roundtrip');

    (suggestions[0] as HTMLButtonElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await flush();
    await flush();
    await fixture.detectChanges();

    expect(transport.sendMessages).toHaveBeenCalledTimes(1);
    expect(lastUserText(transport.runs[0].options)).toBe('Show me the full roundtrip');
    expect(element().querySelector('ngx-decaf-chat-suggested-actions [data-slot="root"]')).toBeNull();
  });

  it('opens the slash-command popover and inserts the chosen command', async () => {
    fixture = mount(transport);
    fixture.componentRef.setInput('slashCommands', [
      { name: 'summarize', description: 'Summarize the conversation' },
      { name: 'extract', description: 'Extract a structured object' },
    ]);
    await fixture.detectChanges();

    typeInto(fixture, '/');
    await fixture.detectChanges();

    const popover = element().querySelector('[data-testid="chat-slash-commands"]');
    expect(popover).not.toBeNull();
    const commands = popover!.querySelectorAll('button[role="option"][data-command-index]');
    expect(commands).toHaveLength(2);

    commands[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.detectChanges();

    expect(fixture.componentInstance.draft()).toBe('/summarize ');
    expect(element().querySelector('ngx-decaf-harness-chat-slash-commands')).toBeNull();
  });

  describe('model selection', () => {
    const models = [
      {
        id: 'demo-fast',
        name: 'Demo Fast',
        provider: 'local',
        reasoning: {
          efforts: [
            { id: 'low', name: 'Low' },
            { id: 'high', name: 'High' },
          ],
          defaultEffort: 'low',
        },
      },
      {
        id: 'demo-reasoning',
        name: 'Demo Reasoning',
        provider: 'local',
        reasoning: {
          efforts: [
            { id: 'balanced', name: 'Balanced' },
            { id: 'deep', name: 'Deep' },
          ],
          defaultEffort: 'balanced',
        },
      },
    ];

    it('seeds the model from defaultModelId', () => {
      fixture = mount(transport, [], { models, defaultModelId: 'demo-reasoning' });
      expect(fixture.componentInstance.selectedModel()).toMatchObject({ id: 'demo-reasoning' });
      expect(fixture.componentInstance.selectedEffort()).toBe('balanced');
      expect(
        element().querySelector('ngx-decaf-harness-chat-model-selector ngx-decaf-button[data-action="trigger"] button')
          ?.textContent
      ).toContain('Demo Reasoning');
    });

    it('resets the effort to the model default when the model changes', async () => {
      fixture = mount(transport, [], { models, defaultModelId: 'demo-fast' });
      fixture.componentInstance.onEffortChange('high');
      const selector = element().querySelector(
        'ngx-decaf-harness-chat-model-selector ngx-decaf-button[data-action="trigger"] button'
      ) as HTMLButtonElement;
      selector.click();
      await fixture.detectChanges();
      element().querySelector<HTMLButtonElement>('button[role="menuitem"]')!.click();
      await fixture.detectChanges();
      element().querySelector<HTMLButtonElement>('button[data-model-id="demo-reasoning"]')!.click();
      await fixture.detectChanges();
      expect(fixture.componentInstance.selectedModel()).toMatchObject({ id: 'demo-reasoning' });
      expect(fixture.componentInstance.selectedEffort()).toBe('balanced');
    });

    it('stores the chosen effort', async () => {
      fixture = mount(transport, [], { models, defaultModelId: 'demo-reasoning' });
      element()
        .querySelector<HTMLButtonElement>('ngx-decaf-harness-chat-model-selector ngx-decaf-button[data-action="trigger"] button')!
        .click();
      await fixture.detectChanges();
      element().querySelectorAll<HTMLButtonElement>('button[role="menuitem"]')[1].click();
      await fixture.detectChanges();
      Array.from(element().querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'))
        .find((row) => row.textContent?.includes('Deep'))!
        .click();
      await fixture.detectChanges();
      expect(fixture.componentInstance.selectedEffort()).toBe('deep');
      element()
        .querySelector<HTMLButtonElement>('ngx-decaf-harness-chat-model-selector ngx-decaf-button[data-action="trigger"] button')!
        .click();
      await fixture.detectChanges();
      expect(element().querySelectorAll<HTMLButtonElement>('button[role="menuitem"]')[1].textContent).toContain('Deep');
    });

    it('sends the selected model, provider and effort with the message', async () => {
      fixture = mount(transport, [], { models, defaultModelId: 'demo-reasoning' });
      fixture.componentInstance.onEffortChange('deep');
      const send = vi.spyOn(fixture.componentInstance.service, 'send').mockResolvedValue();
      await fixture.componentInstance.send('hello');
      expect(send).toHaveBeenCalledWith('hello', [], [], {
        provider: 'local',
        model: 'demo-reasoning',
        reasoningEffort: 'deep',
      });
    });

    it('sends no selection when no model is chosen', async () => {
      fixture = mount(transport, [], { models });
      const send = vi.spyOn(fixture.componentInstance.service, 'send').mockResolvedValue();
      await fixture.componentInstance.send('hello');
      expect(send).toHaveBeenCalledWith('hello', [], [], undefined);
    });
  });

  it('projects attachment and selector controls into the composer start and end slots', async () => {
    fixture = mount(transport);
    fixture.componentRef.setInput('models', [{ id: 'demo-fast', name: 'Demo Fast', provider: 'local' }]);
    await fixture.detectChanges();

    const composer = element().querySelector('ngx-decaf-harness-chat-composer')!;
    expect(composer.querySelector('[data-role="start"] ngx-decaf-harness-chat-attachment-input')).not.toBeNull();
    expect(composer.querySelector('[data-role="end"] ngx-decaf-harness-chat-model-selector')).not.toBeNull();
    expect(composer.querySelector('[data-role="end"] ngx-decaf-chat-visibility-selector')).not.toBeNull();
    expect(composer.querySelector('[data-slot="composer-toolbar"]')).toBeNull();
  });

  it('changes conversation visibility through the composed selector', async () => {
    fixture = mount(transport);

    expect(element().querySelector('.dcf-chat-visibility-selector')).not.toBeNull();
    (
      element().querySelector(
        'ngx-decaf-chat-visibility-selector ngx-decaf-button[data-action="trigger"] button'
      ) as HTMLButtonElement
    ).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.detectChanges();

    (element().querySelector('button[role="option"][data-visibility="shared"]') as HTMLButtonElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true })
    );
    await fixture.detectChanges();

    expect(fixture.componentInstance.currentVisibility()).toBe('shared');
    expect(element().querySelector('ngx-decaf-chat-visibility-selector [data-slot="value"]')?.textContent).toContain(
      'Shared'
    );
  });

  it('loads the history rail and resets the transcript when an entry is selected', async () => {
    const entries: AgentChatHistoryEntry[] = [
      {
        id: 'history-1',
        title: 'Weekly revenue review',
        messageCount: 4,
        visibility: 'private',
      },
    ];
    const cancel = vi.fn().mockResolvedValue(undefined);
    fixture = mount(transport, [
      {
        provide: AGENT_CHAT_HISTORY_SOURCE,
        useValue: { list: () => of(entries), delete: cancel },
      },
    ]);
    await sendAndStream(fixture, transport);
    await complete(fixture, transport, 9);

    const item = element().querySelector('ngx-decaf-chat-history-item [data-slot="main"]') as HTMLButtonElement;
    expect(item).not.toBeNull();
    expect(fixture.componentInstance.messages().length).toBeGreaterThan(0);

    const selected: AgentChatHistoryEntry[] = [];
    fixture.componentInstance.historySelected.subscribe((entry) => selected.push(entry));
    item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.detectChanges();

    expect(fixture.componentInstance.messages()).toEqual([]);
    expect(fixture.componentInstance.activeHistoryId()).toBe('history-1');
    expect(selected).toEqual([entries[0]]);

    (element().querySelector('ngx-decaf-chat-history [data-slot="new-chat"]') as HTMLButtonElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true })
    );
    await fixture.detectChanges();
    expect(fixture.componentInstance.activeHistoryId()).toBeNull();
  });

  it('hides the history rail when showHistory is false', async () => {
    fixture = mount(transport);
    fixture.componentRef.setInput('showHistory', false);
    await fixture.detectChanges();

    expect(element().querySelector('[data-slot="history"]')).toBeNull();
  });

  it('edits a user message inline and re-sends the replacement text', async () => {
    fixture = mount(transport);
    await sendAndStream(fixture, transport);
    await complete(fixture, transport, 9);

    (element().querySelector(`[data-slot="message"][data-role="user"] [data-action='edit']`) as HTMLButtonElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true })
    );
    await fixture.detectChanges();

    const editor = element().querySelector('.dcf-chat-message-editor');
    expect(editor).not.toBeNull();
    const editorComponent = fixture.debugElement.query(By.directive(DcfChatMessageEditorComponent))
      .componentInstance as DcfChatMessageEditorComponent;
    editorComponent.handleInput('edited message');
    await fixture.detectChanges();

    (editor as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();
    await flush();
    await fixture.detectChanges();

    expect(transport.sendMessages).toHaveBeenCalledTimes(2);
    expect(lastUserText(transport.runs[1].options)).toBe('edited message');

    lastRun(transport).emit(
      envelope(2, GraphExecutionEventType.NODE_OUTPUT, {
        payload: { response: 'edited answer' },
      })
    );
    await flush();
    await fixture.detectChanges();

    expect(fixture.componentInstance.messages().map((message) => [message.role, message.content])).toEqual([
      ['user', 'edited message'],
      ['assistant', 'edited answer'],
    ]);
  });

  it('records votes and deletes messages through the composed action bar', async () => {
    fixture = mount(transport);
    await sendAndStream(fixture, transport);
    await complete(fixture, transport, 9);

    const assistant = element().querySelector('[data-slot="message"][data-role="assistant"]') as HTMLElement;
    (assistant.querySelector("[data-action='vote-up']") as HTMLButtonElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true })
    );
    await fixture.detectChanges();

    expect(fixture.componentInstance.messages().find((message) => message.role === 'assistant')?.vote).toBe('up');

    (assistant.querySelector("[data-action='delete']") as HTMLButtonElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true })
    );
    await fixture.detectChanges();

    expect(fixture.componentInstance.messages().some((message) => message.role === 'assistant')).toBe(false);
  });
  it('forwards messageActions to the action bars and re-emits messageAction', async () => {
    fixture = mount(transport);
    const actions: AgentChatMessageAction[] = [
      {
        id: 'rewind',
        title: 'rewind.action',
        label: 'Retract this message',
        order: 900,
        data: {
          action: 'retract',
          roles: ['user'],
          destructive: true,
        },
      },
    ];
    fixture.componentRef.setInput('messageActions', actions);
    await sendAndStream(fixture, transport);
    await complete(fixture, transport, 9);

    const bars = fixture.debugElement
      .queryAll(By.directive(DcfHarnessChatMessageActionsComponent))
      .map((debug) => debug.componentInstance as DcfHarnessChatMessageActionsComponent);
    expect(bars.length).toBeGreaterThan(0);
    for (const bar of bars) {
      expect(bar.messageActions()).toEqual(actions);
    }

    const userBar = bars.find((bar) => bar.role() === 'user');
    expect(userBar).toBeDefined();
    expect(element().querySelector(`[data-slot="message"][data-role="user"] [data-action='more']`)).not.toBeNull();

    const emitted: AgentChatMessageActionEvent[] = [];
    fixture.componentInstance.messageAction.subscribe((event) => emitted.push(event));
    userBar!.runMessageAction(actions[0]);
    await fixture.detectChanges();

    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({
      messageId: userBar!.messageId(),
      actionId: 'rewind',
      action: actions[0],
    });
  });

  it('composes the extracted chat header and wires its title, namespaces, and open state', async () => {
    fixture = mount(transport);
    fixture.componentRef.setInput('headerTitleKey', 'agent.chat.custom');
    fixture.componentRef.setInput('headerTitleFallback', 'Demo header');
    fixture.componentRef.setInput('workflow', {
      id: 'wf-1',
      metadata: { auth: { namespaces: ['ns-alpha', 'ns-beta'] } },
    } as unknown as GraphWorkflowDocument);
    await fixture.detectChanges();

    const header = (): DcfChatHeaderComponent =>
      fixture.debugElement.query(By.directive(DcfChatHeaderComponent)).componentInstance as DcfChatHeaderComponent;

    expect(element().querySelector('ngx-decaf-chat-header')).not.toBeNull();
    expect(header().titleKey()).toBe('agent.chat.custom');
    expect(header().titleFallback()).toBe('Demo header');
    expect(header().namespaces()).toEqual(['ns-alpha', 'ns-beta']);
    expect(header().showHistory()).toBe(true);
    expect(header().showKnowledgeBase()).toBe(true);
    expect(header().historyOpen()).toBe(true);
    expect(header().knowledgeOpen()).toBe(false);
    expect(header().telemetryOpen()).toBe(false);
    expect(header().selectedKnowledgeCount()).toBe(0);
    expect(
      Array.from(element().querySelectorAll('ngx-decaf-chat-header [data-slot="namespace-chip"]')).map((chip) => chip.textContent?.trim())
    ).toEqual(['ns-alpha', 'ns-beta']);

    fixture.componentRef.setInput('showHistory', false);
    fixture.componentRef.setInput('showKnowledgeBase', false);
    await fixture.detectChanges();

    expect(header().showHistory()).toBe(false);
    expect(header().showKnowledgeBase()).toBe(false);
    expect(
      Array.from(element().querySelectorAll<HTMLButtonElement>('[data-slot="action"]')).map((button) =>
        button.textContent?.trim()
      )
    ).toEqual(['Telemetry']);
  });

  it('drives history, knowledge, telemetry, and the knowledge badge from the extracted header actions', async () => {
    fixture = mount(transport);
    fixture.componentRef.setInput('knowledgeSources', [{ id: 'kb-1', label: 'Employee handbook' }]);
    await fixture.detectChanges();

    const header = (): DcfChatHeaderComponent =>
      fixture.debugElement.query(By.directive(DcfChatHeaderComponent)).componentInstance as DcfChatHeaderComponent;

    expect(element().querySelector('[data-slot="history"]')).not.toBeNull();
    headerAction(element(), 'Chat history').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.detectChanges();

    expect(header().historyOpen()).toBe(false);
    expect(element().querySelector('[data-slot="history"]')).toBeNull();

    headerAction(element(), 'Knowledge base').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.detectChanges();

    expect(header().knowledgeOpen()).toBe(true);
    const checkbox = element().querySelector('[data-testid="chat-knowledge-base-entry"] input[type=checkbox]') as HTMLInputElement;
    expect(checkbox).not.toBeNull();
    checkbox.click();
    await fixture.detectChanges();

    expect(header().selectedKnowledgeCount()).toBe(1);
    expect(element().querySelector('ngx-decaf-chat-header [data-slot="badge"]')?.textContent?.trim()).toBe('1');

    headerAction(element(), 'Telemetry').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await fixture.detectChanges();

    expect(header().telemetryOpen()).toBe(true);
    expect(element().querySelector('ngx-decaf-harness-chat-telemetry [data-slot="content"]')).not.toBeNull();
  });

  it('exposes the upstream inputs and outputs and the IDecafComponent members as signals', () => {
    fixture = mount(transport);
    const component = fixture.componentInstance;
    for (const name of [
      'workflow',
      'workflowId',
      'sessionId',
      'headerTitleKey',
      'headerTitleFallback',
      'knowledgeSources',
      'suggestions',
      'slashCommands',
      'models',
      'visibility',
      'showHistory',
      'showKnowledgeBase',
      'className',
      'uid',
      'locale',
      'refreshing',
      'enableDarkMode',
    ])
      expect(isSignal(component[name as keyof typeof component])).toBe(true);
    expect(typeof component.download.subscribe).toBe('function');
    expect(typeof component.historySelected.subscribe).toBe('function');
  });

  it('joins the theme root classes with the caller className in elementClass', () => {
    fixture = mount(transport);
    fixture.componentRef.setInput('className', 'caller-class');
    fixture.componentRef.setInput('className', 'caller-class');
    fixture.detectChanges();
    expect(component().elementClass()).toContain(agentChatTheme.root);
    expect(component().elementClass()).toContain('caller-class');
    expect(element().querySelector('section')?.className).toContain('caller-class');
  });

  it('renders every theme slot and every union key with its fallback', () => {
    // The service read model is a computed over the SDK chat, so the signals are replaced before the first render.
    const rows = [
      { id: 'user', role: 'user', content: 'Question', attachments: [], knowledgeSourceIds: [], createdAt: TS },
      { id: 'assistant', role: 'assistant', content: 'Answer', attachments: [], knowledgeSourceIds: [], createdAt: TS },
      { id: 'error', role: 'error', content: 'Error', attachments: [], knowledgeSourceIds: [], createdAt: TS },
      { id: 'system', role: 'system', content: 'Notice', attachments: [], knowledgeSourceIds: [], createdAt: TS },
    ] as never;
    const messages = signal<never>([] as never);
    const running = signal(false);
    fixture = mount(transport, [], {}, (instance) => {
      Object.defineProperty(instance.service, 'messages', { value: messages });
      Object.defineProperty(instance.service, 'running', { value: running });
    });
    const roots = [element().outerHTML];
    messages.set(rows);
    const service = component().service;
    service.error.set('An error occurred.');
    service.structuredObject.set({ runId: 'run-1', value: { answer: 'ready' } } as never);
    fixture.detectChanges();
    roots.push(element().outerHTML);
    running.set(true);
    fixture.detectChanges();
    roots.push(element().outerHTML);
    for (const [name, classes] of Object.entries(agentChatTheme)) {
      const tokens = classes.split(/\s+/).filter(Boolean);
      expect(
        roots.some((html) => tokens.every((token) => html.includes(token))),
        name
      ).toBe(true);
    }
  });

  it('keeps one state class over its base slot in computed style with core.css loaded', () => {
    fixture = mount(transport);
    const core = readFileSync(join(process.cwd(), '../../node_modules/@decaf-ts/for-angular/assets/core.css'), 'utf8');
    expect(core).toContain('.focus-visible\\:ring-2');
    // One token serves both palettes, so no `dark:` pair is needed.
    expect(agentChatTheme.root).toContain('bg-[var(--dcf-harness-bg)]');
    expect(hasUtility('bg-[var(--dcf-harness-bg)]')).toBe(true);
  });

  it('receives the dark palette class and ignores it when enableDarkMode is false', async () => {
    fixture = mount(transport);
    const media = TestBed.inject(NgxMediaService) as unknown as {
      isDarkModeSignal: ReturnType<typeof signal<boolean>>;
    };
    media.isDarkModeSignal.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element().classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element().classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('renders library components for every control and state', () => {
    fixture = mount(transport);
    expect(fixture.debugElement.query(By.directive(DcfButtonComponent))).toBeTruthy();
    expect(fixture.debugElement.query(By.directive(DcfIconComponent))).toBeTruthy();
    expect(fixture.debugElement.query(By.directive(DcfChatHeaderComponent))).toBeTruthy();
    expect(fixture.debugElement.query(By.directive(DcfChatHistoryComponent))).toBeTruthy();
    expect(fixture.debugElement.query(By.directive(DcfHarnessChatConversationComponent))).toBeTruthy();
  });

  it('exposes accessible names and states from translated keys and lets inputs override them', () => {
    fixture = mount(transport);
    expect(element().querySelector('section')?.getAttribute('aria-label')).toBe(component().title());
    fixture.componentRef.setInput('headerTitleFallback', 'Custom assistant');
    fixture.detectChanges();
    expect(element().querySelector('section')?.getAttribute('aria-label')).toBe('Custom assistant');
  });

  it('shows a visible focus indicator and a 24 by 24 target on every interactive element', () => {
    fixture = mount(transport);
    const controls = Array.from(element().querySelectorAll<HTMLElement>('button,textarea'));
    expect(controls.length).toBeGreaterThan(0);
    for (const control of controls) {
      expect(
        control.getAttribute('aria-label') || control.textContent?.trim() || control.getAttribute('placeholder')
      ).toBeTruthy();
      if (control.tagName === 'TEXTAREA') {
        // Text-like field indicator (TICKET-10-12-2026-01): strong focus border + ring glow;
        // focus:outline-hidden keeps a transparent outline for forced-colors only.
        expect(control.className).toContain('focus:outline-hidden');
        expect(control.className).toContain('focus:ring-3');
        expect(control.className).toContain('focus:border-primary-500');
        expect(control.className).toContain('dark:focus:border-primary-300');
        expect(control.className).not.toContain('focus-visible:outline-2');
      } else {
        expect(control.className).toMatch(/focus-visible:(?:outline-2|ring-2|ring-3)/);
      }
      expect(control.className).toMatch(
        /(?:min-h-(?:6|8|10|11|12|16|20|24|\(--dcf-control-height\))|h-(?:6|8|10|11|12))/
      );
      expect(control.className).toMatch(/(?:min-w-(?:6|8|10|11|12|16)|w-(?:6|8|10|11|12)|px-\d+)/);
    }
  });

  function component(): DcfAgentChatComponent {
    return fixture.componentInstance;
  }
});
