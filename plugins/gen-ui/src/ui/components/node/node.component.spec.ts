import { ElementRef, isSignal, signal, type WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NgxMediaService, NgxRenderingEngine } from '@decaf-ts/for-angular';
import { TranslateModule } from '@ngx-translate/core';
import { GenuiBlockState } from '../../helpers/render-context';
import { GenuiI18nService } from '../../services/genui-i18n';
import { type GenuiNode } from '../../helpers/types';
import { DcfHarnessGenUiNodeComponent } from './node.component';
import { genuiNodeTheme } from './theme';

type StepState = 'done' | 'current' | 'todo';

interface NodeProto {
  isGroupedMulti: (this: Harness) => boolean;
  hasGroup: (this: Harness) => boolean;
  selectedChoiceLabels: (this: Harness) => string[];
  selectedChoiceCount: (this: Harness) => number;
  toggleChoice: (this: Harness, label: string, disabled?: boolean, max?: number) => void;
  isChosen: (this: Harness, label: string) => boolean;
  stepState: (this: Harness, index: number, current: number | undefined) => StepState;
}

interface Harness {
  node: () => unknown;
  state: () => GenuiBlockState;
  selectedChoices: WritableSignal<string[]>;
  isGroupedMulti: NodeProto['isGroupedMulti'];
  selectedChoiceLabels: NodeProto['selectedChoiceLabels'];
}

const proto = DcfHarnessGenUiNodeComponent.prototype as unknown as NodeProto;

function makeHarness(node: unknown): { harness: Harness; state: GenuiBlockState; selected: WritableSignal<string[]> } {
  const state = new GenuiBlockState();
  const selected = signal<string[]>([]);
  const harness: Harness = {
    node: () => node,
    state: () => state,
    selectedChoices: selected,
    isGroupedMulti: proto.isGroupedMulti,
    selectedChoiceLabels: proto.selectedChoiceLabels,
  };
  return { harness, state, selected };
}

const MULTI_GROUP = {
  type: 'choices',
  group: 'tags',
  mode: 'multi',
  items: [{ label: 'Alpha' }, { label: 'Beta' }],
};

const SINGLE_GROUP = {
  type: 'choices',
  group: 'plan',
  items: [{ label: 'Free' }, { label: 'Pro' }],
};

describe('DcfHarnessGenUiNodeComponent grouped choices', () => {
  it('writes an ungraded multi group into multiAnswers', () => {
    const { harness, state } = makeHarness(MULTI_GROUP);
    expect(proto.isGroupedMulti.call(harness)).toBe(true);

    proto.toggleChoice.call(harness, 'Alpha');
    expect(state.multiAnswers()).toEqual({ tags: ['Alpha'] });
    expect(state.answers()).toEqual({});

    proto.toggleChoice.call(harness, 'Beta');
    expect(state.multiAnswers()).toEqual({ tags: ['Alpha', 'Beta'] });
    expect(proto.selectedChoiceLabels.call(harness)).toEqual(['Alpha', 'Beta']);
    expect(proto.selectedChoiceCount.call(harness)).toBe(2);
    expect(proto.isChosen.call(harness, 'Beta')).toBe(true);

    proto.toggleChoice.call(harness, 'Alpha');
    expect(state.multiAnswers()).toEqual({ tags: ['Beta'] });
    expect(proto.isChosen.call(harness, 'Alpha')).toBe(false);
  });

  it('enforces the multi-select maximum', () => {
    const { harness, state } = makeHarness(MULTI_GROUP);
    proto.toggleChoice.call(harness, 'Alpha');
    proto.toggleChoice.call(harness, 'Beta', undefined, 1);
    expect(state.multiAnswers()).toEqual({ tags: ['Alpha'] });
  });

  it('writes a grouped single choice into answers', () => {
    const { harness, state } = makeHarness(SINGLE_GROUP);
    expect(proto.isGroupedMulti.call(harness)).toBe(false);

    proto.toggleChoice.call(harness, 'Pro');
    expect(state.answers()).toEqual({ plan: 'Pro' });
    expect(state.multiAnswers()).toEqual({});
    expect(proto.selectedChoiceLabels.call(harness)).toEqual(['Pro']);

    proto.toggleChoice.call(harness, 'Free');
    expect(state.answers()).toEqual({ plan: 'Free' });
    expect(proto.selectedChoiceCount.call(harness)).toBe(1);
  });

  it('treats a graded multi group as single-select into answers', () => {
    const { harness, state } = makeHarness({
      type: 'choices',
      group: 'quiz',
      mode: 'multi',
      answer: 0,
      items: [{ label: 'A' }, { label: 'B' }],
    });
    expect(proto.isGroupedMulti.call(harness)).toBe(false);

    proto.toggleChoice.call(harness, 'B');
    expect(state.answers()).toEqual({ quiz: 'B' });
    expect(state.multiAnswers()).toEqual({});
  });

  it('keeps an ungrouped node in local state, never the shared stores', () => {
    const { harness, state, selected } = makeHarness({
      type: 'choices',
      mode: 'multi',
      items: [{ label: 'A' }, { label: 'B' }],
    });
    expect(proto.hasGroup.call(harness)).toBe(false);

    proto.toggleChoice.call(harness, 'A');
    proto.toggleChoice.call(harness, 'B');
    expect(selected()).toEqual(['A', 'B']);
    expect(state.answers()).toEqual({});
    expect(state.multiAnswers()).toEqual({});
  });

  it('lets an ungrouped single choice replace the previous selection', () => {
    const { harness, selected } = makeHarness({
      type: 'choices',
      mode: 'single',
      items: [{ label: 'A' }, { label: 'B' }],
    });

    proto.toggleChoice.call(harness, 'A');
    proto.toggleChoice.call(harness, 'B');
    expect(selected()).toEqual(['B']);
  });

  it('ignores disabled options', () => {
    const { harness, state } = makeHarness(MULTI_GROUP);
    proto.toggleChoice.call(harness, 'Alpha', true);
    expect(state.multiAnswers()).toEqual({});
  });

  it('reports group presence from the node', () => {
    expect(proto.hasGroup.call(makeHarness(MULTI_GROUP).harness)).toBe(true);
    expect(proto.hasGroup.call(makeHarness({ type: 'choices', items: [] }).harness)).toBe(false);
  });
});

describe('DcfHarnessGenUiNodeComponent stepState', () => {
  it('keeps every step neutral when `current` is omitted', () => {
    const { harness } = makeHarness({ type: 'steps', steps: [{ title: 'a' }, { title: 'b' }, { title: 'c' }] });
    for (const index of [0, 1, 2]) {
      expect(proto.stepState.call(harness, index, undefined)).toBe('todo');
    }
  });

  it('marks done/current/todo when `current` is provided', () => {
    const { harness } = makeHarness({ type: 'steps', steps: [] });
    expect(proto.stepState.call(harness, 0, 2)).toBe('done');
    expect(proto.stepState.call(harness, 1, 2)).toBe('done');
    expect(proto.stepState.call(harness, 2, 2)).toBe('current');
    expect(proto.stepState.call(harness, 3, 2)).toBe('todo');
  });
});

let mediaDark: WritableSignal<boolean>;

/** Media-service stub: records the dark signal and toggles the class on the host. */
function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      // Library controls hand the element itself, the renderers their `ElementRef`.
      toggleClass: (host: ElementRef<HTMLElement> | HTMLElement, name: string, enabled: boolean) =>
        ((host as ElementRef<HTMLElement>).nativeElement ?? (host as HTMLElement)).classList?.toggle(name, enabled),
    },
  };
}

function mountNode(
  node: GenuiNode,
  state: GenuiBlockState = new GenuiBlockState()
): ComponentFixture<DcfHarnessGenUiNodeComponent> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiNodeComponent);
  fixture.componentRef.setInput('node', node);
  fixture.componentRef.setInput('state', state);
  fixture.componentRef.setInput('depth', 0);
  fixture.detectChanges();
  return fixture;
}

function el(fixture: ComponentFixture<DcfHarnessGenUiNodeComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

describe('DcfHarnessGenUiNodeComponent render contract', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenUiNodeComponent, TranslateModule.forRoot()],
      providers: [mediaProvider()],
    });
    // The deferred library components give the template asynchronous metadata.
    await TestBed.compileComponents();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders the root slot from the theme constant around a text node', () => {
    const fixture = mountNode({ type: 'text', content: 'Hello node' } as GenuiNode);

    const root = el(fixture).querySelector('[data-testid="genui-node"]');
    expect(root).not.toBeNull();
    expect(root?.tagName.toLowerCase()).toBe('div');
    expect(root?.classList.contains('dcf-genui-node')).toBe(true);
    expect(el(fixture).querySelector('[data-testid="genui-text"]')?.textContent?.trim()).toBe('Hello node');
  });

  it('renders tabs through ngx-decaf-tab, activates the first panel and switches on click', () => {
    const fixture = mountNode({
      type: 'tabs',
      tabs: [
        { label: 'One', items: [{ type: 'text', content: 'Tab one' }] },
        { label: 'Two', items: [{ type: 'text', content: 'Tab two' }] },
      ],
    } as GenuiNode);

    const tabs = el(fixture).querySelectorAll('[role="tablist"] [role="tab"]');
    expect(el(fixture).querySelector('ngx-decaf-tab')).not.toBeNull();
    expect(Array.from(tabs).map((node) => node.textContent?.trim())).toEqual(['One', 'Two']);
    expect(el(fixture).querySelector('[role="tabpanel"]:not([hidden])')?.textContent).toContain('Tab one');

    (tabs[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el(fixture).querySelector('[role="tabpanel"]:not([hidden])')?.textContent).toContain('Tab two');
  });

  it('renders a card container and recurses into its children', () => {
    const fixture = mountNode({
      type: 'card',
      title: 'Card title',
      items: [{ type: 'text', content: 'child leaf' }],
    } as GenuiNode);

    expect(el(fixture).querySelector('[data-testid="genui-card"]')).not.toBeNull();
    expect(
      el(fixture).querySelector('[data-testid="genui-card"] [data-testid="genui-text"]')?.textContent?.trim()
    ).toBe('child leaf');
    expect(el(fixture).querySelector('[data-testid="genui-card"] ngx-decaf-harness-gen-ui-node')).not.toBeNull();
  });

  it('renders the gate slot and aria-disabled for an unmet enableWhen', () => {
    const fixture = mountNode({
      type: 'text',
      content: 'locked',
      enableWhen: { field: 'plan', op: 'eq', value: 'pro' },
    } as GenuiNode);

    const gate = el(fixture).querySelector('[data-testid="genui-node-gate"]');
    expect(gate).not.toBeNull();
    expect(gate?.textContent).toContain('Not available yet');
    expect(el(fixture).querySelector('[data-testid="genui-node"]')?.getAttribute('aria-disabled')).toBe('true');
    expect(el(fixture).querySelector('[data-testid="genui-node"]')?.getAttribute('data-gated')).toBe('true');
  });

  it('renders the given disabledReason on a gated node', () => {
    const fixture = mountNode({
      type: 'text',
      content: 'locked',
      enableWhen: { field: 'plan', op: 'eq', value: 'pro' },
      disabledReason: 'Choose the Pro plan first',
    } as GenuiNode);

    expect(el(fixture).querySelector('[data-testid="genui-node-gate"]')?.textContent).toContain(
      'Choose the Pro plan first'
    );
  });

  it('renders the fallback slot for an unknown node type', () => {
    const fixture = mountNode({ type: 'not-a-vocabulary-type' } as unknown as GenuiNode);

    const fallback = el(fixture).querySelector('[data-testid="genui-fallback"]');
    expect(fallback).not.toBeNull();
    expect(fallback?.textContent).toContain('Unsupported component: not-a-vocabulary-type');
  });

  it('exposes the IDecafComponent surface, a generated uid and the caller class merge', () => {
    const fixture = mountNode({ type: 'text', content: 'Hello' } as GenuiNode);
    const component = fixture.componentInstance;

    for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) {
      expect(isSignal(component[name]), name).toBe(true);
    }
    expect(isSignal(component.elementClass)).toBe(true);
    expect(component.uid()).toMatch(/^dcf-genui-node-/);
    expect(component.elementClass()).toContain(genuiNodeTheme.root);

    fixture.componentRef.setInput('className', 'caller-class');
    fixture.detectChanges();
    const root = el(fixture).querySelector('[data-testid="genui-node"]')!;
    expect(root.classList.contains('caller-class')).toBe(true);
    expect(root.classList.contains(genuiNodeTheme.root.split(' ')[0])).toBe(true);
  });

  it('toggles the dark palette class from the media signal', () => {
    const fixture = mountNode({ type: 'text', content: 'Hello' } as GenuiNode);
    const host = el(fixture);

    expect(host.classList.contains('dcf-palette-dark')).toBe(false);
    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains('dcf-palette-dark')).toBe(true);
    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    expect(host.classList.contains('dcf-palette-dark')).toBe(false);
  });

  it('lays out each step row with the stepsItem flex slot', () => {
    const fixture = mountNode({
      type: 'steps',
      current: 1,
      steps: [
        { title: 'Prepare', desc: 'Collect inputs' },
        { title: 'Review' },
      ],
    } as GenuiNode);

    const items = Array.from(el(fixture).querySelectorAll('[data-testid="genui-steps"] li'));
    expect(items).toHaveLength(2);
    for (const item of items) {
      for (const cls of genuiNodeTheme.stepsItem.split(' ')) {
        expect(item.classList.contains(cls)).toBe(true);
      }
    }
    expect(items.map((item) => item.getAttribute('data-state'))).toEqual(['done', 'current']);
    expect(items[0].querySelector('[aria-hidden="true"]')?.classList.contains('rounded-full')).toBe(true);
  });

  it('renders the authored date-picker value when no field value is stored', () => {
    const fixture = mountNode({ type: 'date-picker', id: 'due', value: '2026-12-18' } as GenuiNode);

    const input = el(fixture).querySelector<HTMLInputElement>('[data-testid="genui-date"] input');
    expect(input?.value).toBe('2026-12-18');
  });

  it('prefers the stored field value over the authored date-picker default', () => {
    const state = new GenuiBlockState();
    state.setField('due', '2026-12-31');
    const fixture = mountNode({ type: 'date-picker', id: 'due', value: '2026-12-18' } as GenuiNode, state);

    const input = el(fixture).querySelector<HTMLInputElement>('[data-testid="genui-date"] input');
    expect(input?.value).toBe('2026-12-31');
  });

  async function drawn(node: unknown): Promise<HTMLElement> {
    const fixture = mountNode(node as GenuiNode);
    await fixture.whenStable();
    fixture.detectChanges();
    return el(fixture);
  }

  const TEXT = { type: 'text', content: 'leaf' };
  const DATA = [{ label: 'A', value: 1 }, { label: 'B', value: 2 }];
  const IMAGE = 'https://example.com/a.png';
  /** One case per block type of the library table: the node, its component and what a hand-drawn one would leave. */
  const LIBRARY: [string, unknown, string, string][] = [
    ['card', { type: 'card', title: 'T', items: [TEXT] }, 'ngx-decaf-card', 'section, h4'],
    ['entity-card', { type: 'entity-card', name: 'Ada' }, 'ngx-decaf-card', 'article, h4'],
    ['progress bar', { type: 'progress', value: 40 }, 'ngx-decaf-progress', ':not(ngx-decaf-progress *)[role="progressbar"]'],
    ['progress ring', { type: 'progress', variant: 'ring', value: 40 }, 'ngx-decaf-apex-radial-chart', 'circle'],
    ['chart bars', { type: 'chart', kind: 'bars', data: DATA }, 'ngx-decaf-apex-bar-chart', 'ul'],
    ['chart line', { type: 'chart', kind: 'line', data: DATA }, 'ngx-decaf-apex-line-chart', 'ul'],
    ['chart donut', { type: 'chart', kind: 'donut', data: DATA }, 'ngx-decaf-apex-pie-chart', 'ul'],
    ['code', { type: 'code', code: 'a()', lang: 'ts' }, 'ngx-decaf-chat-code-block', ':not(ngx-decaf-chat-code-block *)pre'],
    ['json', { type: 'json', value: { a: 1 } }, 'ngx-decaf-chat-code-block', ':not(ngx-decaf-chat-code-block *)pre'],
    ['diff', { type: 'diff', diffs: [{ path: 'a.ts', oldText: 'a', newText: 'b' }] }, 'ngx-decaf-chat-artifact-diff', 'pre'],
    ['callout', { type: 'callout', content: 'c' }, 'ngx-decaf-alert', '[role="note"]'],
    ['badge', { type: 'badge', label: 'b' }, 'ngx-decaf-badge', 'mark'],
    ['button', { type: 'button', label: 'b', action: 'a' }, 'ngx-decaf-button', ':not(ngx-decaf-button *)button'],
    ['tabs', { type: 'tabs', tabs: [{ label: 'One', items: [TEXT] }] }, 'ngx-decaf-tab', ':not(ngx-decaf-tab *)[role="tab"]'],
    ['input', { type: 'input', id: 'i', label: 'l' }, 'ngx-decaf-input', ':not(ngx-decaf-input *)input'],
    ['textarea', { type: 'textarea', id: 't' }, 'ngx-decaf-text-area', ':not(ngx-decaf-text-area *)textarea'],
    ['select', { type: 'select', id: 's', options: ['x'] }, 'ngx-decaf-select', ':not(ngx-decaf-select *)select'],
    ['checkbox', { type: 'checkbox', label: 'c' }, 'ngx-decaf-checkbox', ':not(ngx-decaf-checkbox *)input'],
    ['radio', { type: 'radio', options: ['x'] }, 'ngx-decaf-radio', ':not(ngx-decaf-radio *)input'],
    ['slider', { type: 'slider', id: 'r' }, 'ngx-decaf-range', ':not(ngx-decaf-range *)input'],
    ['image', { type: 'image', src: IMAGE, alt: 'i' }, 'ngx-decaf-image', ':not(ngx-decaf-image *)img'],
    ['choices', { type: 'choices', items: [{ label: 'x' }] }, 'ngx-decaf-button', ':not(ngx-decaf-button *)button'],
    ['quiz', { type: 'quiz', question: 'q', options: [{ label: 'x' }] }, 'ngx-decaf-button', ':not(ngx-decaf-button *)button'],
  ];

  it.each(LIBRARY)('GU16: draws %s with its library component and nothing by hand', async (_name, node, library, hand) => {
    const root = await drawn(node);

    expect(root.querySelector(library), library).not.toBeNull();
    expect(root.querySelector(hand), hand).toBeNull();
  });

  it('aligns header, values and total of a numeric column to the same right edge', () => {
    const table = {
      type: 'table',
      columns: ['Product', 'Qty', 'Rate', 'Units', 'Note'],
      types: ['text', 'num', 'delta'],
      rows: [
        ['Widget', 3, 0.12, 120, 'ok'],
        ['Gadget', 4, -0.05, 80, 'ok'],
      ],
      total: true,
    } as unknown as GenuiNode;
    const root = el(mountNode(table));
    const aligned = (node: Element | null): string =>
      node?.classList.contains('text-right') ? 'right' : node?.classList.contains('text-left') ? 'left' : 'none';
    const heads = [...root.querySelectorAll('thead th')].map(aligned);
    const body = [...root.querySelectorAll('tbody tr')].map((row) => [...row.children].map(aligned));
    const foot = [...root.querySelectorAll('tfoot td')].map(aligned);

    expect(heads).toEqual(['left', 'right', 'right', 'right', 'left']);
    expect(body).toEqual([
      ['left', 'right', 'right', 'right', 'left'],
      ['left', 'right', 'right', 'right', 'left'],
    ]);
    expect(foot).toEqual(['left', 'right', 'right', 'right', 'left']);
  });

  it('decides an untyped column once from its values, not cell by cell', () => {
    const table = {
      type: 'table',
      columns: ['Name', 'Mixed', 'Declared text'],
      types: ['text', undefined, 'text'],
      rows: [
        ['a', 10, 5],
        ['b', 'n/a', 6],
      ],
      total: true,
    } as unknown as GenuiNode;
    const root = el(mountNode(table));
    const aligned = (node: Element | null): string =>
      node?.classList.contains('text-right') ? 'right' : node?.classList.contains('text-left') ? 'left' : 'none';

    expect([...root.querySelectorAll('thead th')].map(aligned)).toEqual(['left', 'left', 'left']);
    expect([...root.querySelectorAll('tbody tr')].map((row) => [...row.children].map(aligned))).toEqual([
      ['left', 'left', 'left'],
      ['left', 'left', 'left'],
    ]);
    expect([...root.querySelectorAll('tfoot td')].map(aligned)).toEqual(['left', 'left', 'left']);
  });

  it('ignores empty cells when deciding whether an untyped column is numeric', () => {
    const table = {
      type: 'table',
      columns: ['Name', 'Empty', 'Amount'],
      rows: [
        ['a', '', 10],
        ['b', null, ''],
        ['c', '', 20],
      ],
      total: true,
    } as unknown as GenuiNode;
    const root = el(mountNode(table));
    const aligned = (node: Element | null): string =>
      node?.classList.contains('text-right') ? 'right' : node?.classList.contains('text-left') ? 'left' : 'none';

    expect([...root.querySelectorAll('thead th')].map(aligned)).toEqual(['left', 'left', 'right']);
    expect([...root.querySelectorAll('tbody tr')].map((row) => [...row.children].map(aligned))).toEqual([
      ['left', 'left', 'right'],
      ['left', 'left', 'right'],
      ['left', 'left', 'right'],
    ]);
    expect([...root.querySelectorAll('tfoot td')].map(aligned)).toEqual(['left', 'left', 'right']);
    expect([...root.querySelectorAll('tfoot td')].slice(1).map((cell) => cell.textContent!.trim())).toEqual(['', '30']);
  });

  it('numbers the rows of an index column as shown, also after a filter', () => {
    const table = {
      type: 'table',
      columns: ['#', 'Name', 'Qty'],
      types: ['index', 'text', 'num'],
      rows: [['x', 'Ana', 1], ['x', 'Rui', 2], ['x', 'Eva', 3]],
      filter: 'q',
      filterColumn: 1,
    } as unknown as GenuiNode;
    const state = new GenuiBlockState();
    const fixture = mountNode(table, state);
    const index = (): string[] =>
      [...el(fixture).querySelectorAll('tbody tr')].map((row) => row.children[0]!.textContent!.trim());

    expect(index()).toEqual(['1', '2', '3']);
    state.setField('q', 'Rui');
    fixture.detectChanges();
    expect(index()).toEqual(['1']);
    state.setField('q', 'a');
    fixture.detectChanges();
    expect(index()).toEqual(['1', '2']);
  });

  it.each([
    ['R$ integers', [['A', 'R$ 1.000'], ['B', 'R$ 200']], 'R$ 1.200'],
    ['R$ decimals', [['A', 'R$ 1.000,50'], ['B', 'R$ 200']], 'R$ 1.200,50'],
    ['US dollars', [['A', '$1,000.50'], ['B', '$200']], '$1,200.50'],
    ['euro suffix', [['A', '1.000,50 €'], ['B', '200,25 €']], '1.200,75 €'],
    ['plain numbers', [['A', 10], ['B', 20]], '30'],
    ['plain numeric text', [['A', '10'], ['B', '20']], '30'],
  ])('sums %s in the same format', (_name, rows, expected) => {
    const table = { type: 'table', columns: ['Item', 'Amount'], rows, total: true } as unknown as GenuiNode;
    const root = el(mountNode(table));
    expect(root.querySelector('tfoot td:last-child')!.textContent!.trim()).toBe(expected);
  });

  it('leaves the total empty for a column that cannot be summed', () => {
    const total = (rows: unknown[][]): string => {
      const table = { type: 'table', columns: ['Item', 'Amount'], rows, total: true } as unknown as GenuiNode;
      return el(mountNode(table)).querySelector('tfoot td:last-child')!.textContent!.trim();
    };

    expect(total([['A', 'R$ 10'], ['B', 'n/a']])).toBe('');
    expect(total([['A', '10%'], ['B', '20%']])).toBe('');
    expect(total([['A', 'R$ 10'], ['B', '$20']])).toBe('');
    expect(total([['A', 'R$ 10'], ['B', 20]])).toBe('');
    expect(total([['A', 10], ['B', 'N/A']])).toBe('');
    expect(total([['A', ''], ['B', '']])).toBe('');
  });

  it('decides an untyped column from every row before the filter hides some', () => {
    const state = new GenuiBlockState();
    const table = {
      type: 'table',
      columns: ['Name', 'Score'],
      rows: [
        ['Ana', 10],
        ['Rui', 20],
        ['Eva', 'n/a'],
      ],
      filter: 'q',
      filterColumn: 0,
      total: true,
    } as unknown as GenuiNode;
    const fixture = mountNode(table, state);
    state.setField('q', 'Rui');
    fixture.detectChanges();
    const root = el(fixture);
    const aligned = (node: Element | null): string =>
      node?.classList.contains('text-right') ? 'right' : node?.classList.contains('text-left') ? 'left' : 'none';

    expect([...root.querySelectorAll('tbody tr')].map((row) => row.children[0]!.textContent!.trim())).toEqual(['Rui']);
    expect([...root.querySelectorAll('thead th')].map(aligned)).toEqual(['left', 'left']);
    expect([...root.querySelectorAll('tbody tr')].map((row) => [...row.children].map(aligned))).toEqual([['left', 'left']]);
    expect([...root.querySelectorAll('tfoot td')].map(aligned)).toEqual(['left', 'left']);
  });

  it('filters a table and a list live by the text of their field, and says how many are left', () => {
    const state = new GenuiBlockState();
    const table = {
      type: 'table',
      columns: ['Name', 'City', 'Sales'],
      rows: [['Ana', 'Porto', 10], ['Rui', 'Anadia', 5], ['Eva', 'Lisboa', 7]],
      filter: 'q',
      total: true,
    };
    const all = mountNode(table as unknown as GenuiNode, state);
    const byName = mountNode({ ...table, filterColumn: 0 } as unknown as GenuiNode, state);
    const list = mountNode(
      { type: 'list', items: ['Ana', { title: 'Rui', desc: 'from Anadia' }, 'Eva', { type: 'badge', label: 'Ana' }], filter: 'q' } as unknown as GenuiNode,
      state
    );
    const rows = (fixture: ComponentFixture<DcfHarnessGenUiNodeComponent>) => [...el(fixture).querySelectorAll('tbody tr')].map((row) => row.children[0]!.textContent!.trim());
    const entries = () => [...el(list).querySelectorAll('li')].map((entry) => entry.textContent!.trim());
    const count = (fixture: ComponentFixture<DcfHarnessGenUiNodeComponent>) => el(fixture).querySelector('[role="status"][data-slot="filter-count"]')!.textContent!.trim();
    const write = (text: string): void => {
      state.setField('q', text);
      [all, byName, list].forEach((fixture) => fixture.detectChanges());
    };
    expect([rows(all).length, entries().length, count(all)]).toEqual([3, 4, '']);

    write(' ANA ');
    expect(rows(all)).toEqual(['Ana', 'Rui']);
    expect(el(all).querySelector('tfoot')!.textContent).toContain('15');
    expect(rows(byName)).toEqual(['Ana']);
    expect(entries()).toEqual(['Ana', 'Rui — from Anadia']);
    expect([count(all), count(list)]).toEqual(['2 of 3 match the filter', '2 of 4 match the filter']);

    write('nobody');
    expect(rows(all)).toEqual([]);
    expect(count(all)).toBe('0 of 3 match the filter');
    write('');
    expect(rows(all)).toHaveLength(3);
  });

  it.each([
    ['select', { type: 'select', id: 'q', options: ['Porto', 'Lisboa'], selected: 0 }],
    ['input', { type: 'input', id: 'q', value: 'Porto' }],
    ['segmented control', { type: 'segmented-control', id: 'q', options: ['Porto', 'Lisboa'], value: 'Porto' }],
  ])('filters from the start by the preset of a %s, until the user changes it', (_name, control) => {
    const table = { type: 'table', columns: ['City'], rows: [['Porto'], ['Lisboa']], filter: 'q' } as unknown as GenuiNode;
    const state = new GenuiBlockState();
    state.configure(
      { items: [{ type: 'row', items: [control as unknown as GenuiNode] }, table] },
      { sessionId: 's', blockId: 'b', specId: '1' },
      new Set()
    );
    const fixture = mountNode(table, state);
    const rows = () => [...el(fixture).querySelectorAll('tbody tr')].map((row) => row.textContent!.trim());
    expect(rows()).toEqual(['Porto']);

    state.setField('q', 'Lisboa');
    fixture.detectChanges();
    expect(rows()).toEqual(['Lisboa']);
  });

  it('never filters by the preset of a password', () => {
    const list = { type: 'list', items: ['a', 'b'], filter: 'q' } as unknown as GenuiNode;
    const state = new GenuiBlockState();
    const secret = { type: 'input', id: 'q', inputType: 'password', value: 'a' } as unknown as GenuiNode;
    state.configure({ items: [secret, list] }, { sessionId: 's', blockId: 'b', specId: '1' }, new Set(['q']));
    expect(el(mountNode(list, state)).querySelectorAll('li')).toHaveLength(2);
  });

  it('draws an icon node with the icon component', async () => {
    const root = await drawn({ type: 'icon', name: 'Check', tone: 'success', size: 24, tile: true, label: 'Done' });
    const icon = root.querySelector('ngx-decaf-harness-gen-ui-icon [role="img"]')!;

    expect(icon.getAttribute('aria-label')).toBe('Done');
    expect(icon.getAttribute('data-tone')).toBe('success');
    expect(icon.querySelector('svg')!.getAttribute('width')).toBe('24');
  });

  it.each(['badge', 'button'])('draws the text icon of a %s before its label, hidden from assistive technology', async (type) => {
    const host = (await drawn({ type, label: 'Star', icon: '★' })).querySelector(`ngx-decaf-${type}`)!;
    expect(host.textContent!.replace(/\s+/g, ' ').trim()).toBe('★ Star');
    expect(host.querySelector('[aria-hidden="true"]')!.textContent!.trim()).toBe('★');

    const plain = (await drawn({ type, label: 'Star' })).querySelector(`ngx-decaf-${type}`)!;
    expect(plain.querySelector('[aria-hidden]')).toBeNull();
  });

  it.each([
    ['choices', { type: 'choices', items: [{ label: 'x' }] }],
    ['quiz', { type: 'quiz', question: 'q', options: [{ label: 'x' }] }],
  ])('GU16: draws the rows of %s with the option classes of the terminal look', async (_name, node) => {
    const button = (await drawn(node)).querySelector('ngx-decaf-button button')!;

    for (const token of ['rounded-sm', 'px-2', 'py-1', 'hover:bg-gray-100']) {
      expect(button.classList.contains(token), token).toBe(true);
    }
  });

  it.each([
    ['schedule', { type: 'schedule', axis: { start: '08:00', end: '12:00' }, rows: [{ label: 'x', start: '09:00', end: '10:00' }] }, 'schedule'],
    ['map', { type: 'map', locations: [{ id: 'a', label: 'A', coordinates: [0, 0] }] }, 'map'],
    ['diagram', { type: 'diagram', kind: 'flowchart', nodes: [{ id: 'a', label: 'A' }], edges: [] }, 'diagram'],
    ['mermaid', { type: 'mermaid', code: 'flowchart TD\n  a --> b' }, 'mermaid'],
    ['plot', { type: 'plot', series: [{ expr: 'x' }] }, 'plot'],
    ['scene3d', { type: 'scene3d', meshes: [{ shape: 'box' }] }, 'scene3d'],
    ['svg', { type: 'svg', code: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' }, 'svg'],
    ['visual', { type: 'visual', html: '<p>v</p>' }, 'visual'],
    ['x-post', { type: 'x-post', author: { name: 'Ada' }, posts: [{ text: 't' }] }, 'social-post'],
    ['linkedin-post', { type: 'linkedin-post', author: { name: 'Ada' }, text: 't' }, 'social-post'],
  ])('GU34: draws %s with the component of the plugin', async (_type, node, name) => {
    expect((await drawn(node)).querySelector(`ngx-decaf-harness-gen-ui-${name}`)).not.toBeNull();
  });

  it('GU36: plot and diagram series take the kit palette, each class with its dark pair', async () => {
    const plot = await drawn({ type: 'plot', series: [{ expr: 'x' }] });
    const tone = plot.querySelector('path')!.getAttribute('class');
    expect(tone).toMatch(/(^| )text-[a-z-]+-\d00( |$)/);
    expect(tone).toMatch(/(^| )dark:text-[a-z-]+-\d00( |$)/);

    const diagram = await drawn({ type: 'diagram', kind: 'flowchart', nodes: [{ id: 'a', label: 'A' }], edges: [] });
    const shape = diagram.querySelector('[data-type] rect, rect[data-type], g rect')!;
    expect(shape.getAttribute('class')).toMatch(/fill-/);
    expect(shape.getAttribute('class')).toMatch(/dark:fill-/);
  });

  it('GU36: a plot colour given by the spec wins', async () => {
    const plot = await drawn({ type: 'plot', series: [{ expr: 'x', color: 'rgb(1, 2, 3)' }] });
    expect(plot.querySelector('path')?.getAttribute('style')).toContain('rgb(1, 2, 3)');

  });

  it('names the progress ring by the label of the node', async () => {
    const root = await drawn({ type: 'progress', variant: 'ring', value: 40, label: 'Upload' });

    expect(root.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Upload');
  });

  it('keeps a progress value above 100 as a block with the bar full', async () => {
    const root = await drawn({ type: 'progress', value: 150 });

    expect(root.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('100');
  });

  it('GU17: a card holds its children in ngx-decaf-card with p-3 on the body and on the title', async () => {
    const root = await drawn({ type: 'card', title: 'Totals', items: [TEXT] });
    const card = root.querySelector('ngx-decaf-card[size], ngx-decaf-card')!;
    const body = card.querySelector('[data-testid="genui-card-body"]')!;

    expect(body.textContent).toContain('leaf');
    expect(body.parentElement!.parentElement!.classList.contains('p-3')).toBe(true);
    expect(card.querySelector('h3')!.parentElement!.classList.contains('p-3')).toBe(true);
    expect(card.querySelector('.p-6')).toBeNull();
  });

  it('GU18: the hero node draws no border and no gradient', async () => {
    const root = await drawn({ type: 'hero', title: 'Total', value: '42' });
    const classes = Array.from(root.querySelectorAll('*')).flatMap((node) => Array.from(node.classList));

    expect(root.textContent).toContain('42');
    expect(classes.filter((token) => /(^|:)(border|bg-linear|bg-gradient|from-|to-)/.test(token))).toEqual([]);
  });

  it('registers with the rendering engine under its tag', () => {
    expect(NgxRenderingEngine.components('ngx-decaf-harness-gen-ui-node').constructor).toBe(DcfHarnessGenUiNodeComponent);
  });
});

describe('DcfHarnessGenUiNodeComponent progress', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenUiNodeComponent, TranslateModule.forRoot()],
      providers: [mediaProvider()],
    });
    await TestBed.compileComponents();
  });

  afterEach(() => TestBed.resetTestingModule());

  it.each([
    [150, 100],
    [-5, 0],
  ])('shows a value of %s at the limit %s, on the bar and on the ring', (value, limit) => {
    for (const variant of ['bar', 'ring']) {
      const node = mountNode({ type: 'progress', variant, value } as unknown as GenuiNode);
      expect(node.componentInstance.progressValue()).toBe(limit);
      expect(node.componentInstance.ringRows()[0]!.value).toBe(limit);
    }
  });

  it('names a ring without a label by a translated text, in each language', () => {
    for (const [locale, name] of [
      ['en', 'Progress'],
      ['pt', 'Progresso'],
    ] as const) {
      TestBed.inject(GenuiI18nService).setLocale(locale);
      const node = mountNode({ type: 'progress', variant: 'ring', value: 1 } as unknown as GenuiNode);
      expect(el(node).querySelector('[role="group"]')?.getAttribute('aria-label')).toBe(name);
    }
  });
});
