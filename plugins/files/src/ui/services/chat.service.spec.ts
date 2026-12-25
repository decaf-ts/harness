import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DcfHarnessComposerInsertService, WorkspaceService, rightPanelRequest } from '@harness/ui';
import { WORKSPACE_FILES_TRANSPORT } from '../transport/workspace.transport';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { DcfHarnessFilesChatService } from './chat.service';

describe('DcfHarnessFilesChatService', () => {
  it('C76 keeps one chip per quote per session and restores them', async () => {
    const session = signal<string | null>(null);
    const stored = { id: 'old', kind: 'file', path: 'b.ts', text: '@b.ts' };
    const transport = {
      quotes: vi.fn(async () => [stored]),
      saveQuotes: vi.fn(async (_session: string, quotes: unknown[]) => quotes),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: WorkspaceService, useValue: { activeSessionId: session } },
        { provide: WORKSPACE_FILES_TRANSPORT, useValue: transport },
      ],
    });
    const chat = TestBed.inject(DcfHarnessFilesChatService);
    const composer = TestBed.inject(DcfHarnessComposerInsertService);
    session.set('s1');
    TestBed.tick();
    await vi.waitFor(() => expect(composer.readReferences('s1')).toHaveLength(1));
    chat.addQuote({ kind: 'quote', path: 'a.md', lines: { start: 1, end: 2 }, text: 'block' });
    chat.addQuote({ kind: 'folder', path: 'src', text: '@src/' });
    const chips = composer.readReferences('s1');
    expect(chips.map((chip) => chip.reference.text)).toEqual(['@b.ts', 'block', '@src/']);
    chips[0].reference.remove!();
    await vi.waitFor(() =>
      expect(transport.saveQuotes).toHaveBeenLastCalledWith('s1', [
        expect.objectContaining({ path: 'a.md' }),
        expect.objectContaining({ path: 'src' }),
      ])
    );
  });

  it('keeps the whole path for the chip title and accessible name', async () => {
    const session = signal<string | null>(null);
    const transport = {
      quotes: vi.fn(async () => []),
      saveQuotes: vi.fn(async (_session: string, quotes: unknown[]) => quotes),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: WorkspaceService, useValue: { activeSessionId: session } },
        { provide: WORKSPACE_FILES_TRANSPORT, useValue: transport },
      ],
    });
    const chat = TestBed.inject(DcfHarnessFilesChatService);
    const composer = TestBed.inject(DcfHarnessComposerInsertService);
    session.set('s1');
    TestBed.tick();
    chat.addQuote({ kind: 'file', path: 'src/a/index.ts', text: '@src/a/index.ts' });
    chat.addQuote({ kind: 'quote', path: 'docs/index.ts', lines: { start: 3, end: 6 }, text: 'block' });
    const chips = composer.readReferences('s1');
    expect(chips.map((chip) => (chip.reference.data as { fullLabel: string }).fullLabel)).toEqual([
      'src/a/index.ts',
      'docs/index.ts L3-6',
    ]);
  });

  it('never writes over chips that could not be read', async () => {
    const session = signal<string | null>(null);
    const transport = {
      quotes: vi.fn(async () => {
        throw new Error('offline');
      }),
      saveQuotes: vi.fn(async () => []),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: WorkspaceService, useValue: { activeSessionId: session } },
        { provide: WORKSPACE_FILES_TRANSPORT, useValue: transport },
      ],
    });
    const chat = TestBed.inject(DcfHarnessFilesChatService);
    session.set('s1');
    TestBed.tick();
    chat.addQuote({ kind: 'file', path: 'a.md', text: '@a.md' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(transport.saveQuotes).not.toHaveBeenCalled();
  });

  it('registers the file opener that opens a path in its Files tab', () => {
    const session = signal<string | null>(null);
    const transport = { quotes: vi.fn(async () => []), saveQuotes: vi.fn(async () => []) };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: WorkspaceService, useValue: { activeSessionId: session } },
        { provide: WORKSPACE_FILES_TRANSPORT, useValue: transport },
      ],
    });
    TestBed.inject(DcfHarnessFilesChatService);
    const composer = TestBed.inject(DcfHarnessComposerInsertService);
    composer.openFile('src/a.ts');
    const request = rightPanelRequest();
    expect(request?.id).toBe('files.panel');
    expect((request?.data as { openRequest?: { path?: string } } | undefined)?.openRequest?.path).toBe('src/a.ts');
    expect(request?.instance?.key).toBe('src/a.ts');
  });
});
