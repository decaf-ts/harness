import { NgStyle } from "@angular/common";
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  untracked,
} from "@angular/core";
import {
  AngularEngineKeys,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { GenuiI18nService } from "../../services/genui-i18n";
import { sampleExpr } from "../../../shared/genui/safe-math";
import type { GenuiNode } from "../../helpers/types/node";
import type { IGenuiPlotTheme } from "./theme";
import { genuiPlotTheme } from "./theme";

interface PlotSeries {
  expr: string;
  label?: string;
  color?: string;
  kind?: "line" | "area" | "scatter";
  params?: { name: string; value: number }[];
}

interface RenderedSeries {
  label: string;
  /** Colour given by the spec; `null` takes the kit class of `tone`. */
  color: string | null;
  tone: string;
  kind: string;
  path: string;
  points: [number, number][];
}

/**
 * @description Renders sampled function plots with {@link sampleExpr}
 * @summary Computes each series' points in normalized SVG space, supports line,
 * area, and scatter kinds, and falls back to a localized message when no series
 * can be sampled. No external engine is required.
 *
 * The component renders through an external template and stylesheet, takes its
 * Tailwind class slots from {@link genuiPlotTheme}, implements
 * {@link IDecafComponent}, carries `@Dynamic()` so the engine registry can
 * render it by tag, and follows the media service's dark palette through
 * {@link AngularEngineKeys.DARK_PALETTE_CLASS}. The stylesheet keeps only
 * host geometry; colours come from the kit classes of the theme.
 * @class DcfHarnessGenUiPlotComponent
 * @example
 * ```html
 * <ngx-decaf-harness-gen-ui-plot [node]="node" />
 * ```
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-gen-ui-plot",
  templateUrl: "./plot.component.html",
  styleUrl: "./plot.component.scss",
  imports: [NgStyle],
  standalone: true,
})
export class DcfHarnessGenUiPlotComponent implements IDecafComponent {
  /** Theme slots (Tailwind class strings) of the plot renderer. */
  readonly theme: IGenuiPlotTheme = genuiPlotTheme;
  private readonly i18n = inject(GenuiI18nService);
  private readonly mediaService = inject(NgxMediaService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** @description Plot node with expressions and bounds. */
  readonly node = input.required<GenuiNode>();
  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-genui-plot-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** @description Localized fallback when no series can be sampled. */
  readonly fallback = this.i18n.t("plot.failed");

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  /** @description Plot title, if declared. */
  readonly title = computed(
    () => (this.node() as unknown as { title?: string }).title
  );

  /** @description Sampled series projected into SVG space. */
  readonly series = computed<RenderedSeries[]>(() => {
    const node = this.node() as unknown as {
      series?: PlotSeries[];
      xMin?: number;
      xMax?: number;
      yMin?: number;
      yMax?: number;
    };
    const rawSeries = node.series ?? [];
    const xMin = node.xMin ?? -2 * Math.PI;
    const xMax = node.xMax ?? 2 * Math.PI;
    const samples = rawSeries.map((entry) => {
      const params = Object.fromEntries(
        (entry.params ?? []).map((param) => [param.name, param.value])
      );
      return sampleExpr(entry.expr, xMin, xMax, 160, params);
    });
    const all = samples.flat();
    if (all.length === 0) return [];
    const ys = all.map(([, y]) => y);
    const yMin = node.yMin ?? Math.min(...ys);
    const yMax = node.yMax ?? Math.max(...ys);
    const span = yMax - yMin || 1;
    return rawSeries.map((entry, index) => {
      const points: [number, number][] = samples[index]!.map(([x, y]) => [
        ((x - xMin) / (xMax - xMin || 1)) * 100,
        58 - ((y - yMin) / span) * 56,
      ]);
      const path = points
        .map(
          ([x, y], pointIndex) =>
            `${pointIndex === 0 ? "M" : "L"} ${x.toFixed(2)},${y.toFixed(2)}`
        )
        .join(" ");
      return {
        label: entry.label ?? entry.expr,
        color: entry.color ?? null,
        tone: entry.color ? "" : this.theme.tones[index % this.theme.tones.length]!,
        kind: entry.kind ?? "line",
        path,
        points,
      };
    });
  });

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
  }
}
