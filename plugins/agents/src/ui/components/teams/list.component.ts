/**
 * @module harness-agents/ui/components/teams/list
 * @description The teams as tabs, the left position of the Teams tab.
 * @summary Search and rows of two lines: the name and how many agents the team has. The same class
 * map and host column as the agents list, with no initials. It reads the teams when drawn.
 */
import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, input, model } from "@angular/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsEmptyComponent } from "@decaf-ts/harness-core/ui";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import type { AgentHierarchyView } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import { isNoAnswerReason } from "../../helpers/values";
import { harnessAgentsListTheme } from "../list/theme";
import { AgentsTeamHeadingHandler } from "../../handlers/team-heading.handler";
import { DcfHarnessAgentsTeamsService } from "../../services/teams.service";

/**
 * @description Teams list (`ngx-decaf-harness-agents-team-list`)
 * @class DcfHarnessAgentsTeamListComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-team-list",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfInputFieldComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./list.component.html",
  styleUrl: "./list.component.scss",
  host: { class: "sticky top-3 block min-w-0 self-start max-sm:static" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsTeamListComponent implements IDecafComponent, OnInit {
  /** Theme override of the class map. */
  readonly theme = input<Record<string, unknown>>();
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-agents-team-list-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly state = inject(DcfHarnessAgentsTeamsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(TranslateService);
  protected readonly classes = harnessAgentsListTheme;

  constructor() {
    AgentsTeamHeadingHandler.state = this.state;
  }

  ngOnInit(): void {
    void this.state.ensureLoaded();
  }

  /** Teams on screen: the ones that match the search. */
  protected readonly teams = computed<readonly AgentHierarchyView[]>(() => this.state.visible());

  /** Reason of the failed read, in the language of the page: no answer is the translated sentence. */
  protected loadReason(message: string): string {
    return isNoAnswerReason(message) ? this.translate.instant("settings.failure.offline") : message;
  }

  /** Retry at the end of the alert line (below the text when the line has no room). */
  protected readonly retryButtons = computed(() => [
    {
      text: this.translate.instant("settings.retry"),
      fill: "outline" as const,
      handler: (): boolean => {
        void this.state.ensureLoaded();
        return false;
      },
    },
  ]);

  /** Updates the search with what is typed. */
  protected onSearch(event: unknown): void {
    const value = event && typeof event === "object" && "value" in event ? (event as { value?: unknown }).value : event;
    this.state.search.set(value === null || value === undefined ? "" : String(value));
  }

  /** Whether a team row is the current selection. */
  protected isCurrent(team: AgentHierarchyView): boolean {
    return team.id === this.state.selected()?.id;
  }

  /** Place of a team in the list on screen. */
  protected indexOf(team: AgentHierarchyView): number {
    return this.teams().findIndex((entry) => entry.id === team.id);
  }

  /** Arrows, Home and End move through the teams, as tabs do. */
  protected handleKey(event: KeyboardEvent, index: number): void {
    const entries = this.teams();
    const count = entries.length;
    const target = {
      ArrowDown: (index + 1) % count,
      ArrowRight: (index + 1) % count,
      ArrowUp: (index - 1 + count) % count,
      ArrowLeft: (index - 1 + count) % count,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (target === undefined || target < 0 || target >= count) return;
    event.preventDefault();
    const next = entries[target];
    void this.state.requestSelect(next);
    setTimeout(() =>
      this.host.nativeElement
        .querySelector<HTMLElement>(`[data-hierarchy-id="${next.id}"] button`)
        ?.focus()
    );
  }
}
