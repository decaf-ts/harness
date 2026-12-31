/**
 * @module harness-git/ui/components/comment-box
 * @description Box drawn under a diff line to tell the agent what to change.
 */
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  output,
} from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfButtonComponent, DcfIconComponent, DcfTextAreaComponent, Dynamic, DcfTooltipDirective } from "@decaf-ts/for-angular";
import { harnessGitCommentBoxTheme, type IHarnessGitCommentBoxTheme } from "./theme";

/**
 * @description Comment box of one diff line, a range of lines or a file (`ngx-decaf-harness-git-comment-box`)
 * @summary One card: the label "Line n", "Lines n–m" (with "(removed)" on the removed side) or the
 * file path on top, then one row with the borderless textarea and the pencil and send buttons on
 * the right. The textarea grows with multi-line text. Enter sends, Shift+Enter is a new line,
 * Escape closes and drops the text.
 * @class DcfHarnessGitCommentBoxComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-comment-box",
  standalone: true,
  imports: [TranslatePipe, DcfButtonComponent, DcfIconComponent, DcfTextAreaComponent, DcfTooltipDirective],
  templateUrl: "./comment-box.component.html",
  styleUrl: "./comment-box.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitCommentBoxComponent {
  /** Class slots. */
  readonly theme: IHarnessGitCommentBoxTheme = harnessGitCommentBoxTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** One-based line number; absent for a comment on the whole file. */
  readonly line = input<number | undefined>(undefined);
  /** Last line of a range on the same side; omitted or equal to `line` for a single line. */
  readonly lineEnd = input<number | undefined>(undefined);
  /** Path of the file for a comment on the whole file. */
  readonly file = input<string | undefined>(undefined);
  /** Line drawn on the removed side. */
  readonly removed = input(false);
  /** No chat can take the message now. */
  readonly sendDisabled = input(false);
  /** Typed text; a two-way binding keeps the draft outside the windowed row. */
  readonly text = model("");
  /** The text is sent now. */
  readonly sendEvent = output<string>();
  /** The text goes to the next message. */
  readonly addEvent = output<string>();
  /** Escape closed the box. */
  readonly closeEvent = output<void>();

  protected readonly from = computed(() => {
    const line = this.line();
    if (line === undefined) return undefined;
    const end = this.lineEnd();
    return end !== undefined && end < line ? end : line;
  });
  protected readonly to = computed(() => {
    const line = this.line();
    if (line === undefined) return undefined;
    const end = this.lineEnd();
    return end !== undefined && end > line ? end : line;
  });
  protected readonly ranged = computed(() => this.from() !== undefined && this.to() !== this.from());
  protected readonly labelKey = computed(() => {
    if (this.line() === undefined) return "harness.git.comment.file";
    if (this.ranged()) return this.removed() ? "harness.git.comment.linesRemoved" : "harness.git.comment.lines";
    return this.removed() ? "harness.git.comment.lineRemoved" : "harness.git.comment.line";
  });
  protected readonly labelParams = computed(() =>
    this.line() === undefined
      ? { path: this.file() ?? "" }
      : this.ranged()
        ? { from: this.from(), to: this.to() }
        : { n: this.line() }
  );
  protected readonly fieldId = computed(() => `git-comment-input-${this.line() ?? "file"}`);

  constructor() {
    // A box brought back with a draft does not steal the focus of the row it sits in.
    afterNextRender(() => {
      if (!this.text()) this.host.nativeElement.querySelector("textarea")?.focus();
    });
    // Grows with multi-line text, like the chat composer; a box brought back with a draft sizes to it.
    afterRenderEffect(() => {
      this.text();
      this.grow();
    });
  }

  protected onInput(value: string): void {
    this.text.set(value);
    queueMicrotask(() => this.grow());
  }

  private grow(): void {
    const textarea = this.host.nativeElement.querySelector<HTMLTextAreaElement>("textarea");
    if (!textarea) return;
    const maxHeight = 168;
    textarea.style.height = "auto";
    const scrollHeight = textarea.scrollHeight;
    if (!scrollHeight) return;
    textarea.style.height = `${Math.min(scrollHeight, maxHeight)}px`;
    textarea.style.overflowY = scrollHeight > maxHeight ? "auto" : "hidden";
  }

  protected send(): void {
    const text = this.text().trim();
    if (!text || this.sendDisabled()) return;
    this.sendEvent.emit(text);
  }

  protected add(): void {
    const text = this.text().trim();
    if (!text) return;
    this.addEvent.emit(text);
  }

  protected close(): void {
    this.text.set("");
    this.closeEvent.emit();
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      this.send();
    }
  }
}
