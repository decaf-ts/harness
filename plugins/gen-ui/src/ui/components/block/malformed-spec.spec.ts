/**
 * Every member of every node, removed, `null` or of another type: the fence draws what it can and never throws.
 */
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { TranslateModule } from '@ngx-translate/core';
import { signal } from '@angular/core';
import { provideGenui } from '../../helpers/genui.config';
import { resolveFenceSpec } from '../../helpers/fence';
import { DcfHarnessGenUiBlockComponent } from './block.component';

const PIXEL = 'https://example.com/a.png';
const DATA = [{ label: 'a', value: 1, color: 'red' }, { label: 'b', value: 2 }];
const TEXT = { type: 'text', content: 'leaf' };
const AUTHOR = { name: 'Ada', handle: 'ada', avatar: PIXEL };
// Named, not written in place: the server refuses them, and `client-server-acceptance.test.ts` compares what is written.
const OTHER_GROUP = 'g';
const NOT_OFFERED = 'sankey';

/** One full node per renderer. */
const NODES: Record<string, Record<string, unknown>> = {
  text: { type: 'text', content: 'x', size: 'h2', tone: 'muted', when: { field: 'a', op: 'eq', value: 'b' } },
  row: { type: 'row', items: [TEXT], justify: 'end' },
  col: { type: 'col', items: [TEXT], gap: 4 },
  grid: { type: 'grid', cols: 2, items: [TEXT] },
  card: { type: 'card', title: 't', eyebrow: 'e', accent: 'red', tone: 'accent', items: [TEXT] },
  callout: { type: 'callout', title: 't', content: 'c', tone: 'error' },
  badge: { type: 'badge', label: 'l', tone: 'warn' },
  hero: { type: 'hero', title: 't', value: 'v', spark: [1, 2, 3] },
  stat: { type: 'stat', label: 'l', value: 'v', spark: [1, 2] },
  progress: { type: 'progress', value: 40, label: 'l', valueLabel: '40', target: 50 },
  ring: { type: 'progress', variant: 'ring', value: 40, label: 'l' },
  divider: { type: 'divider', label: 'l' },
  avatar: { type: 'avatar', name: 'Ada Lovelace', color: 'red' },
  spacer: { type: 'spacer' },
  arrow: { type: 'arrow', dir: 'right', length: 30, label: 'l' },
  icon: { type: 'icon', name: 'check', tone: 'info', label: 'l', size: 20 },
  blocks: { type: 'blocks', title: 't', rows: [{ label: 'r', cells: ['a', null, { text: 'b', tone: 'accent', sub: 's', color: 'var(--dcf-color-primary)' }] }] },
  list: { type: 'list', items: ['a', { title: 't', desc: 'd' }, TEXT] },
  table: {
    type: 'table', title: 't', columns: ['a', 'b', 'c', 'd'], types: ['text', 'bar', 'spark', 'delta'], total: true, export: true, wrap: true,
    rows: [['x', 1, '1,2,3', 2], ['y', '2', '3,4', -1]], details: [[TEXT], null],
  },
  donut: { type: 'chart', kind: 'donut', data: DATA },
  chart: { type: 'chart', kind: 'bars', horizontal: true, data: DATA },
  tabs: { type: 'tabs', tabs: [{ label: 'One', items: [TEXT] }] },
  steps: { type: 'steps', current: 1, steps: [{ title: 'a', desc: 'd' }] },
  keyvalue: { type: 'keyvalue', pairs: [{ key: 'k', value: 'v' }] },
  timeline: { type: 'timeline', items: [{ title: 't', time: '1', desc: 'd' }] },
  'file-tree': { type: 'file-tree', items: [{ name: 'src', type: 'dir', children: [{ name: 'a.ts', type: 'file' }] }] },
  diff: { type: 'diff', diffs: [{ path: 'a.ts', oldText: 'a', newText: 'b' }] },
  json: { type: 'json', value: { a: 1 } },
  code: { type: 'code', code: 'x', lang: 'ts' },
  copy: { type: 'copy', text: 'x', label: 'l', expandable: true },
  accordion: { type: 'accordion', items: [{ title: 't', items: [TEXT] }] },
  breadcrumb: { type: 'breadcrumb', items: ['a', 'b'] },
  quiz: { type: 'quiz', question: 'q', options: [{ label: 'a', correct: true }, { label: 'b' }], explanation: 'e' },
  radio: { type: 'radio', label: 'l', options: ['a', 'b'], selected: 0, group: 'g' },
  checkbox: { type: 'checkbox', label: 'l', checked: true, group: 'g' },
  switch: { type: 'switch', label: 'l', checked: true },
  choices: { type: 'choices', title: 't', prompt: 'p', submit: 's', action: 'go', items: [{ label: 'a', hint: 'h', recommended: true }] },
  submit: { type: 'submit', label: 'l', groups: [OTHER_GROUP] },
  input: { type: 'input', id: 'i', label: 'l', value: 'v', inputType: 'text' },
  password: { type: 'input', id: 'p', label: 'l', inputType: 'password' },
  textarea: { type: 'textarea', id: 't', value: 'v', rows: 3 },
  editor: { type: 'editor', id: 'e', value: 'v', label: 'l' },
  slider: { type: 'slider', id: 's', min: 0, max: 10, value: 5 },
  select: { type: 'select', id: 's', label: 'l', options: ['a', 'b'], selected: 1 },
  'segmented-control': { type: 'segmented-control', id: 's', label: 'l', options: ['a', 'b'], value: 'a' },
  'date-picker': { type: 'date-picker', id: 'd', label: 'l', value: '2026-01-02', min: '2026-01-01' },
  range: { type: 'date-picker', id: 'd', label: 'l', mode: 'range' },
  button: { type: 'button', label: 'l', tone: 'danger', action: 'go' },
  link: { type: 'link', label: 'l', href: 'https://example.com' },
  image: { type: 'image', src: PIXEL, alt: 'a', caption: 'c' },
  'image-group': { type: 'image-group', title: 't', items: [{ src: PIXEL, alt: 'a', caption: 'c' }] },
  compare: { type: 'compare', title: 't', before: { src: PIXEL, label: 'b' }, after: { src: PIXEL } },
  audio: { type: 'audio', src: 'https://example.com/a.mp3', alt: 'a' },
  video: { type: 'video', src: 'https://example.com/a.mp4', poster: PIXEL, alt: 'a' },
  carousel: { type: 'carousel', title: 't', items: [TEXT] },
  'entity-card': {
    type: 'entity-card', name: 'n', image: PIXEL, description: 'd', href: 'https://example.com',
    metadata: [{ label: 'a', value: 'b' }], actions: [{ label: 'a', action: 'go' }],
  },
  popover: { type: 'popover', label: 'l', content: 'c' },
  'x-post': { type: 'x-post', author: AUTHOR, posts: [{ text: 't', images: [PIXEL], quote: { text: 'q', name: 'n' } }], timestamp: 'now' },
  'linkedin-post': { type: 'linkedin-post', author: AUTHOR, text: 't', images: [PIXEL] },
  echart: { type: 'echart', preset: 'bar', title: 't', palette: ['red'], series: [{ label: 's', color: 'red', data: DATA }] },
  echartData: { type: 'echart', preset: 'pie', data: DATA },
  sankey: { type: 'echart', preset: NOT_OFFERED, links: [{ from: 'a', to: 'b', value: 1 }] },
  table2: { type: 'echart', preset: 'wordCloud', series: [{ label: 's', data: DATA }] },
  schedule: {
    type: 'schedule', title: 't', axis: { start: '08:00', end: '12:00' }, now: '09:00',
    rows: [{ label: 'r', group: 'g', items: [{ label: 'e', start: '08:00', end: '09:00', hint: 'h', tone: 'accent', action: 'go' }] }],
  },
  gantt: {
    type: 'gantt', title: 't', axis: { start: '2026-01-01', end: '2026-01-31' }, now: '2026-01-02',
    rows: [
      { group: 'g', items: [{ label: 'e', start: '2026-01-01', end: '2026-01-05', progress: 40, color: '#ff0000', hint: 'h', action: 'go' }] },
      { label: 'm', start: '2026-01-10', milestone: true },
    ],
  },
  map: {
    type: 'map', title: 't', center: [0, 0], zoom: 3,
    locations: [{ id: 'a', label: 'A', coordinates: [1, 2], description: 'd' }, { id: 'b', label: 'B', coordinates: [2, 3] }],
    routes: [{ id: 'r', label: 'r', coordinates: [[1, 2], [2, 3]] }],
  },
  diagram: {
    type: 'diagram', kind: 'architecture', title: 't', theme: { accent: 'red' },
    nodes: [{ id: 'a', label: 'A', sub: 's', x: 0, y: 0 }, { id: 'b', label: 'B' }],
    edges: [{ from: 'a', to: 'b', label: 'e' }], zones: [{ label: 'z', x: 0, y: 0, w: 10, h: 10 }],
  },
  mermaid: { type: 'mermaid', code: 'graph TD; A-->B', title: 't' },
  svg: { type: 'svg', code: '<svg viewBox="0 0 1 1"></svg>', title: 't' },
  visual: { type: 'visual', html: '<p>x</p>', title: 't', height: 200 },
  plot: {
    type: 'plot', title: 't', xRange: [0, 1], yRange: [0, 1],
    series: [{ expr: 'a*x', label: 's', color: 'red', params: [{ name: 'a', value: 1, min: 0, max: 2 }] }],
  },
  scene3d: { type: 'scene3d', title: 't', meshes: [{ shape: 'box', color: 'red', position: [0, 0, 0], rotation: [0, 0, 0], size: 1 }] },
  unknown: { type: 'mystery-widget' },
};

/** A computed field and a reference to it, so every case also runs the computed walk. */
const FIELD = 'k';
const COMPUTED = [{ id: FIELD, expr: '1' }];
const REFERENCE = { type: 'chart', kind: 'bars', data: [{ label: 'A', value: { $computed: FIELD } }] };

const REMOVE = Symbol('remove');
const WRONG: readonly unknown[] = [REMOVE, null, 'x', 7, {}, [null]];

/** Every path of a member below `value`, the `type` that picks the renderer aside. */
function paths(value: unknown, at: (string | number)[] = []): (string | number)[][] {
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => {
    const next = [...at, Array.isArray(value) ? Number(key) : key];
    return at.length === 0 && key === 'type' ? [] : [next, ...paths(child, next)];
  });
}

function mutate(node: unknown, path: (string | number)[], wrong: unknown): unknown {
  const copy = JSON.parse(JSON.stringify(node)) as Record<string, unknown>;
  let holder = copy;
  for (const key of path.slice(0, -1)) holder = holder[key] as Record<string, unknown>;
  const last = path[path.length - 1] as string;
  if (wrong !== REMOVE) holder[last] = wrong;
  else if (Array.isArray(holder)) holder.splice(Number(last), 1);
  else delete holder[last];
  return copy;
}

/** Mounts the block of one fence body; returns what it threw, `null` when nothing. */
async function thrown(body: unknown): Promise<string | null> {
  const spec = resolveFenceSpec(JSON.stringify(body), { settled: true });
  if (spec === null) return null;
  const fixture = TestBed.createComponent(DcfHarnessGenUiBlockComponent);
  try {
    fixture.componentRef.setInput('spec', spec);
    fixture.componentRef.setInput('persist', false);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return null;
  } catch (error) {
    return String(error);
  } finally {
    try {
      fixture.destroy();
    } catch {
      // A view that failed to draw may also fail to close; the first failure is the one reported.
    }
  }
}

/** The observers jsdom lacks and the library Gantt reads. */
class NoopObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

describe('a spec with missing, null or wrongly typed members', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', NoopObserver);
    vi.stubGlobal('IntersectionObserver', NoopObserver);
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenUiBlockComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideGenui({ autoRelay: false }),
        { provide: NgxMediaService, useValue: { isDarkModeSignal: signal(false), toggleClass: () => undefined } },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('keeps each row detail on its row, an entry that is no list opening nothing', () => {
    const table = { type: 'table', columns: ['a'], rows: [['x'], ['y'], ['z']], details: [null, TEXT, [null, TEXT]] };
    const spec = resolveFenceSpec(JSON.stringify({ items: [table] }), { settled: true });
    expect((spec!.items[0] as unknown as { details: unknown }).details).toEqual([null, null, [TEXT]]);
  });

  it.each(Object.keys(NODES))(
    '%s never throws',
    async (name) => {
      const node = NODES[name];
      const failures: string[] = [];
      for (const path of paths(node)) {
        for (const wrong of WRONG) {
          const error = await thrown({ computed: COMPUTED, items: [mutate(node, path, wrong), REFERENCE] });
          if (error !== null) failures.push(`${path.join('.')} = ${wrong === REMOVE ? 'removed' : JSON.stringify(wrong)}: ${error}`);
        }
      }
      expect(failures).toEqual([]);
    },
    60_000
  );

  it.each([
    ['a null item', { items: [null, TEXT] }],
    ['a null computed field', { computed: [null], items: [TEXT] }],
    ['a computed list that is no list', { computed: 'x', items: [TEXT] }],
    ['a title of another type', { title: 7, items: [TEXT] }],
    ['an echart series without data', { items: [{ type: 'echart', preset: 'bar', series: [{ label: 'x' }] }] }],
    ['an echart null datum', { items: [{ type: 'echart', preset: 'bar', data: [null] }] }],
    [
      'flat details of a table beside a computed reference',
      { computed: COMPUTED, items: [{ type: 'table', columns: ['a'], rows: [['x'], ['y']], details: [TEXT] }, REFERENCE] },
    ],
  ])('%s never throws', async (_name, body) => {
    expect(await thrown(body)).toBeNull();
  });
});
