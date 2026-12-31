/**
 * @module harness-core/ui/components/run-graph-mini/run-graph-mini.component
 * @description Compact task-graph summary of the harness run and project cards.
 * @summary Renders the read-only miniature through the external template and the
 * {@link harnessRunGraphMiniTheme} slots; the host palette follows
 * {@link NgxMediaService}.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import {
  AngularEngineKeys,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import { HarnessUiApi } from '../../api/harness-api.service';
import { harnessErrorMessage } from '../../api/errors';
import { layoutGraph, subtreeOf } from '../../undrawn/graph-layout';
import type { GraphLayout } from '../../undrawn/graph-layout';
import type { TaskGraphView } from '../../api/types';
import type { IHarnessRunGraphMiniTheme } from './theme';
import { harnessRunGraphMiniTheme } from './theme';

/**
 * @description Compact task-graph summary (`ngx-decaf-harness-run-graph-mini`).
 * @summary Read-only miniature of the task graph used inside run and project
 * cards. Renders the layout from a supplied `graph` input or loads one for a
 * `projectId`, and shows a translated node/edge summary line. Every visual class
 * comes from {@link harnessRunGraphMiniTheme}, the component implements
 * {@link IDecafComponent}, carries `@Dynamic()` and OnPush, and the host palette
 * follows {@link NgxMediaService}.
 *
 * Data-testids (`run-graph-mini`, `run-graph-mini-title`, `run-graph-mini-state`,
 * `run-graph-mini-error`, `run-graph-mini-viewport`, `run-graph-mini-svg`) are the
 * verification contract.
 * @class RunGraphMini
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-run-graph-mini',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfTranslatePipe],
  templateUrl: './run-graph-mini.component.html',
  styleUrl: './run-graph-mini.component.scss',
})
// catalog-registered component id is RunGraphMini
export class RunGraphMini implements IDecafComponent {
  /** Theme slots of the mini graph. */
  readonly theme: IHarnessRunGraphMiniTheme = harnessRunGraphMiniTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);
  private readonly api = inject(HarnessUiApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-run-graph-mini-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Pre-supplied task graph; when absent the graph is loaded for `projectId`. */
  readonly graph = input<TaskGraphView | null>(null);
  /** Project whose graph is loaded when no `graph` is supplied. */
  readonly projectId = input<string | null>(null);
  /** Optional subtree root task id. */
  readonly rootTaskId = input<string | null>(null);
  /** Visible title override; defaults to the translated mini title. */
  readonly label = input('');
  /** A drawing that is already laid out; nothing is read or laid out again. */
  readonly drawing = input<GraphLayout | null>(null);
  /** Plain drawing: no title, no block text, no border of its own; blocks are filled. */
  readonly plain = input(false);
  /** Rectangle over a plain drawing, in drawing measures. */
  readonly frame = input<{ x: number; y: number; width: number; height: number } | null>(null);
  /** Id of the block that is chosen. */
  readonly marked = input<string | null>(null);

  /** A click or drag on the drawing, in the measures of the drawing. */
  readonly pointEvent = output<{ x: number; y: number }>();

  readonly view = signal<TaskGraphView | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly effectiveView = computed<TaskGraphView | null>(() => {
    const source = this.graph() ?? this.view();
    if (!source) return null;
    return subtreeOf(source, this.rootTaskId());
  });

  readonly layout = computed<GraphLayout | null>(() => {
    const ready = this.drawing();
    if (ready) return ready;
    const view = this.effectiveView();
    return view ? layoutGraph(view) : null;
  });

  readonly summary = computed(() => {
    const layout = this.layout();
    return this.translate.instant('harness.graph.miniSummary', {
      nodes: String(layout?.nodes.length ?? 0),
      edges: String(layout?.edges.length ?? 0),
    });
  });

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => `${this.theme.root} ${this.className()}`.trim());

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
    effect(() => {
      if (this.drawing()) {
        untracked(() => {
          this.error.set(null);
          this.loading.set(false);
        });
        return;
      }
      const supplied = this.graph();
      if (supplied) {
        untracked(() => {
          this.view.set(supplied);
          this.error.set(null);
          this.loading.set(false);
        });
        return;
      }
      const projectId = this.projectId();
      untracked(() => this.load(projectId ?? undefined));
    });
  }

  /**
   * @description Load the task graph of one project (or the whole workspace).
   * @summary Surfaces a failure through the error signal and clears the loading
   * flag on both outcomes.
   * @param {string} [projectId] - project whose graph is loaded.
   * @returns {void}
   */
  load(projectId?: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.api
      .graph(projectId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (view) => {
          this.view.set(view);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.error.set(harnessErrorMessage(error));
          this.loading.set(false);
        },
      });
  }

  private dragging = false;

  /**
   * @description Handle a click on the drawing.
   * @summary Emits the point under the pointer in drawing measures.
   * @param {MouseEvent} event - the click event.
   * @returns {void}
   */
  handlePoint(event: MouseEvent): void {
    const point = this.pointOf(event);
    if (point) this.pointEvent.emit(point);
  }

  /**
   * @description Start a drag on the drawing.
   * @param {PointerEvent} event - the pointer event.
   * @returns {void}
   */
  handlePointerDown(event: PointerEvent): void {
    this.dragging = true;
    const point = this.pointOf(event);
    if (point) this.pointEvent.emit(point);
  }

  /**
   * @description Report the point of a drag that is under way.
   * @param {PointerEvent} event - the pointer event.
   * @returns {void}
   */
  handlePointerMove(event: PointerEvent): void {
    if (!this.dragging) return;
    const point = this.pointOf(event);
    if (point) this.pointEvent.emit(point);
  }

  /**
   * @description End a drag on the drawing.
   * @returns {void}
   */
  handlePointerUp(): void {
    this.dragging = false;
  }

  private pointOf(event: MouseEvent): { x: number; y: number } | null {
    const drawing = this.layout();
    const target = event.currentTarget as SVGSVGElement | null;
    if (!drawing || !target) return null;
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scale = Math.min(rect.width / drawing.width, rect.height / drawing.height);
    const offsetX = (rect.width - drawing.width * scale) / 2;
    const offsetY = (rect.height - drawing.height * scale) / 2;
    const x = (event.clientX - rect.left - offsetX) / scale;
    const y = (event.clientY - rect.top - offsetY) / scale;
    return {
      x: Math.min(drawing.width, Math.max(0, Math.round(x * 100) / 100)),
      y: Math.min(drawing.height, Math.max(0, Math.round(y * 100) / 100)),
    };
  }
}
