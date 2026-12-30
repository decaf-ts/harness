/**
 * @module harness-git/ui/helpers/comments
 * @description Chips over the composer with the line and file comments of the Changes panel.
 * @summary Pencil adds one comment (a line, a range of lines on one side or the whole file) to the
 * chip "Comments on changes (n)"; the chip's text goes with the next message, one block per row.
 */
import { Injectable, inject, signal } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessComposerInsertService, HARNESS_WORKSPACE_PAGE } from "@decaf-ts/harness-core/ui/common";
import { commentMessage } from "./git-panel";

/** One comment of the chip: a line, a range of lines on one side, or the whole file (`line` absent). */
export interface GitLineComment {
  readonly path: string;
  readonly line?: number;
  /** Last line of a range; omitted for a single line. */
  readonly lineEnd?: number;
  readonly text: string;
}

const WRITER = "git:comments";

/**
 * @description Comments on changes kept in the composer chip
 * @class DcfHarnessGitCommentsService
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessGitCommentsService {
  private readonly composer = inject(DcfHarnessComposerInsertService);
  private readonly page = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly items = signal<readonly GitLineComment[]>([]);

  /** Comments waiting for the next message. */
  readonly comments = this.items.asReadonly();

  /** Adds one comment to the chip of the open conversation. */
  add(path: string, line: number | undefined, text: string, lineEnd?: number): void {
    this.items.update((items) => [
      ...items,
      { path, line, ...(lineEnd !== undefined && lineEnd !== line ? { lineEnd } : {}), text },
    ]);
    this.sync();
  }

  /** Removes one comment by position. */
  remove(index: number): void {
    this.items.update((items) => items.filter((_, at) => at !== index));
    this.sync();
  }

  /** Drops every comment and the chip. */
  clear(): void {
    this.items.set([]);
    this.sync();
  }

  private rowName(item: GitLineComment): string {
    if (item.line === undefined) return item.path;
    if (item.lineEnd !== undefined && item.lineEnd !== item.line) {
      return this.translate.instant("harness.git.comment.lines", {
        from: Math.min(item.line, item.lineEnd),
        to: Math.max(item.line, item.lineEnd),
      });
    }
    return this.translate.instant("harness.git.comment.line", { n: item.line });
  }

  private session(): string {
    return this.page?.draftSessionId() ?? this.page?.activeSessionId() ?? "";
  }

  private sync(): void {
    const session = this.session();
    const items = this.items();
    if (!items.length) {
      this.composer.writeReference(session, null, WRITER);
      return;
    }
    const label = this.translate.instant("harness.git.comment.chip", { n: items.length });
    this.composer.writeReference(
      session,
      {
        label,
        fullLabel: label,
        text: items.map((item) => commentMessage(item.path, item.line, item.text, item.lineEnd)).join("\n"),
        rows: items.map((item) => ({
          name: this.rowName(item),
          code: item.text,
          page: item.path,
        })),
        icon: "message",
        removeRow: (index: number) => this.remove(index),
        remove: () => this.clear(),
      },
      WRITER
    );
  }
}
