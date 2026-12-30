import { provideHttpClient } from '@angular/common/http';
import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { GenuiBlockState, DcfHarnessGenUiNodeComponent, provideGenui, type GenuiNode } from '@decaf-ts/harness-genui/ui';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/gen-ui/genui-node
 * @description Storybook stories for `DcfHarnessGenUiNodeComponent` (`ngx-decaf-harness-gen-ui-node`).
 * @summary Covers the renderer switch on a text node, a `card` container recursing into its child
 * nodes, the library primitives (every callout tone through `ngx-decaf-alert`, every badge tone
 * through `ngx-decaf-badge`, and a `tabs` node through `ngx-decaf-tab`), an unmet `enableWhen`
 * rendering the localized gate line with `aria-disabled`, an unknown type rendering the localized
 * fallback with the type in the message, the table numbers, header sort, `sortField`, row details
 * and groups, and the closing `Dark mode` story — it enters in dark and carries the in-canvas theme
 * toggle. Every story shares a fresh `GenuiBlockState`, so no interaction state leaks between
 * canvases.
 */
const TEXT_NODE: GenuiNode = { type: 'text', content: 'GenUI renders this text node.' } as GenuiNode;

const CONTAINER_NODE: GenuiNode = {
  type: 'card',
  title: 'Recursive container',
  eyebrow: 'Card',
  items: [
    { type: 'text', content: 'First child node.' },
    { type: 'callout', tone: 'info', content: 'Second child node inside the card body.' },
  ],
} as GenuiNode;

const GATED_NODE: GenuiNode = {
  type: 'text',
  content: 'This content unlocks when the plan answer is Pro.',
  enableWhen: { field: 'plan', op: 'eq', value: 'pro' },
} as GenuiNode;

const PRIMITIVES_NODE: GenuiNode = {
  type: 'col',
  gap: 12,
  items: [
    { type: 'callout', tone: 'info', title: 'Info', content: 'Library alert, info tone.' },
    { type: 'callout', tone: 'success', content: 'Library alert, success tone.' },
    { type: 'callout', tone: 'warning', title: 'Warning', content: 'Library alert, warning tone.' },
    { type: 'callout', tone: 'error', content: 'Library alert, error tone.' },
    {
      type: 'row',
      items: [
        { type: 'badge', label: 'Accent' },
        { type: 'badge', label: 'Success', tone: 'success' },
        { type: 'badge', label: 'Warn', tone: 'warn' },
        { type: 'badge', label: 'Danger', tone: 'danger' },
      ],
    },
    {
      type: 'tabs',
      tabs: [
        { label: 'Summary', items: [{ type: 'text', content: 'Summary tab node.' }] },
        { label: 'Checks', items: [{ type: 'callout', tone: 'success', content: 'All checks are green.' }] },
      ],
    },
  ],
} as GenuiNode;

const UNKNOWN_NODE = { type: 'unknown-widget' } as unknown as GenuiNode;

const TABLE_NODE = {
  type: 'col',
  gap: 16,
  items: [
    {
      type: 'table',
      title: 'Order list',
      columns: ['#', 'Item', 'Price'],
      types: ['index', 'text', 'text'],
      rows: [
        ['x', 'Widget', 'R$ 1.000'],
        ['x', 'Gadget', 'R$ 200'],
        ['x', 'Nut', 'R$ 50,50'],
      ],
      total: true,
    },
    {
      type: 'table',
      title: 'Shares',
      columns: ['Item', 'Share', 'Note'],
      rows: [
        ['Alpha', '10%', 'ok'],
        ['Beta', '20%', 'n/a'],
      ],
      total: true,
    },
  ],
} as unknown as GenuiNode;

const TABLE_SORT_NODE = {
  type: 'table',
  title: 'Orders by quantity',
  columns: ['Item', 'Qty'],
  rows: [
    ['Alpha', '1.2k'],
    ['Beta', '950'],
    ['Gamma', '1,100'],
    ['Delta', '3,000'],
  ],
  total: true,
  export: true,
} as unknown as GenuiNode;

const TABLE_SORT_FIELD_SELECT: GenuiNode = {
  type: 'select',
  label: 'Sort by',
  id: 'sort',
  options: ['Amount', 'Name'],
  selected: 0,
} as unknown as GenuiNode;

const TABLE_SORT_FIELD_NODE = {
  type: 'col',
  gap: 12,
  items: [
    TABLE_SORT_FIELD_SELECT,
    {
      type: 'table',
      title: 'Sales by customer',
      columns: ['Name', 'Amount'],
      rows: [
        ['Beta', '30'],
        ['Alpha', '10'],
        ['Gamma', '20'],
      ],
      sortField: 'sort',
    },
  ],
} as unknown as GenuiNode;

const TABLE_DETAILS_NODE = {
  type: 'table',
  title: 'Services',
  columns: ['Service', 'Duration'],
  rows: [
    ['Alpha', '30'],
    ['Beta', '10'],
    ['Gamma', '20'],
  ],
  details: [
    [{ type: 'text', content: 'Details for Alpha' }],
    [{ type: 'keyvalue', pairs: [{ key: 'Region', value: 'EU' }] }],
    [{ type: 'progress', value: 60, label: 'Healthy' }],
  ],
} as unknown as GenuiNode;

const TABLE_GROUPS_NODE = {
  type: 'table',
  title: 'Rows by group',
  columns: ['Group', 'Amount'],
  types: ['group', 'num'],
  rows: [
    ['Drop', ''],
    ['Drop-b', '30'],
    ['Drop-a', '10'],
    ['Keep', ''],
    ['Keep-b', '20'],
    ['Keep-a', '40'],
  ],
  total: true,
} as unknown as GenuiNode;

/** Block state that knows the controls of a story so a `sortField` preset sorts from the start. */
function tableState(node: GenuiNode): GenuiBlockState {
  const state = new GenuiBlockState();
  state.configure({ items: [node] }, { sessionId: 'story', blockId: 'table', specId: 'table' }, new Set());
  return state;
}

const meta: Meta<DcfHarnessGenUiNodeComponent> = {
  title: 'Libraries/Gen UI/Node',
  component: DcfHarnessGenUiNodeComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [provideHttpClient(), ...provideGenui({ autoRelay: false })], {
    argTypes: {
      node: { control: false },
      state: { control: false },
      depth: { control: 'number' },
    },
    args: {
      node: TEXT_NODE,
      state: new GenuiBlockState(),
      depth: 0,
    },
  }),
};
export default meta;
type Story = StoryObj<DcfHarnessGenUiNodeComponent>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const text = canvasElement.querySelector('[data-testid="genui-text"]') as HTMLElement | null;
      expect(text?.textContent).toContain('GenUI renders this text node.');
    });
  },
};

export const Container: Story = {
  name: 'Container',
  args: {
    node: CONTAINER_NODE,
  },
};

export const Primitives: Story = {
  name: 'Library primitives',
  args: {
    node: PRIMITIVES_NODE,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll('ngx-decaf-alert')).toHaveLength(5));
    expect(
      Array.from(canvasElement.querySelectorAll('ngx-decaf-alert'))
        .slice(0, 4)
        .map((alert) => alert.getAttribute('data-tone'))
    ).toEqual(['info', 'success', 'warning', 'error']);
    expect(canvasElement.querySelectorAll('ngx-decaf-badge')).toHaveLength(4);

    const tabs = canvasElement.querySelectorAll('[role="tablist"] [role="tab"]');
    expect(tabs).toHaveLength(2);
    expect(canvasElement.querySelector('[role="tabpanel"]:not([hidden])')?.textContent).toContain(
      'Summary tab node.'
    );
    await userEvent.click(tabs[1] as HTMLButtonElement);
    await waitFor(() =>
      expect(canvasElement.querySelector('[role="tabpanel"]:not([hidden])')?.textContent).toContain(
        'All checks are green.'
      )
    );
  },
};

export const Table: Story = {
  name: 'Table numbers',
  args: {
    node: TABLE_NODE,
  },
};

export const TableSort: Story = {
  name: 'Table header sort',
  args: {
    node: TABLE_SORT_NODE,
  },
  play: async ({ canvasElement }) => {
    const header = (column: number): HTMLButtonElement =>
      canvasElement.querySelectorAll('thead th')[column]!.querySelector('button')!;
    const names = (): string[] =>
      [...canvasElement.querySelectorAll('tbody tr[data-row]')].map((row) => row.children[0]!.textContent!.trim());
    await waitFor(() => expect(names()).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']));
    await userEvent.click(header(1));
    await waitFor(() => expect(names()).toEqual(['Beta', 'Gamma', 'Alpha', 'Delta']));
    expect(canvasElement.querySelectorAll('thead th')[1]!.getAttribute('aria-sort')).toBe('ascending');
    await userEvent.click(header(1));
    await waitFor(() => expect(names()).toEqual(['Delta', 'Alpha', 'Gamma', 'Beta']));
    expect(canvasElement.querySelectorAll('thead th')[1]!.getAttribute('aria-sort')).toBe('descending');
    await userEvent.click(header(1));
    await waitFor(() => expect(names()).toEqual(['Alpha', 'Beta', 'Gamma', 'Delta']));
    expect(canvasElement.querySelectorAll('thead th')[1]!.getAttribute('aria-sort')).toBe('none');
    await userEvent.click(header(1));
    await waitFor(() => expect(names()).toEqual(['Beta', 'Gamma', 'Alpha', 'Delta']));
  },
};

export const TableSortField: Story = {
  name: 'Table sort field',
  args: {
    node: TABLE_SORT_FIELD_NODE,
    state: tableState(TABLE_SORT_FIELD_SELECT),
  },
  play: async ({ canvasElement }) => {
    const names = (): string[] =>
      [...canvasElement.querySelectorAll('tbody tr[data-row]')].map((row) => row.children[0]!.textContent!.trim());
    await waitFor(() => expect(names()).toEqual(['Alpha', 'Gamma', 'Beta']));
    expect(canvasElement.querySelectorAll('thead th')[1]!.getAttribute('aria-sort')).toBe('ascending');
    await userEvent.click(canvasElement.querySelectorAll('thead th')[0]!.querySelector('button')!);
    await waitFor(() => expect(names()).toEqual(['Alpha', 'Beta', 'Gamma']));
    expect(canvasElement.querySelectorAll('thead th')[0]!.getAttribute('aria-sort')).toBe('ascending');
  },
};

export const TableDetails: Story = {
  name: 'Table row details',
  args: {
    node: TABLE_DETAILS_NODE,
  },
  play: async ({ canvasElement }) => {
    const toggle = (): HTMLButtonElement =>
      [...canvasElement.querySelectorAll<HTMLButtonElement>('tbody tr[data-row] button[aria-expanded]')].find(
        (button) => button.closest('tr')!.textContent!.includes('Alpha')
      )!;
    await waitFor(() => expect(toggle().getAttribute('aria-expanded')).toBe('false'));
    await userEvent.click(toggle());
    await waitFor(() => expect(canvasElement.querySelector('[data-testid="genui-table-detail"]')?.textContent).toContain('Details for Alpha'));
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
  },
};

export const TableGroups: Story = {
  name: 'Table groups',
  args: {
    node: TABLE_GROUPS_NODE,
  },
  play: async ({ canvasElement }) => {
    const groups = (): HTMLButtonElement[] => [...canvasElement.querySelectorAll<HTMLButtonElement>('tbody tr[data-group-header] button')];
    const children = (): string[] =>
      [...canvasElement.querySelectorAll('tbody tr[data-group-child]')].map((row) => row.children[0]!.textContent!.trim());
    await waitFor(() => expect(children()).toEqual(['Drop-b', 'Drop-a', 'Keep-b', 'Keep-a']));
    expect(groups()[0]!.getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(groups()[0]!);
    await waitFor(() => expect(children()).toEqual(['Keep-b', 'Keep-a']));
    expect(groups()[0]!.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(canvasElement.querySelectorAll('thead th')[1]!.querySelector('button')!);
    await waitFor(() => expect(children()).toEqual(['Keep-b', 'Keep-a']));
    await userEvent.click(groups()[0]!);
    await waitFor(() => expect(children()).toEqual(['Drop-a', 'Drop-b', 'Keep-b', 'Keep-a']));
  },
};

export const Gated: Story = {
  name: 'Gated',
  args: {
    node: GATED_NODE,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const gate = canvasElement.querySelector('[data-testid="genui-node-gate"]') as HTMLElement | null;
      expect(gate?.textContent).toContain('Not available yet');
      expect(canvasElement.querySelector('[data-testid="genui-node"]')?.getAttribute('aria-disabled')).toBe('true');
    });
  },
};

export const Fallback: Story = {
  name: 'Fallback',
  args: {
    node: UNKNOWN_NODE,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const fallback = canvasElement.querySelector('[data-testid="genui-fallback"]') as HTMLElement | null;
      expect(fallback?.textContent).toContain('Unsupported component: unknown-widget');
    });
  },
};

export const DarkMode: Story = {
  name: 'Dark mode',
  decorators: [
    (Story) => {
      const root = document.documentElement;
      root.classList.add('dcf-palette-dark');
      root.style.colorScheme = 'dark';
      localStorage.setItem('dcf-color-scheme', 'dark');
      return Story();
    },
  ],
  render: (args) => ({
    ...darkModeTemplate(
      '<ngx-decaf-harness-gen-ui-node [node]="node" [state]="state" [depth]="depth"></ngx-decaf-harness-gen-ui-node>',
      'Gen UI Node Theme Colors'
    ),
    props: { ...args },
  }),
};
