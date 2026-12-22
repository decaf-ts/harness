import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DcfHarnessComposerInsertService, WorkspaceService } from '@harness/ui';
import { WORKSPACE_FILES_TRANSPORT } from '@decaf-ts/harness-files/ui';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { DcfHarnessFilesChatService } from './files-chat.provider';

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
});
