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
 * fallback with the type in the message, and the closing `Dark mode` story — it enters in dark and
 * carries the in-canvas theme toggle. Every story shares a fresh `GenuiBlockState`, so no
 * interaction state leaks between canvases.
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
