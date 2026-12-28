/**
 * @module frontend/app/transport/harness-agent-command.transport.spec
 * @summary HTTP command transport: catalogue fallback before a session exists,
 * session creation and attachment upload before a write, feedback, archive
 * download with the bearer token, and catalogue stream subscription.
 */
import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HarnessError } from '@decaf-ts/harness/shared';
import { DcfHarnessConversationService, WorkspaceService } from '@decaf-ts/harness-workspaces/ui/shell';
import type { CommandDescriptor } from '@decaf-ts/harness/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HarnessApiClient } from '../services/harness-api.client';
import { HarnessAgentCommandTransport } from './harness-agent-command.transport';
import { DcfHarnessNoticesService } from '@decaf-ts/harness-core/ui/shell';

const COMPACT: CommandDescriptor = {
  id: 'harness.command.compact',
  name: 'compact',
  definitionId: 'harness.command.compact',
  description: 'Compact older conversation history',
  enabled: true,
  available: true,
};

describe('HarnessAgentCommandTransport creating a session', () => {
  it.each([
    ['a command', (transport: HarnessAgentCommandTransport) => transport.execute('fresh', { line: '/plan' })],
    ['a feedback', (transport: HarnessAgentCommandTransport) => transport.recordFeedback('fresh', { category: 'task-result', description: 'x' })],
    ['an archive', (transport: HarnessAgentCommandTransport) => transport.downloadExport('fresh')],
    ['a custom command', (transport: HarnessAgentCommandTransport) => transport.expand('fresh', '/mine')],
  ])('%s asks for it in the workspace of the conversation, not in the one on screen', async (_name, run) => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: DcfHarnessConversationService,
          useValue: { activeWorkspaceId: () => 'on-screen', workspaceOf: (id: string) => (id === 'fresh' ? 'repo' : undefined) },
        },
        { provide: DcfHarnessNoticesService, useValue: {} },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    void run(TestBed.inject(HarnessAgentCommandTransport)).catch(() => undefined);
    http.expectOne((request) => request.method === 'GET' && request.url.endsWith('/sessions/fresh')).flush({}, { status: 404, statusText: 'Not Found' });
    const create = await vi.waitFor(() => http.expectOne((request) => request.method === 'POST' && request.url.endsWith('/sessions')));
    expect(create.request.body).toMatchObject({ sessionId: 'fresh', workspaceId: 'repo' });
  });
});

describe('HarnessAgentCommandTransport', () => {
  const api = {
    listSessionCommands: vi.fn(),
    listCommands: vi.fn(),
    ensureSession: vi.fn(),
    uploadAttachment: vi.fn(),
    dispatchSessionCommand: vi.fn(),
    recordSessionFeedback: vi.fn(),
    exportSession: vi.fn(),
  };
  const noticeListeners = new Set<(notice: { type: string; sessionId?: string }) => void>();
  const notices = {
    onNotice: vi.fn((listener: (notice: { type: string; sessionId?: string }) => void) => {
      noticeListeners.add(listener);
      return () => void noticeListeners.delete(listener);
    }),
  };
  const emitNotice = (notice: { type: string; sessionId?: string }): void => {
    for (const listener of [...noticeListeners]) listener(notice);
  };
  let transport: HarnessAgentCommandTransport;

  beforeEach(() => {
    vi.clearAllMocks();
    api.ensureSession.mockResolvedValue({ sessionId: 'session-1' });
    api.dispatchSessionCommand.mockResolvedValue({ commandId: 'c1', result: { kind: 'success' } });
    api.recordSessionFeedback.mockResolvedValue({ seq: 7 });
    api.listSessionCommands.mockResolvedValue([COMPACT]);
    api.listCommands.mockResolvedValue([
      {
        id: 'harness.command.compact',
        name: 'compact',
        definitionId: 'harness.command.compact',
        description: 'Compact older conversation history',
        enabled: true,
        available: true,
      },
      { id: 'dummy.echo', pluginId: 'dummy', label: '/dummy.echo', title: 'Echo', enabled: true, available: true },
    ]);
    TestBed.configureTestingModule({
      providers: [
        { provide: HarnessApiClient, useValue: api },
        // the catalogue of a conversation without a session is the active workspace's
        { provide: DcfHarnessConversationService, useValue: { activeWorkspaceId: () => 'w1', workspaceOf: () => undefined } },
        { provide: WorkspaceService, useValue: { isUnstartedConversation: (id: string) => id === 'fresh-session' } },
        { provide: DcfHarnessNoticesService, useValue: notices },
      ],
    });
    transport = TestBed.inject(HarnessAgentCommandTransport);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('C41 a new conversation lists the global catalogue without asking the session route, and creates the session on dispatch', async () => {
    const rows = await transport.list('fresh-session');

    expect(api.listSessionCommands).not.toHaveBeenCalled();
    expect(api.listCommands).toHaveBeenCalledTimes(1);
    expect(api.ensureSession).not.toHaveBeenCalled();
    expect(rows.map((row) => row.name)).toEqual(['compact', 'dummy-echo']);

    await transport.execute('fresh-session', { line: '/goal ship it' });
    expect(api.ensureSession).toHaveBeenCalledWith('fresh-session', undefined, 'w1');
    expect(api.dispatchSessionCommand).toHaveBeenCalledWith('fresh-session', { line: '/goal ship it' });
  });

  it('C42 falls back to the global catalogue when the session route answers 404', async () => {
    api.listSessionCommands.mockRejectedValueOnce(new HarnessError('Unknown session', 'HarnessHttpError', 404));
    const rows = await transport.list('session-1');

    expect(api.listSessionCommands).toHaveBeenCalledWith('session-1');
    expect(api.listCommands).toHaveBeenCalledTimes(1);
    expect(rows.map((row) => row.name)).toEqual(['compact', 'dummy-echo']);
  });

  it('lists the global catalogue directly when no session id is known', async () => {
    await transport.list();
    expect(api.listSessionCommands).not.toHaveBeenCalled();
    expect(api.listCommands).toHaveBeenCalledExactlyOnceWith('w1');
  });

  it('rethrows a non-404 session catalogue failure', async () => {
    api.listSessionCommands.mockRejectedValueOnce(new HarnessError('boom', 'HarnessHttpError', 500));
    await expect(transport.list('session-1')).rejects.toThrow('boom');
    expect(api.listCommands).not.toHaveBeenCalled();
  });

  it('uploads staged attachments before posting the command line', async () => {
    api.uploadAttachment.mockResolvedValue({ id: 'att-1' });
    const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    await transport.execute('session-1', {
      line: '/goal review',
      attachments: [{ id: 'attachment:1', name: 'notes.txt', mime: 'text/plain', size: 5, file }],
    });

    expect(api.ensureSession).toHaveBeenCalledWith('session-1', undefined, 'w1');
    expect(api.uploadAttachment).toHaveBeenCalledWith(file);
    expect(api.dispatchSessionCommand).toHaveBeenCalledWith('session-1', {
      line: '/goal review',
      attachments: [{ id: 'att-1' }],
    });
  });

  it('creates the session before recording dialog feedback', async () => {
    await expect(
      transport.recordFeedback('session-1', { category: 'task-result', description: 'good' })
    ).resolves.toEqual({ seq: 7 });
    expect(api.ensureSession).toHaveBeenCalledWith('session-1', undefined, 'w1');
    expect(api.recordSessionFeedback).toHaveBeenCalledWith('session-1', {
      category: 'task-result',
      description: 'good',
    });
  });

  it('downloads the archive through the one export function of the workspace API', async () => {
    api.ensureSession.mockResolvedValue({ sessionId: 'session-1' });
    api.exportSession.mockResolvedValue(undefined);

    await transport.downloadExport('session-1');

    expect(api.ensureSession).toHaveBeenCalledWith('session-1', undefined, 'w1');
    expect(api.exportSession).toHaveBeenCalledExactlyOnceWith('session-1');
  });

  it('forwards plugin notices and stops on unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = transport.onCatalogChange(listener);

    emitNotice({ type: 'plugins' });
    emitNotice({ type: 'session-title', sessionId: 's' });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    emitNotice({ type: 'plugins' });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('HarnessApiClient session export', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (globalThis as Record<string, unknown>)['HARNESS_API_TOKEN'];
  });

  it('fetches the archive with the bearer token and reads the server file name', async () => {
    (globalThis as Record<string, unknown>)['HARNESS_API_TOKEN'] = 'secret-token';
    TestBed.configureTestingModule({
      providers: [{ provide: HttpClient, useValue: {} }],
    });
    const client = TestBed.runInInjectionContext(() => new HarnessApiClient());
    const blob = new Blob(['zip']);
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) =>
          name.toLowerCase() === 'content-disposition'
            ? 'attachment; filename="harness-session-s9.zip"'
            : 'application/zip',
      },
      blob: async () => blob,
    }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await client.downloadSessionExport('s9');

    expect(result.filename).toBe('harness-session-s9.zip');
    expect(result.blob).toBe(blob);
    expect(fetchMock).toHaveBeenCalledWith(
      `${client.baseUrl}/sessions/s9/export`,
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer secret-token' }),
      })
    );
  });

  it('saves the archive under the server file name through exportSession', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: HttpClient, useValue: {} }],
    });
    const client = TestBed.runInInjectionContext(() => new HarnessApiClient());
    const blob = new Blob(['zip']);
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) =>
          name.toLowerCase() === 'content-disposition'
            ? 'attachment; filename="harness-session-s9.zip"'
            : 'application/zip',
      },
      blob: async () => blob,
    })));
    const createObjectURL = vi.fn(() => 'blob:archive');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    await client.exportSession('s9');

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });
});
