/**
 * @module harness-files/ui/services/chat.service
 * @description The files panel's side of the composer.
 * @summary Answers `WORKSPACE_FILES_CHAT`: a quoted selection, a file or a folder
 * becomes one chip of the open conversation, kept on the server per session, and a click on it reopens the file at its
 * lines. Text before the first message has no session and is not kept. It also registers the
 * file opener on `DcfHarnessComposerInsertService` so other composer consumers (such as path
 * mention clicks) open the file tab the same way.
 */
import { Injectable, effect, inject, untracked } from '@angular/core';
import { DcfHarnessComposerInsertService, WorkspaceService, requestRightPanelEntry } from '@harness/ui';
import { quoteWhere, type FileQuote } from '../../shared/quotes';
import type { WorkspaceFilesChat } from '../transport/chat';
import { WORKSPACE_FILES_TRANSPORT } from '../transport/workspace.transport';
import { FILES_PANEL_ID } from '../panels';
import { TranslateService } from '@ngx-translate/core';
import { fileTab } from './tabs';

const WRITER = 'files:';

/** Composer chips of the files panel. */
@Injectable({ providedIn: 'root' })
export class DcfHarnessFilesChatService implements WorkspaceFilesChat {
  private readonly composer = inject(DcfHarnessComposerInsertService);
  private readonly page = inject(WorkspaceService);
  private readonly transport = inject(WORKSPACE_FILES_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly quotes = new Map<string, FileQuote[]>();
  /** Sessions whose stored chips were read, or are being read. */
  private readonly loads = new Map<string, Promise<boolean>>();
  /** Last write of each session, so writes go in order. */
  private readonly saves = new Map<string, Promise<unknown>>();
  private sequence = Date.now();

  constructor() {
    this.composer.registerFileOpener((path) => this.openFile(path));
    effect(() => {
      const session = this.page.activeSessionId();
      if (session) untracked(() => void this.restore(session));
    });
  }

  addReference(path: string): void {
    this.composer.addReference(path);
  }

  addText(text: string): void {
    this.composer.insert(text);
  }

  addQuote(quote: Omit<FileQuote, 'id'>): void {
    const session = this.page.activeSessionId() ?? '';
    this.sequence += 1;
    const record: FileQuote = { ...quote, id: `q${this.sequence.toString(36)}` };
    this.quotes.set(session, [...(this.quotes.get(session) ?? []), record]);
    this.show(session, record);
    this.keep(session);
  }

  /** Reads the stored chips once; `false` when they could not be read. */
  private restore(session: string): Promise<boolean> {
    let load = this.loads.get(session);
    if (!load) {
      load = Promise.resolve(this.transport.quotes?.(session)).then(
        (stored = []) => {
          this.quotes.set(session, [...stored, ...(this.quotes.get(session) ?? [])]);
          for (const record of stored) this.show(session, record);
          return true;
        },
        () => {
          this.loads.delete(session);
          return false;
        }
      );
      this.loads.set(session, load);
    }
    return load;
  }

  /** Writes the chips of a session, never over stored ones that were not read. */
  private keep(session: string): void {
    if (!session) return;
    const write = async (): Promise<void> => {
      if (!(await this.restore(session))) return;
      await this.transport.saveQuotes?.(session, this.quotes.get(session) ?? []);
    };
    this.saves.set(session, (this.saves.get(session) ?? Promise.resolve()).then(write).catch(() => undefined));
  }

  private show(session: string, record: FileQuote): void {
    const { path, lines, kind } = record;
    const where = quoteWhere(path, lines);
    const fullLabel = lines
      ? `${path} L${lines.start}${lines.end > lines.start ? `-${lines.end}` : ''}`
      : path;
    this.composer.writeReference(
      session,
      {
        label: kind === 'quote' ? this.translate.instant('harness.workspaces.files.quoteChip', { where }) : where,
        text: record.text,
        rows: [],
        icon: kind === 'folder' ? 'folder' : kind === 'file' ? 'file' : 'quote',
        data: { fullLabel },
        removeRow: () => undefined,
        open: kind === 'folder' ? undefined : () => this.openAt(record),
        remove: () => {
          this.quotes.set(session, (this.quotes.get(session) ?? []).filter((item) => item.id !== record.id));
          this.keep(session);
        },
      },
      WRITER + record.id
    );
  }

  private openAt(record: FileQuote): void {
    this.openFile(record.path, record.lines);
  }

  /** Opens one workspace-relative file in its tab of the right panel. */
  private openFile(path: string, lines?: FileQuote['lines']): void {
    this.sequence += 1;
    requestRightPanelEntry(
      FILES_PANEL_ID,
      {
        openRequest: {
          path,
          line: lines?.start,
          lineEnd: lines?.end,
          token: this.sequence,
        },
      },
      fileTab(path)
    );
  }
}
