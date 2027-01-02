import { NgStyle } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  linkedSignal,
  model,
  signal,
  untracked,
} from '@angular/core';
import {
  AngularEngineKeys,
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCardComponent,
  DcfCheckboxComponent,
  DcfImageComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfPasswordFieldComponent,
  DcfRadioComponent,
  DcfProgressComponent,
  DcfRangeComponent,
  DcfSelectComponent,
  DcfTabComponent,
  DcfTextAreaComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { DcfHarnessChatCodeBlockComponent, DcfHarnessGitArtifactDiffComponent } from '@decaf-ts/harness-core/ui/common';
import {
  DcfApexBarChartComponent,
  DcfApexLineChartComponent,
  DcfApexPieChartComponent,
  DcfApexRadialChartComponent,
} from '@decaf-ts/for-angular/charts';
import type {
  GenuiNodeBlockBg,
  GenuiNodeButtonTone,
  GenuiNodeCardTone,
  GenuiNodeStepState,
  GenuiNodeTextSize,
  GenuiNodeTextTone,
  IGenuiNodeTheme,
} from './theme';
import { genuiNodeTheme } from './theme';
import { GenuiI18nService } from '../../services/genui-i18n';
import { distinctLabels, KIT_SERIES, markColors, paintRows, seriesRows } from '../../helpers/chart-view';
import { GENUI_LIMITS } from '../../../shared/genui/runtime/limits';
import { isTableGroupHeaderRow } from '../../../shared/genui/table-details';
import {
  groupTableSections,
  sortTableSections,
  tableEntries,
  viewTableSections,
  type TableEntry,
  type TableSectionView,
  type TableSort,
} from './table';
import { formatMoneyCell, guessMoneySeparators, type GenuiBlockState } from '../../helpers/render-context';
import { safeHref, safeMediaSrc } from '../../helpers/sanitize';
import { type GenuiChartDatum, type GenuiTable } from '../../helpers/types/data';
import { type GenuiComputedRef } from '../../helpers/types/spec';
import { type GenuiNode } from '../../helpers/types/node';
import { type GenuiQuizOption } from '../../helpers/types/inputs';
import { DcfHarnessGenUiDiagramComponent } from '../diagram/diagram.component';
import { DcfHarnessGenUiFileTreeComponent } from '../file-tree/file-tree.component';
import { DcfHarnessGenUiIconComponent } from '../icon/icon.component';
import { DcfHarnessGenUiMapComponent } from '../map/map.component';
import { DcfHarnessGenUiMermaidComponent } from '../mermaid/mermaid.component';
import { DcfHarnessGenUiPlotComponent } from '../plot/plot.component';
import { DcfHarnessGenUiPopoverComponent } from '../popover/popover.component';
import { DcfHarnessGenUiScene3dComponent } from '../scene3d/scene3d.component';
import { DcfHarnessGenUiSvgComponent } from '../svg/svg.component';
import { DcfHarnessGenUiVisualComponent } from '../visual/visual.component';
import { isNodeEnabled, isNodeVisible } from '../../../shared/genui/conditions';
import { DcfHarnessGenUiGanttComponent } from '../gantt/gantt.component';
import { DcfHarnessGenUiScheduleComponent } from '../schedule/schedule.component';
import { DcfHarnessGenUiSocialPostComponent } from '../social-post/social-post.component';
import { DcfHarnessGenUiChartComponent } from '../chart/chart.component';

interface QuizGrade {
  correct: boolean;
  score: number;
  total: number;
  results: boolean[];
}

/** Loose view of a validated node for class helpers and event handlers. */
interface LooseNode extends Record<string, unknown> {
  type?: string;
  size?: string;
  tone?: string;
  align?: string;
  center?: boolean;
  mono?: boolean;
  wrap?: boolean;
  justify?: string;
  flat?: boolean;
  variant?: string;
  dir?: string;
  label?: string;
  id?: string;
  group?: string;
  action?: string;
  options?: unknown[];
  mode?: string;
  rows?: number;
  full?: boolean;
  small?: boolean;
  placeholder?: string;
  inputType?: string;
  checked?: boolean;
  min?: number;
  max?: number;
  step?: number;
  value?: unknown;
  recommended?: boolean;
  disabled?: boolean;
  correct?: boolean;
  selected?: number;
  horizontal?: boolean;
}

/** Keys declared by any member of the {@link GenuiNode} union. */
type KeysOfUnion<T> = T extends unknown ? keyof T : never;
// The server guard validates every node; the template switch reads fields loosely across all
// node kinds, so the view declares every union key without an index signature (which would trip
// noPropertyAccessFromIndexSignature in the app's strict template check). eslint-disable-next-line
type GenuiNodeView = { [K in KeysOfUnion<GenuiNode>]?: any };

/**
 * @description Renders one GenUI node and its children
 * @summary The component's template switches on `node.type` across the whole
 * whitelisted vocabulary, delegating heavy visual nodes to the engine
 * components. It reads conditions and field values from {@link GenuiBlockState},
 * applies sanitizers to links/media, and fires model-defined actions through
 * `state.fire`. Template helper methods intentionally accept loose shapes
 * because the server guard, not the renderer, performs full validation.
 *
 * The component renders through an external template and stylesheet, takes its
 * Tailwind class slots from {@link genuiNodeTheme}, implements {@link IDecafComponent},
 * carries `@Dynamic()` so the engine registry can render it by tag, and follows
 * the media service's dark palette through
 * {@link AngularEngineKeys.DARK_PALETTE_CLASS}. Cards, progress, charts,
 * code, diff and native controls render through the library components; the
 * chart, code and diff ones are deferred, so no chart engine is read at start. The stylesheet keeps only the `:host`
 * geometry.
 * @class DcfHarnessGenUiNodeComponent
 * @example
 * ```html
 * <ngx-decaf-harness-gen-ui-node [node]="node" [state]="state" [depth]="0" />
 * ```
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-gen-ui-node',
  templateUrl: './node.component.html',
  styleUrl: './node.component.scss',
  imports: [
    NgStyle,
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCardComponent,
    DcfCheckboxComponent,
    DcfHarnessGitArtifactDiffComponent,
    DcfHarnessChatCodeBlockComponent,
    DcfApexBarChartComponent,
    DcfApexLineChartComponent,
    DcfApexPieChartComponent,
    DcfApexRadialChartComponent,
    DcfImageComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfPasswordFieldComponent,
    DcfProgressComponent,
    DcfRadioComponent,
    DcfRangeComponent,
    DcfSelectComponent,
    DcfTabComponent,
    DcfTextAreaComponent,
    forwardRef(() => DcfHarnessGenUiNodeComponent),
    DcfHarnessGenUiDiagramComponent,
    DcfHarnessGenUiChartComponent,
    DcfHarnessGenUiFileTreeComponent,
    DcfHarnessGenUiIconComponent,
    DcfHarnessGenUiMapComponent,
    DcfHarnessGenUiMermaidComponent,
    DcfHarnessGenUiPlotComponent,
    DcfHarnessGenUiPopoverComponent,
    DcfHarnessGenUiScene3dComponent,
    DcfHarnessGenUiSvgComponent,
    DcfHarnessGenUiVisualComponent,
    DcfHarnessGenUiScheduleComponent,
    DcfHarnessGenUiGanttComponent,
    DcfHarnessGenUiSocialPostComponent,
  ],
  standalone: true,
})
export class DcfHarnessGenUiNodeComponent implements IDecafComponent {
  /** Tailwind class slots of the node renderer. */
  readonly theme: IGenuiNodeTheme = genuiNodeTheme;
  /** @description Title padding of the small step, which `ngx-decaf-card` gives only to the body. */
  readonly cardThemeOverride = { titleWrap: this.theme.cardTitleWrap };
  private readonly i18n = inject(GenuiI18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** @description Node to render. */
  readonly node = input.required<GenuiNode>();
  /** @description Reactive block state shared by the subtree. */
  readonly state = input.required<GenuiBlockState>();
  /** @description Current nesting depth, checked against the render limit. */
  readonly depth = input<number>(0);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-genui-node-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => `${this.theme.root} ${this.className()}`.trim());

  /**
   * @description Loose record view of a node for the class helpers.
   * @param {GenuiNode} node - The node to inspect.
   * @return {LooseNode} The same node as a loose record.
   */
  private loose(node: GenuiNode): LooseNode {
    return node as unknown as LooseNode;
  }

  /**
   * @description Build a uid-derived control id.
   * @param {string} key - Stable suffix naming the control.
   * @return {string} The unique control id.
   */
  fieldId(key: string): string {
    return `${this.uid()}-${key}`;
  }

  /**
   * @description Extract the value carried by a library field event detail or a native event.
   * @param {unknown} value - The event detail (`{ value }`), native event or bare value.
   * @return {unknown} The extracted value.
   */
  private detailValue(value: unknown): unknown {
    if (value && typeof value === 'object') {
      if ('value' in value) return (value as { value?: unknown }).value;
      const target = (value as { target?: unknown }).target;
      if (target && typeof target === 'object' && 'value' in target) {
        return (target as { value?: unknown }).value;
      }
    }
    return value;
  }

  /**
   * @description Extract a boolean checked state from a checkbox/switch event detail or native event.
   * @param {unknown} value - The event detail (`{ value }`), native event or bare value.
   * @return {boolean} The checked state.
   */
  private checkedValue(value: unknown): boolean {
    if (value && typeof value === 'object' && 'target' in value) {
      return Boolean((value as { target?: HTMLInputElement }).target?.checked);
    }
    const raw = this.detailValue(value);
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') return raw === 'true';
    return false;
  }

  /**
   * @description Compose the text node classes from its size, tone, alignment and mono flags.
   * @param {GenuiNode} node - The text node.
   * @return {string} The composed Tailwind classes.
   */
  textClass(node: GenuiNode): string {
    const raw = this.loose(node);
    const size = String(raw.size ?? 'body') as GenuiNodeTextSize;
    const tone = raw.tone ? (String(raw.tone) as GenuiNodeTextTone) : null;
    const parts: string[] = [
      this.theme.text,
      this.theme.textSizes[size] ?? this.theme.textSizes.body,
    ];
    const toneClass = tone ? (this.theme.textTones[tone] ?? '') : '';
    const sizeMuted = size === 'muted' || size === 'caption';
    if (toneClass && tone !== 'muted') parts.push(toneClass);
    else if (toneClass || sizeMuted) parts.push(this.theme.textMuted);
    const align = raw.align === 'center' || raw.center ? 'center' : raw.align === 'right' ? 'right' : null;
    if (align) parts.push(this.theme.textAlign[align]);
    if (raw.mono) parts.push(this.theme.textMono);
    return parts.filter(Boolean).join(' ');
  }

  /**
   * @description Compose the row node classes from its wrap and justify settings.
   * @param {GenuiNode} node - The row node.
   * @return {string} The composed Tailwind classes.
   */
  rowClass(node: GenuiNode): string {
    const raw = this.loose(node);
    const justify = String(raw.justify ?? 'start') as 'start' | 'center' | 'end' | 'between';
    return [this.theme.row, raw.wrap ? this.theme.rowWrap : '', this.theme.rowJustify[justify] ?? '']
      .filter(Boolean)
      .join(' ');
  }

  /**
   * @description Classes added to `ngx-decaf-card` for the flat, tone and accent settings of the node.
   * @param {GenuiNode} node - The card node.
   * @return {string} The composed Tailwind classes, `''` for the plain card of the library.
   */
  cardClass(node: GenuiNode): string {
    const raw = this.loose(node);
    const tone = this.theme.cardTones[raw.tone as GenuiNodeCardTone] ?? '';
    const accent = (raw as { accent?: unknown }).accent ? this.theme.cardAccent : '';
    return [raw.flat === true ? this.theme.cardFlat : '', tone, accent].filter(Boolean).join(' ');
  }

  /**
   * @description Pick the stat value typography for the default or hero size.
   * @param {GenuiNode} node - The stat node.
   * @return {string} The value classes.
   */
  statValueClass(node: GenuiNode): string {
    return this.loose(node).size === 'hero' ? this.theme.statValueHero : this.theme.statValue;
  }

  /**
   * @description Pick the arrow shaft orientation from the node direction.
   * @param {GenuiNode} node - The arrow node.
   * @return {string} The shaft classes.
   */
  arrowShaftClass(node: GenuiNode): string {
    return this.loose(node).dir === 'right' ? this.theme.arrowShaftRight : this.theme.arrowShaftDown;
  }

  /**
   * @description Compose the background classes of one blocks-matrix cell.
   * @param {{ variant?: string }} row - The matrix row carrying the variant.
   * @param {unknown} cell - The cell value, optionally carrying a tone.
   * @return {string} The composed Tailwind classes.
   */
  blockCellClass(row: { variant?: string; cells: unknown[]; color?: string }, cell: unknown): string {
    const variant = String(row.variant ?? 'fill');
    let bg: GenuiNodeBlockBg;
    if (variant === 'outline') bg = 'outline';
    else if (variant === 'plain') bg = 'plain';
    else {
      const tone =
        cell !== null && typeof cell === 'object'
          ? ((cell as { tone?: string }).tone ?? null)
          : null;
      bg = (tone ?? 'fill') as GenuiNodeBlockBg;
      if (!(bg in this.theme.blocksCellBg)) bg = 'fill';
    }
    return `${this.theme.blocksCell} ${this.theme.blocksCellBg[bg]}`;
  }

  /**
   * @description Pick the table wrapper classes for the wrap setting.
   * @param {GenuiNode} node - The table node.
   * @return {string} The wrapper classes.
   */
  tableWrapClass(node: GenuiNode): string {
    return this.loose(node).wrap ? this.theme.tableWrapProse : this.theme.tableWrap;
  }

  /**
   * @description Pick the step dot classes for a step state.
   * @param {GenuiNodeStepState} state - The step state.
   * @return {string} The dot classes.
   */
  stepDotClass(state: GenuiNodeStepState): string {
    if (state === 'done') return this.theme.stepsDotDone;
    if (state === 'current') return this.theme.stepsDotCurrent;
    return this.theme.stepsDot;
  }

  /**
   * @description Compose the quiz option classes from the selection and grade state.
   * @param {GenuiQuizOption} option - The quiz option.
   * @param {number} index - The option index.
   * @return {string} The option button classes.
   */
  quizOptionClass(option: GenuiQuizOption, index: number): string {
    const graded = this.grade();
    if (graded !== null) {
      if (option.correct === true) return this.theme.quizOptionCorrect;
      if (this.quizChoice() === index) return this.theme.quizOptionWrong;
    } else if (this.quizChoice() === index) {
      return this.theme.quizOptionSelected;
    }
    return this.theme.quizOption;
  }

  /**
   * @description Pick the quiz result colour classes from the current grade.
   * @return {string} The result colour classes (`''` before grading).
   */
  quizResultToneClass(): string {
    const graded = this.grade();
    if (graded === null) return this.theme.quizResultTones.default;
    return graded.correct
      ? this.theme.quizResultTones.correct
      : this.theme.quizResultTones.incorrect;
  }

  /**
   * @description Compose the choice option classes from the current selection.
   * @param {{ label: string }} item - The choice entry.
   * @return {string} The choice button classes.
   */
  choiceItemClass(item: { label: string }): string {
    return this.isChosen(item.label) ? this.theme.choicesItemSelected : this.theme.choicesItem;
  }

  /**
   * @description Compose a button's classes from its tone, size and full-width flag.
   * @param {GenuiNodeButtonTone|string} tone - The button tone.
   * @param {boolean} [small] - Whether the small size applies.
   * @param {boolean} [full] - Whether the button fills its container.
   * @return {string} The composed Tailwind classes.
   */
  buttonClass(tone: GenuiNodeButtonTone | string, small = false, full = false): string {
    const toneKey = (tone in this.theme.buttonTones ? tone : 'primary') as GenuiNodeButtonTone;
    return [
      this.theme.button,
      small ? this.theme.buttonSizes.small : this.theme.buttonSizes.default,
      this.theme.buttonTones[toneKey],
      full ? 'w-full' : '',
    ]
      .filter(Boolean)
      .join(' ');
  }

  /**
   * @description Compose the button node classes from its tone, full and small settings.
   * @param {GenuiNode} node - The button node.
   * @return {string} The composed Tailwind classes.
   */
  nodeButtonClass(node: GenuiNode): string {
    const raw = this.loose(node);
    return this.buttonClass(String(raw.tone ?? 'primary'), raw.small === true, raw.full === true);
  }

  /**
   * @description Compose the segmented control option classes from the current selection.
   * @param {string} option - The option label.
   * @return {string} The option button classes.
   */
  segmentedOptionClass(option: string): string {
    const raw = this.loose(this.node());
    const current = this.fieldValue(raw.id) || raw.value;
    return current === option ? this.theme.segmentedActive : this.theme.segmentedOption;
  }

  /**
   * @description Whether a segmented option is the current selection.
   * @param {string} option - The option label.
   * @return {boolean} Selection state.
   */
  segmentedActive(option: string): boolean {
    const raw = this.loose(this.node());
    const current = this.fieldValue(raw.id) || raw.value;
    return current === option;
  }

  /**
   * @description Build the select options for a select node, including the empty placeholder.
   * @param {GenuiNode} node - The select node.
   * @return {Array<{ value: string; text: string }>} The select options.
   */
  selectOptions(node: GenuiNode): { value: string; text: string }[] {
    const options = Array.isArray(this.loose(node).options) ? (this.loose(node).options as unknown[]) : [];
    return [
      { value: '', text: '—' },
      ...options.map((option) => ({ value: String(option), text: String(option) })),
    ];
  }

  /**
   * @description Current select value, falling back to the authored default option index.
   * @param {GenuiNode} node - The select node.
   * @return {string} The current value.
   */
  selectValue(node: GenuiNode): string {
    const raw = this.loose(node);
    const current = this.fieldValue(raw.id);
    if (current !== '') return current;
    const options = Array.isArray(raw.options) ? raw.options : [];
    if (typeof raw.selected === 'number' && options[raw.selected] !== undefined) {
      return String(options[raw.selected]);
    }
    return '';
  }

  /**
   * @description Accessible name of a select node when it carries no visible label.
   * @param {GenuiNode} node - The select node.
   * @return {string} The placeholder/accessible name.
   */
  selectPlaceholder(node: GenuiNode): string {
    const raw = this.loose(node);
    const label = typeof raw.label === 'string' && raw.label ? raw.label : null;
    if (label) return label;
    return typeof raw.id === 'string' && raw.id ? raw.id : '—';
  }

  /**
   * @description Build the radio options for a radio node.
   * @param {GenuiNode} node - The radio node.
   * @return {Array<{ value: string; text: string }>} The radio options.
   */
  radioOptions(node: GenuiNode): { value: string; text: string }[] {
    const options = Array.isArray(this.loose(node).options) ? (this.loose(node).options as unknown[]) : [];
    return options.map((option) => ({ value: String(option), text: String(option) }));
  }

  /**
   * @description Current selected value of a radio node (grouped or local).
   * @param {GenuiNode} node - The radio node.
   * @return {string} The selected option label, or `""`.
   */
  radioValue(node: GenuiNode): string {
    const raw = this.loose(node);
    if (typeof raw.group === 'string') return this.answerValue(raw.group, '');
    const local = this.localRadio();
    if (local !== null) return local;
    const options = Array.isArray(raw.options) ? raw.options : [];
    const index = this.defaultSelected();
    return index >= 0 && options[index] !== undefined ? String(options[index]) : '';
  }

  /**
   * @description Native radio group name: the authored group or the instance-unique field id.
   * @param {GenuiNode} node - The radio node.
   * @return {string} The radio input name.
   */
  radioName(node: GenuiNode): string {
    const group = this.loose(node).group;
    return typeof group === 'string' && group !== '' ? group : this.fieldId('radio');
  }

  /**
   * @description Storage key of a date node (or one end of a range).
   * @param {GenuiNode} node - The date-picker node.
   * @param {string} [suffix] - Suffix such as `.start` / `.end`.
   * @return {string} The field storage key.
   */
  dateKey(node: GenuiNode, suffix = ''): string {
    const id = this.loose(node).id;
    return `${typeof id === 'string' && id !== '' ? id : 'date'}${suffix}`;
  }

  /**
   * @description Accessible label of a date node (or one end of a range).
   * @param {GenuiNode} node - The date-picker node.
   * @param {string} [suffix] - `'.start'` or `'.end'` for a range.
   * @return {string} The accessible label.
   */
  dateLabel(node: GenuiNode, suffix = ''): string {
    const label = this.loose(node).label;
    const base = typeof label === 'string' && label !== '' ? label : null;
    if (suffix === '.start') return base ? `${base} (start)` : 'start date';
    if (suffix === '.end') return base ? `${base} (end)` : 'end date';
    return base ?? 'date';
  }

  /**
   * @description Numeric slider value for a slider node.
   * @param {GenuiNode} node - The slider node.
   * @return {number} The current numeric value.
   */
  sliderValue(node: GenuiNode): number {
    const raw = this.loose(node);
    const current = this.fieldValue(raw.id) || (raw.value ?? raw.min ?? 0);
    const parsed = Number(current);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  /**
   * @description Pick the comparison container classes for the mode setting.
   * @param {GenuiNode} node - The compare node.
   * @return {string} The container classes.
   */
  compareClass(node: GenuiNode): string {
    return this.loose(node).mode === 'stack' ? this.theme.compareStack : this.theme.compareSide;
  }

  /**
   * @description What the field named by the `filter` of a chart, a table or a list shows, in lower case: its value, or its
   * preset when it is empty, as the control does; `''` for nothing to filter.
   */
  readonly filterText = computed(() => {
    const id = (this.node() as { filter?: unknown }).filter;
    const fields = this.state().fields();
    if (typeof id !== 'string') return '';
    const written = Object.hasOwn(fields, id) ? fields[id] : '';
    return String(written || (this.state().presets().get(id) ?? '')).trim().toLowerCase();
  });
  /** @description Series colours of the kit in the current scheme. */
  private readonly chartKit = computed(
    () => KIT_SERIES[this.enableDarkMode() && this.mediaService.isDarkModeSignal() ? 'dark' : 'light']
  );
  /** @description The series of a chart of bars or lines, `null` for one that has only `data`; a donut never has series. */
  private readonly chartSeries = computed(() => {
    const raw = this.loose(this.node()) as LooseNode & { kind?: string; series?: unknown; palette?: unknown };
    if (raw.kind === 'donut' || !Array.isArray(raw.series) || raw.series.length === 0) return null;
    const needle = this.filterText();
    return seriesRows(
      raw.series,
      raw.palette,
      (value) => this.chartValue(value),
      this.chartKit(),
      (label) => String(label).toLowerCase().includes(needle)
    );
  });
  /**
   * @description Rows of the chart node, a category each (one by series when it has `series`), stable while its data and
   * computed values do not change.
   */
  readonly chartRows = computed((): { label: string; value: number | null; color?: string; series?: string }[] => {
    const series = this.chartSeries();
    if (series) return series.rows;
    const needle = this.filterText();
    const rows = this.chartData(this.node()).filter((row) => String(row.label).toLowerCase().includes(needle));
    // A slice is drawn by row; a bar or a point is drawn by category, so each row needs its own.
    if ((this.loose(this.node()) as LooseNode & { kind?: string }).kind === 'donut') return rows;
    const labels = distinctLabels(rows.map((row) => row.label));
    return rows.map((row, index) => ({ ...row, label: labels[index]! }));
  });
  /** @description Configuration and colours of the chart node, the colours the spec gives included. */
  private readonly chartDrawing = computed(() => {
    const raw = this.loose(this.node()) as LooseNode & { kind?: string; stacked?: boolean; palette?: unknown };
    const series = this.chartSeries();
    if (series) {
      const line = raw.kind === 'line';
      const shape = line ? { area: series.count === 1 } : { horizontal: raw.horizontal === true, stack: raw.stacked === true };
      const legend = !line || series.count > 1;
      return {
        config: { xField: 'label', yField: 'value', seriesField: 'series', legend, ...shape },
        colors: series.colors,
        keys: line ? series.lone : undefined,
      };
    }
    const rows = this.chartRows();
    const palette: string[] = Array.isArray(raw.palette) ? raw.palette : [];
    // A slice takes the colour of its place in the palette; the bars or the line are one series, so the first one.
    const colors = rows.map((row, index) => row.color ?? palette[raw.kind === 'donut' ? index % palette.length : 0]);
    const kit = this.chartKit();
    if (raw.kind === 'donut') {
      return { config: { nameField: 'label', valueField: 'value', donut: true }, colors: markColors(colors, kit) };
    }
    const axes = { xField: 'label', yField: 'value' };
    // A line has one colour; the ones of its points are listed under it, and so is a point alone, which has no line.
    if (raw.kind === 'line') {
      const keys = rows
        .filter((row) => Boolean(row.color) || rows.length === 1)
        .map((row) => ({ label: row.label.trim(), value: row.value, color: row.color ?? palette[0] ?? kit[0] }));
      return { config: { ...axes, area: true }, colors: palette.length ? [palette[0]!] : undefined, keys };
    }
    if (palette.length && !rows.some((row) => row.color)) {
      return { config: { ...axes, horizontal: raw.horizontal === true }, colors: [palette[0]!] };
    }
    const painted = paintRows(rows, 'label', colors, kit);
    return { config: { ...axes, horizontal: raw.horizontal === true, ...painted?.config }, colors: painted?.colors };
  });
  /** @description Series colors of the chart when the spec colours a datum; else `undefined`, the kit palette. */
  readonly chartColors = computed(() => this.chartDrawing().colors);
  /** @description Configuration of the `ngx-decaf-apex-*-chart` of the chart node. */
  readonly chartConfig = computed(() => this.chartDrawing().config);
  /** @description Points a line chart cannot show, listed under it: the coloured ones, and the ones between two gaps. */
  readonly chartKeys = computed(() => this.chartDrawing().keys ?? []);
  /** @description Value of the progress node, held from 0 to 100. */
  readonly progressValue = computed(() => Math.min(100, Math.max(0, Number(this.loose(this.node()).value ?? 0) || 0)));
  /** @description Single row of the progress ring. */
  readonly ringRows = computed(() => {
    const raw = this.loose(this.node());
    return [{ name: String(raw.label ?? this.t('block.progress')), value: this.progressValue() }];
  });

  /** @description Whether the Apex chart or ring of the current node failed to draw. */
  readonly chartFailed = linkedSignal({ source: this.node, computation: () => false });

  /** @description Active tab index for tabs/radio nodes. */
  readonly tabIndex = signal(0);
  /** @description Selected quiz option index. */
  readonly quizChoice = signal<number | null>(null);
  /** @description Local quiz grade after submission. */
  readonly grade = signal<QuizGrade | null>(null);
  /** @description Selected labels for a choices node. */
  readonly selectedChoices = signal<string[]>([]);
  /** @description Open accordion/detail panels by index. */
  readonly openPanels = signal<ReadonlySet<number>>(new Set<number>());
  /** @description Sort of a table node chosen by clicking its header; `null` when none was clicked. */
  readonly tableSort = signal<TableSort | null>(null);
  /** @description Original row indexes of the folded group header rows of a table. */
  readonly tableCollapsedGroups = signal<ReadonlySet<number>>(new Set<number>());
  /** @description Original row indexes of the table rows whose details are open. */
  readonly tableOpenDetails = signal<ReadonlySet<number>>(new Set<number>());
  /** @description Key of the most recently copied value. */
  readonly copied = signal<string | null>(null);

  /**
   * @description Localize a UI key
   * @param {string} key The dictionary key.
   * @param {Record<string, string|number>} [params] Placeholder values.
   * @returns {string} The localized text.
   */
  t(key: Parameters<GenuiI18nService['t']>[0], params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }

  /**
   * @description Re-type an unknown value as a node for template use
   * @param {unknown} node The value.
   * @returns {GenuiNode} The same value typed as a node.
   */
  asNode(node: unknown): GenuiNode {
    return node as GenuiNode;
  }

  /**
   * @description Map a callout tone onto the `ngx-decaf-alert` color palette
   * @summary `error` becomes `danger` (the alert vocabulary) and an absent tone falls back to `info`.
   * @param {GenuiNode} node The callout node.
   * @returns {string} The alert color.
   */
  calloutColor(node: GenuiNode): 'info' | 'success' | 'warning' | 'danger' {
    switch ((node as unknown as { tone?: string }).tone) {
      case 'success':
        return 'success';
      case 'warning':
        return 'warning';
      case 'error':
        return 'danger';
      default:
        return 'info';
    }
  }

  /**
   * @description Map a badge tone onto the `ngx-decaf-badge` color palette
   * @summary `accent` becomes `primary`, `warn` becomes `warning` and `danger` becomes `error`.
   * @param {GenuiNode} node The badge node.
   * @returns {string} The badge color.
   */
  badgeColor(node: GenuiNode): 'primary' | 'success' | 'warning' | 'error' {
    switch ((node as unknown as { tone?: string }).tone) {
      case 'success':
        return 'success';
      case 'warn':
        return 'warning';
      case 'danger':
        return 'error';
      default:
        return 'primary';
    }
  }

  /**
   * @description Adapt a tabs node to the `ngx-decaf-tab` item list
   * @summary The gen-ui `label` becomes the tab `title`; the tab component resolves titles through
   * the translation pipe, which returns the authored label unchanged when no key exists.
   * @param {GenuiNode} node The tabs node.
   * @returns {Array<{title: string}>} One item per authored tab.
   */
  tabItems(node: GenuiNode): { title: string }[] {
    const tabs = (node as unknown as { tabs?: { label?: string }[] }).tabs ?? [];
    return tabs.map((tab) => ({ title: tab.label ?? '' }));
  }

  // Loose view of the validated node for the template switch.
  /**
   * @description Loose view of the current node for the template switch
   * @returns {GenuiNodeView} The node as a loose optional-property view.
   */
  n(): GenuiNodeView {
    return this.node() as unknown as GenuiNodeView;
  }

  /**
   * @description Read the object children of a container node
   * @param {GenuiNode} node The container.
   * @returns {GenuiNode[]} Child nodes (empty for non-containers).
   */
  children(node: GenuiNode): GenuiNode[] {
    const items = (node as unknown as { items?: unknown }).items;
    return Array.isArray(items)
      ? (items.filter((item) => item !== null && typeof item === 'object' && 'type' in item) as GenuiNode[])
      : [];
  }

  /**
   * @description Read list entries without narrowing their shapes, only those with the text of the `filter` field
   * @param {GenuiNode} node The list node.
   * @returns {Array<string|Object>} Entries.
   */
  listItems(node: GenuiNode): (string | { title: string; desc?: string } | GenuiNode)[] {
    const items = ((node as unknown as { items?: unknown }).items ?? []) as (
      string | { title: string; desc?: string } | GenuiNode
    )[];
    const needle = this.filterText();
    return needle === '' ? items : items.filter((item) => this.listText(item).toLowerCase().includes(needle));
  }

  /**
   * @description How many entries of a list or a table the filter left, `''` when there is no filter
   * @returns {string} The localized count.
   */
  filterCount(): string {
    if (this.filterText() === '') return '';
    const node = this.node();
    const list = (node as { type?: string }).type === 'list';
    const total = list ? ((node as unknown as { items?: unknown[] }).items ?? []).length : this.allTableRows(node).length;
    return this.t('filter.count', { shown: (list ? this.listItems(node) : this.tableRows(node)).length, total });
  }

  /**
   * @description Render a list entry as display text
   * @param {string|Object} item The entry.
   * @returns {string} Display text (empty for node entries).
   */
  listText(item: string | { title: string; desc?: string } | GenuiNode): string {
    if (typeof item !== 'object') return String(item);
    if ('type' in item) return '';
    return `${item.title}${item.desc === undefined ? '' : ` — ${item.desc}`}`;
  }

  /**
   * @description Narrow a list entry to a renderable node
   * @param {unknown} item The entry.
   * @returns {boolean} `true` when the entry is a node.
   */
  isNodeItem(item: unknown): item is GenuiNode {
    return typeof item === 'object' && item !== null && 'type' in item;
  }

  /**
   * @description Whether the node should render given current conditions
   * @param {GenuiNode} node The node.
   * @returns {boolean} Visibility result.
   */
  visible(node: GenuiNode): boolean {
    return isNodeVisible(node, this.state().conditions());
  }

  /**
   * @description Whether the node should accept interaction
   * @param {GenuiNode} node The node.
   * @returns {boolean} Enablement result.
   */
  enabled(node: GenuiNode): boolean {
    return isNodeEnabled(node, this.state().conditions());
  }

  /**
   * @description Whether the node is visible but gated by `enableWhen`
   * @param {GenuiNode} node The node.
   * @returns {boolean} `true` when disabled due to a condition.
   */
  gated(node: GenuiNode): boolean {
    return node.enableWhen !== undefined && !this.enabled(node);
  }

  /**
   * @description Whether the current depth is within the render limit
   * @returns {boolean} `true` while depth is allowed.
   */
  withinDepth(): boolean {
    return this.depth() <= GENUI_LIMITS.maxDepth;
  }

  /**
   * @description Fire a model-defined action through block state
   * @param {string|undefined} action The action name.
   * @param {Record<string, unknown>} payload Collected values.
   * @returns {void}
   */
  fire(action: string | undefined, payload: Record<string, unknown>): void {
    this.state().fire(action, payload);
  }

  /**
   * @description Read a field value, defaulting to an empty string
   * @param {string|undefined} id Field id.
   * @returns {string} The value or `""`.
   */
  fieldValue(id: string | undefined): string {
    return id === undefined ? '' : (this.state().fields()[id] ?? '');
  }

  /**
   * @description Read a field as a finite number
   * @param {string|undefined} id Field id.
   * @param {number} [fallback=0] Value to use when absent or non-numeric.
   * @returns {number} The numeric value or the fallback.
   */
  numericValue(id: string | undefined, fallback = 0): number {
    if (id === undefined) return fallback;
    const raw = this.state().fields()[id];
    const parsed = raw === undefined || raw === '' ? Number.NaN : Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  /**
   * @description Handle a text/textarea input change
   * @param {unknown} event The library field event detail (`{ value }`), native event or bare value.
   * @param {string|undefined} id Field id to store under.
   * @param {string} [action] Action to fire on change.
   * @returns {void}
   */
  onText(event: unknown, id: string | undefined, action?: string): void {
    const value = String(this.detailValue(event) ?? '');
    if (id !== undefined) this.state().setField(id, value);
    if (action !== undefined) this.fire(action, { id, value });
  }

  /**
   * @description Handle a numeric input change
   * @param {unknown} event The library field event detail (`{ value }`), native event or bare value.
   * @param {string|undefined} id Field id to store under.
   * @param {string} [action] Action to fire on change.
   * @returns {void}
   */
  onNumber(event: unknown, id: string | undefined, action?: string): void {
    const value = String(this.detailValue(event) ?? '');
    if (id !== undefined) this.state().setField(id, value);
    if (action !== undefined) this.fire(action, { id, value: Number(value) });
  }

  /**
   * @description Handle a select change
   * @param {unknown} event The library select event detail (`{ value }`), native event or bare value.
   * @param {string|undefined} id Field id to store under.
   * @param {string} [action] Action to fire on change.
   * @returns {void}
   */
  onSelect(event: unknown, id: string | undefined, action?: string): void {
    const value = String(this.detailValue(event) ?? '');
    if (id !== undefined) this.state().setField(id, value);
    if (action !== undefined) this.fire(action, { id, value });
  }

  /**
   * @description Handle a segmented-control selection
   * @param {string|undefined} id Field id to store under.
   * @param {string} option The chosen option.
   * @param {string} [action] Action to fire on change.
   * @returns {void}
   */
  onSegmented(id: string | undefined, option: string, action?: string): void {
    if (id !== undefined) this.state().setField(id, option);
    if (action !== undefined) this.fire(action, { id, value: option });
  }

  /**
   * @description Handle a checkbox/switch toggle
   * @summary Grouped toggles update the multi-answer store; ungrouped toggles
   * fire their action directly.
   * @param {unknown} event The library checkbox event detail (`{ value }`), native event or bare value.
   * @param {string} label The option label.
   * @param {string} [action] Action to fire.
   * @param {string} [group] Multi-answer group id.
   * @returns {void}
   */
  onToggle(event: unknown, label: string, action?: string, group?: string): void {
    const checked = this.checkedValue(event);
    if (group !== undefined) {
      this.state().toggleMulti(group, label, checked);
      return;
    }
    if (action !== undefined) this.fire(action, { label, checked });
  }

  /**
   * @description Handle a switch toggle, firing its action with the checked state
   * @param {unknown} event The library checkbox event detail (`{ value }`), native event or bare value.
   * @param {string} [action] Action to fire.
   * @returns {void}
   */
  onSwitch(event: unknown, action?: string): void {
    this.fire(action, { checked: this.checkedValue(event) });
  }

  /**
   * @description Handle a radio group or local radio selection
   * @summary Grouped radios record the answer in the shared store; ungrouped radios
   * keep a local selection, matching the previous native radio handler.
   * @param {unknown} value The library radio event detail (`{ value }`), native event or option label.
   * @param {GenuiNode} node The radio node.
   * @returns {void}
   */
  onRadio(value: unknown, node: GenuiNode): void {
    const raw = this.loose(node);
    const option = String(this.detailValue(value) ?? '');
    const options = Array.isArray(raw.options) ? (raw.options as unknown[]).map(String) : [];
    const index = options.indexOf(option);
    if (index < 0) return;
    if (typeof raw.group === 'string') {
      this.selectRadio(raw.group, option, index, raw.action);
    } else {
      this.chooseLocal(option, index, raw.action);
    }
  }

  /**
   * @description Whether a grouped choices list records a multi-label answer
   * @summary A graded group (one with `answer`) stays single-select; only an
   * ungraded `mode: "multi"` group collects a label array.
   * @returns {boolean} `true` when the group is multi-select.
   */
  isGroupedMulti(): boolean {
    const node = this.node() as unknown as { group?: string; mode?: string; answer?: unknown };
    return node.group !== undefined && node.mode === 'multi' && node.answer === undefined;
  }

  /**
   * @description Whether the choices node submits into a sibling form group
   * @returns {boolean} `true` when the node declares a `group`.
   */
  hasGroup(): boolean {
    return (this.node() as unknown as { group?: string }).group !== undefined;
  }

  /**
   * @description Current choices selection, from the shared group when grouped
   * @returns {string[]} Selected labels.
   */
  selectedChoiceLabels(): string[] {
    const node = this.node() as unknown as { group?: string };
    if (node.group === undefined) return this.selectedChoices();
    if (this.isGroupedMulti()) return this.state().multiAnswers()[node.group] ?? [];
    const answer = this.state().answers()[node.group];
    return answer === undefined ? [] : [answer];
  }

  /**
   * @description Number of selected choices for the footer count
   * @returns {number} Selected count.
   */
  selectedChoiceCount(): number {
    return this.selectedChoiceLabels().length;
  }

  /**
   * @description Toggle a choices-node selection, honoring mode, groups, and max
   * @summary A grouped choice records into the shared stores: an ungraded
   * `mode: "multi"` group toggles {@link GenuiBlockState.multiAnswers}, while a
   * single or graded group sets {@link GenuiBlockState.answers}. An ungrouped
   * node keeps its selection locally in `selectedChoices`.
   * @param {string} label The option label.
   * @param {boolean} [disabled] Whether the option is disabled.
   * @param {number} [max] Maximum selections in multi mode.
   * @returns {void}
   */
  toggleChoice(label: string, disabled?: boolean, max?: number): void {
    if (disabled === true) return;
    const node = this.node() as unknown as { group?: string; mode?: string };
    if (node.group !== undefined) {
      if (this.isGroupedMulti()) {
        const current = this.state().multiAnswers()[node.group] ?? [];
        const selected = current.includes(label);
        if (!selected && max !== undefined && current.length >= max) return;
        this.state().toggleMulti(node.group, label, !selected);
      } else {
        this.state().setAnswer(node.group, label);
      }
      return;
    }
    this.selectedChoices.update((current) => {
      if (current.includes(label)) return current.filter((entry) => entry !== label);
      if (max !== undefined && current.length >= max) return current;
      return node.mode === 'multi' ? [...current, label] : [label];
    });
  }

  /**
   * @description Whether a choices option is currently selected
   * @summary Reads the effective selection through
   * {@link DcfHarnessGenUiNodeComponent.selectedChoiceLabels}, so grouped nodes reflect
   * the shared answer store and ungrouped nodes reflect the local selection.
   * @param {string} label The option label.
   * @returns {boolean} Selection state.
   */
  isChosen(label: string): boolean {
    return this.selectedChoiceLabels().includes(label);
  }

  /**
   * @description Submit the current choices-node selection as an action
   * @summary Records the effective labels with the resolved `mode`: a single or
   * graded group is recorded as `"single"`, an ungraded grouped
   * `mode: "multi"` (or an ungrouped multi) as `"multi"`. Grouped selections
   * come from the shared answer stores, ungrouped from the local selection.
   * @returns {void}
   */
  submittedChoices(): void {
    const node = this.node() as unknown as {
      action?: string;
      prompt?: string;
      title?: string;
      mode?: string;
      group?: string;
    };
    const selected = this.selectedChoiceLabels();
    const single = node.mode !== 'multi' || (node.group !== undefined && !this.isGroupedMulti());
    this.fire(node.action, {
      question: node.prompt ?? node.title ?? '',
      selected,
      mode: single ? 'single' : 'multi',
    });
  }

  /**
   * @description Read a single-answer value for a group
   * @param {string|undefined} group Answer group id.
   * @param {string} fallback Value to use when the group has no answer.
   * @returns {string} The answer or the fallback.
   */
  answerValue(group: string | undefined, fallback: string): string {
    return group === undefined ? fallback : (this.state().answers()[group] ?? fallback);
  }

  /**
   * @description Select a radio option
   * @param {string|undefined} group Answer group id.
   * @param {string} label The selected label.
   * @param {number} index The option index.
   * @param {string} [action] Action to fire.
   * @returns {void}
   */
  selectRadio(group: string | undefined, label: string, index: number, action?: string): void {
    if (group !== undefined) this.state().setAnswer(group, label);
    else this.tabIndex.set(index);
    if (action !== undefined) this.fire(action, { label, index });
  }

  // Radio nodes without a `group` keep a local selection.
  /** @description Local radio selection for ungrouped radio nodes. */
  readonly localRadio = signal<string | null>(null);

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
  }

  /**
   * @description Whether a local radio option is selected
   * @param {string} label The option label.
   * @param {number} index The option index.
   * @returns {boolean} Selection state.
   */
  isLocalRadio(label: string, index: number): boolean {
    return this.localRadio() === label || (this.localRadio() === null && index === this.defaultSelected());
  }
  /**
   * @description Select an ungrouped radio option locally and fire its action
   * @param {string} label The selected label.
   * @param {number} index The option index.
   * @param {string} [action] Action to fire.
   * @returns {void}
   */
  chooseLocal(label: string, index: number, action?: string): void {
    this.localRadio.set(label);
    if (action !== undefined) this.fire(action, { label, index });
  }
  /**
   * @description Index of the node's declared default selection
   * @returns {number} Default index, or `-1` when unset.
   */
  defaultSelected(): number {
    const node = this.node() as unknown as { selected?: number };
    return typeof node.selected === 'number' ? node.selected : -1;
  }

  /**
   * @description Toggle an inline detail panel by row/index
   * @param {number} index Panel index.
   * @returns {void}
   */
  togglePanel(index: number): void {
    this.openPanels.update((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  /**
   * @description Whether an inline detail panel is open
   * @param {number} index Panel index.
   * @returns {boolean} Open state.
   */
  isPanelOpen(index: number): boolean {
    return this.openPanels().has(index);
  }

  /**
   * @description Validate and return a media URL
   * @param {string|undefined} src The candidate source.
   * @returns {string|null} The accepted source, or `null`.
   */
  safeUrl(src: string | undefined): string | null {
    return safeMediaSrc(src);
  }

  /**
   * @description Validate and return a hyperlink
   * @param {string|undefined} value The candidate href.
   * @returns {string|null} The accepted href, or `null`.
   */
  href(value: string | undefined): string | null {
    return safeHref(value);
  }

  /**
   * @description Handle a link click without navigating directly
   * @summary Unsafe destinations are blocked; safe destinations are reported
   * through {@link GenuiBlockState.fireFileLink} so the host owns navigation.
   * @param {Event} event The click event.
   * @param {string|undefined} value The candidate href.
   * @returns {void}
   */
  onLink(event: Event, value: string | undefined): void {
    const href = safeHref(value);
    if (href === null) {
      event.preventDefault();
      return;
    }
    this.state().fireFileLink(href);
  }

  /**
   * @description Derive up to two uppercase initials from a name
   * @param {string} name The display name.
   * @returns {string} The initials.
   */
  initials(name: string): string {
    return name
      .split(/\s+/)
      .filter((part) => part !== '')
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
  }

  /**
   * @description Build SVG polyline points for a sparkline
   * @param {number[]|undefined} values Sparkline values.
   * @returns {string} Space-separated points, or `""` when unusable.
   */
  sparkPoints(values: number[] | undefined): string {
    if (!Array.isArray(values) || values.length < 2) return '';
    const finite = values.filter((value) => Number.isFinite(value));
    if (finite.length < 2) return '';
    const min = Math.min(...finite);
    const max = Math.max(...finite);
    const span = max - min || 1;
    return finite
      .map((value, index) => `${(index / (finite.length - 1)) * 96},${22 - ((value - min) / span) * 20}`)
      .join(' ');
  }

  /**
   * @description Build a filled sparkline area path
   * @param {number[]|undefined} values Sparkline values.
   * @returns {string} SVG path data, or `""` when unusable.
   */
  sparkArea(values: number[] | undefined): string {
    const points = this.sparkPoints(values);
    if (points === '') return '';
    return `M 0,24 L ${points.split(' ').join(' L ')} L 96,24 Z`;
  }

  /**
   * @description Read one value of a series
   * @param {unknown} value The authored value, or a computed ref.
   * @returns {number|null} The number, or `null` for a gap when there is none.
   */
  private chartValue(value: unknown): number | null {
    const read = value !== null && typeof value === 'object' ? this.state().resolveComputedRef(value as GenuiComputedRef) : value;
    return read === null || read === undefined || !Number.isFinite(Number(read)) ? null : Number(read);
  }

  /**
   * @description Resolve a chart node's data, including computed refs
   * @param {GenuiNode} node The chart node.
   * @returns {Array<Object>} Chart data.
   */
  chartData(node: GenuiNode): { label: string; value: number; color?: string }[] {
    const chart = node as unknown as { data?: GenuiChartDatum[] };
    return (chart.data ?? []).map((datum) => ({
      label: datum.label,
      value:
        datum.value === null
          ? 0
          : typeof datum.value === 'object'
            ? (this.state().resolveComputedRef(datum.value) ?? 0)
            : Number(datum.value),
      ...(datum.color === undefined ? {} : { color: datum.color }),
    }));
  }

  /**
   * @description Read table body rows, capped by the renderer limit, only those with the text of the `filter` field
   * @param {GenuiNode} node The table node.
   * @returns {unknown[][]} Rows.
   */
  tableRows(node: GenuiNode): unknown[][] {
    return this.tableEntries(node).map((entry) => entry.row);
  }

  /** Filtered table entries, each carrying its original row index. */
  private tableEntries(node: GenuiNode): TableEntry[] {
    const table = node as unknown as { filterColumn?: number };
    return tableEntries(this.allTableRows(node), this.filterText(), table.filterColumn, this.state());
  }

  /** Every row the table has, before its filter. */
  private allTableRows(node: GenuiNode): unknown[][] {
    const table = node as unknown as { rows?: unknown[][] };
    return (table.rows ?? []).filter((row) => Array.isArray(row)).slice(0, GENUI_LIMITS.maxTableRows);
  }

  /** Text of the `sortField` control: the field value, else its preset. */
  private tableSortField(node: GenuiNode): string {
    const id = (node as { sortField?: unknown }).sortField;
    if (typeof id !== 'string' || id === '') return '';
    const fields = this.state().fields();
    const written = Object.hasOwn(fields, id) ? fields[id] : '';
    return String(written || (this.state().presets().get(id) ?? '')).trim();
  }

  /**
   * @description Sort a table is drawn with: a click on a header wins over the column named by `sortField`
   * @summary `sortField` names a column and sorts it ascending; once a header was clicked, its column and
   * direction win until the click cycle returns to none.
   * @param {GenuiNode} node The table node.
   * @returns {TableSort|null} The active sort, or `null` for the authored row order.
   */
  tableSortState(node: GenuiNode): TableSort | null {
    const columns = ((node as unknown as { columns?: unknown }).columns ?? []) as unknown[];
    const clicked = this.tableSort();
    if (clicked !== null && clicked.column < columns.length) return clicked;
    const field = this.tableSortField(node);
    if (field === '') return null;
    const column = columns.indexOf(field);
    return column >= 0 ? { column, dir: 1 } : null;
  }

  /**
   * @description `aria-sort` value of a table header cell
   * @param {GenuiNode} node The table node.
   * @param {number} column Column index.
   * @returns {"ascending"|"descending"|"none"} The value for the header order.
   */
  tableAriaSort(node: GenuiNode, column: number): 'ascending' | 'descending' | 'none' {
    const sort = this.tableSortState(node);
    if (sort === null || sort.column !== column) return 'none';
    return sort.dir === 1 ? 'ascending' : 'descending';
  }

  /**
   * @description Sort arrow shown on a sorted header cell
   * @param {GenuiNode} node The table node.
   * @param {number} column Column index.
   * @returns {string} `▲` or `▼`, or `""` when the column is not sorted.
   */
  tableSortMark(node: GenuiNode, column: number): string {
    const sort = this.tableSortState(node);
    if (sort === null || sort.column !== column) return '';
    return sort.dir === 1 ? '▲' : '▼';
  }

  /**
   * @description Classes of a header sort button: base layout plus the column alignment
   * @param {GenuiNode} node The table node.
   * @param {number} column Column index.
   * @returns {string} The composed Tailwind classes.
   */
  tableSortButtonClass(node: GenuiNode, column: number): string {
    return `${this.theme.tableSortButton} ${this.tableColumnNum(node, column) ? this.theme.tableSortEnd : this.theme.tableSortStart}`;
  }

  /**
   * @description Cycle the sort of a column: ascending, descending, then none
   * @param {number} column Column index.
   * @returns {void}
   */
  toggleTableSort(column: number): void {
    this.tableSort.update((current) =>
      current !== null && current.column === column
        ? current.dir === 1
          ? { column, dir: -1 }
          : null
        : { column, dir: 1 }
    );
  }

  /** Locale tag used to compare table text. */
  private tableLocale(): string {
    return this.locale() || this.i18n.locale();
  }

  /**
   * @description Sections of a table as drawn: filtered, grouped by `group` header rows, sorted inside each group, folded and numbered
   * @param {GenuiNode} node The table node.
   * @returns {TableSectionView[]} The sections in display order.
   */
  tableSections(node: GenuiNode): TableSectionView[] {
    const grouped = groupTableSections(this.tableEntries(node), (node as GenuiTable).types);
    const sorted = sortTableSections(grouped, this.tableSortState(node), this.state(), this.tableLocale());
    return viewTableSections(sorted, this.tableCollapsedGroups());
  }

  /**
   * @description Rows the table shows in display order: group header rows and the shown children of each group
   * @summary Folded group children are left out; used by the Markdown and CSV copy so both match what is drawn.
   * @param {GenuiNode} node The table node.
   * @returns {Array<{ row: unknown[]; number: number | null }>} The displayed rows, with the shown row number or `null` for a group header.
   */
  private tableDisplayRows(node: GenuiNode): { row: unknown[]; number: number | null }[] {
    return this.tableSections(node).flatMap((section) => [
      ...(section.header === null ? [] : [{ row: section.header.row, number: null }]),
      ...(section.open ? section.children.map((child) => ({ row: child.row, number: child.number })) : []),
    ]);
  }

  /**
   * @description Display text of one cell for the Markdown and CSV copy
   * @summary An `index` column copies the row number shown on screen; every other column copies
   * the cell text.
   * @param {GenuiNode} node The table node.
   * @param {unknown[]} row The row.
   * @param {number | null} number Shown row number, or `null` for a group header row.
   * @param {number} column Column index.
   * @returns {string} The text to copy.
   */
  private tableCopyCell(node: GenuiNode, row: unknown[], number: number | null, column: number): string {
    const type = (node as GenuiTable).types?.[column];
    return type === 'index' && number !== null ? String(number) : this.cellText(row[column]);
  }

  /**
   * @description Whether a table row is a group header row
   * @param {GenuiNode} node The table node.
   * @param {unknown[]} row The row.
   * @returns {boolean} `true` when the row opens a group.
   */
  private isTableGroupRow(node: GenuiNode, row: unknown[]): boolean {
    return isTableGroupHeaderRow(row, (node as GenuiTable).types);
  }

  /**
   * @description Fold or unfold a grouped section from its header row
   * @param {number} index Original row index of the group header.
   * @returns {void}
   */
  toggleTableGroup(index: number): void {
    this.tableCollapsedGroups.update((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  /**
   * @description Accessible label of a group header button
   * @param {boolean} open Whether the group is open.
   * @param {unknown} cell First cell of the group header row.
   * @returns {string} The localized label.
   */
  tableGroupLabel(open: boolean, cell: unknown): string {
    return this.t(open ? 'table.collapseGroup' : 'table.expandGroup', { label: this.cellText(cell) });
  }

  /**
   * @description Nodes of the detail of an original table row
   * @param {GenuiNode} node The table node.
   * @param {number} index Original row index.
   * @returns {GenuiNode[]} The detail nodes, empty when the row has no detail.
   */
  detailNodes(node: GenuiNode, index: number): GenuiNode[] {
    const details = (node as { details?: unknown }).details;
    const entry = Array.isArray(details) ? details[index] : null;
    return Array.isArray(entry)
      ? (entry.filter((item) => item !== null && typeof item === 'object' && 'type' in item) as GenuiNode[])
      : [];
  }

  /**
   * @description Whether the detail of an original table row is open
   * @param {number} index Original row index.
   * @returns {boolean} Open state.
   */
  tableDetailOpen(index: number): boolean {
    return this.tableOpenDetails().has(index);
  }

  /**
   * @description Open or close the detail of an original table row
   * @param {number} index Original row index.
   * @returns {void}
   */
  toggleTableDetail(index: number): void {
    this.tableOpenDetails.update((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  /**
   * @description Accessible label of a row detail button
   * @param {boolean} open Whether the detail is open.
   * @param {unknown} cell First cell of the row.
   * @returns {string} The localized label.
   */
  tableDetailLabel(open: boolean, cell: unknown): string {
    return this.t(open ? 'table.collapseDetails' : 'table.expandDetails', { label: this.cellText(cell) });
  }

  /**
   * @description Whether a table column aligns to the right
   * @summary The one alignment rule shared by the header, the values and the
   * total row. A declared `num` or `delta` column is numeric; every other
   * declared type (`text`, `badge`, `bar`, `ring`, `spark`, `index`, `group`)
   * stays left-aligned. A column with no declared type is numeric when it has
   * at least one non-empty value and every non-empty value is numeric; the
   * decision is taken once for the whole column, never per cell.
   * @param {GenuiNode} node The table node.
   * @param {number} column Column index.
   * @returns {boolean} `true` when the column's header, values and total align right.
   */
  tableColumnNum(node: GenuiNode, column: number): boolean {
    const type = (node as GenuiTable).types?.[column];
    if (type === 'num' || type === 'delta') return true;
    if (type !== undefined) return false;
    const values = this.allTableRows(node)
      .map((row) => row[column])
      .filter((cell) => this.cellText(cell).trim() !== '');
    return values.length > 0 && values.every((cell) => this.state().numericCell(cell) !== undefined);
  }

  /**
   * @description Compute the Tailwind classes for a typed table cell
   * @param {GenuiNode} node The table node.
   * @param {number} column Column index.
   * @param {unknown} cell The cell value.
   * @returns {string} The composed cell classes.
   */
  tableCellClass(node: GenuiNode, column: number, cell: unknown): string {
    const type = (node as GenuiTable).types?.[column];
    if (type === 'delta') {
      const numeric = this.state().numericCell(cell);
      return numeric !== undefined && numeric < 0
        ? this.theme.tableCellDeltaNegative
        : this.theme.tableCellDelta;
    }
    if (type === 'badge') return this.theme.tableCellBadge;
    return this.tableColumnNum(node, column) ? this.theme.tableCellNum : this.theme.tableCellLeft;
  }

  /**
   * @description Render a table cell to display text
   * @param {unknown} cell The cell value.
   * @returns {string} Display text.
   */
  cellText(cell: unknown): string {
    return this.state().resolveCell(cell);
  }

  /**
   * @description Bar-fill percentage for a table cell
   * @param {unknown} cell The cell value.
   * @returns {number} Percentage clamped to 0–100.
   */
  cellBar(cell: unknown): number {
    const value = this.state().numericCell(cell);
    return Math.max(0, Math.min(100, value ?? 0));
  }

  /**
   * @description Build sparkline points from a comma-separated cell value
   * @param {unknown} cell The cell value.
   * @returns {string} SVG points, or `""`.
   */
  cellSpark(cell: unknown): string {
    const text = this.cellText(cell);
    const values = text
      .split(',')
      .map((entry) => Number(entry.trim()))
      .filter((entry) => Number.isFinite(entry));
    return this.sparkPoints(values);
  }

  /**
   * @description Sum a numeric table column, rounded to two decimals
   * @summary Money cells are summed in the format of the column (prefix/suffix, separators,
   * fraction digits). A separator absent from a cell is open: the column takes it from the cells
   * that carry it and guesses it only when none does. A column with text, percentage, mixed
   * currencies/formats or any cell that cannot be read has an empty total, never 0. Plain numbers
   * and computed cells sum as before; empty cells and group header rows are ignored.
   * @param {GenuiNode} node The table node.
   * @param {number} column Column index.
   * @returns {string} The total as a string, or `""` when the column cannot be summed.
   */
  tableTotal(node: GenuiNode, column: number): string {
    const cells = this.tableRows(node)
      .filter((row) => !this.isTableGroupRow(node, row))
      .map((row) => row[column])
      .filter((cell) => this.cellText(cell).trim() !== '');
    if (cells.length === 0) return '';
    const money = cells.map((cell) => (typeof cell === 'string' ? this.state().moneyCell(cell) : undefined));
    if (money.some((entry) => entry !== undefined)) {
      if (money.some((entry) => entry === undefined)) return '';
      const first = money[0]!;
      if (money.some((entry) => entry!.currency !== first.currency)) return '';
      const guessed = guessMoneySeparators(first.currency);
      const explicitGroup = money.find((entry) => entry!.group !== '')?.group;
      const explicitDecimal = money.find((entry) => entry!.decimal !== '')?.decimal;
      if (money.some((entry) => entry!.group !== '' && entry!.group !== explicitGroup)) return '';
      if (money.some((entry) => entry!.decimal !== '' && entry!.decimal !== explicitDecimal)) return '';
      let group = explicitGroup ?? guessed.group;
      let decimal = explicitDecimal ?? guessed.decimal;
      if (group === decimal) {
        if (explicitGroup !== undefined) decimal = group === '.' ? ',' : '.';
        else group = group === '.' ? ',' : '.';
      }
      const format = { group, decimal };
      const fractionDigits = Math.max(...money.map((entry) => entry!.fractionDigits));
      return formatMoneyCell(
        money.reduce((total, entry) => total + entry!.value, 0),
        { ...first, ...format },
        fractionDigits
      );
    }
    let sum = 0;
    for (const cell of cells) {
      const value = this.state().numericCell(cell);
      if (value === undefined) return '';
      sum += value;
    }
    return String(Math.round(sum * 100) / 100);
  }

  /**
   * @description Copy text to the clipboard and briefly mark it copied
   * @param {string} text The text to copy.
   * @param {string} key Identifier stored in the `copied` signal.
   * @returns {Promise<void>} Resolves after the copy attempt.
   */
  async copy(text: string, key: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(key);
      setTimeout(() => this.copied.set(null), 1500);
    } catch {
      this.copied.set(null);
    }
  }

  /**
   * @description Serialize a table node as Markdown
   * @summary Copies the rows as displayed (filter and sort applied, group header rows included, folded groups left out);
   * an `index` column copies the row number shown on screen.
   * @param {GenuiNode} node The table node.
   * @returns {string} Markdown table.
   */
  tableMarkdown(node: GenuiNode): string {
    const table = node as unknown as { columns?: string[] };
    const columns = table.columns ?? [];
    const rows = this.tableDisplayRows(node).map(({ row, number }) =>
      columns.map((_, index) => this.tableCopyCell(node, row, number, index)).join(' | ')
    );
    return [
      `| ${columns.join(' | ')} |`,
      `| ${columns.map(() => '---').join(' | ')} |`,
      ...rows.map((row) => `| ${row} |`),
    ].join('\n');
  }

  /**
   * @description Serialize a table node as CSV
   * @summary Copies the rows as displayed (filter and sort applied, group header rows included, folded groups left out);
   * an `index` column copies the row number shown on screen.
   * @param {GenuiNode} node The table node.
   * @returns {string} CSV text with quoted cells.
   */
  tableCsv(node: GenuiNode): string {
    return this.tableDisplayRows(node)
      .map(({ row, number }) =>
        row
          .map((_cell, index) => `"${this.tableCopyCell(node, row, number, index).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');
  }

  /**
   * @description Record a quiz answer and fire its action
   * @summary Ignored once the quiz is graded. The emitted payload includes
   * whether the chosen option is the correct one.
   * @param {GenuiQuizOption} option The chosen option.
   * @param {number} index The option index.
   * @returns {void}
   */
  answerOption(option: GenuiQuizOption, index: number): void {
    if (this.grade() !== null) return;
    this.quizChoice.set(index);
    const node = this.node() as unknown as { action?: string; question?: string };
    this.fire(node.action, {
      type: 'quiz',
      question: node.question ?? '',
      answer: option.label,
      correct: option.correct === true,
    });
  }

  /**
   * @description Grade the selected quiz option locally
   * @summary Does nothing until an option is chosen; sets `grade` with the
   * per-option result, score, and total.
   * @returns {void}
   */
  gradeQuiz(): void {
    const node = this.node() as unknown as { options?: GenuiQuizOption[] };
    const options = node.options ?? [];
    const choice = this.quizChoice();
    if (choice === null) return;
    const results = options.map((option, index) => option.correct === true && index === choice);
    const score = results.filter(Boolean).length;
    this.grade.set({ correct: score === 1, score, total: options.length, results });
  }

  /**
   * @description Count answered fields/groups for a submit node
   * @summary With `groups`, counts only those groups; otherwise counts every
   * non-empty field and recorded answer.
   * @param {GenuiNode} node The submit (or container) node.
   * @returns {number} Number of answered items.
   */
  answeredCount(node: GenuiNode): number {
    const submit = node as unknown as { groups?: string[] };
    const groups = submit.groups;
    if (groups === undefined) {
      const state = this.state();
      return (
        Object.values(state.fields()).filter((value) => value.trim() !== '').length +
        Object.keys(state.answers()).length +
        Object.values(state.multiAnswers()).filter((value) => value.length > 0).length
      );
    }
    const state = this.state();
    return groups.filter((group) => {
      if (Object.hasOwn(state.answers(), group)) return true;
      if (Object.hasOwn(state.multiAnswers(), group)) return (state.multiAnswers()[group] ?? []).length > 0;
      return (state.fields()[group] ?? '').trim() !== '';
    }).length;
  }

  /**
   * @description Whether a submit node may be submitted
   * @summary Requires every declared group to be answered, or at least one
   * answer when no groups are declared.
   * @param {GenuiNode} node The submit node.
   * @returns {boolean} Submittable state.
   */
  canSubmit(node: GenuiNode): boolean {
    const submit = node as unknown as { groups?: string[] };
    if (submit.groups !== undefined) return this.answeredCount(node) >= submit.groups.length;
    return this.answeredCount(node) > 0;
  }

  /**
   * @description Submit the form, excluding hidden/secret values, and lock it
   * @summary Captures non-empty, non-secret fields plus answers and
   * multi-answers. A paper made only of gradable radio groups is submitted
   * without field values, mirroring upstream behavior.
   * @param {GenuiNode} node The submit node.
   * @returns {void}
   */
  submit(node: GenuiNode): void {
    if (!this.canSubmit(node)) return;
    const submitNode = node as unknown as { action?: string; groups?: string[] };
    const state = this.state();
    const secret = state.secretIds();
    const fields = Object.fromEntries(
      Object.entries(state.fields()).filter(([id, value]) => !secret.has(id) && value.trim() !== '')
    );
    const answers = state.answers();
    const multiAnswers = state.multiAnswers();
    // Pure radio papers grade locally, mirroring the upstream behaviour.
    const radioGroups = new Set<string>();
    const walk = (nodes: GenuiNode[]): void => {
      for (const entry of nodes) {
        const anyNode = entry as unknown as { type?: string; group?: string; answer?: unknown; explanation?: string };
        if (anyNode.type === 'radio' && anyNode.group !== undefined && anyNode.answer !== undefined) {
          radioGroups.add(anyNode.group);
        }
        walk(this.children(entry));
      }
    };
    walk(state.spec().items);
    const scoped = submitNode.groups ?? [...radioGroups];
    const gradeable = scoped.length > 0 && scoped.every((group) => radioGroups.has(group));
    if (gradeable) {
      state.locked.set(true);
      this.fire(submitNode.action, { answers, fields, total: scoped.length, answered: scoped.length });
      return;
    }
    state.locked.set(true);
    this.fire(submitNode.action, {
      answers,
      multiAnswers,
      fields,
      total: submitNode.groups?.length ?? this.answeredCount(node),
      answered: this.answeredCount(node),
    });
  }

  /**
   * @description Reset a graded paper and clear interaction state
   * @param {GenuiNode} node The submit node carrying `resetAction`.
   * @returns {void}
   */
  resetPaper(node: GenuiNode): void {
    const submit = node as unknown as { resetAction?: string };
    this.grade.set(null);
    this.quizChoice.set(null);
    this.state().reset();
    this.fire(submit.resetAction, { reset: true });
  }

  /**
   * @description Map a step index to its visual state
   * @param {number} index The step index.
   * @param {number|undefined} current The current step index.
   * @returns {"done"|"current"|"todo"} Step state.
   */
  stepState(index: number, current: number | undefined): 'done' | 'current' | 'todo' {
    if (current === undefined) return 'todo';
    if (index < current) return 'done';
    if (index === current) return 'current';
    return 'todo';
  }

  /**
   * @description Pretty-print a value as JSON, falling back to `String`
   * @param {unknown} value The value.
   * @returns {string} The serialized value.
   */
  stringify(value: unknown): string {
    try {
      return JSON.stringify(value, null, 2) ?? String(value);
    } catch {
      return String(value);
    }
  }

  /**
   * @description Read the display text of a blocks-matrix cell
   * @param {unknown} cell The cell.
   * @returns {string} The text.
   */
  blockCellText(cell: unknown): string {
    if (cell === null) return '';
    if (typeof cell === 'string') return cell;
    return String((cell as { text?: unknown }).text ?? '');
  }

  /**
   * @description Read the subtext of a blocks-matrix cell
   * @param {unknown} cell The cell.
   * @returns {string} The subtext, or `""`.
   */
  blockCellSub(cell: unknown): string {
    return cell !== null && typeof cell === 'object' ? String((cell as { sub?: unknown }).sub ?? '') : '';
  }

  /**
   * @description Read the tone of a blocks-matrix cell
   * @param {unknown} cell The cell.
   * @returns {string|null} The tone, or `null`.
   */
  blockCellTone(cell: unknown): string | null {
    return cell !== null && typeof cell === 'object' ? ((cell as { tone?: string }).tone ?? null) : null;
  }

  /**
   * @description Read the color of a blocks-matrix cell
   * @param {unknown} cell The cell.
   * @returns {string|null} The color, or `null`.
   */
  blockCellColor(cell: unknown): string | null {
    return cell !== null && typeof cell === 'object' ? ((cell as { color?: string }).color ?? null) : null;
  }

  /**
   * @description Read the rows of a blocks-matrix node
   * @param {GenuiNode} node The blocks node.
   * @returns {Array<Object>} Rows.
   */
  blockRows(node: GenuiNode): { label?: string; cells: unknown[]; color?: string; variant?: string }[] {
    return ((node as unknown as { rows?: unknown[] }).rows ?? []) as {
      label?: string;
      cells: unknown[];
      color?: string;
      variant?: string;
    }[];
  }
}
