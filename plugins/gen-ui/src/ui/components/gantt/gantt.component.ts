import { Component, computed, inject, input, linkedSignal, model } from '@angular/core';
import { Dynamic, generateRandomValue } from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { DcfGanttComponent, type GanttConfig, type GanttTaskSelectionEvent } from '@decaf-ts/for-angular/gantt';
import { GenuiI18nService } from '../../services/genui-i18n';
import { ganttRows, type IGanttTaskRow } from '../../helpers/gantt-rows';
import { type GenuiBlockState } from '../../helpers/render-context';
import { type GenuiNode } from '../../helpers/types/node';
import type { IDcfHarnessGenUiGanttTheme } from './theme';
import { dcfHarnessGenUiGanttTheme } from './theme';

/** How the library Gantt reads an {@link IGanttTaskRow}. */
const CONFIG: GanttConfig<IGanttTaskRow> = {
  id: (task) => task.id,
  title: (task) => task.label,
  start: (task) => task.start,
  end: (task) => task.end,
  group: (task) => task.group,
  progress: (task) => task.progress,
  milestone: (task) => task.milestone,
  color: (task) => task.color,
  tooltip: (task) => task.hint,
  editable: () => false,
};

/**
 * @description Draws a `gantt` node with the Gantt of the library, read-only.
 * @summary {@link ganttRows} gives the tasks and the scale of one chart per time format. Selecting a task sends its action; a task
 * without one shows its hint under the chart. The library Gantt is used only inside `@defer`, so its
 * engine is not read until a Gantt is drawn.
 * @class DcfHarnessGenUiGanttComponent
 * @example
 * ```html
 * <ngx-decaf-harness-gen-ui-gantt [node]="node" [state]="state" />
 * ```
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-gen-ui-gantt',
  templateUrl: './gantt.component.html',
  styleUrl: './gantt.component.scss',
  imports: [DcfGanttComponent],
  standalone: true,
})
export class DcfHarnessGenUiGanttComponent implements IDecafComponent {
  /** Tailwind class slots. */
  readonly theme: IDcfHarnessGenUiGanttTheme = dcfHarnessGenUiGanttTheme;
  private readonly i18n = inject(GenuiI18nService);

  /** @description The `gantt` node. */
  readonly node = input.required<GenuiNode>();
  /** @description Block state used to fire task actions. */
  readonly state = input.required<GenuiBlockState>();
  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-genui-gantt-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the library Gantt follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => `${this.theme.root} ${this.className()}`.trim());
  /** @description Title of the node. */
  readonly title = computed(() => (this.node() as { title?: string }).title);
  /** @description Tasks and charts of the node. */
  readonly data = computed(() => ganttRows(this.node()));
  /**
   * @description One entry per library Gantt, with its accessible name; a chart past the first is named after its
   * groups. A clock chart also carries its first and last instant, so it shows its one day; else `null`, the
   * library margin. None when the span is past what the library can draw or a date is one it misreads.
   */
  readonly charts = computed(() => {
    const name = this.title() || this.t('block.gantt');
    const { charts, tooWide, misread } = this.data();
    return (tooWide || misread ? [] : charts).map((chart, index) => {
      const groups = [...new Set(chart.rows.flatMap((row) => row.group ?? []))].join(', ');
      const clock = chart.scale === 'hour' && chart.rows.length > 0;
      return {
        ...chart,
        label: index === 0 ? name : `${name}: ${groups || index + 1}`,
        start: clock ? new Date(Math.min(...chart.rows.map((row) => row.start.getTime()))) : null,
        end: clock ? new Date(Math.max(...chart.rows.map((row) => row.end.getTime()))) : null,
      };
    });
  });
  /** @description Field accessors of the library Gantt. */
  readonly config = CONFIG;
  /** @description Hint of the selected task that has no action, `null` when there is none to show. */
  readonly hint = linkedSignal<GenuiNode, string | null>({ source: this.node, computation: () => null });

  /**
   * @description Send the action of the selected task, else show its hint.
   * @param {GanttTaskSelectionEvent<IGanttTaskRow>} event The selection of the library Gantt.
   * @returns {void}
   */
  select({ task }: GanttTaskSelectionEvent<IGanttTaskRow>): void {
    this.hint.set(task.action === null ? task.hint : null);
    if (task.action === null) return;
    this.state().fire(task.action, {
      type: 'gantt',
      label: task.label,
      ...task.source,
      ...(task.group === null ? {} : { group: task.group }),
    });
  }

  /**
   * @description Localize a UI key.
   * @param {string} key The dictionary key.
   * @returns {string} The localized text.
   */
  t(key: Parameters<GenuiI18nService['t']>[0]): string {
    return this.i18n.t(key);
  }
}
