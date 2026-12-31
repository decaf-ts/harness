import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DcfHarnessComposerInsertService, HARNESS_WORKSPACE_PAGE } from '@decaf-ts/harness-core/ui/common';
import { rightPanelRequest } from '@decaf-ts/harness-side-panel/ui/shell';
import { WORKSPACE_FILES_TRANSPORT } from '../transport/workspace.transport';
import { provideTranslateService, TranslateService, provideTranslateParser } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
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
        { provide: HARNESS_WORKSPACE_PAGE, useValue: { activeSessionId: session } },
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
        provideTranslateParser(I18nParser),
        { provide: HARNESS_WORKSPACE_PAGE, useValue: { activeSessionId: session } },
        { provide: WORKSPACE_FILES_TRANSPORT, useValue: transport },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { 'harness.workspaces.files.quoteChip': 'Quote {where}' });
    translate.use('en');
    const chat = TestBed.inject(DcfHarnessFilesChatService);
    const composer = TestBed.inject(DcfHarnessComposerInsertService);
    session.set('s1');
    TestBed.tick();
    chat.addQuote({ kind: 'file', path: 'src/a/index.ts', text: '@src/a/index.ts' });
    chat.addQuote({ kind: 'quote', path: 'docs/index.ts', lines: { start: 3, end: 6 }, text: 'block' });
    const chips = composer.readReferences('s1');
    expect(chips.map((chip) => chip.reference.fullLabel)).toEqual([
      'src/a/index.ts',
      'Quote docs/index.ts L3-6',
    ]);
    expect(chips[1].reference.label).toBe('Quote docs/index.ts L3-6');
  });

  it('shows enough folder in the label when two chips share a basename', async () => {
    const session = signal<string | null>(null);
    const transport = { quotes: vi.fn(async () => []), saveQuotes: vi.fn(async () => []) };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: HARNESS_WORKSPACE_PAGE, useValue: { activeSessionId: session } },
        { provide: WORKSPACE_FILES_TRANSPORT, useValue: transport },
      ],
    });
    const chat = TestBed.inject(DcfHarnessFilesChatService);
    const composer = TestBed.inject(DcfHarnessComposerInsertService);
    session.set('s1');
    TestBed.tick();
    chat.addQuote({ kind: 'file', path: 'a/index.ts', text: '@a/index.ts' });
    chat.addQuote({ kind: 'file', path: 'b/index.ts', text: '@b/index.ts' });
    chat.addQuote({ kind: 'file', path: 'docs/readme.md', text: '@docs/readme.md' });
    expect(composer.readReferences('s1').map((chip) => chip.reference.label)).toEqual([
      'a/index.ts',
      'b/index.ts',
      'readme.md',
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
        { provide: HARNESS_WORKSPACE_PAGE, useValue: { activeSessionId: session } },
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
        { provide: HARNESS_WORKSPACE_PAGE, useValue: { activeSessionId: session } },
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
    composer.openFile('src/b.ts', { line: 3, lineEnd: 5 });
    const withLines = rightPanelRequest();
    expect((withLines?.data as { openRequest?: unknown } | undefined)?.openRequest).toEqual({
      path: 'src/b.ts',
      line: 3,
      lineEnd: 5,
      token: expect.any(Number),
    });
  });
});
