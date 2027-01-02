import { signal } from '@angular/core';
import { ComponentFixture, DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { TranslateModule } from '@ngx-translate/core';
import { GenuiBlockState } from '../../helpers/render-context';
import { type GenuiNode } from '../../helpers/types/node';
import { DcfHarnessGenUiNodeComponent } from '../node/node.component';
import { DcfHarnessGenUiChartComponent } from './chart.component';

const DATA = [
  { label: 'Jan', value: 12 },
  { label: 'Feb', value: 19 },
];
const SERIES = [
  { label: 'A', color: '#ff0000', data: DATA },
  { label: 'B', color: '#00ff00', data: DATA },
];

const media = {
  provide: NgxMediaService,
  useValue: { isDarkModeSignal: signal(false), toggleClass: () => undefined },
};

async function configure(behavior = DeferBlockBehavior.Playthrough): Promise<void> {
  TestBed.configureTestingModule({
    imports: [DcfHarnessGenUiChartComponent, DcfHarnessGenUiNodeComponent, TranslateModule.forRoot()],
    providers: [media],
    deferBlockBehavior: behavior,
  });
  await TestBed.compileComponents();
}

async function mount(node: unknown): Promise<ComponentFixture<DcfHarnessGenUiChartComponent>> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiChartComponent);
  fixture.componentRef.setInput('node', node as GenuiNode);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const host = (fixture: ComponentFixture<unknown>): HTMLElement => fixture.nativeElement as HTMLElement;

describe('DcfHarnessGenUiChartComponent', () => {
  describe('drawn charts', () => {
    beforeEach(() => configure());

    it.each([
      ['bar', 'bar', {}],
      ['line', 'line', { area: false }],
      ['area', 'line', { area: true }],
      ['bigline', 'line', { area: false }],
      ['pie', 'pie', { donut: false }],
      ['radar', 'radar', {}],
      ['gauge', 'radial', { semi: true }],
    ])('GU28: preset %s is the Apex %s chart with its title, data, series and height', async (preset, family, config) => {
      const series = family === 'pie' || family === 'radial' ? undefined : SERIES;
      const fixture = await mount({ type: 'echart', preset, title: 'Sessions', height: 220, data: DATA, series });

      const chart = fixture.debugElement.query(By.css(`ngx-decaf-apex-${family}-chart`)).componentInstance;
      expect(chart.config()).toMatchObject({ title: 'Sessions', ...config });
      expect(chart.height()).toBe(220);
      expect(chart.data()).toEqual(
        series
          ? [
              { x: 'Jan', y: 12, series: 'A' },
              { x: 'Feb', y: 19, series: 'A' },
              { x: 'Jan', y: 12, series: 'B' },
              { x: 'Feb', y: 19, series: 'B' },
            ]
          : [
              { name: 'Jan', value: 12 },
              { name: 'Feb', value: 19 },
            ]
      );
      if (series) expect(chart.colors()).toEqual(['#ff0000', '#00ff00']);
    });

    it.each(['scatter', 'funnel', 'heatmap', 'treemap'])(
      'GU29: preset %s uses the Apex component the library exports',
      async (preset) => {
        const fixture = await mount({ type: 'echart', preset, data: DATA });
        expect(host(fixture).querySelector(`ngx-decaf-apex-${preset}-chart`)).not.toBeNull();
      }
    );

    it.each([
      ['sankey', { links: [{ from: 'a', to: 'b', value: 3 }] }, ['a', 'b', '3']],
      ['graph', { links: [{ from: 'x', to: 'y' }] }, ['x', 'y', '']],
      ['wordCloud', { data: DATA }, ['Jan', '12']],
      ['wordCloud', { series: SERIES }, ['A', 'Jan', '12']],
    ])('GU29: preset %s shows its values in a table under the title', async (preset, values, first) => {
      const fixture = await mount({ type: 'echart', preset, title: 'Flows', ...values });

      expect(host(fixture).querySelector('[data-slot="title"]')?.textContent?.trim()).toBe('Flows');
      const cells = Array.from(host(fixture).querySelectorAll('tbody tr:first-child td'), (td) => td.textContent?.trim());
      expect(cells).toEqual(first);
    });

    it('GU33: a chart that fails to draw shows the error state', async () => {
      const fixture = await mount({ type: 'echart', preset: 'bar', title: 'Sessions', data: DATA });

      fixture.debugElement.query(By.css('ngx-decaf-apex-bar-chart')).componentInstance.chartErrorEvent.emit(new globalThis.Error('boom'));
      fixture.detectChanges();

      expect(host(fixture).querySelector('[data-slot="failed"]')?.textContent).toContain('Chart could not be rendered');
      expect(host(fixture).querySelector('ngx-decaf-apex-bar-chart')).toBeNull();
      expect(host(fixture).querySelector('[data-slot="title"]')?.textContent).toContain('Sessions');

      fixture.componentRef.setInput('node', { type: 'echart', preset: 'bar', data: DATA } as unknown as GenuiNode);
      fixture.detectChanges();
      expect(host(fixture).querySelector('[data-slot="failed"]')).toBeNull();
    });
  });

  describe('inside a block', () => {
    it.each([
      ['chart', { type: 'chart', kind: 'bars', data: DATA }, 'bar'],
      ['progress ring', { type: 'progress', variant: 'ring', value: 40 }, 'radial'],
    ])('GU33: a %s node that fails to draw shows the error state and keeps the other items', async (_name, node, family) => {
      await configure();
      const fixture = mountCard([node, { type: 'text', content: 'still here' }]);
      await fixture.whenStable();
      fixture.detectChanges();

      fixture.debugElement.query(By.css(`ngx-decaf-apex-${family}-chart`)).componentInstance.chartErrorEvent.emit(new globalThis.Error('boom'));
      fixture.detectChanges();

      expect(host(fixture).textContent).toContain('Chart could not be rendered');
      expect(host(fixture).textContent).toContain('still here');
    });

    function mountCard(items: unknown[]): ComponentFixture<DcfHarnessGenUiNodeComponent> {
      const fixture = TestBed.createComponent(DcfHarnessGenUiNodeComponent);
      fixture.componentRef.setInput('node', { type: 'col', items } as unknown as GenuiNode);
      fixture.componentRef.setInput('state', new GenuiBlockState());
      fixture.detectChanges();
      return fixture;
    }

    it('GU30: a node with only a raw option shows its title and a notice, and the other items render', async () => {
      await configure();
      const fixture = mountCard([
        { type: 'echart', title: 'Old chart', option: { series: [] } },
        { type: 'text', content: 'still here' },
      ]);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(host(fixture).textContent).toContain('Old chart');
      expect(host(fixture).querySelector('[data-slot="unsupported"]')?.textContent).toContain('no longer drawn');
      expect(host(fixture).textContent).toContain('still here');
    });

    it('GU33: a chart chunk that fails to load shows the error state and keeps the other items', async () => {
      await configure(DeferBlockBehavior.Manual);
      const fixture = mountCard([
        { type: 'echart', preset: 'bar', data: DATA },
        { type: 'text', content: 'still here' },
      ]);

      for (const block of await fixture.getDeferBlocks()) await block.render(DeferBlockState.Error);

      expect(host(fixture).textContent).toContain('Chart could not be rendered');
      expect(host(fixture).textContent).toContain('still here');
    });
  });
});
