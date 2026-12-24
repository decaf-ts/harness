import { signal } from '@angular/core';
import { ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { DcfGanttComponent } from '@decaf-ts/for-angular/gantt';
import { NgxGanttComponent } from '@worktile/gantt';
import { TranslateModule } from '@ngx-translate/core';
import { repairSchedule } from '../../../shared/genui/schedule-data';
import { GenuiBlockState } from '../../helpers/render-context';
import { type GenuiNode } from '../../helpers/types';
import { DcfHarnessGenUiNodeComponent } from '../node/node.component';
import { DcfHarnessGenUiGanttComponent } from './gantt.component';

const media = {
  provide: NgxMediaService,
  useValue: { isDarkModeSignal: signal(false), toggleClass: () => undefined },
};

class NoopObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

const PLAN = {
  type: 'gantt',
  title: 'Roadmap',
  rows: [
    {
      group: 'Core',
      items: [
        { label: 'Build', start: '2026-11-01', end: '2026-11-03', progress: 60, color: '#ff0000' },
        { label: 'QA', start: '2026-11-04', end: '2026-11-05', action: 'open-qa' },
      ],
    },
    { group: 'Ops', items: [{ label: 'Ship', start: '2026-11-08', milestone: true, hint: 'Friday release' }] },
  ],
};

function state(): GenuiBlockState {
  const value = new GenuiBlockState();
  value.configure({ items: [] }, { sessionId: 's', blockId: 'b', specId: '1' }, new Set());
  return value;
}

async function mount(raw: unknown, blockState = state()): Promise<ComponentFixture<DcfHarnessGenUiGanttComponent>> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiGanttComponent);
  fixture.componentRef.setInput('node', raw as GenuiNode);
  fixture.componentRef.setInput('state', blockState);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const host = (fixture: ComponentFixture<unknown>): HTMLElement => fixture.nativeElement as HTMLElement;
const library = (fixture: ComponentFixture<unknown>): DcfGanttComponent<never> =>
  fixture.debugElement.query(By.directive(DcfGanttComponent)).componentInstance;

/** jsdom gives the timeline no width, so the vendor mounts no bar: the spec adds the one the library reads. */
function press(fixture: ComponentFixture<unknown>, taskId: string, key: string): void {
  const bar = document.createElement('div');
  bar.className = 'gantt-bar-content';
  bar.setAttribute('data-gantt-task-id', taskId);
  host(fixture).querySelector('.dcf-gantt')!.appendChild(bar);
  bar.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  fixture.detectChanges();
}

describe('DcfHarnessGenUiGanttComponent', () => {
  beforeEach(async () => {
    vi.stubGlobal('ResizeObserver', NoopObserver);
    vi.stubGlobal('IntersectionObserver', NoopObserver);
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenUiGanttComponent, DcfHarnessGenUiNodeComponent, TranslateModule.forRoot()],
      providers: [media],
      deferBlockBehavior: DeferBlockBehavior.Playthrough,
    });
    await TestBed.compileComponents();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('GU22: a gantt node is the library Gantt, read-only and with no toolbar', async () => {
    const fixture = TestBed.createComponent(DcfHarnessGenUiNodeComponent);
    fixture.componentRef.setInput('node', PLAN as unknown as GenuiNode);
    fixture.componentRef.setInput('state', state());
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const gantt = library(fixture);
    expect(gantt.readOnly()).toBe(true);
    expect(gantt.showToolbar()).toBe(false);
    expect(host(fixture).querySelector('[role="toolbar"]')).toBeNull();
    expect(host(fixture).textContent).toContain('Roadmap');
  });

  it('GU22: rows carry label, group, start, end, progress, milestone and colour', async () => {
    const gantt = library(await mount(PLAN));
    const config = gantt.config() as unknown as Record<string, (task: unknown) => unknown>;
    const rows = gantt.items().map((task) =>
      ['title', 'group', 'start', 'end', 'progress', 'milestone', 'color'].map((key) => config[key]!(task))
    );
    expect(rows).toEqual([
      ['Build', 'Core', new Date(2026, 10, 1), new Date(2026, 10, 3), 0.6, false, '#ff0000'],
      ['QA', 'Core', new Date(2026, 10, 4), new Date(2026, 10, 5), null, false, null],
      ['Ship', 'Ops', new Date(2026, 10, 8), new Date(2026, 10, 8), null, true, null],
    ]);
    expect(gantt.viewType()).toBe('day');
    expect(gantt.start()).toBeNull();
  });

  it('GU22: progress over 100 is 1, and the validated node of the agent is drawn the same way', async () => {
    const raw = { type: 'gantt', rows: [{ label: 'a', start: '2026-11-01', end: '2026-11-02', progress: 150 }] };
    for (const node of [raw, repairSchedule(raw)]) {
      const gantt = library(await mount(node));
      expect((gantt.items()[0] as unknown as { progress: number }).progress).toBe(1);
    }
  });

  it('a clock axis spans the day of its tasks only', async () => {
    const gantt = library(await mount({ type: 'gantt', rows: [{ label: 'a', start: '08:00', end: '20:00' }] }));
    expect(gantt.viewType()).toBe('hour');
    expect([gantt.start(), gantt.end()]).toEqual([new Date(2024, 0, 1, 8), new Date(2024, 0, 1, 20)]);
    expect(gantt.showTodayLine()).toBe(false);
  });

  it('GU23: the timeline of a clock axis stays in the week of its day', async () => {
    const fixture = await mount({ type: 'gantt', rows: [{ label: 'a', start: '08:00', end: '20:00' }] });
    const view = fixture.debugElement.query(By.directive(NgxGanttComponent)).componentInstance.view;
    const day = (library(fixture).start() as Date).getTime();
    expect(Math.abs(view.start.value.getTime() - day)).toBeLessThan(8 * 86_400_000);
    expect(view.unitTicks.length).toBeLessThanOrEqual(24 * 8);
  });

  it.each([
    ['GU24: 3 tasks in 2 groups give the header plus 5 rows', PLAN, '198px'],
    [
      'GU24: 40 tasks ask for more than the maximum, which the library clips and scrolls',
      { type: 'gantt', rows: Array.from({ length: 40 }, (_, i) => ({ label: `t${i}`, start: '2026-11-01', end: '2026-11-02' })) },
      '1318px',
    ],
  ])('%s', async (_name, node, height) => {
    const fixture = await mount(node);
    const canvas = host(fixture).querySelector<HTMLElement>('.dcf-gantt-canvas')!;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(canvas.style.getPropertyValue('--dcf-gantt-content-height')).toBe(height);
    });
    expect(library(fixture).autoHeight()).toBe(true);
    expect(canvas.hasAttribute('data-auto-height')).toBe(true);
  });

  it('GU25: selecting a task with an action sends it with the authored values and its group', async () => {
    const blockState = state();
    const fired: [string, Record<string, unknown>][] = [];
    blockState.onAction = (name, payload) => fired.push([name, payload]);
    const fixture = await mount(PLAN, blockState);

    press(fixture, '1', 'Enter');

    expect(fired).toEqual([['open-qa', { type: 'gantt', label: 'QA', start: '2026-11-04', end: '2026-11-05', group: 'Core' }]]);
    expect(host(fixture).querySelector('[data-slot="hint"]')).toBeNull();
  });

  it('GU25: selecting a task without an action shows its hint and sends nothing', async () => {
    const blockState = state();
    const fired = vi.fn();
    blockState.onAction = fired;
    const fixture = await mount(PLAN, blockState);

    press(fixture, '2', 'Enter');

    expect(host(fixture).querySelector('[data-slot="hint"]')!.textContent?.trim()).toBe('Friday release');
    expect(fired).not.toHaveBeenCalled();
  });

  it('GU26: the help is off screen, linked to the chart and names no editing action', async () => {
    const fixture = await mount(PLAN);
    const region = host(fixture).querySelector('[role="region"]')!;
    const help = host(fixture).querySelector('.dcf-gantt-help')!;
    expect(library(fixture).showHelp()).toBe(false);
    expect(help.classList.contains('sr-only')).toBe(true);
    expect(region.getAttribute('aria-describedby')).toBe(help.id);
    expect(help.textContent?.trim()).toMatch(/^Enter or Space selects a task\./);
    expect(help.textContent).not.toMatch(/Alt|\[|\]|move|resize|progress|drag|change/i);
  });

  it('GU27: with no row holding a valid date the empty state shows', async () => {
    const fixture = await mount({ type: 'gantt', rows: [{ label: 'a', start: 'soon', end: 'later' }] });
    expect(host(fixture).querySelector('ngx-decaf-empty-state')!.textContent).toContain('No tasks scheduled.');
    expect(host(fixture).querySelector('ngx-gantt')).toBeNull();
  });
});
