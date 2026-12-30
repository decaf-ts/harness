/**
 * @module harness-git/ui/components/find-bar
 * @description Find in changes bar over the diff list.
 */
import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, input, model, output, viewChild } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfIconComponent, Dynamic } from "@decaf-ts/for-angular";
import { harnessGitFindBarTheme, type IHarnessGitFindBarTheme } from "./theme";

/**
 * @description Find bar (`ngx-decaf-harness-git-find-bar`)
 * @summary Input "Find in changes", "n of m", previous (Shift+Enter), next (Enter), close (Escape).
 * @class DcfHarnessGitFindBarComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-find-bar",
  standalone: true,
  imports: [TranslatePipe, DcfIconComponent],
  templateUrl: "./find-bar.component.html",
  styleUrl: "./find-bar.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitFindBarComponent {
  /** Class slots. */
  readonly theme: IHarnessGitFindBarTheme = harnessGitFindBarTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly query = model("");
  readonly current = input(0);
  readonly total = input(0);
  readonly openedOnly = input(false);
  readonly step = output<1 | -1>();
  readonly closeEvent = output<void>();

  private readonly field = viewChild<ElementRef<HTMLInputElement>>("field");

  constructor() {
    afterNextRender(() => this.field()?.nativeElement.focus());
  }

  protected readonly value = (event: Event): string => (event.target as HTMLInputElement).value;

  protected keydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.closeEvent.emit();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      this.step.emit(event.shiftKey ? -1 : 1);
    }
  }

  protected emphasis(text: string, query: string): void {
    // The matched text of a diff is marked by the diff list; the bar only moves between matches.
    void text;
    void query;
  }
}
