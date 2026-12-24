/**
 * GU36: what reaches ApexCharts when a spec colours its data.
 */
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { TranslateModule } from '@ngx-translate/core';
import ApexCharts from 'apexcharts';
import { vi } from 'vitest';
import { KIT_SERIES } from '../../helpers/chart-view';
import { GenuiBlockState } from '../../helpers/render-context';
import { type GenuiNode } from '../../helpers/types';
import { DcfHarnessGenUiNodeComponent } from '../node/node.component';

interface Built {
  series: ({ name: string; data: (number | null)[] } | number)[];
  colors: string[];
  chart: { type: string; stacked?: boolean };
  xaxis?: { categories?: string[] };
  labels?: string[];
}

/** The options of every chart ApexCharts is asked to draw; jsdom cannot draw them. */
const built: unknown[] = [];

const RED = 'rgb(1, 2, 3)';
const BLUE = 'rgb(4, 5, 6)';
const MIXED = [
  { label: 'A', value: 1, color: RED },
  { label: 'B', value: 2 },
  { label: 'C', value: 3, color: BLUE },
];
const PLAIN = MIXED.map(({ label, value }) => ({ label, value }));

async function draw(node: unknown): Promise<{ options: Built; root: HTMLElement }> {
  built.length = 0;
  const fixture = TestBed.createComponent(DcfHarnessGenUiNodeComponent);
  fixture.componentRef.setInput('node', node as GenuiNode);
  fixture.componentRef.setInput('state', new GenuiBlockState());
  fixture.detectChanges();
  await vi.waitFor(() => {
    fixture.detectChanges();
    expect(built.length).toBeGreaterThan(0);
  });
  return { options: built.at(-1) as Built, root: fixture.nativeElement as HTMLElement };
}

describe('the colours a spec gives its data', () => {
  beforeEach(async () => {
    vi.spyOn(ApexCharts.prototype, 'render').mockImplementation(function (this: unknown) {
      built.push((this as { opts: unknown }).opts);
      return Promise.resolve(this as ApexCharts);
    });
    vi.spyOn(ApexCharts.prototype, 'updateOptions').mockImplementation(function (this: unknown, options: unknown) {
      built.push(options);
      return Promise.resolve(this as ApexCharts);
    });
    vi.spyOn(ApexCharts.prototype, 'destroy').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenUiNodeComponent, TranslateModule.forRoot()],
      providers: [
        { provide: NgxMediaService, useValue: { isDarkModeSignal: signal(false), toggleClass: () => undefined } },
      ],
    });
    await TestBed.compileComponents();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it.each([
    ['chart', { type: 'chart', kind: 'bars', data: MIXED }],
    ['echart', { type: 'echart', preset: 'bar', data: MIXED }],
  ])('GU36: each bar of a %s node takes its own colour, one without takes the palette', async (_type, node) => {
    const { options } = await draw(node);

    expect(options.colors).toEqual([RED, KIT_SERIES.light[1], BLUE]);
    expect(options.chart.stacked).toBe(true);
    expect(options.series).toEqual([
      { name: 'A', data: [1, null, null] },
      { name: 'B', data: [null, 2, null] },
      { name: 'C', data: [null, null, 3] },
    ]);
  });

  it.each([
    ['chart', { type: 'chart', kind: 'bars', data: PLAIN }],
    ['echart', { type: 'echart', preset: 'bar', data: PLAIN }],
  ])('GU36: a %s node without colours keeps one series in the kit palette', async (_type, node) => {
    const { options } = await draw(node);

    expect(options.series).toHaveLength(1);
    expect(options.chart.stacked).toBe(false);
    expect(options.colors).not.toContain(RED);
  });

  it.each([
    ['chart donut', { type: 'chart', kind: 'donut', data: MIXED }],
    ['echart pie', { type: 'echart', preset: 'pie', data: MIXED }],
  ])('GU36: each slice of a %s takes its own colour', async (_type, node) => {
    expect((await draw(node)).options.colors).toEqual([RED, KIT_SERIES.light[1], BLUE]);
  });

  const REPEATED = [
    { label: 'A', value: 1 },
    { label: 'A', value: 2 },
    { label: 'B', value: 3 },
  ];
  /** The label of each category or slice as shown: rendered text keeps no trailing space. */
  const shown = (options: Built): string[] => (options.xaxis?.categories ?? options.labels)!.map((label) => label.trim());
  const values = (options: Built) => (options.series as { data: (number | null)[] }[]).map((series) => series.data);

  it.each([
    ['chart bars', { type: 'chart', kind: 'bars', data: REPEATED }],
    ['chart line', { type: 'chart', kind: 'line', data: REPEATED }],
    ['echart bar', { type: 'echart', preset: 'bar', data: REPEATED }],
    ['echart line', { type: 'echart', preset: 'line', data: REPEATED }],
    ['echart radar', { type: 'echart', preset: 'radar', data: REPEATED }],
  ])('%s draws a mark for every datum of a repeated label', async (_name, node) => {
    const { options } = await draw(node);
    // The radar builder of the library names its categories `labels`.
    expect(values(options)).toEqual([[1, 2, 3]]);
    expect(shown(options)).toEqual(['A', 'A', 'B']);
  });

  it.each([
    ['chart', { type: 'chart', kind: 'bars', data: REPEATED.map((d) => ({ ...d, color: RED })) }],
    ['echart', { type: 'echart', preset: 'bar', data: REPEATED.map((d) => ({ ...d, color: RED })) }],
  ])('a coloured %s node draws a mark for every datum of a repeated label', async (_type, node) => {
    const { options } = await draw(node);

    expect(values(options)).toEqual([
      [1, null, null],
      [null, 2, null],
      [null, null, 3],
    ]);
    expect(shown(options)).toEqual(['A', 'A', 'B']);
  });

  it('two series over repeated labels keep every value, also when both have one name', async () => {
    const series = [
      { label: 'x', data: REPEATED },
      { label: 'x', data: REPEATED.map((d) => ({ ...d, value: d.value * 10 })) },
    ];
    const { options } = await draw({ type: 'echart', preset: 'bar', series });

    expect(values(options)).toEqual([
      [1, 2, 3],
      [10, 20, 30],
    ]);
    expect(shown(options)).toEqual(['A', 'A', 'B']);
  });

  it.each([
    ['chart donut', { type: 'chart', kind: 'donut', data: REPEATED }],
    ['echart pie', { type: 'echart', preset: 'pie', data: REPEATED }],
  ])('a %s draws a slice for every datum, with the label as sent', async (_type, node) => {
    const { options } = await draw(node);

    expect(options.series).toEqual([1, 2, 3]);
    expect(options.labels).toEqual(['A', 'A', 'B']);
  });

  it('a series colour reaches its series and a series without one takes the palette', async () => {
    const series = [
      { label: 'x', color: RED, data: PLAIN },
      { label: 'y', data: PLAIN },
    ];
    const { options } = await draw({ type: 'echart', preset: 'line', series });

    expect(options.colors).toEqual([RED, KIT_SERIES.light[1]]);
  });

  it.each([
    ['chart', { type: 'chart', kind: 'line', data: MIXED }],
    ['echart', { type: 'echart', preset: 'line', data: MIXED }],
  ])('GU36: a %s line lists the colours of its points, which the library cannot paint', async (_type, node) => {
    const { root } = await draw(node);

    const keys = Array.from(root.querySelectorAll<HTMLElement>('[data-slot="keys"] li'));
    expect(keys.map((key) => [key.textContent?.trim(), key.querySelector('span')!.style.backgroundColor])).toEqual([
      ['A: 1', RED],
      ['C: 3', BLUE],
    ]);
  });
});
