import type { Meta, StoryObj } from '@storybook/angular-vite';
import { DcfHarnessUsageSummaryComponent } from './summary.component';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { hr, ops } from '@harness/stories/harness-story-data';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/harness-usage-page
 * @description Storybook stories for `DcfHarnessUsageSummaryComponent` (`ngx-decaf-harness-usage-summary`).
 * @summary Covers populated cost rows with per-currency totals, catalog-provided usage widgets,
 * explicit raw usage widgets, both scenario datasets, multi-currency aggregation, loading and
 * error states, the empty state, and the closing `Dark mode` story.
 */

const MULTI_CURRENCY_ROWS = [
  ...ops.usage.rows,
  {
    ...ops.usage.rows[0],
    id: 'cost-ops-eur-1',
    provider: 'anthropic',
    model: 'claude-haiku-4.5',
    currency: 'EUR',
    totalCost: 1.25,
  },
];

const meta: Meta<DcfHarnessUsageSummaryComponent> = {
  title: 'Libraries/Harness/Usage',
  component: DcfHarnessUsageSummaryComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      rows: { control: false },
      catalog: { control: false },
      usageWidgets: { control: false },
    },
    args: {
      rows: ops.usage.rows,
      catalog: ops.usage.catalog,
      usageWidgets: ops.usage.usageWidgets,
      loading: ops.usage.loading,
      error: ops.usage.error,
    },
  }, 'page'),
};

export default meta;
type Story = StoryObj<DcfHarnessUsageSummaryComponent>;

export const Default: Story = {};

export const Hr: Story = {
  name: 'HR scenario',
  args: {
    rows: hr.usage.rows,
    catalog: hr.usage.catalog,
    usageWidgets: hr.usage.usageWidgets,
    loading: hr.usage.loading,
    error: hr.usage.error,
  },
};

export const CatalogWidgets: Story = {
  name: 'Catalog widgets',
  args: {
    rows: ops.usage.rows,
    catalog: ops.usage.catalog,
    usageWidgets: [],
  },
};

export const RawWidgets: Story = {
  name: 'Raw widgets',
  args: {
    rows: ops.usage.rows,
    catalog: null,
    usageWidgets: ops.usage.usageWidgets,
  },
};

export const MultiCurrency: Story = {
  name: 'Multi currency',
  args: {
    rows: MULTI_CURRENCY_ROWS,
  },
};

export const Loading: Story = {
  name: 'Loading',
  args: {
    rows: [],
    catalog: null,
    usageWidgets: [],
    loading: true,
  },
};

export const Error: Story = {
  name: 'Error',
  args: {
    rows: [],
    catalog: null,
    usageWidgets: [],
    loading: false,
    error: 'Usage ledger unavailable.',
  },
};

export const Empty: Story = {
  name: 'Empty',
  args: {
    rows: [],
    catalog: null,
    usageWidgets: [],
    loading: false,
    error: null,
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
    props: args,
    template: darkModeTemplate(
      '<ngx-decaf-harness-usage-summary [rows]="rows" [catalog]="catalog" [usageWidgets]="usageWidgets" [loading]="loading" [error]="error"></ngx-decaf-harness-usage-summary>',
      'Usage Page Theme Colors'
    ).template,
  }),
};
