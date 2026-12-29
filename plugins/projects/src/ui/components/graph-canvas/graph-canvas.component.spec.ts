import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { HARNESS_PAGE_UPDATES } from '@decaf-ts/harness-core/ui/common';
import { BOARD_UPDATES } from '@decaf-ts/harness/shared';
import { GraphCanvas } from './graph-canvas.component';
import type { TaskGraphView } from '@decaf-ts/harness-core/ui/common';
import { TASK_PRIORITIES, TASK_STATUSES } from '@decaf-ts/harness-core/ui/common';
import {
  createFakeHarnessApi,
  expectNoAxeViolations,
  harnessRoot,
  harnessTestProviders,
  mountHarness,
  normalizeText,
} from '@harness/testing/harness-ui-testing';
import { graphView } from '@harness/testing/harness-fixtures';
import { graphToMermaid } from '../../helpers/export';
import type { IHarnessGraphCanvasTheme } from './theme';
import { harnessGraphCanvasTheme } from './theme';

const KEYBOARD_GRAPH: TaskGraphView = graphView({
  nodes: [
    { id: 'a', title: 'Alpha', status: 'todo' },
    { id: 'b', title: 'Beta', status: 'todo' },
    { id: 'c', title: 'Gamma', status: 'in_progress' },
  ],
  edges: [{ id: 'e1', from: 'a', to: 'c', kind: 'decomposes' }],
  order: ['a', 'b', 'c'],
});

const DIRECTED_GRAPH: TaskGraphView = graphView({
  nodes: [
    { id: 'a', title: 'Alpha', status: 'todo' },
    { id: 'b', title: 'Beta', status: 'todo' },
    { id: 'c', title: 'Gamma', status: 'in_progress' },
  ],
  edges: [
    { id: 'e1', from: 'a', to: 'b', kind: 'decomposes' },
    { id: 'e2', from: 'a', to: 'c', kind: 'depends' },
  ],
  order: ['a', 'b', 'c'],
});

const LARGE_GRAPH: TaskGraphView = graphView({
  nodes: [
    { id: 'a', title: 'Alpha', status: 'todo' },
    { id: 'b', title: 'Beta', status: 'todo' },
    { id: 'c', title: 'Gamma', status: 'in_progress' },
    { id: 'd', title: 'Delta', status: 'done' },
  ],
  edges: [
    { id: 'e1', from: 'a', to: 'b', kind: 'decomposes' },
    { id: 'e2', from: 'b', to: 'c', kind: 'depends' },
    { id: 'e3', from: 'c', to: 'd', kind: 'depends' },
  ],
  order: ['a', 'b', 'c', 'd'],
});

const LONG_TITLE = 'Investigate intermittent flaky rendering pipeline regression';

const TITLE_GRAPH: TaskGraphView = graphView({
  nodes: [
    { id: 'long', title: LONG_TITLE, status: 'todo' },
    { id: 'short', title: 'Short', status: 'todo' },
  ],
  edges: [],
  order: ['long', 'short'],
});

const ALL_GRAPH: TaskGraphView = graphView({
  nodes: [
    { id: 'n1', title: 'Backlog task', status: 'backlog' },
    { id: 'n2', title: 'Todo task', status: 'todo', priority: 'low', parentId: 'n1' },
    { id: 'n3', title: 'Done task', status: 'done', priority: 'medium' },
    { id: 'n4', title: LONG_TITLE, status: 'blocked', priority: 'critical', parentId: 'n1', assignee: 'Ada' },
    { id: 'n5', title: 'Review task', status: 'in_review' },
    { id: 'n6', title: 'Progress task', status: 'in_progress', priority: 'high' },
    { id: 'n7', title: 'Cancelled task', status: 'cancelled' },
  ],
  edges: [
    { id: 'e1', from: 'n1', to: 'n2', kind: 'decomposes' },
    { id: 'e2', from: 'n4', to: 'n5', kind: 'decomposes' },
    { id: 'e3', from: 'n4', to: 'n3', kind: 'depends' },
    { id: 'e4', from: 'n6', to: 'n4', kind: 'depends' },
    { id: 'e5', from: 'n1', to: 'n6', kind: 'decomposes' },
  ],
  order: ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7'],
});

const CRITICAL_GRAPH: TaskGraphView = graphView({
  nodes: [
    { id: 'a', title: 'Alpha', status: 'done' },
    { id: 'b', title: 'Beta', status: 'todo', openNeeds: [], ready: true, agentProfileId: 'ag-1' },
    { id: 'c', title: 'Gamma', status: 'todo', openNeeds: ['Beta'], ready: false },
    { id: 'd', title: 'Delta', status: 'blocked', openNeeds: ['Beta'] },
    { id: 'e', title: 'Epsilon', status: 'todo' },
  ],
  edges: [
    { id: 'e1', from: 'b', to: 'a', kind: 'depends' },
    { id: 'e2', from: 'c', to: 'b', kind: 'depends' },
    { id: 'e3', from: 'c', to: 'd', kind: 'depends' },
  ],
  order: ['a', 'b', 'c', 'd', 'e'],
  critical: ['a', 'b', 'c'],
});

/** Node id holding each task status in {@link ALL_GRAPH}. */
const STATUS_NODE: Record<(typeof TASK_STATUSES)[number], string> = {
  backlog: 'n1',
  todo: 'n2',
  in_progress: 'n6',
  in_review: 'n5',
  done: 'n3',
  blocked: 'n4',
  cancelled: 'n7',
};

/** Node id holding each task priority in {@link ALL_GRAPH}. */
const PRIORITY_NODE: Record<(typeof TASK_PRIORITIES)[number], string> = {
  low: 'n2',
  medium: 'n3',
  high: 'n6',
  critical: 'n4',
};

const SORT_GRAPH: TaskGraphView = graphView({
  nodes: [
    { id: 'a', title: 'Alpha', status: 'todo', priority: 'low' },
    { id: 'b', title: 'Beta', status: 'todo', priority: 'critical' },
    { id: 'c', title: 'Gamma', status: 'todo' },
    { id: 'd', title: 'Delta', status: 'todo', priority: 'high' },
    { id: 'e', title: 'Epsilon', status: 'todo', priority: 'critical' },
  ],
  edges: [{ id: 'e1', from: 'a', to: 'e', kind: 'depends' }],
  order: ['a', 'b', 'c', 'd', 'e'],
});

const KNOWN_PROJECTION = {
  known: true,
  spent: 120,
  left: 200,
  currency: 'USD',
  counted: 2,
  uncounted: 1,
};

const UNKNOWN_PROJECTION = {
  known: false,
  spent: 5,
  currency: 'USD',
  counted: 0,
  uncounted: 2,
};

const PROJECTION_GRAPH: TaskGraphView = graphView({
  nodes: [
    { id: 'a', title: 'Alpha', status: 'todo', projection: KNOWN_PROJECTION, movable: true, revision: 3 },
    { id: 'b', title: 'Beta', status: 'todo', projection: UNKNOWN_PROJECTION },
  ],
  edges: [],
  order: ['a', 'b'],
  projection: { known: true, spent: 125, left: 200, currency: 'USD', counted: 2, uncounted: 3 },
});

const MOVE_GRAPH: TaskGraphView = graphView({
  nodes: [
    { id: 'a', title: 'Alpha', status: 'todo', movable: true, revision: 3 },
    { id: 'b', title: 'Beta', status: 'todo' },
  ],
  edges: [],
  order: ['a', 'b'],
  projection: { known: true, spent: 1, left: 0, currency: 'USD', counted: 0, uncounted: 0 },
});

let mediaDark: WritableSignal<boolean>;

function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      toggleClass: (host: ElementRef<HTMLElement> | HTMLElement, name: string, enabled: boolean) => {
        const element = host instanceof ElementRef ? host.nativeElement : (host as HTMLElement | undefined);
        element?.classList?.toggle(name, enabled);
      },
    },
  };
}

function byTestId(fixture: ComponentFixture<GraphCanvas>, testId: string): Element | null {
  return harnessRoot(fixture).querySelector(`[data-testid="${testId}"]`);
}

function innerButton(fixture: ComponentFixture<GraphCanvas>, testId: string): HTMLButtonElement | null {
  return (byTestId(fixture, testId)?.querySelector('button') as HTMLButtonElement | null) ?? null;
}

function nodeIds(fixture: ComponentFixture<GraphCanvas>): string[] {
  return Array.from(harnessRoot(fixture).querySelectorAll('[data-graph-node]')).map(
    (node) => node.getAttribute('data-graph-node') ?? ''
  );
}

function node(fixture: ComponentFixture<GraphCanvas>, id: string): SVGElement {
  return harnessRoot(fixture).querySelector(`[data-graph-node="${id}"]`) as SVGElement;
}

function nodeByStatus(fixture: ComponentFixture<GraphCanvas>, status: string): SVGElement {
  return harnessRoot(fixture).querySelector(`[data-status="${status}"]`) as SVGElement;
}

function nodeByPriority(fixture: ComponentFixture<GraphCanvas>, priority: string): SVGElement {
  return harnessRoot(fixture).querySelector(`[data-priority="${priority}"]`) as SVGElement;
}

function keydown(target: Element, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

function click(target: Element): void {
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
}

function pointer(
  type: string,
  target: EventTarget,
  init: { clientX?: number; clientY?: number; button?: number } = {}
): void {
  target.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      button: init.button ?? 0,
      clientX: init.clientX ?? 0,
      clientY: init.clientY ?? 0,
    })
  );
}

function edgePaths(fixture: ComponentFixture<GraphCanvas>): SVGPathElement[] {
  return Array.from(
    (byTestId(fixture, 'graph-canvas-svg') as SVGElement).querySelectorAll('path[marker-end]')
  ) as SVGPathElement[];
}

function zoomButtons(fixture: ComponentFixture<GraphCanvas>): HTMLButtonElement[] {
  return Array.from((byTestId(fixture, 'graph-canvas-zoom') as Element).querySelectorAll('button')) as HTMLButtonElement[];
}

function zoomByLabel(fixture: ComponentFixture<GraphCanvas>, label: string): HTMLButtonElement {
  return zoomButtons(fixture).find((button) => button.getAttribute('aria-label') === label) as HTMLButtonElement;
}

function expectTokens(element: Element | null, classes: string, message: string): void {
  expect(element, message).not.toBeNull();
  const tokens = classes.split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    expect(element?.classList.contains(token), `${message}: ${token}`).toBe(true);
  }
}

function expectSlotRendered(fixture: ComponentFixture<GraphCanvas>, classes: string, message: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const rendered = Array.from(harnessRoot(fixture).querySelectorAll<Element>('*')).find((candidate) =>
    tokens.every((token) => candidate.classList.contains(token))
  );
  expect(rendered, `${message} theme slot classes: ${classes}`).toBeTruthy();
}

type ScalarSlot = Exclude<keyof IHarnessGraphCanvasTheme, 'nodeBox' | 'priorityAccent'>;

const BASE_SLOTS: ScalarSlot[] = [
  'root',
  'header',
  'title',
  'actions',
  'button',
  'buttonGhost',
  'srOnly',
  'toolbar',
  'legend',
  'legendItem',
  'legendLine',
  'legendLineDashed',
  'zoom',
  'zoomButton',
  'zoomValue',
  'stage',
  'viewport',
  'svg',
  'edge',
  'arrow',
  'node',
  'nodeAccent',
  'nodeTitle',
  'nodeStatus',
];

const INSPECTOR_SLOTS: ScalarSlot[] = [
  'stageInspector',
  'nodePicked',
  'inspector',
  'inspectorHead',
  'inspectorTitle',
  'inspectorClose',
  'inspectorMeta',
  'inspectorMetaTerm',
  'inspectorMetaValue',
  'inspectorPriorityCritical',
  'inspectorGroup',
  'inspectorGroupTitle',
  'inspectorList',
  'inspectorListItem',
  'inspectorLink',
  'inspectorState',
  'inspectorId',
];

describe('GraphCanvas', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let observers: { name: string; id: string; changed: (data?: unknown) => void }[];

  beforeEach(() => {
    api = createFakeHarnessApi();
    observers = [];
    TestBed.configureTestingModule({
      imports: [GraphCanvas],
      providers: [
        provideRouter([]),
        ...harnessTestProviders(api),
        mediaProvider(),
        {
          provide: HARNESS_PAGE_UPDATES,
          useValue: {
            observe: (name: string, id: string, changed: (data?: unknown) => void) => {
              const entry = { name, id, changed };
              observers.push(entry);
              return () => {
                observers = observers.filter((other) => other !== entry);
              };
            },
          },
        },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function mount(inputs: Record<string, unknown> = {}): ComponentFixture<GraphCanvas> {
    return mountHarness(GraphCanvas, inputs);
  }

  it('renders the loading state and disables validation while the graph loads', () => {
    const pending = new Subject<never>();
    api.graph.mockReturnValue(pending.asObservable());

    const fixture = mount();
    const root = harnessRoot(fixture);
    const validate = innerButton(fixture, 'graph-canvas-validate') as HTMLButtonElement;

    expect(fixture.componentInstance.loading()).toBe(true);
    expect(byTestId(fixture, 'graph-canvas')?.getAttribute('aria-busy')).toBe('true');
    expect(normalizeText(byTestId(fixture, 'graph-canvas-state')?.textContent)).toBe('harness.graph.loading');
    expect(validate.disabled).toBe(true);

    expect(byTestId(fixture, 'graph-canvas-alert')).toBeNull();
    expect(byTestId(fixture, 'graph-canvas-svg')).toBeNull();
    expect(normalizeText(root.textContent)).not.toContain('harness.graph.empty');
  });

  it('renders the error state and retries the graph request', () => {
    api.graph.mockReturnValue(throwError(() => ({ status: 503, error: 'boom' })));

    const fixture = mount();
    const root = harnessRoot(fixture);
    const alert = byTestId(fixture, 'graph-canvas-alert') as HTMLElement;

    expect(alert.getAttribute('role')).toBe('alert');
    expect(normalizeText(alert.textContent)).toContain('boom');

    expect(byTestId(fixture, 'graph-canvas-state')).toBeNull();
    expect(byTestId(fixture, 'graph-canvas-svg')).toBeNull();
    expect(normalizeText(root.textContent)).not.toContain('harness.graph.empty');

    (alert.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(api.graph).toHaveBeenCalledTimes(2);
  });

  it('renders the empty state for a graph without nodes', () => {
    api.graph.mockReturnValue(of(graphView()));

    const fixture = mount();
    const root = harnessRoot(fixture);

    expect(fixture.componentInstance.loading()).toBe(false);
    expect(normalizeText(byTestId(fixture, 'graph-canvas-state')?.textContent)).toBe('harness.graph.empty');
    expect(byTestId(fixture, 'graph-canvas-svg')).toBeNull();
    expect(byTestId(fixture, 'graph-canvas-alert')).toBeNull();
    expect(normalizeText(root.textContent)).not.toContain('harness.graph.loading');
  });

  it('renders only the canvas content (no state or alert) for a populated graph', () => {
    const fixture = mount({ graph: DIRECTED_GRAPH });

    expect(byTestId(fixture, 'graph-canvas-viewport')).not.toBeNull();
    expect(byTestId(fixture, 'graph-canvas-svg')).not.toBeNull();
    expect(byTestId(fixture, 'graph-canvas-state')).toBeNull();
    expect(byTestId(fixture, 'graph-canvas-alert')).toBeNull();
  });

  it('draws directed edges with an arrow marker, kind-specific dashes, and a text legend', () => {
    const fixture = mount({ graph: DIRECTED_GRAPH });

    const markerId = fixture.componentInstance.markerId();
    expect(harnessRoot(fixture).querySelector(`defs marker#${markerId}`)).not.toBeNull();

    const edges = edgePaths(fixture);
    expect(edges).toHaveLength(2);
    for (const edge of edges) {
      expect(edge.getAttribute('marker-end')).toBe(`url(#${markerId})`);
    }

    const solid = edges.filter((edge) => edge.getAttribute('stroke-dasharray') === null);
    const dashed = edges.filter((edge) => edge.getAttribute('stroke-dasharray') === '6 5');
    expect(solid).toHaveLength(1);
    expect(dashed).toHaveLength(1);

    const legend = byTestId(fixture, 'graph-canvas-legend') as HTMLElement;
    expect(legend.getAttribute('role')).toBe('group');
    expect(legend.getAttribute('aria-label')).toBe('harness.graph.legend.title');
    expect(normalizeText(legend.textContent)).toContain('harness.graph.legend.decomposes');
    expect(normalizeText(legend.textContent)).toContain('harness.graph.legend.depends');
    expectTokens(
      legend.querySelector('[data-slot="legend-line"]'),
      harnessGraphCanvasTheme.legendLine,
      'legendLine'
    );
    expectTokens(
      legend.querySelector('[data-slot="legend-line-dashed"]'),
      harnessGraphCanvasTheme.legendLineDashed,
      'legendLineDashed'
    );
  });

  it('wraps long titles to two lines while exposing the full title on hover and in the name', () => {
    const fixture = mount({ graph: TITLE_GRAPH });
    const long = fixture.componentInstance.layout()?.nodes.find((item) => item.id === 'long');
    const short = fixture.componentInstance.layout()?.nodes.find((item) => item.id === 'short');

    expect(long?.lines.length).toBeLessThanOrEqual(2);
    expect(long?.truncated).toBe(true);
    expect(short?.lines).toEqual(['Short']);
    expect(short?.truncated).toBe(false);

    const longNode = node(fixture, 'long');
    expect(longNode.querySelectorAll('tspan').length).toBeLessThanOrEqual(2);
    expect(normalizeText(longNode.querySelector('title')?.textContent)).toContain(LONG_TITLE);
    expect(longNode.getAttribute('aria-label')).toContain(LONG_TITLE);

    const shortNode = node(fixture, 'short');
    expect(normalizeText(shortNode.querySelector('title')?.textContent)).toBe('Short — harness.graph.status.todo');
    expect(shortNode.getAttribute('aria-label')).toContain('Short');
  });

  it('reveals the full title banner only for a focused, truncated node', () => {
    const fixture = mount({ graph: TITLE_GRAPH });

    node(fixture, 'long').dispatchEvent(new Event('focus'));
    fixture.detectChanges();

    const banner = byTestId(fixture, 'graph-canvas-focus-title');
    expect(banner).not.toBeNull();
    expect(banner?.getAttribute('role')).toBe('note');
    expect(normalizeText(banner?.textContent)).toContain('harness.graph.fullTitle');
    expect(normalizeText(banner?.querySelector('strong')?.textContent)).toBe(LONG_TITLE);

    node(fixture, 'short').dispatchEvent(new Event('focus'));
    fixture.detectChanges();

    expect(byTestId(fixture, 'graph-canvas-focus-title')).toBeNull();
  });

  it('keeps the keyboard help sr-only until the help toggle reveals it', () => {
    const fixture = mount({ graph: DIRECTED_GRAPH });
    const root = harnessRoot(fixture);
    const viewport = byTestId(fixture, 'graph-canvas-viewport') as HTMLElement;
    const helpId = fixture.componentInstance.helpId();
    const visibleId = fixture.componentInstance.helpVisibleId();
    const help = root.querySelector(`[id="${helpId}"]`) as HTMLElement;

    expect(help).not.toBeNull();
    expect(byTestId(fixture, 'graph-canvas-help')?.classList.contains('sr-only')).toBe(true);
    expect(viewport.getAttribute('aria-describedby')).toBe(helpId);
    expect(root.querySelector(`[id="${visibleId}"]`)).toBeNull();

    const toggle = innerButton(fixture, 'graph-canvas-help-toggle') as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    toggle.click();
    fixture.detectChanges();

    const visible = root.querySelector(`[id="${visibleId}"]`) as HTMLElement | null;
    expect(visible).not.toBeNull();
    expect(normalizeText(visible?.textContent)).toBe('harness.graph.help');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelectorAll(`[id="${helpId}"]`).length).toBe(1);
    expect(help.classList.contains('sr-only')).toBe(true);

    toggle.click();
    fixture.detectChanges();

    expect(root.querySelector(`[id="${visibleId}"]`)).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('exposes a focusable labelled region with the configured fixed height and a font floor', () => {
    const fixture = mount({ graph: DIRECTED_GRAPH, height: 360 });
    const viewport = byTestId(fixture, 'graph-canvas-viewport') as HTMLElement;

    expect(viewport.getAttribute('role')).toBe('region');
    expect(viewport.getAttribute('tabindex')).toBe('0');
    expect(viewport.getAttribute('aria-label')).toBe('harness.graph.canvas');
    expect(viewport.style.height).toBe('360px');

    const buttons = zoomButtons(fixture);
    expect(buttons).toHaveLength(3);
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'harness.graph.zoom.out',
      'harness.graph.zoom.reset',
      'harness.graph.zoom.in',
    ]);

    expect(harnessGraphCanvasTheme.nodeTitle).toContain('text-[length:calc(var(--dcf-font-size)*13/14)]');
  });

  it('zooms in and out but never below 100%', () => {
    const fixture = mount({ graph: DIRECTED_GRAPH, height: 100 });
    fixture.componentInstance.viewportWidth.set(40);
    fixture.detectChanges();
    const out = zoomByLabel(fixture, 'harness.graph.zoom.out');
    const reset = zoomByLabel(fixture, 'harness.graph.zoom.reset');
    const zoomIn = zoomByLabel(fixture, 'harness.graph.zoom.in');

    expect(fixture.componentInstance.scale()).toBe(1);
    expect(reset.textContent?.trim()).toBe('100%');
    expect(out.disabled).toBe(true);
    expect(zoomIn.disabled).toBe(false);

    zoomIn.click();
    fixture.detectChanges();
    expect(reset.textContent?.trim()).toBe('125%');
    expect(out.disabled).toBe(false);

    out.click();
    fixture.detectChanges();
    expect(reset.textContent?.trim()).toBe('100%');
    expect(out.disabled).toBe(true);

    fixture.componentInstance.zoomOut();
    fixture.detectChanges();
    expect(fixture.componentInstance.scale()).toBeGreaterThanOrEqual(1);
    expect(reset.textContent?.trim()).toBe('100%');
  });

  it('auto-scales a small graph to fill a wide viewport, capped at 150%', () => {
    const fixture = mount({ graph: KEYBOARD_GRAPH, height: 600 });
    fixture.componentInstance.viewportWidth.set(2000);
    fixture.detectChanges();

    const canvas = fixture.componentInstance.layout();
    expect(canvas).not.toBeNull();
    const width = canvas?.width ?? 0;
    const height = canvas?.height ?? 0;

    expect(fixture.componentInstance.autoScale()).toBe(1.5);
    expect(fixture.componentInstance.scale()).toBe(1.5);
    expect(fixture.componentInstance.scaledWidth()).toBe(Math.round(width * 1.5));
    expect(fixture.componentInstance.scaledHeight()).toBe(Math.round(height * 1.5));

    const svg = byTestId(fixture, 'graph-canvas-svg') as SVGElement;
    expect(svg.style.width).toBe(`${Math.round(width * 1.5)}px`);
    expect(svg.style.height).toBe(`${Math.round(height * 1.5)}px`);
  });

  it('never auto-shrinks below 100% for a viewport narrower than the graph', () => {
    const fixture = mount({ graph: KEYBOARD_GRAPH, height: 600 });
    fixture.componentInstance.viewportWidth.set(40);
    fixture.detectChanges();

    const canvas = fixture.componentInstance.layout();
    const width = canvas?.width ?? 0;

    expect(fixture.componentInstance.autoScale()).toBe(1);
    expect(fixture.componentInstance.scale()).toBe(1);
    expect(fixture.componentInstance.scaledWidth()).toBe(width);

    fixture.componentInstance.zoomOut();
    expect(fixture.componentInstance.scale()).toBe(1);
    expect(fixture.componentInstance.scaledWidth()).toBe(width);
  });

  it('keeps a large graph at 100% and scrolls it inside the focusable viewport', () => {
    const fixture = mount({ graph: LARGE_GRAPH, height: 300 });
    fixture.componentInstance.viewportWidth.set(390);
    fixture.detectChanges();

    const canvas = fixture.componentInstance.layout();
    const width = canvas?.width ?? 0;
    const viewport = byTestId(fixture, 'graph-canvas-viewport') as HTMLElement;

    expect(width).toBeGreaterThan(390);
    expect(fixture.componentInstance.autoScale()).toBe(1);
    expect(fixture.componentInstance.scaledWidth()).toBe(width);

    expect(harnessGraphCanvasTheme.viewport).toContain('overflow-auto');
    expect(viewport.getAttribute('role')).toBe('region');
    expect(viewport.getAttribute('tabindex')).toBe('0');
    expect(viewport.style.height).toBe('300px');
  });

  it('keeps node titles legible and the canvas reachable by zoom/scroll at 390px', () => {
    const fixture = mount({ graph: LARGE_GRAPH, height: 480 });
    fixture.componentInstance.viewportWidth.set(390);
    fixture.detectChanges();

    expect(harnessGraphCanvasTheme.root).toContain('max-[480px]:p-2');
    expect(harnessGraphCanvasTheme.stageInspector).toContain('max-[900px]:grid-cols-[minmax(0,1fr)]');
    expect(harnessGraphCanvasTheme.nodeTitle).toContain('text-[length:calc(var(--dcf-font-size)*13/14)]');

    const viewport = byTestId(fixture, 'graph-canvas-viewport') as HTMLElement;

    expect(fixture.componentInstance.autoScale()).toBe(1);
    expect(fixture.componentInstance.scaledWidth()).toBeGreaterThan(390);
    expect(viewport.getAttribute('tabindex')).toBe('0');

    const before = fixture.componentInstance.scaledWidth();
    zoomByLabel(fixture, 'harness.graph.zoom.in').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.scaledWidth()).toBeGreaterThan(before);

    const right = keydown(viewport, 'ArrowRight');
    expect(right.defaultPrevented).toBe(true);
    expect(viewport.style.height).toBe('480px');
  });

  it('shows the cycle banner (role=alert) when validation reports a cycle', () => {
    api.validateGraph.mockReturnValue(of({ hasCycle: true, cycle: ['a', 'c', 'a'] }));

    const fixture = mount({ graph: KEYBOARD_GRAPH });
    const banner = byTestId(fixture, 'graph-canvas-cycle') as HTMLElement;

    expect(api.validateGraph).toHaveBeenCalledWith(KEYBOARD_GRAPH.edges);
    expect(banner.getAttribute('role')).toBe('alert');
    expect(normalizeText(banner.textContent)).toContain('harness.graph.cycle');
    expect(normalizeText(banner.textContent)).toContain('a → c → a');
  });

  it('reorders a picked node with the keyboard and announces every step', () => {
    const fixture = mount({ graph: KEYBOARD_GRAPH });
    const alpha = node(fixture, 'a');

    alpha.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    const box = alpha.querySelector('rect[rx="10"]') as SVGRectElement;
    expect(box.getAttribute('data-state')).toBe('focused');
    expectTokens(box, harnessGraphCanvasTheme.nodeFocused, 'nodeFocused');

    const pick = keydown(alpha, ' ');
    fixture.detectChanges();
    expect(pick.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.pickedId()).toBe('a');
    expect(alpha.getAttribute('aria-pressed')).toBe('true');
    expect(fixture.componentInstance.announcement()).toContain('harness.graph.announce.picked');
    expect(fixture.componentInstance.announcement()).toContain('Alpha');
    expect(nodeIds(fixture)).toEqual(['a', 'b', 'c']);

    const down = keydown(node(fixture, 'a'), 'ArrowDown');
    fixture.detectChanges();
    expect(down.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.orderOverride()).toEqual(['b', 'a', 'c']);
    expect(nodeIds(fixture)).toEqual(['b', 'a', 'c']);
    expect(fixture.componentInstance.announcement()).toContain('harness.graph.announce.movedDown');

    const live = harnessRoot(fixture).querySelector('[aria-live="polite"]');
    expect(live?.getAttribute('aria-live')).toBe('polite');
    expect(normalizeText(live?.textContent)).toContain('harness.graph.announce.movedDown');

    const drop = keydown(node(fixture, 'a'), 'Enter');
    fixture.detectChanges();
    expect(drop.defaultPrevented).toBe(true);
    expect(fixture.componentInstance.pickedId()).toBeNull();
    expect(fixture.componentInstance.announcement()).toContain('harness.graph.announce.dropped');
    expect(fixture.componentInstance.announcement()).toContain('Alpha');
  });

  it('moves a picked node back up and preserves the swap', () => {
    const fixture = mount({ graph: KEYBOARD_GRAPH });

    keydown(node(fixture, 'b'), ' ');
    fixture.detectChanges();
    keydown(node(fixture, 'b'), 'ArrowUp');
    fixture.detectChanges();

    expect(fixture.componentInstance.orderOverride()).toEqual(['b', 'a', 'c']);
    expect(fixture.componentInstance.announcement()).toContain('harness.graph.announce.movedUp');
  });

  it('run now only on a ready node, else it says what it waits for', async () => {
    const fixture = mount({ graph: CRITICAL_GRAPH, actions: true });
    const ran: string[] = [];
    const opened: string[] = [];
    fixture.componentInstance.runNow.subscribe((id) => ran.push(id));
    fixture.componentInstance.openTask.subscribe((id) => opened.push(id));

    expect(byTestId(fixture, 'graph-canvas-actions')).toBeNull();
    click(node(fixture, 'b'));
    fixture.detectChanges();
    const run = innerButton(fixture, 'graph-canvas-run') as HTMLButtonElement;
    expect(run.disabled).toBe(false);
    expect(byTestId(fixture, 'graph-canvas-reason')).toBeNull();

    run.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.startTask).toHaveBeenCalledWith('b');
    expect(ran).toEqual(['b']);

    (innerButton(fixture, 'graph-canvas-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(opened).toEqual(['b']);

    click(node(fixture, 'c'));
    fixture.detectChanges();
    expect((innerButton(fixture, 'graph-canvas-run') as HTMLButtonElement).disabled).toBe(true);
    expect(normalizeText(byTestId(fixture, 'graph-canvas-reason')?.textContent)).toBe(
      'harness.projects.graph.waits names=Beta'
    );

    click(node(fixture, 'e'));
    fixture.detectChanges();
    expect((innerButton(fixture, 'graph-canvas-run') as HTMLButtonElement).disabled).toBe(true);
    expect(normalizeText(byTestId(fixture, 'graph-canvas-reason')?.textContent)).toBe(
      'harness.projects.graph.noAgent'
    );
  });

  it('filters the nodes and keeps only the edges between them', () => {
    const blocked = mount({ graph: CRITICAL_GRAPH, filter: 'blocked' });
    expect(nodeIds(blocked)).toEqual(['c', 'd']);
    expect(edgePaths(blocked)).toHaveLength(1);

    const ready = mount({ graph: CRITICAL_GRAPH, filter: 'ready' });
    expect(nodeIds(ready)).toEqual(['b']);

    const done = mount({ graph: CRITICAL_GRAPH, filter: 'done' });
    expect(nodeIds(done)).toEqual(['a']);
    expect(edgePaths(done)).toHaveLength(0);

    const all = mount({ graph: CRITICAL_GRAPH, filter: 'all' });
    expect([...nodeIds(all)].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('marks the critical path on its nodes, its edges and the legend', () => {
    const fixture = mount({ graph: CRITICAL_GRAPH });

    expect(node(fixture, 'a').getAttribute('data-critical')).toBe('true');
    expect(node(fixture, 'b').getAttribute('data-critical')).toBe('true');
    expect(node(fixture, 'c').getAttribute('data-critical')).toBe('true');
    expect(node(fixture, 'd').getAttribute('data-critical')).toBeNull();
    const box = node(fixture, 'a').querySelector('rect[rx="10"]');
    expectTokens(box, harnessGraphCanvasTheme.nodeCritical, 'nodeCritical');

    const edges = edgePaths(fixture);
    expect(edges.map((edge) => edge.getAttribute('data-critical'))).toEqual(['true', 'true', null]);
    expectTokens(edges[0], harnessGraphCanvasTheme.edgeCritical, 'edgeCritical');

    const legend = byTestId(fixture, 'graph-canvas-legend') as HTMLElement;
    expect(normalizeText(legend.textContent)).toContain('harness.projects.graph.critical');
    const line = legend.querySelector('[data-slot="legend-line-critical"]');
    expectTokens(line, harnessGraphCanvasTheme.legendLineCritical, 'legendLineCritical');

    const plain = mount({ graph: DIRECTED_GRAPH });
    expect((byTestId(plain, 'graph-canvas-legend') as HTMLElement).textContent).not.toContain(
      'harness.projects.graph.critical'
    );
    expect(harnessRoot(plain).querySelector('[data-critical]')).toBeNull();
  });

  it('with no new input nothing changed', () => {
    const fixture = mount({ graph: DIRECTED_GRAPH, height: 360 });
    expect(fixture.componentInstance.asView()).toBe(false);
    expect(api.graph).not.toHaveBeenCalled();
    expect(byTestId(fixture, 'graph-filter')).toBeNull();
    expect(byTestId(fixture, 'graph-sort')).toBeNull();
    expect(byTestId(fixture, 'graph-projection')).toBeNull();
    expect(byTestId(fixture, 'graph-export')).toBeNull();
    expect(byTestId(fixture, 'graph-replan')).toBeNull();
    expect((byTestId(fixture, 'graph-canvas-viewport') as HTMLElement).style.height).toBe('360px');
    expect(api.taskParents).not.toHaveBeenCalled();

    click(node(fixture, 'a'));
    fixture.detectChanges();
    expect(byTestId(fixture, 'graph-canvas-inspector')).not.toBeNull();
    expect(byTestId(fixture, 'graph-canvas-actions')).toBeNull();
    expect(byTestId(fixture, 'graph-canvas-reason')).toBeNull();
    expect(byTestId(fixture, 'graph-node-projection')).toBeNull();
    expect(byTestId(fixture, 'graph-canvas-move')).toBeNull();
  });

  it('the view has the parts of its map in order', async () => {
    api.graph.mockReturnValue(of(CRITICAL_GRAPH));
    const fixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await fixture.whenStable();
    fixture.detectChanges();
    const root = harnessRoot(fixture);
    const parts = [
      'graph-filter',
      'graph-export',
      'graph-replan',
      'graph-canvas-legend',
      'graph-canvas-inspector',
      'graph-canvas-open',
      'graph-canvas-run',
    ];
    const seen = (): string[] =>
      Array.from(root.querySelectorAll('[data-testid]'))
        .map((element) => element.getAttribute('data-testid') ?? '')
        .filter((id) => parts.includes(id));

    expect(fixture.componentInstance.asView()).toBe(true);
    expect((byTestId(fixture, 'graph-canvas-viewport') as HTMLElement).style.height).toBe('520px');
    expect(seen()).toEqual(['graph-filter', 'graph-export', 'graph-replan', 'graph-canvas-legend']);

    click(node(fixture, 'b'));
    fixture.detectChanges();
    expect(seen()).toEqual([
      'graph-filter',
      'graph-export',
      'graph-replan',
      'graph-canvas-legend',
      'graph-canvas-inspector',
      'graph-canvas-open',
      'graph-canvas-run',
    ]);
    const inspector = byTestId(fixture, 'graph-canvas-inspector') as HTMLElement;
    expect(normalizeText(inspector.textContent)).toContain('harness.projects.graph.agent');
    expect(byTestId(fixture, 'graph-canvas-agent')?.textContent?.trim()).toBe('ag-1');
  });

  it('orders by priority', async () => {
    api.graph.mockReturnValue(of(SORT_GRAPH));
    const fixture = mount({ graph: SORT_GRAPH, sort: 'priority' });
    expect(nodeIds(fixture)).toEqual(['b', 'd', 'a', 'c', 'e']);
    const laidOut = fixture.componentInstance.layout()?.nodes ?? [];
    expect(laidOut.filter((entry) => entry.layer === 0).map((entry) => entry.id)).toEqual([
      'b',
      'd',
      'a',
      'c',
    ]);
    expect(laidOut.find((entry) => entry.id === 'e')?.layer).toBe(1);
    expect(nodeIds(mount({ graph: SORT_GRAPH }))).toEqual(['a', 'b', 'c', 'd', 'e']);

    const view = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await view.whenStable();
    view.detectChanges();
    expect(nodeIds(view)).toEqual(['a', 'b', 'c', 'd', 'e']);
    const select = byTestId(view, 'graph-sort') as HTMLElement;
    select.querySelector<HTMLElement>('[role="combobox"]')?.click();
    await view.whenStable();
    view.detectChanges();
    const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
      (item) => item.textContent?.trim() === 'harness.projects.graph.sortPriority'
    );
    expect(option, 'priority option').toBeTruthy();
    option?.click();
    view.detectChanges();
    expect(nodeIds(view)).toEqual(['b', 'd', 'a', 'c', 'e']);
  });

  it('says about how much, or that it is not known', async () => {
    api.graph.mockReturnValue(of(PROJECTION_GRAPH));
    const fixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await fixture.whenStable();
    fixture.detectChanges();
    const badge = byTestId(fixture, 'graph-projection') as HTMLElement;
    expect(badge).not.toBeNull();
    const badgeText = normalizeText(badge.textContent);
    expect(badgeText).toContain('harness.projects.graph.projection');
    expect(badgeText).toContain('amount=');
    expect(badgeText).toContain('325');
    expect(badgeText).toContain('harness.projects.graph.partial');
    expect(badgeText).toContain('n=3');
    expect(badgeText).not.toContain('harness.projects.graph.projectionUnknown');

    click(node(fixture, 'b'));
    fixture.detectChanges();
    expect(normalizeText(byTestId(fixture, 'graph-node-projection')?.textContent)).toBe(
      'harness.projects.graph.projectionUnknown'
    );
    click(node(fixture, 'a'));
    fixture.detectChanges();
    const branch = normalizeText(byTestId(fixture, 'graph-node-projection')?.textContent);
    expect(branch).toContain('harness.projects.graph.estimated');
    expect(branch).toContain('amount=');
    expect(branch).toContain('320');
    expect(branch).toContain('harness.projects.graph.partial');
    expect(branch).toContain('n=1');

    api.graph.mockReturnValue(
      of(
        graphView({
          nodes: [{ id: 'z', title: 'Zed', status: 'todo', projection: UNKNOWN_PROJECTION }],
          order: ['z'],
          projection: { known: false, spent: 5, currency: 'USD', counted: 0, uncounted: 1 },
        })
      )
    );
    const unknown = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await unknown.whenStable();
    unknown.detectChanges();
    expect(normalizeText(byTestId(unknown, 'graph-projection')?.textContent)).toBe(
      'harness.projects.graph.projectionUnknown'
    );
    expect(normalizeText(byTestId(unknown, 'graph-projection')?.textContent)).not.toContain('amount=');

    api.graph.mockReturnValue(of(graphView()));
    const empty = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await empty.whenStable();
    empty.detectChanges();
    expect(byTestId(empty, 'graph-projection')).toBeNull();
  });

  it('drags a task under another, and a click still chooses', async () => {
    api.graph.mockReturnValue(of(MOVE_GRAPH));
    api.taskParents.mockReturnValue(of([{ id: 'b', title: 'Beta' }]));
    const fixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await fixture.whenStable();
    fixture.detectChanges();

    pointer('pointerdown', node(fixture, 'a'), { clientX: 10, clientY: 10 });
    pointer('pointerup', node(fixture, 'a'), { clientX: 12, clientY: 11 });
    click(node(fixture, 'a'));
    fixture.detectChanges();
    expect(fixture.componentInstance.pickedId()).toBe('a');
    expect(byTestId(fixture, 'graph-canvas-inspector')).not.toBeNull();
    expect(api.moveTaskUnder).not.toHaveBeenCalled();

    const reads = api.graph.mock.calls.length;
    pointer('pointerdown', node(fixture, 'a'), { clientX: 0, clientY: 0 });
    pointer('pointermove', window, { clientX: 20, clientY: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.dragId()).toBe('a');
    expect(node(fixture, 'b').getAttribute('data-drop')).toBe('true');
    expect(node(fixture, 'a').getAttribute('data-drop')).toBeNull();
    expectTokens(node(fixture, 'b').querySelector('rect[rx="10"]'), harnessGraphCanvasTheme.nodeDrop, 'nodeDrop');
    expectTokens(node(fixture, 'a'), harnessGraphCanvasTheme.nodeDragged, 'nodeDragged');

    pointer('pointerup', node(fixture, 'b'), { clientX: 20, clientY: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.moveTaskUnder).toHaveBeenCalledWith('a', 'b', 3);
    expect(api.graph.mock.calls.length).toBe(reads + 1);
    const spoken = fixture.componentInstance.announcement();
    expect(spoken).toContain('harness.projects.graph.moved');
    expect(spoken).toContain('Alpha');
    expect(spoken).toContain('Beta');
    expect(fixture.componentInstance.dragId()).toBeNull();
    expect(node(fixture, 'b').getAttribute('data-drop')).toBeNull();

    click(node(fixture, 'a'));
    fixture.detectChanges();
    expect(fixture.componentInstance.pickedId()).toBe('a');
  });

  it('the menu moves it with the keyboard', async () => {
    api.graph.mockReturnValue(of(MOVE_GRAPH));
    api.taskParents.mockReturnValue(
      of([
        { id: '', title: '' },
        { id: 'b', title: 'Beta' },
      ])
    );
    const fixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await fixture.whenStable();
    fixture.detectChanges();
    click(node(fixture, 'a'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const move = innerButton(fixture, 'graph-canvas-move') as HTMLButtonElement;
    expect(move).not.toBeNull();
    expect(move.disabled).toBe(false);
    expect(move.getAttribute('aria-haspopup')).toBe('menu');
    move.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const search = byTestId(fixture, 'graph-move-menu-search') as HTMLInputElement | null;
    expect(search).not.toBeNull();
    expect(byTestId(fixture, 'graph-move-menu-top')?.textContent).toContain(
      'harness.projects.graph.top'
    );
    expect(byTestId(fixture, 'graph-move-menu-b')?.textContent).toContain('Beta');
    keydown(search as HTMLInputElement, 'ArrowDown');
    fixture.detectChanges();
    keydown(search as HTMLInputElement, 'Enter');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(api.moveTaskUnder).toHaveBeenCalledWith('a', 'b', 3);
    expect(fixture.componentInstance.announcement()).toContain('harness.projects.graph.moved');
    expect(byTestId(fixture, 'graph-move-menu-search')).toBeNull();

    api.moveTaskUnder.mockClear();
    api.graph.mockReturnValue(of(MOVE_GRAPH));
    const top = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await top.whenStable();
    top.detectChanges();
    click(node(top, 'a'));
    top.detectChanges();
    await top.whenStable();
    top.detectChanges();
    (innerButton(top, 'graph-canvas-move') as HTMLButtonElement).click();
    top.detectChanges();
    await top.whenStable();
    top.detectChanges();
    const topSearch = byTestId(top, 'graph-move-menu-search') as HTMLInputElement;
    keydown(topSearch, 'Enter');
    top.detectChanges();
    await top.whenStable();
    expect(api.moveTaskUnder).toHaveBeenCalledWith('a', null, 3);
  });

  it('a refusal shows its reason and reads again', async () => {
    api.graph.mockReturnValue(of(MOVE_GRAPH));
    api.taskParents.mockReturnValue(of([{ id: 'b', title: 'Beta' }]));
    api.moveTaskUnder.mockReturnValue(
      throwError(() => ({
        status: 409,
        error: 'It already began: its branch comes from the task above it now',
      }))
    );
    const fixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await vi.waitFor(() => expect(api.graph).toHaveBeenCalledTimes(1));
    fixture.detectChanges();
    click(node(fixture, 'a'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    (innerButton(fixture, 'graph-canvas-move') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const choice = byTestId(fixture, 'graph-move-menu-b') as HTMLElement;
    expect(choice).not.toBeNull();
    (choice.querySelector<HTMLElement>('button') ?? choice).click();
    await vi.waitFor(async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      expect(byTestId(fixture, 'graph-canvas-alert')).not.toBeNull();
    });
    expect(api.moveTaskUnder).toHaveBeenCalledWith('a', 'b', 3);
    expect(api.graph.mock.calls.length).toBeGreaterThanOrEqual(2);
    const alert = byTestId(fixture, 'graph-canvas-alert') as HTMLElement;
    expect(normalizeText(alert.textContent)).toContain(
      'It already began: its branch comes from the task above it now'
    );
    await fixture.whenStable();
    fixture.detectChanges();
    expect(normalizeText(byTestId(fixture, 'graph-canvas-alert')?.textContent)).toContain(
      'It already began: its branch comes from the task above it now'
    );
  });

  it('the new parts are in the places of the map', async () => {
    api.graph.mockReturnValue(of(PROJECTION_GRAPH));
    api.taskParents.mockReturnValue(of([{ id: 'b', title: 'Beta' }]));
    const fixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await fixture.whenStable();
    fixture.detectChanges();
    const root = harnessRoot(fixture);
    const parts = [
      'graph-filter',
      'graph-sort',
      'graph-projection',
      'graph-export',
      'graph-replan',
      'graph-canvas-legend',
      'graph-canvas-inspector',
      'graph-node-projection',
      'graph-canvas-move',
      'graph-canvas-open',
      'graph-canvas-run',
    ];
    const seen = (): string[] =>
      Array.from(root.querySelectorAll('[data-testid]'))
        .map((element) => element.getAttribute('data-testid') ?? '')
        .filter((id) => parts.includes(id));
    expect(seen()).toEqual([
      'graph-filter',
      'graph-sort',
      'graph-projection',
      'graph-export',
      'graph-replan',
      'graph-canvas-legend',
    ]);
    const sort = byTestId(fixture, 'graph-sort') as HTMLElement;
    const filter = byTestId(fixture, 'graph-filter') as HTMLElement;
    expect(filter.compareDocumentPosition(sort) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      normalizeText(root.textContent).includes('harness.projects.graph.sort')
    ).toBe(true);

    click(node(fixture, 'a'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(seen()).toEqual([
      'graph-filter',
      'graph-sort',
      'graph-projection',
      'graph-export',
      'graph-replan',
      'graph-canvas-legend',
      'graph-canvas-inspector',
      'graph-node-projection',
      'graph-canvas-move',
      'graph-canvas-open',
      'graph-canvas-run',
    ]);

    api.taskParents.mockReturnValue(of([]));
    api.graph.mockReturnValue(
      of(
        graphView({
          nodes: [{ id: 'a', title: 'Alpha', status: 'todo', movable: true, revision: 1 }],
          order: ['a'],
        })
      )
    );
    const alone = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await alone.whenStable();
    alone.detectChanges();
    click(node(alone, 'a'));
    alone.detectChanges();
    await alone.whenStable();
    alone.detectChanges();
    const move = innerButton(alone, 'graph-canvas-move') as HTMLButtonElement;
    expect(move.disabled).toBe(true);
    expect(byTestId(alone, 'graph-canvas-move')?.getAttribute('title')).toBe(
      'harness.projects.graph.noParent'
    );
  });

  it('filters the view from its select', async () => {
    api.graph.mockReturnValue(of(CRITICAL_GRAPH));
    const fixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await fixture.whenStable();
    fixture.detectChanges();
    const select = byTestId(fixture, 'graph-filter') as HTMLElement;
    select.querySelector<HTMLElement>('[role="combobox"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
      (item) => item.textContent?.trim() === 'harness.projects.graph.blocked'
    );
    expect(option, 'blocked option').toBeTruthy();
    option?.click();
    fixture.detectChanges();
    expect(nodeIds(fixture)).toEqual(['c', 'd']);
  });

  it('starts a node from the view', async () => {
    api.graph.mockReturnValue(of(CRITICAL_GRAPH));
    const fixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await fixture.whenStable();
    fixture.detectChanges();
    const ran: string[] = [];
    const opened: string[] = [];
    fixture.componentInstance.runNow.subscribe((id) => ran.push(id));
    fixture.componentInstance.openTask.subscribe((id) => opened.push(id));

    click(node(fixture, 'b'));
    fixture.detectChanges();
    (innerButton(fixture, 'graph-canvas-run') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.startTask).toHaveBeenCalledWith('b');
    expect(ran).toEqual(['b']);
    expect(api.graph).toHaveBeenCalledTimes(2);

    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    (innerButton(fixture, 'graph-canvas-open') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(opened).toEqual(['b']);
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { task: 'b', view: null },
      queryParamsHandling: 'merge',
    });
  });

  it('a wide agent asks for the PIN', async () => {
    api.graph.mockReturnValue(of(CRITICAL_GRAPH));
    api.startTask.mockReturnValue(throwError(() => ({ status: 401, error: 'needs pin' })));
    api.approvalAccess.mockReturnValue(of({ secret: 'pin', pinLength: 4 }));
    const fixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await fixture.whenStable();
    fixture.detectChanges();

    click(node(fixture, 'b'));
    fixture.detectChanges();
    (innerButton(fixture, 'graph-canvas-run') as HTMLButtonElement).click();
    await vi.waitFor(async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      expect(harnessRoot(fixture).querySelector('[data-testid="graph-approval"]')).not.toBeNull();
    });
  });

  it('reads nothing but its own graph', async () => {
    api.graph.mockReturnValue(of(CRITICAL_GRAPH));
    const fixture = mount({ workspaceId: 'ws-1', sessionId: 's-1', projectId: 'proj-9' });
    await vi.waitFor(() => expect(api.graph).toHaveBeenCalledTimes(1));
    expect(api.graph).toHaveBeenCalledWith(null, 'ws-1', 's-1');
    expect(api.board).not.toHaveBeenCalled();
    expect(api.tasks).not.toHaveBeenCalled();
    expect(api.agents).toHaveBeenCalledTimes(1);
    const watched = observers.find((entry) => entry.name === BOARD_UPDATES && entry.id === 'all');
    expect(watched, 'the view follows the board updates').toBeTruthy();
    watched?.changed();
    await vi.waitFor(() => expect(api.graph).toHaveBeenCalledTimes(2));
    expect(api.graph).toHaveBeenLastCalledWith(null, 'ws-1', 's-1');

    api.graph.mockClear();
    fixture.componentRef.setInput('sessionId', undefined);
    fixture.detectChanges();
    await vi.waitFor(() => expect(api.graph).toHaveBeenCalledTimes(1));
    expect(api.graph).toHaveBeenCalledWith(null, 'ws-1', null);
  });

  it('exports a title with quotes', async () => {
    const quoted = graphView({
      nodes: [{ id: 'q', title: 'Say "hi" <now> #1 `x`\nline', status: 'todo' }],
      edges: [],
      order: ['q'],
    });
    api.graph.mockReturnValue(of(quoted));
    const created: Blob[] = [];
    const downloads: string[] = [];
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      created.push(blob as Blob);
      return 'blob:graph';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push(this.download);
      });
    try {
      const fixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
      await fixture.whenStable();
      fixture.detectChanges();
      (innerButton(fixture, 'graph-export') as HTMLButtonElement).click();
      await fixture.whenStable();
      fixture.detectChanges();
      const item = byTestId(fixture, 'graph-export-menu-mermaid') as HTMLElement;
      expect(item, 'Mermaid row').toBeTruthy();
      (item.querySelector<HTMLElement>('button, ion-item, a, li') ?? item).click();
      fixture.detectChanges();
      await vi.waitFor(() => expect(downloads).toHaveLength(1));
      expect(downloads[0]).toMatch(/^harness-graph-.*\.mmd$/);
      expect(created).toHaveLength(1);
      const text = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsText(created[0]);
      });
      expect(text).toContain(graphToMermaid(quoted));
      expect(graphToMermaid(quoted)).toContain('t0["Say #quot;hi#quot; #lt;now#gt; #35;1 #96;x#96; line"]');
    } finally {
      createUrl.mockRestore();
      clickSpy.mockRestore();
    }
  });

  it('renders every theme slot and record entry through the DOM from the theme constant', async () => {
    const asserted = new Set<string>();
    const check = (fixture: ComponentFixture<GraphCanvas>, slot: ScalarSlot): void => {
      expectSlotRendered(fixture, harnessGraphCanvasTheme[slot], slot);
      asserted.add(slot);
    };

    const populated = mount({ graph: ALL_GRAPH });
    for (const slot of BASE_SLOTS) check(populated, slot);

    for (const status of TASK_STATUSES) {
      const box = nodeByStatus(populated, status).querySelector('rect[rx="10"]');
      expectTokens(box, harnessGraphCanvasTheme.nodeBox[status], `nodeBox.${status}`);
    }
    for (const priority of TASK_PRIORITIES) {
      const accent = nodeByPriority(populated, priority).querySelector('rect[width="4"]');
      expectTokens(accent, harnessGraphCanvasTheme.priorityAccent[priority], `priorityAccent.${priority}`);
    }
    expect(nodeByPriority(populated, 'critical').getAttribute('data-graph-node')).toBe(PRIORITY_NODE.critical);
    expect(nodeByStatus(populated, 'blocked').getAttribute('data-graph-node')).toBe(STATUS_NODE.blocked);

    node(populated, 'n4').dispatchEvent(new Event('focus'));
    populated.detectChanges();
    check(populated, 'focusTitle');
    check(populated, 'focusLabel');
    check(populated, 'nodeFocused');

    click(node(populated, 'n4'));
    populated.detectChanges();
    for (const slot of INSPECTOR_SLOTS) check(populated, slot);

    (innerButton(populated, 'graph-canvas-help-toggle') as HTMLButtonElement).click();
    populated.detectChanges();
    check(populated, 'help');

    api.graph.mockReturnValue(of(graphView()));
    const empty = mount();
    check(empty, 'state');

    api.graph.mockReturnValue(of(KEYBOARD_GRAPH));
    api.validateGraph.mockReturnValue(of({ hasCycle: true, cycle: ['a', 'c', 'a'] }));
    const cycled = mount();
    check(cycled, 'banner');

    const critical = mount({ graph: CRITICAL_GRAPH, actions: true });
    check(critical, 'edgeCritical');
    check(critical, 'nodeCritical');
    check(critical, 'legendLineCritical');
    click(node(critical, 'b'));
    critical.detectChanges();
    check(critical, 'inspectorActions');

    api.graph.mockReturnValue(of(CRITICAL_GRAPH));
    const viewFixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    check(viewFixture, 'viewBar');
    check(viewFixture, 'filterSelect');
    check(viewFixture, 'viewActions');

    api.graph.mockReturnValue(of(MOVE_GRAPH));
    api.taskParents.mockReturnValue(of([{ id: 'b', title: 'Beta' }]));
    const dragFixture = mount({ workspaceId: 'ws-1', sessionId: 's-1' });
    await dragFixture.whenStable();
    dragFixture.detectChanges();
    click(node(dragFixture, 'a'));
    dragFixture.detectChanges();
    await dragFixture.whenStable();
    dragFixture.detectChanges();
    pointer('pointerdown', node(dragFixture, 'a'), { clientX: 0, clientY: 0 });
    pointer('pointermove', window, { clientX: 20, clientY: 0 });
    dragFixture.detectChanges();
    await dragFixture.whenStable();
    dragFixture.detectChanges();
    check(dragFixture, 'nodeDrop');
    check(dragFixture, 'nodeDragged');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    dragFixture.detectChanges();

    const scalarSlots = (Object.keys(harnessGraphCanvasTheme) as (keyof IHarnessGraphCanvasTheme)[]).filter(
      (key): key is ScalarSlot => key !== 'nodeBox' && key !== 'priorityAccent'
    );
    expect(scalarSlots).toHaveLength(56);
    expect(asserted).toEqual(new Set(scalarSlots));
  });

  it('exposes the IDecafComponent surface and joins caller classes on the root slot', () => {
    const mounted = mount({ graph: DIRECTED_GRAPH, className: 'caller-class' });
    const component = mounted.componentInstance;
    expect(isSignal(component.className)).toBe(true);
    expect(isSignal(component.uid)).toBe(true);
    expect(isSignal(component.locale)).toBe(true);
    expect(isSignal(component.refreshing)).toBe(true);
    expect(isSignal(component.elementClass)).toBe(true);
    expect(component.uid()).toMatch(/^dcf-harness-graph-canvas-/);

    const element = byTestId(mounted, 'graph-canvas');
    expect(element?.classList.contains('caller-class')).toBe(true);
    expect(element?.classList.contains('dcf-harness-graph-canvas')).toBe(true);
  });

  it('follows the media service dark palette and honours enableDarkMode', () => {
    const mounted = mount({ graph: DIRECTED_GRAPH });
    const host = harnessRoot(mounted);
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);

    mediaDark.set(true);
    mounted.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);

    mounted.componentRef.setInput('enableDarkMode', false);
    mounted.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('has no WCAG A/AA axe violations for a rendered graph', async () => {
    const fixture = mount({ graph: KEYBOARD_GRAPH });

    await expectNoAxeViolations(harnessRoot(fixture));
  });
});
