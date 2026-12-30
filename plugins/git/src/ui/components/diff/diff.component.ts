/**
 * @module harness-git/ui/components/diff
 * @description The diff of one change: the preview of the changes tab and the diff tab.
 */
import { NgStyle, NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  type OnDestroy,
  signal,
  untracked,
} from "@angular/core";
import { DomSanitizer, type SafeResourceUrl } from "@angular/platform-browser";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { DcfButtonComponent, DcfIconComponent, Dynamic } from "@decaf-ts/for-angular";
import { HarnessFilePreviewComponent } from "@decaf-ts/harness-core/ui";
import { ShellResizeHandleComponent } from "@decaf-ts/harness-core/ui/common";
import {
  buildDiffSegments,
  diffLines,
  diffStats,
  foldRowsFromContents,
  parseUnifiedDiff,
  unifiedSegments,
  untrackedFile,
  MIN_FOLD,
  type DiffFile,
  type DiffRow,
  type DiffSegment,
  type FoldSegment,
} from "../../helpers/diff-rows";
import { colour, diffItems, filePath, startsOpen, type IDiffBlock, type IDiffToken } from "../../helpers/diff-view";
import { langOfPath, scanLine } from "../../helpers/diff-highlight";
import { gitFailureText } from "../../helpers/error-copy";
import { redactRows, redactText } from "../../helpers/redact";
import { readLines, type GitFileOp } from "../../helpers/session-operations";
import type { GitDiffTarget } from "../../helpers/diff-target";
import { GIT_HOST, type GitDiffRef } from "../../transport/git-host";
import { GIT_TRANSPORT, type IGitTransport } from "../../transport/git.transport";
import { GitClient } from "../../transport/git.client";
import { GitPluginError } from "../../../shared/index";
import { DcfHarnessGitArtifactDiffComponent } from "@decaf-ts/harness-core/ui";
import { harnessGitDiffTheme } from "./theme";
import type { IHarnessGitDiffTheme } from "./theme";

const MIN_HEIGHT = 140;
/** Rows of one file drawn before the user asks for the rest. */
const MAX_ROWS = 600;

/** One file of the diff, with the key its folds are stored under. */
interface FileView {
  readonly key: string;
  readonly path: string;
  readonly from: string | undefined;
  readonly tag: string | undefined;
  readonly file: DiffFile | undefined;
  readonly segments: readonly DiffSegment[];
  readonly added: number;
  readonly removed: number;
  readonly expandable: boolean;
  readonly opens: boolean;
}

/** How an operation is shown besides its diff. */
type RenderMode = "reading" | "html" | "pdf";

function view(key: string, file: DiffFile): FileView {
  const segments = unifiedSegments(file);
  const stats = diffStats(segments);
  const path = filePath(file);
  const from = file.oldPath.replace(/^a\//, "");
  return {
    key,
    path,
    file,
    segments,
    from: from !== "/dev/null" && from !== path ? from : undefined,
    tag: file.binary
      ? "binary"
      : file.oldPath === "/dev/null"
        ? "added"
        : file.newPath === "/dev/null"
          ? "deleted"
          : from !== path
            ? "renamed"
            : undefined,
    added: stats.added,
    removed: stats.deleted,
    expandable: !file.binary && file.hunks.length > 0,
    opens: startsOpen(file),
  };
}

/**
 * @description The diff pane
 * @summary With a `target` it is the preview at the bottom of the changes tab: resizable, with the
 * arrow that opens a git change in a diff tab. With `diff` it is that tab. A git change is read
 * from the server; a session operation is drawn from what it carries, secrets masked by default.
 * @class DcfHarnessGitDiffComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-diff",
  standalone: true,
  imports: [
    NgStyle,
    NgTemplateOutlet,
    TranslatePipe,
    DcfButtonComponent,
    DcfIconComponent,
    DcfHarnessGitArtifactDiffComponent,
    HarnessFilePreviewComponent,
    ShellResizeHandleComponent,
  ],
  templateUrl: "./diff.component.html",
  styleUrl: "./diff.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitDiffComponent implements OnDestroy {
  /** Class slots. */
  readonly theme: IHarnessGitDiffTheme = harnessGitDiffTheme;
  /** Workspace of the change. */
  readonly workspaceId = input<string | undefined>(undefined);
  /** Workspace folder, to address a file of an operation. */
  readonly workspacePath = input("");
  /** The change previewed in the changes tab. */
  readonly target = input<GitDiffTarget | undefined>(undefined);
  /** The change of a diff tab; kept with the tab. */
  readonly diff = input<GitDiffRef | undefined>(undefined);
  /** Height of the preview in pixels. */
  readonly height = model(300);
  readonly transport = input<IGitTransport | undefined>(undefined);
  readonly apiBaseUrl = input("");
  readonly apiToken = input<string | undefined>(undefined);
  /** The preview asks to be closed. */
  readonly closeEvent = output<void>();
  /** The height the user settled on. */
  readonly heightEvent = output<number>();

  private readonly appTransport = inject(GIT_TRANSPORT, { optional: true });
  private readonly translate = inject(TranslateService);
  protected readonly host = inject(GIT_HOST, { optional: true });
  private readonly sanitizer = inject(DomSanitizer);
  private client: IGitTransport | undefined;

  protected readonly preview = computed(() => this.target() !== undefined);
  private readonly shown = computed<GitDiffTarget | undefined>(() => {
    const target = this.target();
    if (target) return target;
    const ref = this.diff();
    return ref ? { kind: "git", ref } : undefined;
  });
  protected readonly ref = computed(() => {
    const shown = this.shown();
    return shown?.kind === "git" ? shown.ref : undefined;
  });
  private readonly op = computed(() => {
    const shown = this.shown();
    return shown?.kind === "op" ? shown : undefined;
  });

  protected readonly loading = signal(false);
  protected readonly failure = signal<string | undefined>(undefined);
  private readonly patch = signal<readonly DiffFile[] | undefined>(undefined);
  private readonly refreshes = signal(0);
  /** Side actually drawn: the other one when the asked side is empty. */
  private staged = false;
  private generation = 0;

  private readonly toggled = signal<ReadonlySet<string>>(new Set());
  private readonly openFolds = signal<ReadonlyMap<string, readonly DiffRow[]>>(new Map());
  private readonly failedFolds = signal<ReadonlySet<string>>(new Set());
  private readonly uncapped = signal<ReadonlySet<string>>(new Set());

  /** Hidden until the saved choice says otherwise. */
  protected readonly redacting = signal(true);
  /** Choice made on this page; it wins over any answer of the server. */
  private chosenRedaction: boolean | undefined;
  protected readonly mode = signal<RenderMode | undefined>(undefined);
  protected readonly frame = signal<SafeResourceUrl | undefined>(undefined);
  private blobUrl: string | undefined;

  protected readonly title = computed(() => {
    const op = this.op();
    if (op) return op.op.path;
    const ref = this.ref();
    if (!ref) return "";
    // The badge of a preview already shows the hash of a commit; a tab has no badge.
    if (ref.kind === "worktree") return ref.path;
    return this.preview() ? ref.subject : `${ref.hash} ${ref.subject}`;
  });

  protected readonly maxHeight = computed(() =>
    Math.max(MIN_HEIGHT, Math.round((globalThis.innerHeight || 800) * 0.7))
  );

  /** The operation as drawn: every text masked while redaction is on. */
  private readonly masked = computed(() => {
    const target = this.op();
    if (!target) return undefined;
    const { op, prior } = target;
    if (!this.redacting()) return { op, prior, hit: false };
    let hit = false;
    const mask = (text: string | undefined): string | undefined => {
      if (text === undefined) return undefined;
      const outcome = redactText(op.path, text);
      hit ||= outcome.hit;
      return outcome.text;
    };
    const maskRows = (text: string | undefined, prefix: RegExp): string | undefined => {
      if (text === undefined) return undefined;
      const outcome = redactRows(op.path, text, prefix);
      hit ||= outcome.hit;
      return outcome.text;
    };
    const copy: GitFileOp = {
      ...op,
      read: maskRows(op.read, /^\s*\d+\|/),
      content: mask(op.content),
      patch: maskRows(op.patch, /^[+ -]/),
      errorText: mask(op.errorText),
      ...(op.edit
        ? { edit: { oldString: mask(op.edit.oldString) ?? "", newString: mask(op.edit.newString) ?? "" } }
        : {}),
    };
    const before = mask(prior);
    return { op: copy, prior: before, hit };
  });

  protected readonly redacted = computed(() => this.masked()?.hit === true);
  protected readonly operation = computed(() => this.masked()?.op);
  protected readonly priorUnknown = computed(() => {
    const masked = this.masked();
    return masked?.op.kind === "write" && !masked.op.isError && masked.prior === undefined;
  });

  protected readonly reading = computed(() => {
    const masked = this.masked();
    if (!masked || masked.op.kind !== "read" || masked.op.read === undefined) return [];
    let inBlock = false;
    const lang = langOfPath(masked.op.path);
    return readLines(masked.op.read).map((row) => {
      const tokens = colour(row.text, lang, inBlock);
      inBlock = scanLine(row.text, lang, inBlock).inBlock;
      return { line: row.line, tokens };
    });
  });

  protected readonly markdown = computed(() => {
    const masked = this.masked();
    if (!masked) return "";
    const { op, prior } = masked;
    if (op.kind === "read") return readLines(op.read ?? "").map((row) => row.text).join("\n");
    if (op.kind === "write") return op.content ?? "";
    // A patch has no whole text of its own: read the lines it leaves in the file.
    if (!op.edit) {
      return (op.patch ?? "")
        .split("\n")
        .filter((line) => /^[+ ]/.test(line) && !line.startsWith("+++"))
        .map((line) => line.slice(1))
        .join("\n");
    }
    return prior?.includes(op.edit.oldString)
      ? prior.replace(op.edit.oldString, () => op.edit?.newString ?? "")
      : op.edit.newString;
  });

  protected readonly files = computed<readonly FileView[]>(() => {
    const masked = this.masked();
    if (!masked) return (this.patch() ?? []).map((file, index) => view(String(index), file));
    const { op, prior } = masked;
    if (op.isError || op.kind === "read") return [];
    let segments: DiffSegment[];
    if (op.patch !== undefined) {
      const rows = op.patch.split("\n").flatMap<DiffRow>((line) => {
        const mark = line[0];
        if (mark !== "+" && mark !== "-" && mark !== " ") return [];
        const kind = mark === "+" ? "add" : mark === "-" ? "del" : "context";
        return [{ kind, text: line.slice(1) }];
      });
      let before = 1;
      let after = 1;
      segments = [
        {
          kind: "hunk",
          rows: rows.map((row) => ({
            ...row,
            ...(row.kind !== "add" ? { oldLine: before++ } : {}),
            ...(row.kind !== "del" ? { newLine: after++ } : {}),
          })),
        },
      ];
    } else if (op.edit) {
      const { oldString, newString } = op.edit;
      segments = prior?.includes(oldString)
        ? buildDiffSegments(diffLines(prior, prior.replace(oldString, () => newString)))
        : buildDiffSegments(diffLines(oldString, newString));
    } else {
      segments = buildDiffSegments(diffLines(prior === op.content ? "" : (prior ?? ""), op.content ?? ""));
    }
    const stats = diffStats(segments);
    return [
      {
        key: op.id,
        path: op.path,
        from: undefined,
        tag: undefined,
        file: undefined,
        segments,
        added: stats.added,
        removed: stats.deleted,
        expandable: true,
        opens: true,
      },
    ];
  });

  protected readonly added = computed(() => this.files().reduce((sum, file) => sum + file.added, 0));
  protected readonly removed = computed(() => this.files().reduce((sum, file) => sum + file.removed, 0));

  /** Files with what each one draws. */
  protected readonly views = computed(() => {
    const toggled = this.toggled();
    const folds = this.openFolds();
    return this.files().map((file) => {
      const open = file.expandable && toggled.has(file.key) !== file.opens;
      const rows = new Map<number, readonly DiffRow[]>();
      for (const [key, value] of folds) {
        const [owner, index] = key.split("|");
        if (owner === file.key) rows.set(Number(index), value);
      }
      let budget = this.uncapped().has(file.key) ? Number.MAX_SAFE_INTEGER : MAX_ROWS;
      let hidden = 0;
      const segments = file.segments.map((segment): DiffSegment => {
        if (segment.kind !== "hunk") return segment;
        const shown = segment.rows.slice(0, budget);
        budget -= shown.length;
        hidden += segment.rows.length - shown.length;
        return { kind: "hunk", rows: shown };
      });
      return { ...file, open, hidden, items: open ? diffItems(segments, langOfPath(file.path), rows) : [] };
    });
  });

  protected readonly renderable = computed<RenderMode | undefined>(() => {
    const op = this.op()?.op;
    if (!op || op.isError) return undefined;
    if (/\.(md|markdown|mdx)$/i.test(op.path)) return "reading";
    if (this.relativePath(op.path) === undefined) return undefined;
    if (/\.html?$/i.test(op.path)) return "html";
    return /\.pdf$/i.test(op.path) ? "pdf" : undefined;
  });

  constructor() {
    effect(() => {
      this.shown();
      this.workspaceId();
      this.refreshes();
      untracked(() => void this.load());
    });
  }

  ngOnDestroy(): void {
    this.releaseBlob();
  }

  protected tokensOf(block: IDiffBlock, side: string, line: number): readonly IDiffToken[] {
    return block.tokens.get(`${side === "previous" ? "o" : "n"}:${line}`) ?? [];
  }

  protected tokenClass(token: IDiffToken): string {
    const colourClass = this.theme.tokens[token.type];
    return token.changed ? `${colourClass} ${this.theme.changed}` : colourClass;
  }

  protected toggleFile(key: string): void {
    this.toggled.update((keys) => {
      const next = new Set(keys);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  protected foldState(file: string, index: number, fold: FoldSegment): "open" | "closed" | "failed" {
    if (this.failedFolds().has(`${file}|${index}`)) return "failed";
    const loadable = fold.rows !== undefined || this.ref() !== undefined;
    return loadable && fold.count >= MIN_FOLD ? "open" : "closed";
  }

  protected async openFold(
    file: string,
    index: number,
    fold: FoldSegment,
    source: DiffFile | undefined
  ): Promise<void> {
    const key = `${file}|${index}`;
    const generation = this.generation;
    if (this.openFolds().has(key)) {
      this.openFolds.update((folds) => {
        const next = new Map(folds);
        next.delete(key);
        return next;
      });
      return;
    }
    try {
      let rows = fold.rows;
      if (!rows) {
        const [before, after] = await this.sides(source as DiffFile);
        rows = foldRowsFromContents(fold, before, after);
      }
      if (generation !== this.generation) return;
      this.openFolds.update((folds) => new Map(folds).set(key, rows as readonly DiffRow[]));
    } catch {
      if (generation !== this.generation) return;
      this.failedFolds.update((folds) => new Set(folds).add(key));
    }
  }

  protected showAllRows(file: string): void {
    this.uncapped.update((keys) => new Set(keys).add(file));
  }

  protected refresh(): void {
    this.refreshes.update((count) => count + 1);
  }

  protected openInTab(): void {
    const ref = this.ref();
    const workspaceId = this.workspaceId();
    if (ref && workspaceId) this.host?.openDiff?.(workspaceId, ref);
  }

  protected toggleRedaction(): void {
    const next = !this.redacting();
    this.redacting.set(next);
    this.chosenRedaction = next;
    const workspaceId = this.workspaceId();
    // A failed save keeps the choice for as long as the page.
    if (workspaceId) void this.api().setRedaction(workspaceId, next).catch(() => undefined);
  }

  protected async toggleMode(mode: RenderMode): Promise<void> {
    this.releaseBlob();
    this.frame.set(undefined);
    if (this.mode() === mode) {
      this.mode.set(undefined);
      return;
    }
    this.mode.set(mode);
    if (mode === "reading") return;
    const generation = this.generation;
    const path = this.relativePath(this.op()?.op.path ?? "");
    const workspaceId = this.workspaceId();
    if (!path || !workspaceId) return;
    try {
      let url = await this.api().preview(workspaceId, path);
      if (mode === "pdf") {
        const response = await fetch(url);
        if (!response.ok) throw new GitPluginError(`HTTP ${response.status}`);
        const bytes = await response.arrayBuffer();
        url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        if (generation !== this.generation) return URL.revokeObjectURL(url);
        this.blobUrl = url;
      }
      if (generation === this.generation) {
        this.frame.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
      }
    } catch (error) {
      if (generation === this.generation) this.failure.set(gitFailureText(error));
    }
  }

  /** Loads a relative image of a Markdown file through the preview address. */
  protected readonly resolveImage = async (source: string): Promise<string | null> => {
    const file = this.relativePath(this.op()?.op.path ?? "");
    const workspaceId = this.workspaceId();
    if (!file || !workspaceId || /^[a-z]+:/i.test(source)) return null;
    const parts = file.split("/").slice(0, -1);
    for (const part of source.split(/[?#]/)[0].split("/")) {
      if (part === "..") parts.pop();
      else if (part && part !== ".") parts.push(part);
    }
    return this.api().preview(workspaceId, parts.join("/"));
  };

  private relativePath(path: string): string | undefined {
    const root = this.workspacePath().replace(/\/+$/, "");
    if (!path.startsWith("/")) return path.replace(/^\.\//, "");
    return root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : undefined;
  }

  private releaseBlob(): void {
    if (this.blobUrl) URL.revokeObjectURL(this.blobUrl);
    this.blobUrl = undefined;
  }

  private api(): IGitTransport {
    this.client ??=
      this.transport() ??
      this.appTransport ??
      new GitClient(this.apiBaseUrl().trim(), { token: this.apiToken() });
    return this.client;
  }

  /** The saved choice; secrets stay hidden when it cannot be read. */
  private async loadRedaction(workspaceId: string): Promise<void> {
    try {
      const { redactDiff } = await this.api().config(workspaceId);
      this.redacting.set(this.chosenRedaction ?? redactDiff !== false);
    } catch {
      this.redacting.set(this.chosenRedaction ?? true);
    }
  }

  private async load(): Promise<void> {
    const generation = ++this.generation;
    this.toggled.set(new Set());
    this.openFolds.set(new Map());
    this.failedFolds.set(new Set());
    this.uncapped.set(new Set());
    this.failure.set(undefined);
    this.patch.set(undefined);
    this.mode.set(undefined);
    this.frame.set(undefined);
    this.releaseBlob();
    const ref = this.ref();
    const workspaceId = this.workspaceId();
    // Only a session operation is masked, and it has no change to read.
    if (this.op() && workspaceId) void this.loadRedaction(workspaceId);
    if (!ref || !workspaceId) return this.loading.set(false);
    this.loading.set(true);
    try {
      const files = await this.read(workspaceId, ref);
      if (generation === this.generation) this.patch.set(files);
    } catch (error) {
      if (generation === this.generation) this.failure.set(gitFailureText(error));
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  private async read(workspaceId: string, ref: GitDiffRef): Promise<readonly DiffFile[]> {
    const target = { repo: ref.repo, worktree: ref.worktree };
    if (ref.kind === "commit") {
      return parseUnifiedDiff((await this.api().commitDiff(workspaceId, ref.hashFull, target)).diff).files;
    }
    this.staged = ref.staged;
    let { diff } = await this.api().diff(workspaceId, ref.path, ref.staged, target);
    if (!diff) {
      diff = (await this.api().diff(workspaceId, ref.path, !ref.staged, target)).diff;
      if (diff) this.staged = !ref.staged;
    }
    if (!diff && ref.untracked && !ref.staged) {
      const file = await this.api().file(workspaceId, ref.path, target);
      if (file.kind === "text") return [untrackedFile(ref.path, file.content ?? "")];
      if (file.kind === "too-large") {
        throw new GitPluginError(this.translate.instant("harness.git.diff.tooLarge"));
      }
      return [{ oldPath: "/dev/null", newPath: `b/${ref.path}`, binary: true, hunks: [] }];
    }
    return parseUnifiedDiff(diff).files;
  }

  /** Both whole sides of one file, for the lines a fold hides. */
  private async sides(file: DiffFile): Promise<[string, string]> {
    const ref = this.ref();
    const workspaceId = this.workspaceId();
    if (!ref || !workspaceId) throw new GitPluginError("no change");
    const target = { repo: ref.repo, worktree: ref.worktree };
    const before = file.oldPath.replace(/^a\//, "");
    const after = file.newPath.replace(/^b\//, "");
    const show = async (rev: string, path: string): Promise<string> =>
      path === "/dev/null"
        ? ""
        : ((await this.api().show(workspaceId, rev, path, target)).content ?? "");
    let sides: [string, string];
    if (ref.kind === "commit") {
      sides = await Promise.all([show(`${ref.hashFull}^`, before), show(ref.hashFull, after)]);
    } else if (this.staged) {
      sides = await Promise.all([show("HEAD", before), show(":0", after)]);
    } else {
      sides = await Promise.all([
        show(":0", before),
        after === "/dev/null"
          ? Promise.resolve("")
          : this.api()
              .file(workspaceId, after, target)
              .then((result) => (result.kind === "text" ? (result.content ?? "") : "")),
      ]);
    }
    if (!sides[0] && !sides[1]) throw new GitPluginError("no content on either side");
    return sides;
  }
}
