import { signal } from '@angular/core';
import { ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { DcfGanttComponent } from '@decaf-ts/for-angular/gantt';
import { NgxGanttComponent } from '@worktile/gantt';
import { TranslateModule } from '@ngx-translate/core';
import { repairSchedule } from '../../../shared/genui/schedule-data';
import { GenuiBlockState } from '../../helpers/render-context';
import { type GenuiNode } from '../../helpers/types/node';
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
    { group: 'Ops', items: [{ label: 'Ship', start: '2026-11-08', milestone: true, hint: 'Friday release', tone: 'success' }] },
  ],
};

const TWO_FORMATS = {
  type: 'gantt',
  title: 'Launch',
  rows: [
    { label: 'Freeze', start: '2026-11-01', end: '2026-11-03' },
    {
      group: 'Launch day',
      axis: { start: '08:00', end: '18:00' },
      items: [
        { label: 'Deploy', start: '09:00', end: '10:00', action: 'deploy' },
        { label: 'Watch', start: '10:00', end: '11:00', hint: 'On call' },
      ],
    },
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
const libraries = (fixture: ComponentFixture<unknown>): DcfGanttComponent<never>[] =>
  fixture.debugElement.queryAll(By.directive(DcfGanttComponent)).map((found) => found.componentInstance);
const library = (fixture: ComponentFixture<unknown>): DcfGanttComponent<never> => libraries(fixture)[0]!;

/** jsdom gives the timeline no width, so the vendor mounts no bar: the spec adds the one the library reads. */
function press(fixture: ComponentFixture<unknown>, taskId: string, key: string, chart = 0): void {
  const bar = document.createElement('div');
  bar.className = 'gantt-bar-content';
  bar.setAttribute('data-gantt-task-id', taskId);
  host(fixture).querySelectorAll('.dcf-gantt')[chart]!.appendChild(bar);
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

  // Destroy the fixtures first: a deferred chart drawn after the stubs leave throws `ResizeObserver is not defined`.
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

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
      ['Ship', 'Ops', new Date(2026, 10, 8), new Date(2026, 10, 8), null, true, 'var(--color-success-700)'],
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

  const titles = (gantt: DcfGanttComponent<never>): string[] => gantt.items().map((task) => (task as unknown as { label: string }).label);

  it('a group with its own axis in another time format has its own chart and scale', async () => {
    const blockState = state();
    const fired = vi.fn();
    blockState.onAction = fired;
    const fixture = await mount(TWO_FORMATS, blockState);
    const [main, other] = libraries(fixture);

    expect(libraries(fixture).map(titles)).toEqual([['Freeze'], ['Deploy', 'Watch']]);
    expect([main!.viewType(), other!.viewType()]).toEqual(['day', 'hour']);
    expect([other!.start(), other!.end()]).toEqual([new Date(2024, 0, 1, 9), new Date(2024, 0, 1, 11)]);
    expect([main!.label(), other!.label()]).toEqual(['Launch', 'Launch: Launch day']);
    const ids = libraries(fixture).flatMap((gantt) => gantt.items().map((task) => (task as unknown as { id: string }).id));
    expect(new Set(ids).size).toBe(3);
    const helps = [...host(fixture).querySelectorAll('.dcf-gantt-help')].map((help) => help.id);
    expect(new Set(helps).size).toBe(2);

    press(fixture, '1', 'Enter', 1);
    expect(fired.mock.calls).toEqual([['deploy', { type: 'gantt', label: 'Deploy', start: '09:00', end: '10:00', group: 'Launch day' }]]);
    press(fixture, '2', 'Enter', 1);
    expect(host(fixture).querySelector('[data-slot="hint"]')!.textContent?.trim()).toBe('On call');
  });

  it('a group without an axis holding the other format is drawn apart too', async () => {
    const [main, day] = TWO_FORMATS.rows;
    const rows = [main, { group: day!.group, items: day!.items }];
    expect(libraries(await mount({ type: 'gantt', rows })).map(titles)).toEqual([['Freeze'], ['Deploy', 'Watch']]);
  });

  it('groups sharing the time format of the root stay in one chart', async () => {
    expect(libraries(await mount(PLAN))).toHaveLength(1);
  });

  const nows = (fixture: ComponentFixture<unknown>): (string | undefined)[] =>
    [...host(fixture).querySelectorAll('[data-slot="now"]')].map((line) => line.textContent?.trim());

  it('an authored `now` is a text line, and the today of the browser is off', async () => {
    const rows = [{ label: 'a', start: '2026-11-01', end: '2026-11-05' }];
    const fixture = await mount({ type: 'gantt', now: '2026-11-03', nowLabel: 'Freeze', rows });
    expect(nows(fixture)).toEqual(['Freeze: 2026-11-03']);
    expect([library(fixture).showTodayLine(), library(fixture).showTodayMarker()]).toEqual([false, false]);

    expect(nows(await mount({ type: 'gantt', now: '2026-11-03', rows }))).toEqual(['Now: 2026-11-03']);

    const without = await mount({ type: 'gantt', rows });
    expect(nows(without)).toEqual([]);
    expect([library(without).showTodayLine(), library(without).showTodayMarker()]).toEqual([true, true]);
  });

  it('the `now` of a group with its own axis is named after its group', async () => {
    const [main, day] = TWO_FORMATS.rows;
    const fixture = await mount({ type: 'gantt', rows: [main, { ...day, now: '09:30', nowLabel: 'Cutover' }] });
    expect(nows(fixture)).toEqual(['Launch day · Cutover: 09:30']);
    expect(libraries(fixture).map((gantt) => gantt.showTodayLine())).toEqual([false, false]);
  });

  it('a span past 100 years shows a message and never mounts the library', async () => {
    const fixture = await mount({ type: 'gantt', rows: [{ label: 'a', start: '0226-01-01', end: '2026-01-05' }] });
    expect(host(fixture).querySelector('[data-slot="too-wide"]')!.textContent).toContain('more than 100 years');
    expect(libraries(fixture)).toHaveLength(0);
    expect(host(fixture).querySelector('ngx-gantt')).toBeNull();
  });

  it('dates the library misreads show a message and never mount it', async () => {
    const fixture = await mount({ type: 'gantt', rows: [{ label: 'a', start: '2000-01-01', end: '2000-01-05' }] });
    expect(host(fixture).querySelector('[data-slot="misread"]')!.textContent).toContain('table');
    expect(libraries(fixture)).toHaveLength(0);
  });

  it.each([
    ['0050-01-01', '0050-01-05'],
    ['0099-12-31', '0099-12-31'],
    ['0099-12-20', '0100-01-10'],
  ])('a date before the year 100 (%s to %s) shows the message and never mounts the library', async (start, end) => {
    const fixture = await mount({ type: 'gantt', rows: [{ label: 'a', start, end }] });
    expect(host(fixture).querySelector('[data-slot="misread"]')!.textContent).toContain('table');
    expect(libraries(fixture)).toHaveLength(0);
  });

  it('0100-01-01 is drawn', async () => {
    const fixture = await mount({ type: 'gantt', rows: [{ label: 'a', start: '0100-01-01', end: '0100-01-01' }] });
    expect(libraries(fixture)).toHaveLength(1);
  });

  it('GU22: `tone` gives the kit colour, and `color` wins over it', async () => {
    const tones = ['accent', 'success', 'warning', 'danger', 'muted', 'nope'];
    const rows = tones.map((tone) => ({ label: tone, start: '2026-11-01', end: '2026-11-02', tone }));
    rows.push({ ...rows[1]!, color: '#ff0000' } as (typeof rows)[number]);
    const gantt = library(await mount({ type: 'gantt', rows }));
    expect(gantt.items().map((task) => (task as unknown as { color: string | null }).color)).toEqual([
      'var(--color-secondary-light-500)',
      'var(--color-success-700)',
      'var(--color-warning-700)',
      'var(--color-error-500)',
      'var(--color-gray-500)',
      null,
      '#ff0000',
    ]);
  });
});
