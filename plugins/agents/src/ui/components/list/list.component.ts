/**
 * @module harness-agents/ui/components/list
 * @description The agents as tabs, the left position of the agents section.
 * @summary Groups by department, by name inside, with initials, name and state of each agent (a dot
 * and its words), the search over name, role, description and department, and the loading, error and
 * empty states. The host stays in view while the page scrolls; the rows scroll inside a box under the
 * search. It reads the agents when drawn and hands the heading its buttons.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  model,
} from "@angular/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsEmptyComponent } from "@decaf-ts/harness-core/ui";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { AgentsHeadingHandler } from "../../handlers/heading.handler";
import { groupAgents, searchAgents, type AgentGroup } from "../../helpers/list";
import { followTheme } from "../../helpers/theme";
import { initialsOf, isNoAnswerReason, textOf } from "../../helpers/values";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { harnessAgentsListTheme, type IHarnessAgentsListTheme } from "./theme";

/**
 * @description Agents list (`ngx-decaf-harness-agents-list`)
 * @class DcfHarnessAgentsListComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-list",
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
export class DcfHarnessAgentsListComponent implements IDecafComponent, OnInit {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessAgentsListTheme>>();
  protected readonly resolvedTheme = computed<IHarnessAgentsListTheme>(() =>
    mergeTheme<IHarnessAgentsListTheme>(harnessAgentsListTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-agents-list-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly state = inject(DcfHarnessAgentsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(TranslateService);

  /** The agents that match the search, grouped by department, in the order of the list. */
  protected readonly groups = computed<readonly AgentGroup[]>(() =>
    groupAgents(searchAgents(this.state.agents(), this.state.search()))
  );
  protected readonly initials = initialsOf;

  constructor() {
    followTheme(this.enableDarkMode);
    // The New agent button over the frame is of this state.
    AgentsHeadingHandler.state = this.state;
  }

  /** Reads the agents. */
  ngOnInit(): void {
    void this.state.load();
  }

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
        void this.state.load();
        return false;
      },
    },
  ]);

  /** Updates the search with what is typed. */
  protected onSearch(event: unknown): void {
    this.state.search.set(textOf(event));
  }

  /** Name of a group: the department, or the text for those with none. */
  protected groupLabel(group: AgentGroup): string {
    return group.department || "agents.list.department.none";
  }

  /** Whole name of an agent, for its tooltip. */
  protected nameOf(agent: AgentProfileView): string {
    return agent.name;
  }

  /** Publication state of an agent. */
  protected stateOf(agent: AgentProfileView): string {
    return this.state.stateOf(agent);
  }

  /** Place of an agent in the flat order of the list. */
  protected indexOf(agent: AgentProfileView): number {
    return this.state.ordered().findIndex((entry) => entry.id === agent.id);
  }

  /** Arrows, Home and End move through the agents, as tabs do. */
  protected handleKey(event: KeyboardEvent, index: number): void {
    const entries = this.state.ordered();
    const count = entries.length;
    const target = {
      ArrowDown: (index + 1) % count,
      ArrowRight: (index + 1) % count,
      ArrowUp: (index - 1 + count) % count,
      ArrowLeft: (index - 1 + count) % count,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (target === undefined || target < 0) return;
    event.preventDefault();
    const { id } = entries[target];
    this.state.select(id);
    setTimeout(() =>
      this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="agents-row-${id}"] button`)?.focus()
    );
  }
}
