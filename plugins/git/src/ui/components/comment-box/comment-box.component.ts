/**
 * @module harness-git/ui/components/comment-box
 * @description Box drawn under a diff line to tell the agent what to change.
 */
import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal, viewChild } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfIconComponent, Dynamic } from "@decaf-ts/for-angular";
import { harnessGitCommentBoxTheme, type IHarnessGitCommentBoxTheme } from "./theme";

/**
 * @description Comment box of one diff line (`ngx-decaf-harness-git-comment-box`)
 * @summary Label "Line n" (or "Line n (removed)"), a textarea and the pencil and send buttons.
 * Enter sends, Shift+Enter is a new line, Escape closes and drops the text.
 * @class DcfHarnessGitCommentBoxComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-comment-box",
  standalone: true,
  imports: [TranslatePipe, DcfIconComponent],
  templateUrl: "./comment-box.component.html",
  styleUrl: "./comment-box.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitCommentBoxComponent {
  /** Class slots. */
  readonly theme: IHarnessGitCommentBoxTheme = harnessGitCommentBoxTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** One-based line number. */
  readonly line = input.required<number>();
  /** Line drawn on the removed side. */
  readonly removed = input(false);
  /** No chat can take the message now. */
  readonly sendDisabled = input(false);
  /** The text is sent now. */
  readonly sendEvent = output<string>();
  /** The text goes to the next message. */
  readonly addEvent = output<string>();
  /** Escape closed the box. */
  readonly closeEvent = output<void>();

  protected readonly text = signal("");
  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>("field");

  constructor() {
    afterNextRender(() => this.field()?.nativeElement.focus());
  }

  protected readonly value = (event: Event): string => (event.target as HTMLTextAreaElement).value;

  protected readonly sendTitle = (): string => {
    if (this.sendDisabled()) return "harness.git.comment.noChat";
    return this.text().trim() ? "harness.git.comment.send" : "harness.git.comment.send";
  };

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
