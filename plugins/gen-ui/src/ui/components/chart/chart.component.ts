import { NgStyle } from '@angular/common';
import { Component, ElementRef, computed, effect, inject, input, linkedSignal, model, untracked } from '@angular/core';
import { AngularEngineKeys, Dynamic, NgxMediaService, generateRandomValue } from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import {
  DcfApexBarChartComponent,
  DcfApexFunnelChartComponent,
  DcfApexHeatmapChartComponent,
  DcfApexLineChartComponent,
  DcfApexPieChartComponent,
  DcfApexRadarChartComponent,
  DcfApexRadialChartComponent,
  DcfApexScatterChartComponent,
  DcfApexTreemapChartComponent,
} from '@decaf-ts/for-angular/charts';
import { GenuiI18nService } from '../../services/genui-i18n';
import { type GenuiBlockState } from '../../helpers/render-context';
import { type GenuiComputedRef } from '../../helpers/types/spec';
import { type GenuiNode } from '../../helpers/types/node';
import { KIT_SERIES, chartView, type IChartNode } from '../../helpers/chart-view';
import type { IDcfHarnessGenUiChartTheme } from './theme';
import { dcfHarnessGenUiChartTheme } from './theme';

/**
 * @description Draws an `echart` node with the Apex charts of the library.
 * @summary {@link chartView} picks the family, a table of the values or a notice. The chart components are
 * used only inside `@defer`, so no chart engine is read until a chart is drawn; a chunk or an engine that
 * fails to load shows the failure notice in place of the chart.
 * @class DcfHarnessGenUiChartComponent
 * @example
 * ```html
 * <ngx-decaf-harness-gen-ui-chart [node]="node" [state]="state" />
 * ```
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-gen-ui-chart',
  templateUrl: './chart.component.html',
  styleUrl: './chart.component.scss',
  imports: [
    NgStyle,
    DcfApexBarChartComponent,
    DcfApexFunnelChartComponent,
    DcfApexHeatmapChartComponent,
    DcfApexLineChartComponent,
    DcfApexPieChartComponent,
    DcfApexRadarChartComponent,
    DcfApexRadialChartComponent,
    DcfApexScatterChartComponent,
    DcfApexTreemapChartComponent,
  ],
  standalone: true,
})
export class DcfHarnessGenUiChartComponent implements IDecafComponent {
  /** Tailwind class slots. */
  readonly theme: IDcfHarnessGenUiChartTheme = dcfHarnessGenUiChartTheme;
  private readonly i18n = inject(GenuiI18nService);
  private readonly mediaService = inject(NgxMediaService);
  private readonly hostRef = inject<ElementRef<HTMLElement>>(ElementRef);

  /** @description The `echart` node. */
  readonly node = input.required<GenuiNode>();
  /** @description Block state used to resolve computed values. */
  readonly state = input<GenuiBlockState | null>(null);
  /** Caller-provided classes joined to the root slot. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-genui-chart-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() => `${this.theme.root} ${this.className()}`.trim());
  private readonly raw = computed(() => this.node() as unknown as IChartNode);
  /** @description Title of the node. */
  readonly title = computed(() => this.raw().title);
  /** @description Chart height in pixels, 300 when the node gives none. */
  readonly height = computed(() => this.raw().height ?? 300);
  /** @description What the node draws. */
  readonly view = computed(() =>
    chartView(
      this.raw(),
      (value) =>
        value !== null && typeof value === 'object'
          ? (this.state()?.resolveComputedRef(value as GenuiComputedRef) ?? 0)
          : Number(value ?? 0),
      KIT_SERIES[this.enableDarkMode() && this.mediaService.isDarkModeSignal() ? 'dark' : 'light']
    )
  );
  /** @description Whether the chart of the current node failed to draw. */
  readonly failed = linkedSignal({ source: this.node, computation: () => false });

  constructor() {
    effect(() => {
      const isDark = this.enableDarkMode() && this.mediaService.isDarkModeSignal();
      untracked(() => this.mediaService.toggleClass(this.hostRef, AngularEngineKeys.DARK_PALETTE_CLASS, isDark));
    });
  }

  /**
   * @description Localize a UI key.
   * @param {string} key The dictionary key.
   * @returns {string} The localized text.
   */
  t(key: string): string {
    return this.i18n.t(key as Parameters<GenuiI18nService['t']>[0]);
  }
}
