import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
/**
 * @module harness-chat/ui/services/AgentChatService.spec
 * @summary Contract tests for the @ai-sdk `Chat`-owned `AgentChatService`.
 * @description Drives the service through a controllable SDK transport stub
 * (`ChatTransport.sendMessages` returning a `ReadableStream<UIMessageChunk>`)
 * so the tests exercise the protocol seam directly: the user message is pushed
 * by the SDK, streaming text is projected from `text-*` chunks, running status
 * follows `Chat.status`, and the decaf side channel feeds telemetry,
 * structured objects, errors and backend availability.
 */
import { TestBed } from '@angular/core/testing';
import { GraphExecutionEventType } from '@decaf-ts/as-graph/shared';
import type { GraphRunEventEnvelope } from '@decaf-ts/as-graph/shared';
import type { UIMessageChunk } from 'ai';

import { AGENT_CHAT_SESSION_PREFIX, AGENT_CHAT_TRANSPORT } from '../tokens/agent-chat.tokens';
import { GraphBackendUnavailableError } from '@decaf-ts/for-angular/diagrams';
import type {
  AgentChatRunDescriptor,
  AgentChatSdkTransport,
  AgentChatSideChannelHandlers,
  AgentChatStagedAttachment,
  AgentChatUIMessage,
} from '../../shared/types';
import { AgentChatConversationGoneError, AgentChatService, agentChatMessagesFromUI } from './AgentChatService';
import { AgentChatEnvelopeChunkProducer } from './agentEnvelopeChunks';

const RUN_ID = 'run-1';
const OTHER_RUN_ID = 'run-2';
const WORKFLOW_ID = 'wf-1';
const EVENTS_URL = `/graph/runs/${RUN_ID}/events`;
const TS = '2026-01-01T00:00:00.000Z';

interface SendOptions {
  messages: AgentChatUIMessage[];
  body?: Record<string, unknown>;
  metadata?: { sideChannel?: AgentChatSideChannelHandlers };
  abortSignal?: AbortSignal;
}

/** One controlled response stream handed back by the stub transport. */
interface ControlledRun {
  stream: ReadableStream<UIMessageChunk>;
  options: SendOptions;
  push: (...chunks: UIMessageChunk[]) => void;
  close: () => void;
  abort: Mock;
  cancel: Mock;
}

/**
 * `ReadableStream` whose chunks are enqueued by the test. The stream mirrors
 * the real transport's abort wiring: aborting the request cancels the backend
 * run and closes the stream.
 */
function controlledRun(options: SendOptions, onAbort: () => void): ControlledRun {
  let controller!: ReadableStreamDefaultController<UIMessageChunk>;
  let closed = false;
  const abort = vi.fn(onAbort);
  const cancel = vi.fn();
  const stream = new ReadableStream<UIMessageChunk>({
    start(streamController) {
      controller = streamController;
      options.abortSignal?.addEventListener(
        'abort',
        () => {
          abort();
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              /* already closed */
            }
          }
        },
        { once: true }
      );
    },
    cancel(reason) {
      cancel(reason);
    },
  });
  return {
    stream,
    options,
    abort,
    cancel,
    push: (...chunks) => {
      if (closed) return;
      for (const chunk of chunks) controller.enqueue(chunk);
    },
    close: () => {
      if (closed) return;
      closed = true;
      try {
        controller.close();
      } catch {
        /* already closed */
      }
    },
  };
}

interface TransportStub {
  transport: AgentChatSdkTransport;
  runs: ControlledRun[];
  sendMessages: Mock;
  reconnectToStream: Mock;
  cancel: Mock;
  close: Mock;
}

function sdkTransportStub(): TransportStub {
  const runs: ControlledRun[] = [];
  const cancel = vi.fn().mockResolvedValue(undefined);
  const stub: TransportStub = {
    runs,
    cancel,
    close: vi.fn(),
    sendMessages: vi.fn(),
    reconnectToStream: vi.fn(),
    transport: undefined as never,
  };
  stub.sendMessages.mockImplementation((options: SendOptions) => {
    const run = controlledRun(options, () => void cancel(RUN_ID));
    runs.push(run);
    return Promise.resolve(run.stream);
  });
  stub.reconnectToStream.mockImplementation((options: SendOptions) => {
    if (!options.body?.['descriptor']) return Promise.resolve(null);
    const run = controlledRun(options, () => void cancel(RUN_ID));
    runs.push(run);
    return Promise.resolve(run.stream);
  });
  stub.transport = {
    resumeStreamIsReplay: true,
    sendMessages: stub.sendMessages,
    reconnectToStream: stub.reconnectToStream,
    close: stub.close,
  } as unknown as AgentChatSdkTransport;
  return stub;
}

const START: UIMessageChunk = { type: 'start', messageId: `${RUN_ID}:assistant` };

function textChunks(text: string, id = 'text-1'): UIMessageChunk[] {
  return [
    { type: 'text-start', id },
    { type: 'text-delta', id, delta: text },
    { type: 'text-end', id },
  ];
}

async function flush(ticks = 60): Promise<void> {
  for (let index = 0; index < ticks; index += 1) {
    await Promise.resolve();
  }
  // The installed `ai` SDK schedules part of the send path on a macrotask.
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

function mount(transport: TransportStub = sdkTransportStub()): AgentChatService {
  TestBed.configureTestingModule({
    providers: [AgentChatService, { provide: AGENT_CHAT_TRANSPORT, useValue: transport.transport }],
  });
  return TestBed.inject(AgentChatService);
}

const win = globalThis as unknown as { window?: Record<string, unknown> };

describe('AgentChatService', () => {
  beforeEach(() => {
    delete win.window?.['loggedUser'];
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  describe('send', () => {
    it('pushes the user message and forwards the request body through the SDK transport', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      const attachments = [{ id: 'a1', name: 'notes.txt', mime: 'text/plain', size: 4 }];

      await service.send('  hello  ', attachments, ['kb-1']);
      await flush();

      expect(stub.sendMessages).toHaveBeenCalledTimes(1);
      const options = stub.runs[0].options;
      const lastUser = options.messages[options.messages.length - 1];
      expect(lastUser).toMatchObject({
        role: 'user',
        parts: [{ type: 'text', text: 'hello' }],
      });
      expect(options.body).toMatchObject({
        sessionId: expect.stringMatching(new RegExp(`^${AGENT_CHAT_SESSION_PREFIX}-`)),
        userId: null,
        attachments,
        knowledgeSourceIds: ['kb-1'],
      });
      expect(options.metadata?.sideChannel).toEqual(
        expect.objectContaining({
          onTelemetry: expect.any(Function),
          onStructuredObject: expect.any(Function),
          onError: expect.any(Function),
          onBackendAvailable: expect.any(Function),
        })
      );

      const messages = service.messages();
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatchObject({
        role: 'user',
        content: 'hello',
        attachments,
        knowledgeSourceIds: ['kb-1'],
      });
    });

    it('forwards the model selection on the request body', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      const modelSelection = {
        provider: 'OpenAI',
        model: 'gpt-5',
        reasoningEffort: 'high',
      } as const;

      await service.send('hello', [], [], modelSelection);
      await flush();

      expect(stub.runs[0].options.body).toMatchObject({ modelSelection });
    });

    it('sends to the conversation, model choice and attachments chosen when the person sent, though the conversation changes while a file uploads', async () => {
      const stub = sdkTransportStub();
      let finishUpload!: () => void;
      const uploadAttachments = vi.fn(
        (attachments: AgentChatStagedAttachment[]) =>
          new Promise<AgentChatStagedAttachment[]>((resolve) => {
            finishUpload = () =>
              resolve(attachments.map((attachment, index) => ({ ...attachment, attachmentId: `srv-${index}` })));
          })
      );
      (stub.transport as unknown as { uploadAttachments: typeof uploadAttachments }).uploadAttachments =
        uploadAttachments;
      const service = mount(stub);
      service.configure({ sessionId: 'X' });
      const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
      const attachments: AgentChatStagedAttachment[] = [
        { id: 'attachment:1', name: 'notes.txt', mime: 'text/plain', size: 5, file },
      ];
      const knowledge = ['kb-1'];
      const modelSelection = { provider: 'OpenAI', model: 'gpt-5', reasoningEffort: 'high' };
      const sending = service.send('only for X', attachments, knowledge, modelSelection);
      await vi.waitFor(() => expect(uploadAttachments).toHaveBeenCalled());

      // The person opens another conversation and changes the model choice while the file is on its way.
      service.reset();
      service.configure({ sessionId: 'Y' });
      modelSelection.model = 'other-model';
      modelSelection.reasoningEffort = 'low';
      knowledge.push('kb-2');
      attachments.push({ id: 'attachment:2', name: 'later.txt', mime: 'text/plain', size: 3, file });

      finishUpload();
      await sending;
      await flush();

      expect(stub.sendMessages).toHaveBeenCalledTimes(1);
      expect(stub.runs[0].options.body).toMatchObject({
        sessionId: 'X',
        knowledgeSourceIds: ['kb-1'],
        modelSelection: { provider: 'OpenAI', model: 'gpt-5', reasoningEffort: 'high' },
      });
      expect(stub.runs[0].options.body?.['attachments']).toHaveLength(1);
      expect(stub.runs[0].options.body?.['attachments']).toMatchObject([
        { id: 'attachment:1', name: 'notes.txt', mime: 'text/plain', size: 5, attachmentId: 'srv-0' },
      ]);
      expect(service.sessionId).toBe('Y');
      expect(service.messages()).toEqual([]);
    });

    it('sends nothing when the conversation was deleted while the file was on its way', async () => {
      const stub = sdkTransportStub();
      let finishUpload!: () => void;
      const uploadAttachments = vi.fn(
        (attachments: AgentChatStagedAttachment[]) =>
          new Promise<AgentChatStagedAttachment[]>((resolve) => {
            finishUpload = () => resolve(attachments.map((attachment) => ({ ...attachment, attachmentId: 'srv-0' })));
          })
      );
      (stub.transport as unknown as { uploadAttachments: typeof uploadAttachments }).uploadAttachments =
        uploadAttachments;
      const service = mount(stub);
      service.configure({ sessionId: 'X' });
      const attachments: AgentChatStagedAttachment[] = [
        {
          id: 'attachment:1',
          name: 'notes.txt',
          mime: 'text/plain',
          size: 5,
          file: new File(['notes'], 'notes.txt', { type: 'text/plain' }),
        },
      ];
      const sending = service.send('only for X', attachments);
      await vi.waitFor(() => expect(uploadAttachments).toHaveBeenCalled());
      service.forgetSession('X');
      finishUpload();

      await expect(sending).rejects.toBeInstanceOf(AgentChatConversationGoneError);
      await flush();
      expect(stub.sendMessages).not.toHaveBeenCalled();
      expect(service.messages()).toEqual([]);
    });

    it('reports the send stored once when the server stores its message', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      service.configure({ sessionId: 'X' });
      const outcome = { onStored: vi.fn(), onRefused: vi.fn() };
      await service.send('stored text', [], [], undefined, outcome);
      await flush();
      const side = stub.runs[0].options.metadata?.sideChannel;
      side?.onUserMessageStored?.('user-1', 'durable-1');
      side?.onUserMessageStored?.('user-1', 'durable-2');

      expect(outcome.onStored).toHaveBeenCalledTimes(1);
      expect(outcome.onRefused).not.toHaveBeenCalled();
    });

    it('reports the send refused when an error comes before its message is stored', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      service.configure({ sessionId: 'X' });
      const outcome = { onStored: vi.fn(), onRefused: vi.fn() };
      await service.send('refused text', [], [], undefined, outcome);
      await flush();
      const side = stub.runs[0].options.metadata?.sideChannel;
      side?.onError?.(new Error('offline'));
      side?.onUserMessageStored?.('user-1', 'durable-1');

      expect(outcome.onRefused).toHaveBeenCalledTimes(1);
      expect(outcome.onStored).not.toHaveBeenCalled();
    });

    it('uploads staged attachments before submitting and keeps the server ids', async () => {
      const stub = sdkTransportStub();
      const uploadAttachments = vi.fn(async (attachments: AgentChatStagedAttachment[]) =>
        attachments.map((attachment, index) => ({ ...attachment, attachmentId: `srv-${index}` }))
      );
      (stub.transport as unknown as { uploadAttachments: typeof uploadAttachments }).uploadAttachments =
        uploadAttachments;
      const service = mount(stub);
      const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
      const attachments: AgentChatStagedAttachment[] = [
        { id: 'attachment:1', name: 'notes.txt', mime: 'text/plain', size: 5, file },
      ];

      await service.send('hello', attachments);
      await flush();

      expect(uploadAttachments).toHaveBeenCalledWith(attachments);
      expect(stub.runs[0].options.body).toMatchObject({
        attachments: [{ id: 'attachment:1', attachmentId: 'srv-0' }],
      });
      expect(service.messages()[0].attachments[0].attachmentId).toBe('srv-0');
      expect(attachments[0].attachmentId).toBe('srv-0');
    });

    it('rejects a send when an attachment upload fails, without submitting the message', async () => {
      const stub = sdkTransportStub();
      const uploadAttachments = vi.fn(async () => {
        throw new Error('upload failed');
      });
      (stub.transport as unknown as { uploadAttachments: typeof uploadAttachments }).uploadAttachments =
        uploadAttachments;
      const service = mount(stub);
      const attachments: AgentChatStagedAttachment[] = [
        { id: 'attachment:1', name: 'notes.txt', mime: 'text/plain', size: 5, file: new File(['notes'], 'notes.txt') },
      ];

      await expect(service.send('hello', attachments)).rejects.toThrow('upload failed');
      await flush();

      expect(stub.sendMessages).not.toHaveBeenCalled();
      expect(service.error()).toBe('upload failed');
      expect(service.messages()).toEqual([]);
    });

    it('ignores an empty or whitespace-only message', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);

      await service.send('   ');
      await flush();

      expect(stub.sendMessages).not.toHaveBeenCalled();
      expect(service.messages()).toEqual([]);
      expect(service.running()).toBe(false);
    });

    it('ignores a duplicate send while a roundtrip is running', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);

      await service.send('first');
      await flush();
      expect(service.running()).toBe(true);

      await service.send('second');
      await flush();

      expect(stub.sendMessages).toHaveBeenCalledTimes(1);
      expect(service.messages().map((m) => m.content)).toEqual(['first']);
    });

    it('keeps the configured workflow, workflowId, sessionId and userId in the request', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      service.configure({
        workflow: { id: WORKFLOW_ID },
        workflowId: WORKFLOW_ID,
        sessionId: 'fixed-session',
        userId: 'user-9',
      });

      await service.send('hello');
      await flush();

      expect(stub.runs[0].options.body).toMatchObject({
        workflow: { id: WORKFLOW_ID },
        workflowId: WORKFLOW_ID,
        sessionId: 'fixed-session',
        userId: 'user-9',
      });
    });

    it('generates and reuses a session id when none is configured', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);

      await service.send('first');
      await flush();
      stub.runs[0].push(START, ...textChunks('one'), {
        type: 'finish',
        finishReason: 'stop',
      });
      stub.runs[0].close();
      await flush();

      await service.send('second');
      await flush();

      const firstSession = stub.runs[0].options.body?.['sessionId'];
      const secondSession = stub.runs[1].options.body?.['sessionId'];
      expect(firstSession).toMatch(new RegExp(`^${AGENT_CHAT_SESSION_PREFIX}-`));
      expect(secondSession).toBe(firstSession);
      expect(service.sessionId).toBe(firstSession);
    });

    it('resolves the userId from the logged user on window when unconfigured', async () => {
      win.window!['loggedUser'] = 'user-9';
      const stub = sdkTransportStub();
      const service = mount(stub);

      await service.send('hello');
      await flush();

      expect(stub.runs[0].options.body?.['userId']).toBe('user-9');
    });
  });

  describe('streaming', () => {
    it('projects streamed text chunks into the transcript and follows the SDK running status', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();

      expect(service.running()).toBe(true);

      const run = stub.runs[0];
      run.push(
        START,
        { type: 'text-start', id: 'text-1' },
        {
          type: 'text-delta',
          id: 'text-1',
          delta: 'Hel',
        }
      );
      await flush();

      expect(service.messages().map((message) => [message.role, message.content])).toEqual([
        ['user', 'hello'],
        ['assistant', 'Hel'],
      ]);
      expect(service.messages()[1].streaming).toBe(true);
      expect(service.running()).toBe(true);

      run.push(
        { type: 'text-delta', id: 'text-1', delta: 'lo' },
        { type: 'text-end', id: 'text-1' },
        { type: 'finish', finishReason: 'stop' }
      );
      run.close();
      await flush();

      expect(service.messages()[1]).toMatchObject({
        role: 'assistant',
        content: 'Hello',
      });
      expect(service.messages()[1].streaming).toBeFalsy();
      expect(service.running()).toBe(false);
    });

    it('the author of an answer, live and read again, is the same', async () => {
      const author = { id: 'agent-1', name: 'Browser QA', taskId: 'task-1' };
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.replay({ runId: RUN_ID, eventsUrl: EVENTS_URL });
      await flush();
      const producer = new AgentChatEnvelopeChunkProducer({ runId: RUN_ID, replay: true });
      const chunks = producer.push({
        runId: RUN_ID,
        workflowId: 'wf-1',
        sequence: 1,
        type: GraphExecutionEventType.NODE_OUTPUT,
        timestamp: TS,
        payload: { response: 'Looks good', streaming: false, durableMessageId: 'room-1:9', author },
      } as GraphRunEventEnvelope);
      stub.runs[0].push(...producer.start(), ...chunks);
      await flush();
      const live = service.messages().find((message) => message.role === 'assistant');
      expect(live?.author).toEqual(author);
      expect(live?.durableId).toBe('room-1:9');

      const readAgain = agentChatMessagesFromUI([
        {
          id: 'room-1:9',
          role: 'assistant',
          parts: [{ type: 'text', text: 'Looks good', state: 'done' }],
          metadata: { createdAt: TS, durableId: 'room-1:9', author },
        } as never,
      ]);
      expect(readAgain[0].author).toEqual(author);
      const plain = agentChatMessagesFromUI([
        { id: 'plain', role: 'assistant', parts: [{ type: 'text', text: 'Hi', state: 'done' }], metadata: {} } as never,
      ]);
      expect(plain[0].author).toBeUndefined();
    });

    it('projects reasoning, tool and code chunks into nested message parts', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();

      const run = stub.runs[0];
      run.push(
        START,
        { type: 'reasoning-start', id: 'r1' },
        { type: 'reasoning-delta', id: 'r1', delta: 'thinking' },
        { type: 'reasoning-end', id: 'r1' },
        { type: 'tool-input-start', toolCallId: 't1', toolName: 'search' },
        {
          type: 'tool-input-available',
          toolCallId: 't1',
          toolName: 'search',
          input: { q: 'revenue' },
        },
        {
          type: 'tool-output-available',
          toolCallId: 't1',
          output: { rows: 3 },
        },
        {
          type: 'custom',
          kind: 'decaf.code',
          providerMetadata: {
            decaf: { code: 'SELECT 1', language: 'sql', title: 'Query' },
          },
        }
      );
      await flush();

      const parts = service.messages()[1].parts ?? [];
      expect(parts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: 'reasoning',
            content: 'thinking',
          }),
          expect.objectContaining({
            kind: 'tool',
            name: 'search',
            status: 'succeeded',
            input: { q: 'revenue' },
            output: { rows: 3 },
          }),
          expect.objectContaining({
            kind: 'code',
            code: 'SELECT 1',
            language: 'sql',
          }),
        ])
      );

      run.push({ type: 'finish', finishReason: 'stop' });
      run.close();
      await flush();
    });

    it('merges side-channel telemetry rows and tracks the active run', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();

      const sideChannel = stub.runs[0].options.metadata!.sideChannel!;
      sideChannel.onTelemetry!({
        runId: RUN_ID,
        status: 'running',
        startedAt: TS,
      });
      await flush();

      expect(service.roundtrips()).toEqual([{ runId: RUN_ID, status: 'running', startedAt: TS }]);
      expect(service.activeRunId()).toBe(RUN_ID);

      sideChannel.onTelemetry!({
        runId: RUN_ID,
        status: 'succeeded',
        startedAt: TS,
        finishedAt: TS,
      });
      sideChannel.onTelemetry!({
        runId: OTHER_RUN_ID,
        status: 'running',
      });
      await flush();

      expect(service.roundtrips()).toHaveLength(2);
      expect(service.roundtrips()[0]).toMatchObject({
        runId: RUN_ID,
        status: 'succeeded',
        finishedAt: TS,
      });
      expect(service.activeRunId()).toBe(OTHER_RUN_ID);

      stub.runs[0].close();
      await flush();
    });

    it('stores the structured object pushed by the side channel', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();

      stub.runs[0].options.metadata!.sideChannel!.onStructuredObject!({
        runId: RUN_ID,
        value: { invoiceNumber: 'INV-1' },
      });
      await flush();

      expect(service.structuredObject()).toEqual({
        runId: RUN_ID,
        value: { invoiceNumber: 'INV-1' },
      });

      stub.runs[0].close();
      await flush();
    });

    it('surfaces a side-channel stream error without marking the backend unavailable', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();

      stub.runs[0].options.metadata!.sideChannel!.onError!(new Error('stream blew up'));
      await flush();

      expect(service.error()).toBe('stream blew up');
      expect(service.backendAvailable()).toBeNull();
      expect(service.running()).toBe(true);

      stub.runs[0].close();
      await flush();
    });

    it('marks the backend unavailable through the side channel', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();

      const sideChannel = stub.runs[0].options.metadata!.sideChannel!;
      sideChannel.onBackendAvailable!(true);
      expect(service.backendAvailable()).toBe(true);

      sideChannel.onBackendAvailable!(false);
      expect(service.backendAvailable()).toBe(false);

      stub.runs[0].close();
      await flush();
    });

    it('surfaces a GraphBackendUnavailableError from the SDK transport on error', async () => {
      const stub = sdkTransportStub();
      let captured: SendOptions | undefined;
      const failure = new GraphBackendUnavailableError();
      stub.sendMessages.mockImplementationOnce((options: SendOptions) => {
        captured = options;
        return Promise.reject(failure);
      });
      const service = mount(stub);

      await service.send('hello');
      await flush();

      expect(service.error()).toBe(failure.message);
      expect(service.running()).toBe(false);
      captured!.metadata!.sideChannel!.onBackendAvailable!(false);
      expect(service.backendAvailable()).toBe(false);
    });
  });

  describe('error-role projection', () => {
    it('projects a data-error chunk into an error-role message carrying the error text', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();

      const run = stub.runs[0];
      run.push(
        START,
        ...textChunks('partial answer'),
        {
          type: 'data-error',
          data: { message: 'boom', name: 'WorkflowError' },
        },
        { type: 'finish', finishReason: 'error' }
      );
      run.close();
      await flush();

      const messages = service.messages();
      expect(messages.map((message) => [message.role, message.content])).toEqual([
        ['user', 'hello'],
        ['error', 'boom'],
      ]);
      expect(messages[1]).toMatchObject({ role: 'error', content: 'boom' });
      expect(messages.some((message) => message.role === 'assistant')).toBe(false);
    });

    it('projects the cancellation status text as an error-role message', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();

      const run = stub.runs[0];
      run.push(
        START,
        {
          type: 'data-error',
          data: { message: 'agent.chat.status.cancelled' },
        },
        { type: 'finish', finishReason: 'other' }
      );
      run.close();
      await flush();

      expect(service.messages().map((message) => [message.role, message.content])).toEqual([
        ['user', 'hello'],
        ['error', 'agent.chat.status.cancelled'],
      ]);
    });

    it('keeps the assistant role for a normal run without a data-error part', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();

      const run = stub.runs[0];
      run.push(START, ...textChunks('Hello'), {
        type: 'finish',
        finishReason: 'stop',
      });
      run.close();
      await flush();

      const messages = service.messages();
      expect(messages.map((message) => [message.role, message.content])).toEqual([
        ['user', 'hello'],
        ['assistant', 'Hello'],
      ]);
      expect(messages.some((message) => message.role === 'error')).toBe(false);
    });
  });

  describe('replay', () => {
    it('replays a descriptor through Chat.resumeStream and the reconnect transport path', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      const descriptor: AgentChatRunDescriptor = {
        runId: RUN_ID,
        eventsUrl: EVENTS_URL,
      };

      await service.replay(descriptor);
      await flush();

      expect(stub.reconnectToStream).toHaveBeenCalledTimes(1);
      expect(stub.reconnectToStream.mock.calls[0][0].body).toMatchObject({
        descriptor,
        sessionId: service.sessionId,
      });
      expect(service.running()).toBe(true);

      const run = stub.runs[0];
      run.options.metadata!.sideChannel!.onTelemetry!({
        runId: RUN_ID,
        status: 'running',
        replayed: true,
      });
      run.push(START, ...textChunks('replayed answer'), {
        type: 'finish',
        finishReason: 'stop',
      });
      run.close();
      await flush();

      expect(service.roundtrips()[0]).toMatchObject({
        runId: RUN_ID,
        replayed: true,
      });
      expect(service.messages().map((m) => m.content)).toEqual(['replayed answer']);
      expect(service.running()).toBe(false);
    });

    it('ignores a replay while another roundtrip is running', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);

      await service.send('first');
      await flush();
      await service.replay({ runId: RUN_ID, eventsUrl: EVENTS_URL });
      await flush();

      expect(stub.reconnectToStream).not.toHaveBeenCalled();

      stub.runs[0].close();
      await flush();
    });
  });

  describe('cancel', () => {
    it('stops the SDK chat and aborts the active stream', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();

      await service.cancel();
      await flush();

      expect(stub.runs[0].abort).toHaveBeenCalledTimes(1);
      expect(stub.cancel).toHaveBeenCalledWith(RUN_ID);
      expect(service.running()).toBe(false);
      expect(service.error()).toBeNull();
    });

    const cancelled = (service: AgentChatService) =>
      service.messages().filter((message) => message.cancelled).map((message) => message.content);

    it('marks the message whose turn it stops', async () => {
      const sent = mount(sdkTransportStub());
      await sent.send('hello');
      await flush();
      await sent.cancel();
      await flush();
      expect(cancelled(sent)).toEqual(['hello']);
    });

    it('marks the opener of a followed turn, not the scheduled message after it', async () => {
      const stub = sdkTransportStub();
      const followed = mount(stub);
      const user = (id: string) => ({ id, role: 'user' as const, parts: [{ type: 'text' as const, text: id }] });
      followed.transcript().messages = [user('u1'), user('schedule-1')];
      await followed.replay({ runId: RUN_ID, eventsUrl: EVENTS_URL });
      await flush();
      stub.runs[0].push(START, { type: 'message-metadata', messageMetadata: { inputId: 'u1' } });
      await flush();
      await followed.cancel();
      await flush();
      expect(cancelled(followed)).toEqual(['u1']);
    });

    it('does not schedule a cancel without an active stream', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);

      await service.cancel();
      await flush();

      expect(stub.cancel).not.toHaveBeenCalled();
    });
  });

  describe('message mutations', () => {
    async function completedConversation(stub: TransportStub): Promise<AgentChatService> {
      const service = mount(stub);
      await service.send('hello', [{ id: 'a1', name: 'notes.txt', mime: 'text/plain', size: 3 }], ['kb-1']);
      await flush();
      stub.runs[0].push(START, ...textChunks('answer'), {
        type: 'finish',
        finishReason: 'stop',
      });
      stub.runs[0].close();
      await flush();
      return service;
    }

    it('edits an already-sent user message and re-sends it with the original metadata', async () => {
      const stub = sdkTransportStub();
      const service = await completedConversation(stub);
      const user = service.messages().find((message) => message.role === 'user')!;

      await service.editMessage(user.id, 'edited hello');
      await flush();

      expect(stub.sendMessages).toHaveBeenCalledTimes(2);
      const edited = stub.runs[1].options.messages.at(-1)!;
      expect(edited.parts).toEqual([{ type: 'text', text: 'edited hello' }]);
      expect(edited.metadata).toMatchObject({
        attachments: [{ id: 'a1', name: 'notes.txt', mime: 'text/plain', size: 3 }],
        knowledgeSourceIds: ['kb-1'],
      });
      expect(service.messages().map((m) => m.content)).toEqual(['edited hello']);

      stub.runs[1].close();
      await flush();
    });

    it('ignores edit requests for unknown, non-user, or blank messages', async () => {
      const stub = sdkTransportStub();
      const service = await completedConversation(stub);
      const assistant = service.messages().find((message) => message.role === 'assistant')!;

      await service.editMessage('missing', 'nope');
      await service.editMessage(assistant.id, 'nope');
      const user = service.messages().find((message) => message.role === 'user')!;
      await service.editMessage(user.id, '   ');
      await flush();

      expect(stub.sendMessages).toHaveBeenCalledTimes(1);
      expect(service.messages()).toHaveLength(2);
    });

    it('removes one message from the local transcript', async () => {
      const stub = sdkTransportStub();
      const service = await completedConversation(stub);
      const assistant = service.messages().find((message) => message.role === 'assistant')!;

      service.removeMessage(assistant.id);
      expect(service.messages().map((m) => m.role)).toEqual(['user']);

      service.removeMessage('missing');
      expect(service.messages().map((m) => m.role)).toEqual(['user']);
    });

    it('records and clears a vote on a message', async () => {
      const stub = sdkTransportStub();
      const service = await completedConversation(stub);
      const assistant = service.messages().find((message) => message.role === 'assistant')!;

      service.setVote(assistant.id, 'up');
      const voted = service.messages().find((message) => message.id === assistant.id)!;
      expect(voted.vote).toBe('up');
      expect(voted.editedAt).toEqual(expect.any(String));

      service.setVote(assistant.id, null);
      expect(service.messages().find((message) => message.id === assistant.id)!.vote).toBeNull();
    });
  });

  describe('reset', () => {
    it('clears messages, telemetry, structured object, running state, and errors', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();

      const sideChannel = stub.runs[0].options.metadata!.sideChannel!;
      sideChannel.onTelemetry!({ runId: RUN_ID, status: 'running' });
      sideChannel.onStructuredObject!({
        runId: RUN_ID,
        value: { ok: true },
      });
      sideChannel.onError!(new Error('stream blew up'));
      stub.runs[0].close();
      await flush();

      service.reset();

      expect(service.messages()).toEqual([]);
      expect(service.roundtrips()).toEqual([]);
      expect(service.structuredObject()).toBeNull();
      expect(service.running()).toBe(false);
      expect(service.activeRunId()).toBeNull();
      expect(service.error()).toBeNull();
    });
  });

  describe('a run left behind', () => {
    it('writes nothing in the conversation that took its place', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();
      const { sideChannel } = stub.runs[0].options.metadata!;
      service.reset();

      sideChannel!.onError!(new Error('stream blew up'));
      sideChannel!.onTelemetry!({ runId: RUN_ID, status: 'running' });
      sideChannel!.onStructuredObject!({ runId: RUN_ID, value: { ok: true } });
      stub.runs[0].push(START, ...textChunks('late answer'));
      stub.runs[0].close();
      await flush();

      expect(service.error()).toBeNull();
      expect(service.roundtrips()).toEqual([]);
      expect(service.activeRunId()).toBeNull();
      expect(service.structuredObject()).toBeNull();
      expect(service.messages()).toEqual([]);
    });
  });

  describe('a replayed text that came whole', () => {
    it('is never shown as text being written, not even between its first chunks', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.replay({ runId: RUN_ID, eventsUrl: EVENTS_URL });
      await flush();
      const producer = new AgentChatEnvelopeChunkProducer({ runId: RUN_ID, replay: true });
      const output = (sequence: number, response: string, streaming: boolean) =>
        producer.push({
          runId: RUN_ID,
          workflowId: 'wf-1',
          sequence,
          type: GraphExecutionEventType.NODE_OUTPUT,
          timestamp: '2026-01-01T00:00:00.000Z',
          payload: { response, streaming },
        } as GraphRunEventEnvelope);
      const whole = output(1, 'written before', false);
      expect(whole.map(({ type }) => type)).toEqual(['text-start', 'text-delta', 'text-end']);
      stub.runs[0].push(...producer.start(), ...whole.slice(0, 2));
      await flush();
      expect(service.messages()[0]).toMatchObject({ content: 'written before' });
      expect(service.messages()[0].streaming).toBeUndefined();
      expect(service.messages()[0].parts).toEqual([{ id: 'text:1', kind: 'text', text: 'written before' }]);

      stub.runs[0].push(whole[2], ...output(2, 'being written', true));
      await flush();
      expect(service.messages()[0].streaming).toBe(true);
      stub.runs[0].close();
      await flush();
    });
  });

  describe('durable ids', () => {
    it('exposes the durable ids of two live turns in a row without changing the message ids', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      for (const [index, text] of ['one', 'two'].entries()) {
        await service.send(text);
        await flush();
        const run = stub.runs[index];
        const users = run.options.messages.filter((message) => message.role === 'user');
        run.push(
          { type: 'start', messageId: `run-${index}:assistant` },
          { type: 'text-start', id: 't' },
          { type: 'text-delta', id: 't', delta: `answer ${text}` }
        );
        await flush();
        run.options.metadata!.sideChannel!.onUserMessageStored!(users[users.length - 1].id, `user-${text}`);
        run.push(
          { type: 'message-metadata', messageMetadata: { durableId: `event-${text}` } },
          { type: 'text-end', id: 't' },
          { type: 'finish', finishReason: 'stop' }
        );
        run.close();
        await flush();
      }

      const sent = stub.runs[1].options.messages.filter((message) => message.role === 'user').map(({ id }) => id);
      expect(service.messages().map(({ id, content, durableId }) => [id, content, durableId])).toEqual([
        [sent[0], 'one', 'user-one'],
        ['run-0:assistant', 'answer one', 'event-one'],
        [sent[1], 'two', 'user-two'],
        ['run-1:assistant', 'answer two', 'event-two'],
      ]);
    });
  });

  describe('error clearing', () => {
    it('clears the previous error when a new send starts', async () => {
      const stub = sdkTransportStub();
      const service = mount(stub);
      await service.send('hello');
      await flush();
      stub.runs[0].options.metadata!.sideChannel!.onError!(new Error('stream blew up'));
      await flush();
      expect(service.error()).toBe('stream blew up');

      stub.runs[0].push({ type: 'finish', finishReason: 'stop' });
      stub.runs[0].close();
      await flush();

      await service.send('again');
      await flush();

      expect(service.error()).toBeNull();

      stub.runs[1].close();
      await flush();
    });
  });
});

describe('agentChatMessagesFromUI interrupted state', () => {
  it('projects the interrupted metadata onto the assistant view', () => {
    const views = agentChatMessagesFromUI([
      {
        id: 'a1',
        role: 'assistant',
        parts: [{ type: 'text', text: 'half an answer' }],
        metadata: { interrupted: true, createdAt: '2026-01-01T00:00:00.000Z' },
      } as AgentChatUIMessage,
    ]);
    expect(views[0]).toMatchObject({ role: 'assistant', content: 'half an answer', interrupted: true });
    expect(views[0]!.interrupted).toBe(true);
  });
});
