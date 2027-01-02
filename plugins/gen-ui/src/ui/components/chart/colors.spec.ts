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
import { type GenuiNode } from '../../helpers/types/node';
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

async function draw(node: unknown, fields: Record<string, string> = {}): Promise<{ options: Built; root: HTMLElement }> {
  built.length = 0;
  const fixture = TestBed.createComponent(DcfHarnessGenUiNodeComponent);
  fixture.componentRef.setInput('node', node as GenuiNode);
  const state = new GenuiBlockState();
  for (const [id, value] of Object.entries(fields)) state.setField(id, value);
  fixture.componentRef.setInput('state', state);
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

  it.each([
    ['bars', [BLUE]],
    ['line', [BLUE]],
    ['donut', [BLUE, RED, BLUE]],
  ])('takes the palette in a chart of %s with only data', async (kind, colors) => {
    const { options } = await draw({ type: 'chart', kind, data: PLAIN, palette: [BLUE, RED] });
    expect(options.colors).toEqual(colors);
  });

  it('a coloured datum wins over the palette', async () => {
    const palette = [BLUE];
    const data = [{ label: 'A', value: 1, color: RED }, { label: 'B', value: 2 }];
    expect((await draw({ type: 'chart', data, palette })).options.colors).toEqual([RED, BLUE]);
    expect((await draw({ type: 'chart', kind: 'donut', data, palette })).options.colors).toEqual([RED, BLUE]);
  });

  it('draws the area under a line with only data', async () => {
    expect((await draw({ type: 'chart', kind: 'line', data: PLAIN })).options.chart.type).toBe('area');
  });

  it('lists the only point of a line with only data', async () => {
    const texts = (root: HTMLElement) =>
      [...root.querySelectorAll<HTMLElement>('[data-slot="keys"] li')].map((key) => [
        key.textContent!.trim(),
        key.querySelector('span')!.style.backgroundColor,
      ]);
    const data = PLAIN.slice(0, 1);
    expect(texts((await draw({ type: 'chart', kind: 'line', data, palette: [BLUE] })).root)).toEqual([['A: 1', BLUE]]);
    expect(texts((await draw({ type: 'chart', kind: 'line', data })).root).map(([text]) => text)).toEqual(['A: 1']);
    expect(texts((await draw({ type: 'chart', kind: 'line', data: PLAIN })).root)).toEqual([]);
  });

  it('filters the data of a chart by the text of its field, and an unknown or empty field keeps all', async () => {
    const node = { type: 'chart', kind: 'donut', data: PLAIN, filter: 'q' };
    expect((await draw(node, { q: 'b' })).options.labels).toEqual(['B']);
    expect((await draw(node, { q: ' ' })).options.labels).toEqual(['A', 'B', 'C']);
    expect((await draw({ ...node, filter: 'constructor' })).options.labels).toEqual(['A', 'B', 'C']);
  });

  describe('chart with series', () => {
    const Q = (...points: [string, unknown][]) => points.map(([label, value]) => ({ label, value }));
    const SERIES = [
      { label: 'Plan', data: Q(['Q1', 1], ['Q3', 3]) },
      { label: 'Done', data: Q(['Q1', 4], ['Q2', 5], ['Q3', 6], ['Q4', 7]) },
    ];
    const DRAWN = [
      { name: 'Plan', data: [1, null, 3, null] },
      { name: 'Done', data: [4, 5, 6, 7] },
    ];
    type Full = Built & { legend: { show: boolean }; plotOptions?: { bar: { horizontal: boolean } } };

    it.each([
      ['grouped', {}, false, false],
      ['stacked', { stacked: true }, true, false],
      ['horizontal', { horizontal: true }, false, true],
      ['stacked and horizontal', { stacked: true, horizontal: true }, true, true],
    ])('draws %s bars with every category in order, and a legend', async (_name, flags, stacked, horizontal) => {
      const options = (await draw({ type: 'chart', kind: 'bars', data: [], series: SERIES, ...flags })).options as Full;

      expect(options.series).toEqual(DRAWN);
      expect(options.xaxis!.categories).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
      expect([options.chart.stacked, options.plotOptions!.bar.horizontal, options.legend.show]).toEqual([stacked, horizontal, true]);
    });

    it('draws one line by series without `data`, with a legend from two on and the area only under a single one', async () => {
      const several = (await draw({ type: 'chart', kind: 'line', series: SERIES, stacked: true })).options as Full;
      expect([several.series, several.chart.type, several.legend.show]).toEqual([DRAWN, 'line', true]);

      const one = (await draw({ type: 'chart', kind: 'line', series: [SERIES[1]] })).options as Full;
      expect([one.legend.show, one.chart.type]).toEqual([false, 'area']);
    });

    it('takes the colour of the series, then of the palette, then of the kit', async () => {
      const coloured = [{ ...SERIES[0], color: RED }, SERIES[1]];
      expect((await draw({ type: 'chart', series: coloured, palette: ['x', BLUE] })).options.colors).toEqual([RED, BLUE]);
      expect((await draw({ type: 'chart', series: coloured })).options.colors).toEqual([RED, KIT_SERIES.light[1]]);
    });

    it('leaves a gap for a value it cannot read, resolves a computed one and keeps repeated names apart', async () => {
      const series = [
        { label: 'S', data: Q(['a', null], ['b', 'x'], ['c', { $computed: 'none' }], ['c', 2]) },
        { label: 'S', data: [null, { value: 3 }] },
        null,
        { label: 'T' },
      ];
      const { options } = await draw({ type: 'chart', series });
      const drawn = options.series as { name: string; data: (number | null)[] }[];

      expect(drawn.map((entry) => entry.name.trim())).toEqual(['S', 'S', 'T']);
      expect(drawn.map((entry) => entry.data)).toEqual([
        [null, null, null, 2, null],
        [null, null, null, null, 3],
        [null, null, null, null, null],
      ]);
    });

    it('lists every value in the table for screen readers', async () => {
      const { root } = await draw({ type: 'chart', series: SERIES });
      const cells = [...root.querySelectorAll('tbody tr')].map((row) => [...row.children].map((cell) => cell.textContent!.trim()));
      expect(cells).toContainEqual(['Q2', '5', 'Done']);
      expect(cells).toHaveLength(8);
    });

    const keys = (root: HTMLElement) =>
      [...root.querySelectorAll<HTMLElement>('[data-slot="keys"] li')].map((key) => [
        key.textContent!.trim(),
        key.querySelector('span')!.style.backgroundColor,
      ]);

    it('lists the points of a line that have a gap at both sides, in the colour of their series', async () => {
      const series = [
        { label: 'Plan', color: RED, data: Q(['Q1', 1], ['Q3', 3], ['Q4', 4], ['Q6', 6]) },
        { label: 'Done', color: BLUE, data: Q(['Q1', 1], ['Q2', 2], ['Q3', 3], ['Q4', 4], ['Q5', 5], ['Q6', 6]) },
      ];
      expect(keys((await draw({ type: 'chart', kind: 'line', series })).root)).toEqual([
        ['Plan · Q1: 1', RED],
        ['Plan · Q6: 6', RED],
      ]);
      expect(keys((await draw({ type: 'chart', kind: 'bars', series })).root)).toEqual([]);
    });

    it('gives eight series eight colours, and five or fewer those of the library', async () => {
      const many = (count: number) => Array.from({ length: count }, (_, index) => ({ label: `S${index}`, data: PLAIN }));
      const eight = (await draw({ type: 'chart', series: many(8) })).options.colors;
      expect(new Set(eight).size).toBe(8);
      expect(eight.slice(0, 5)).toEqual(KIT_SERIES.light);
      expect((await draw({ type: 'chart', series: many(5) })).options.colors).toHaveLength(5);
    });

    it('filters the categories of every series by the text of its field', async () => {
      const { options } = await draw({ type: 'chart', series: SERIES, filter: 'q' }, { q: ' q3 ' });
      expect(options.xaxis!.categories).toEqual(['Q3']);
      expect(options.series).toEqual([{ name: 'Plan', data: [3] }, { name: 'Done', data: [6] }]);
    });

    it('says in the table for screen readers that it is cut', async () => {
      const points = Array.from({ length: 60 }, (_, index) => ({ label: `d${index}`, value: index }));
      const series = Array.from({ length: 4 }, (_, index) => ({ label: `S${index}`, data: points }));
      const { root } = await draw({ type: 'chart', series });
      expect(root.querySelectorAll('tbody tr')).toHaveLength(200);
      expect(root.querySelector('caption')!.textContent).toContain('component.chart.table_truncated');
    });

    it('a donut ignores the series', async () => {
      const { options } = await draw({ type: 'chart', kind: 'donut', data: PLAIN, series: SERIES });
      expect(options.series).toEqual([1, 2, 3]);
    });
  });
});
