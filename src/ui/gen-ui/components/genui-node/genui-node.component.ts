import { NgStyle } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import {
  AngularEngineKeys,
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfImageComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfPasswordFieldComponent,
  DcfRadioComponent,
  DcfRangeComponent,
  DcfSelectComponent,
  DcfTabComponent,
  DcfTextAreaComponent,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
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
import { GenuiI18nService } from '../../i18n/genui-i18n';
import { isNodeEnabled, isNodeVisible } from '../../conditions';
import { GENUI_LIMITS } from '../../limits';
import type { GenuiBlockState } from '../../render-context';
import { safeHref, safeMediaSrc } from '../../sanitize';
import type { GenuiChartDatum, GenuiNode, GenuiQuizOption, TableCellType } from '../../types';
import { GenuiDiagramComponent } from '../genui-diagram/genui-diagram.component';
import { GenuiEchartComponent } from '../genui-echart/genui-echart.component';
import { GenuiMapComponent } from '../genui-map/genui-map.component';
import { GenuiMermaidComponent } from '../genui-mermaid/genui-mermaid.component';
import { GenuiPlotComponent } from '../genui-plot/genui-plot.component';
import { GenuiScene3dComponent } from '../genui-scene3d/genui-scene3d.component';
import { GenuiSvgComponent } from '../genui-svg/genui-svg.component';
import { GenuiVisualComponent } from '../genui-visual/genui-visual.component';
import { GenuiGanttComponent } from '../genui-gantt/genui-gantt.component';
import { GenuiScheduleComponent } from '../genui-schedule/genui-schedule.component';
import { GenuiSocialPostComponent } from '../genui-social-post/genui-social-post.component';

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
  tile?: boolean;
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
 * {@link AngularEngineKeys.DARK_PALETTE_CLASS}. Native controls render through
 * the library button, field, select, text-area, checkbox, radio, range and
 * image components. The stylesheet keeps only the `:host`
 * geometry and compiles the `_genui-palette.scss` dark mixin, so the published
 * package carries the dark `--decaf-*` vocabulary with no extra consumer
 * `styles` entry.
 * @class GenuiNodeComponent
 * @example
 * ```html
 * <ngx-decaf-genui-node [node]="node" [state]="state" [depth]="0" />
 * ```
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-genui-node',
  templateUrl: './genui-node.component.html',
  styleUrl: './genui-node.component.scss',
  imports: [
    NgStyle,
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfImageComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfPasswordFieldComponent,
    DcfRadioComponent,
    DcfRangeComponent,
    DcfSelectComponent,
    DcfTabComponent,
    DcfTextAreaComponent,
    forwardRef(() => GenuiNodeComponent),
    GenuiDiagramComponent,
    GenuiEchartComponent,
    GenuiMapComponent,
    GenuiMermaidComponent,
    GenuiPlotComponent,
    GenuiScene3dComponent,
    GenuiSvgComponent,
    GenuiVisualComponent,
    GenuiScheduleComponent,
    GenuiGanttComponent,
    GenuiSocialPostComponent,
  ],
  standalone: true,
})
export class GenuiNodeComponent implements IDecafComponent {
  /** Tailwind class slots of the node renderer. */
  readonly theme: IGenuiNodeTheme = genuiNodeTheme;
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
   * @description Compose the card node classes from its flat and tone settings.
   * @param {GenuiNode} node - The card node.
   * @return {string} The composed Tailwind classes.
   */
  cardClass(node: GenuiNode): string {
    const raw = this.loose(node);
    const tone = raw.tone ? (String(raw.tone) as GenuiNodeCardTone) : '';
    const flat = raw.flat === true;
    const tones = flat ? this.theme.cardFlatTones : this.theme.cardTones;
    return tones[tone as GenuiNodeCardTone] ?? (flat ? this.theme.cardFlat : this.theme.card);
  }

  /**
   * @description Pick the progress container classes for the ring or bar variant.
   * @param {GenuiNode} node - The progress node.
   * @return {string} The container classes.
   */
  progressClass(node: GenuiNode): string {
    return this.loose(node).variant === 'ring' ? this.theme.progressRing : this.theme.progress;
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
   * @description Compose the icon classes from its tile and tone settings.
   * @param {GenuiNode} node - The icon node.
   * @return {string} The composed Tailwind classes.
   */
  iconClass(node: GenuiNode): string {
    const raw = this.loose(node);
    const tone = raw.tone ? (String(raw.tone) as GenuiNodeTextTone) : null;
    return [
      this.theme.icon,
      raw.tile ? this.theme.iconTile : '',
      tone ? (this.theme.iconTones[tone] ?? '') : '',
    ]
      .filter(Boolean)
      .join(' ');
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
   * @description Read list entries without narrowing their shapes
   * @param {GenuiNode} node The list node.
   * @returns {Array<string|Object>} Entries.
   */
  listItems(node: GenuiNode): (string | { title: string; desc?: string } | GenuiNode)[] {
    return ((node as unknown as { items?: unknown }).items ?? []) as (
      string | { title: string; desc?: string } | GenuiNode
    )[];
  }

  /**
   * @description Render a list entry as display text
   * @param {string|Object} item The entry.
   * @returns {string} Display text (empty for node entries).
   */
  listText(item: string | { title: string; desc?: string } | GenuiNode): string {
    if (typeof item === 'string') return item;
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
   * {@link GenuiNodeComponent.selectedChoiceLabels}, so grouped nodes reflect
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
   * @description Map a small icon-name vocabulary to a text glyph
   * @param {string} name The icon name.
   * @returns {string} The glyph to render.
   */
  iconText(name: string): string {
    switch (name.toLowerCase()) {
      case 'check':
        return '✓';
      case 'x':
      case 'close':
        return '✕';
      case 'heart':
        return '♥';
      case 'star':
        return '★';
      default:
        return '◆';
    }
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
   * @description Largest non-negative chart value, at least 1
   * @param {GenuiNode} node The chart node.
   * @returns {number} The scale maximum.
   */
  chartMax(node: GenuiNode): number {
    const values = this.chartData(node).map((datum) => Math.max(0, datum.value));
    return Math.max(1, ...values);
  }

  /**
   * @description Percentage width of a bar relative to the chart maximum
   * @param {GenuiNode} node The chart node.
   * @param {number} value The bar value.
   * @returns {number} Width percentage clamped to 0–100.
   */
  barWidth(node: GenuiNode, value: number): number {
    return Math.max(0, Math.min(100, (value / this.chartMax(node)) * 100));
  }

  /**
   * @description Build a conic-gradient string for a donut chart
   * @param {GenuiNode} node The chart node.
   * @returns {string} A CSS gradient, or `conic-gradient()` when empty.
   */
  donutGradient(node: GenuiNode): string {
    const data = this.chartData(node);
    const total = data.reduce((sum, datum) => sum + Math.max(0, datum.value), 0) || 1;
    let cursor = 0;
    const stops: string[] = [];
    const palette = [
      'var(--dcf-color-primary, currentColor)',
      'var(--dcf-color-success, currentColor)',
      'var(--dcf-color-warning, currentColor)',
      'var(--dcf-color-danger, currentColor)',
      'var(--decaf-accent-color, currentColor)',
      'var(--decaf-text-color, currentColor)',
    ];
    data.forEach((datum, index) => {
      const start = cursor;
      cursor += (Math.max(0, datum.value) / total) * 100;
      const color = datum.color ?? palette[index % palette.length]!;
      stops.push(`${color} ${start}% ${cursor}%`);
    });
    return `conic-gradient(${stops.join(', ')})`;
  }

  /**
   * @description Build an SVG line path for a line chart
   * @param {GenuiNode} node The chart node.
   * @returns {string} SVG path data, or `""` when there is no data.
   */
  linePath(node: GenuiNode): string {
    const data = this.chartData(node);
    if (data.length === 0) return '';
    const max = this.chartMax(node);
    const width = 100;
    const height = 40;
    return data
      .map((datum, index) => {
        const x = data.length === 1 ? 0 : (index / (data.length - 1)) * width;
        const y = height - (Math.max(0, datum.value) / max) * (height - 4) - 2;
        return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(' ');
  }

  /**
   * @description Read table body rows, capped by the renderer limit
   * @param {GenuiNode} node The table node.
   * @returns {unknown[][]} Rows.
   */
  tableRows(node: GenuiNode): unknown[][] {
    const table = node as unknown as { rows?: unknown[][] };
    return (table.rows ?? []).slice(0, GENUI_LIMITS.maxTableRows);
  }

  /**
   * @description Compute the Tailwind classes for a typed table cell
   * @param {TableCellType|undefined} type Declared column type.
   * @param {unknown} cell The cell value.
   * @returns {string} The composed cell classes.
   */
  tableCellClass(type: TableCellType | undefined, cell: unknown): string {
    const numeric = this.state().numericCell(cell);
    if (type === 'delta') {
      return numeric !== undefined && numeric < 0
        ? this.theme.tableCellDeltaNegative
        : this.theme.tableCellDelta;
    }
    if (type === 'badge') return this.theme.tableCellBadge;
    const isNum = type === 'num' || (type === undefined && numeric !== undefined);
    return isNum ? this.theme.tableCellNum : this.theme.tableCellLeft;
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
   * @param {GenuiNode} node The table node.
   * @param {number} column Column index.
   * @returns {string} The total as a string.
   */
  tableTotal(node: GenuiNode, column: number): string {
    const rows = this.tableRows(node);
    const sum = rows.reduce((total, row) => {
      const value = this.state().numericCell(row[column]);
      return total + (value ?? 0);
    }, 0);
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
   * @param {GenuiNode} node The table node.
   * @returns {string} Markdown table.
   */
  tableMarkdown(node: GenuiNode): string {
    const table = node as unknown as { columns?: string[] };
    const columns = table.columns ?? [];
    const rows = this.tableRows(node).map((row) => columns.map((_, index) => this.cellText(row[index])).join(' | '));
    return [
      `| ${columns.join(' | ')} |`,
      `| ${columns.map(() => '---').join(' | ')} |`,
      ...rows.map((row) => `| ${row} |`),
    ].join('\n');
  }

  /**
   * @description Serialize a table node as CSV
   * @param {GenuiNode} node The table node.
   * @returns {string} CSV text with quoted cells.
   */
  tableCsv(node: GenuiNode): string {
    return this.tableRows(node)
      .map((row) => row.map((cell) => `"${this.cellText(cell).replace(/"/g, '""')}"`).join(','))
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
   * @description Read the root children of a file tree
   * @param {GenuiNode} node The file-tree node.
   * @returns {Array<Object>} Nodes.
   */
  fileTreeChildren(node: GenuiNode): { name: string; type?: string; children?: unknown[] }[] {
    return ((node as unknown as { items?: unknown[] }).items ?? []) as {
      name: string;
      type?: string;
      children?: unknown[];
    }[];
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
