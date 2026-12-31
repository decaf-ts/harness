/**
 * @module harness-git/ui/components/header
 * @description Header bar of the Changes panel: file list, graph, branch, filter, Commit and more.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from "@angular/core";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { DcfButtonComponent, DcfIconComponent, Dynamic, DcfTooltipDirective } from "@decaf-ts/for-angular";
import { DcfHarnessMenuComponent } from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui";
import type { GitBranchRow } from "../../../shared/index";
import { GIT_FILTERS, type GitFilterKey } from "../../helpers/git-panel";
import { harnessGitHeaderTheme, type IHarnessGitHeaderTheme } from "./theme";

/**
 * @description Header of the Changes panel (`ngx-decaf-harness-git-header`)
 * @summary Draws the controls in their fixed order and the branch and filter menus; the panel owns
 * the state and runs what each control emits.
 * @class DcfHarnessGitHeaderComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-header",
  standalone: true,
  imports: [TranslatePipe, DcfButtonComponent, DcfIconComponent, DcfHarnessMenuComponent, DcfTooltipDirective],
  templateUrl: "./header.component.html",
  styleUrl: "./header.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitHeaderComponent {
  /** Class slots. */
  readonly theme: IHarnessGitHeaderTheme = harnessGitHeaderTheme;
  private readonly translate = inject(TranslateService);

  /** Current branch, or empty when detached. */
  readonly branch = input("");
  /** Base branch when one exists and differs from the current branch. */
  readonly base = input<{ readonly name: string; readonly hash: string } | null>(null);
  readonly upstream = input<string | undefined>(undefined);
  readonly ahead = input<number | undefined>(undefined);
  readonly behind = input<number | undefined>(undefined);
  readonly branches = input<readonly GitBranchRow[]>([]);
  readonly filterKey = input<GitFilterKey>("unstaged");
  /** Text of the current filter, already translated. */
  readonly filterLabel = input("");
  readonly fileListOpen = input(false);
  readonly large = input(false);
  /** No repository or no workspace: the commit action is off. */
  readonly commitDisabled = input(false);

  readonly toggleFileList = output<void>();
  readonly openGraph = output<void>();
  readonly chooseBranch = output<string>();
  readonly chooseFilter = output<GitFilterKey>();
  readonly openCommit = output<void>();
  readonly openMore = output<HTMLElement | null>();

  protected readonly branchOpen = signal(false);
  protected readonly filterOpen = signal(false);
  protected readonly branchAnchor = signal<HTMLElement | null>(null);
  protected readonly filterAnchor = signal<HTMLElement | null>(null);

  protected readonly branchLabel = computed(() => {
    const branch = this.branch();
    return !branch || branch === "HEAD" ? this.translate.instant("harness.git.selector.detached") : branch;
  });

  protected readonly baseLabel = computed(() => {
    const base = this.base();
    const branch = this.branch();
    return base && base.name && base.name !== branch ? base.name : null;
  });

  /** Tooltip and accessible name of the branch button; keeps the base branch even when it is hidden at narrow widths. */
  protected readonly branchTitle = computed(() => {
    const base = this.baseLabel();
    const route = base ? `${base} → ${this.branchLabel()}` : this.branchLabel();
    const upstream = this.upstream();
    return upstream ? `${route} · ${upstream}` : route;
  });

  protected readonly aheadBehind = computed(() => {
    const ahead = this.ahead() ?? 0;
    const behind = this.behind() ?? 0;
    if (!this.upstream() || (ahead <= 0 && behind <= 0)) return null;
    return [ahead > 0 ? `↑${ahead}` : "", behind > 0 ? `↓${behind}` : ""].filter(Boolean).join(" ");
  });

  protected readonly branchItems = computed<IHarnessMenuItem[]>(() =>
    this.branches().map((row) => ({
      id: row.name,
      label: row.name,
      literal: true,
      checked: row.name === this.branch(),
    }))
  );

  protected readonly filterItems = computed<IHarnessMenuItem[]>(() => {
    const noBase = this.translate.instant("harness.git.filter.noBase");
    return GIT_FILTERS.map((id) => ({
      id,
      label: `harness.git.filter.${id}`,
      checked: id === this.filterKey(),
      ...(id === "branch" && !this.base() ? { disabled: true, title: noBase } : {}),
    }));
  });

  protected openBranch(event: Event): void {
    const anchor = event.currentTarget as HTMLElement;
    this.branchAnchor.set(anchor);
    this.filterOpen.set(false);
    this.branchOpen.set(!this.branchOpen());
  }

  protected openFilter(event: Event): void {
    const anchor = event.currentTarget as HTMLElement;
    this.filterAnchor.set(anchor);
    this.branchOpen.set(false);
    this.filterOpen.set(!this.filterOpen());
  }

  protected pickBranch(item: IHarnessMenuItem): void {
    this.branchOpen.set(false);
    if (item.id !== this.branch()) this.chooseBranch.emit(item.id);
  }

  protected pickFilter(item: IHarnessMenuItem): void {
    this.filterOpen.set(false);
    this.chooseFilter.emit(item.id as GitFilterKey);
  }
}
