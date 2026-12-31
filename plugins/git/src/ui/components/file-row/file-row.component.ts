/**
 * @module harness-git/ui/components/file-row
 * @description One file of the diff list: chevron, type icon, name, folder, letter, counts, comment, viewed, open and more.
 */
import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfButtonComponent, DcfIconComponent, Dynamic, DcfTooltipDirective } from "@decaf-ts/for-angular";
import type { IHarnessMenuPoint } from "@decaf-ts/harness-core/ui";
import { harnessMenuPoint } from "@decaf-ts/harness-core/ui";
import { numericCounts, type GitPanelFile } from "../../helpers/git-panel";
import { harnessGitFileRowTheme, type IHarnessGitFileRowTheme } from "./theme";

/**
 * @description Row of one file in the diff list (`ngx-decaf-harness-git-file-row`)
 * @summary Draws the header of a file: the file that toggles its diff, the comment-on-file
 * button, the viewed toggle, the open button and the menu button; the diff itself belongs to the panel.
 * @class DcfHarnessGitFileRowComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-file-row",
  standalone: true,
  imports: [TranslatePipe, DcfButtonComponent, DcfIconComponent, DcfTooltipDirective],
  templateUrl: "./file-row.component.html",
  styleUrl: "./file-row.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitFileRowComponent {
  /** Class slots. */
  readonly theme: IHarnessGitFileRowTheme = harnessGitFileRowTheme;
  readonly file = input.required<GitPanelFile>();
  readonly open = input(false);
  readonly viewed = input(false);
  readonly active = input(false);
  /** Whether the open button is drawn (inside the workspace and the files plugin is on). */
  readonly canOpen = input(false);
  readonly toggle = output<void>();
  /** A comment on the whole file was asked from the row. */
  readonly commentRequest = output<void>();
  readonly viewedChange = output<boolean>();
  readonly openFile = output<void>();
  readonly menuRequest = output<IHarnessMenuPoint>();

  protected readonly name = computed(() => this.file().path.slice(this.file().path.lastIndexOf("/") + 1));
  protected readonly folder = computed(() => {
    const path = this.file().path;
    const slash = path.lastIndexOf("/");
    return slash > 0 ? path.slice(0, slash) : "";
  });
  /** Old path of a rename, shown with the inner diff header arrow. */
  protected readonly from = computed(() => this.file().from);
  /** Status tag of the row, the same word the diff header used (binary is drawn on its own). */
  protected readonly tag = computed(() => {
    const file = this.file();
    if (this.binary()) return undefined;
    if (file.untracked || file.letter === "A") return "added";
    if (file.letter === "D") return "deleted";
    if (file.letter === "R" || file.from) return "renamed";
    return undefined;
  });
  protected readonly counts = computed(() => numericCounts(this.file().counts));
  protected readonly binary = computed(() => !!this.file().counts && "binary" in this.file().counts!);
  protected readonly deleted = computed(() => this.file().letter === "D");
  protected readonly tone = computed(() => {
    const file = this.file();
    if (file.letter === "D") return "deleted";
    if (file.letter === "A" || file.untracked) return "added";
    if (file.letter === "U" && !file.untracked) return "deleted";
    return "neutral";
  });

  protected iconOf(path: string): string {
    if (/\.(md|txt|rst)$/i.test(path)) return "file-text";
    return /\.(ts|tsx|js|jsx|json|html|css|scss|py|go|rs|java|php|sh|yml|yaml)$/i.test(path)
      ? "file-code"
      : "file";
  }

  protected nameClass(): string {
    const tone = this.tone();
    return tone === "added"
      ? this.theme.added
      : tone === "deleted"
        ? this.theme.deleted
        : this.theme.neutral;
  }

  protected letterClass(): string {
    return this.tone() === "added" ? this.theme.added : this.tone() === "deleted" ? this.theme.deleted : this.theme.neutral;
  }


  protected title(): string {
    const file = this.file();
    return file.from ? `${file.from} → ${file.path}` : file.path;
  }

  protected openContext(event: Event): void {
    const point = harnessMenuPoint(event as MouseEvent | KeyboardEvent);
    if (!point) return;
    event.preventDefault();
    event.stopPropagation();
    this.menuRequest.emit(point);
  }
}
