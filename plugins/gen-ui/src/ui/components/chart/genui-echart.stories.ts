import { signal } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { DcfHarnessGenUiChartComponent, type GenuiEChart, type GenuiNode } from '@decaf-ts/harness-genui/ui';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/gen-ui/genui-echart
 * @description Storybook stories for `DcfHarnessGenUiChartComponent` (`ngx-decaf-harness-gen-ui-chart`).
 * @summary Covers the chart presets drawn with the ApexCharts components of the library (`bar`, `pie`,
 * `funnel`, `gauge`, `radar`, `scatter`, `heatmap`, `treemap`, `bigline`, `area`, `line`), the presets the
 * chart does not draw and shows as a table of the values (`sankey`, `graph`, `wordCloud`), a node with only
 * a raw `option`, which shows the unsupported notice, a node with no data, which shows the empty notice,
 * removal through a story toggle, and the closing `Dark mode` story — it enters in dark and carries the
 * in-canvas theme toggle.
 */

const DATA = [
  { label: 'Jan', value: 12 },
  { label: 'Feb', value: 19 },
  { label: 'Mar', value: 8 },
  { label: 'Apr', value: 23 },
];

function presetNode(preset: string, title: string): GenuiNode {
  const links = [
    { from: 'Intake', to: 'Review', value: 4 },
    { from: 'Review', to: 'Ship', value: 3 },
  ];
  return {
    type: 'echart',
    title,
    preset,
    data: DATA,
    height: 220,
    ...(preset === 'sankey' || preset === 'graph'
      ? { data: [{ label: 'Intake', value: 4 }, { label: 'Review', value: 4 }, { label: 'Ship', value: 3 }], links }
      : {}),
  } as GenuiNode;
}

const meta: Meta<DcfHarnessGenUiChartComponent> = {
  title: 'Libraries/Gen UI/Echart',
  component: DcfHarnessGenUiChartComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      node: { control: false },
      state: { control: false },
    },
    args: {
      node: presetNode('bar', 'Monthly sessions') as GenuiNode,
      state: null,
    },
  }),
};
export default meta;
type Story = StoryObj<DcfHarnessGenUiChartComponent>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('ngx-decaf-apex-bar-chart')).not.toBeNull());
    expect(canvasElement.querySelector('[data-testid="genui-echart"] table')).toBeNull();
  },
};

export const Presets: Story = {
  name: 'Presets',
  render: () => ({
    props: {
      charts: [
        presetNode('line', 'Line'),
        presetNode('area', 'Area'),
        presetNode('bar', 'Bar'),
        presetNode('pie', 'Pie'),
        presetNode('funnel', 'Funnel'),
        presetNode('gauge', 'Gauge'),
        presetNode('radar', 'Radar'),
        presetNode('scatter', 'Scatter'),
        presetNode('sankey', 'Sankey (table)'),
        presetNode('graph', 'Graph (table)'),
        presetNode('heatmap', 'Heatmap'),
        presetNode('treemap', 'Treemap'),
        presetNode('wordCloud', 'Word cloud (table)'),
        presetNode('bigline', 'Big line'),
      ],
    },
    template: `
      <div class="grid gap-6 md:grid-cols-2">
        @for (node of charts; track node.title) {
          <div>
            <ngx-decaf-harness-gen-ui-chart [node]="node"></ngx-decaf-harness-gen-ui-chart>
          </div>
        }
      </div>
    `,
  }),
};

export const Options: Story = {
  name: 'Options',
  args: {
    node: {
      type: 'echart',
      title: 'Authored raw option (not drawn)',
      height: 220,
      option: {
        tooltip: { trigger: 'axis' },
        xAxis: { type: 'category', data: ['Week 1', 'Week 2', 'Week 3', 'Week 4'] },
        yAxis: { type: 'value' },
        series: [{ type: 'line', smooth: true, data: [4, 9, 6, 14] }],
        textStyle: { color: '#3b5bdb' },
      },
    } as GenuiEChart as GenuiNode,
  },
};

export const Error: Story = {
  name: 'Error',
  args: {
    node: { type: 'echart', title: 'No data to draw', data: [] } as GenuiNode,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="empty"]')).not.toBeNull());
  },
};

export const Dispose: Story = {
  name: 'Dispose',
  render: (args) => ({
    props: { ...args, visible: signal(true) },
    template: `
      <div class="space-y-3">
        <button
          type="button"
          class="rounded border border-gray-300 px-3 py-1 text-sm"
          (click)="visible.set(false)"
        >
          Dispose chart
        </button>
        @if (visible()) {
          <ngx-decaf-harness-gen-ui-chart [node]="node"></ngx-decaf-harness-gen-ui-chart>
        }
      </div>
    `,
  }),
  play: async ({ canvasElement }) => {
    const button = canvasElement.querySelector('button') as HTMLButtonElement | null;
    expect(button).not.toBeNull();
    await userEvent.click(button as HTMLButtonElement);
    await waitFor(() => expect(canvasElement.querySelector('ngx-decaf-harness-gen-ui-chart')).toBeNull());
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
      '<ngx-decaf-harness-gen-ui-chart [node]="node" [state]="state"></ngx-decaf-harness-gen-ui-chart>',
      'Gen UI Echart Theme Colors'
    ),
    props: { ...args },
  }),
};
