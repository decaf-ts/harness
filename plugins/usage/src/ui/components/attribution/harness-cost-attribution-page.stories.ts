import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { type HarnessProviderLimit } from './attribution.component';
import { DcfHarnessUsageAttributionComponent } from './attribution.component';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { hr, ops } from '@harness/stories/harness-story-data';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/harness-cost-attribution-page
 * @description Storybook stories for `DcfHarnessUsageAttributionComponent` (`ngx-decaf-harness-usage-attribution`).
 * @summary Covers the populated cost rows with budget, provider limits and guardrails, both
 * scenario datasets, the hard-stop budget threshold, missing budget/limits/guardrails, disabled
 * guardrail flags, warn/fail provider limit meters, breakdown scope switching, error and empty
 * states, and the closing `Dark mode` story.
 */

const PROVIDER_LIMITS: HarnessProviderLimit[] = [
  { id: 'openai', label: 'OpenAI', used: 330_000, limit: 400_000, unit: 'tokens' },
  { id: 'anthropic', label: 'Anthropic', used: 149_000, limit: 150_000, unit: 'tokens' },
];

const meta: Meta<DcfHarnessUsageAttributionComponent> = {
  title: 'Libraries/Harness/Cost Attribution',
  component: DcfHarnessUsageAttributionComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      rows: { control: false },
      budget: { control: false },
      providerLimits: { control: false },
      guardrails: { control: false },
    },
    args: {
      rows: ops.cost.rows,
      error: ops.cost.error,
      budget: ops.cost.budget,
      providerLimits: ops.cost.providerLimits,
      guardrails: ops.cost.guardrails,
    },
  }, 'page'),
};

export default meta;
type Story = StoryObj<DcfHarnessUsageAttributionComponent>;

export const Default: Story = {};

export const Hr: Story = {
  name: 'HR scenario',
  args: {
    rows: hr.cost.rows,
    error: hr.cost.error,
    budget: hr.cost.budget,
    providerLimits: hr.cost.providerLimits,
    guardrails: hr.cost.guardrails,
  },
};

export const HardStop: Story = {
  name: 'Hard stop',
  args: {
    budget: { ...ops.cost.budget, spent: ops.cost.budget.limit },
  },
};

export const ProviderLimits: Story = {
  name: 'Provider limits',
  args: { providerLimits: PROVIDER_LIMITS },
};

export const GuardrailsOff: Story = {
  name: 'Guardrails off',
  args: {
    guardrails: {
      hardStop: false,
      askFirst: false,
      alertAt: 0.9,
      fallback: false,
    },
  },
};

export const NoBudget: Story = {
  name: 'No budget',
  args: {
    budget: null,
    providerLimits: [],
    guardrails: null,
  },
};

export const Error: Story = {
  name: 'Error',
  args: {
    rows: [],
    error: 'Cost ledger unavailable.',
    budget: null,
    providerLimits: [],
    guardrails: null,
  },
};

export const Empty: Story = {
  name: 'Empty',
  args: {
    rows: [],
    error: null,
    budget: null,
    providerLimits: [],
    guardrails: null,
  },
};

export const BreakdownScope: Story = {
  name: 'Breakdown scope',
  play: async ({ canvasElement }) => {
    const month = canvasElement.querySelector('[data-testid="usage-cost-scope-month"] button') as HTMLButtonElement;
    await userEvent.click(month);
    await waitFor(() => expect(month.getAttribute('aria-pressed')).toBe('true'));
    const quarter = canvasElement.querySelector('[data-testid="usage-cost-scope-quarter"] button') as HTMLButtonElement;
    await userEvent.click(quarter);
    await waitFor(() => expect(quarter.getAttribute('aria-pressed')).toBe('true'));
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
      '<ngx-decaf-harness-usage-attribution [rows]="rows" [error]="error" [budget]="budget" [providerLimits]="providerLimits" [guardrails]="guardrails"></ngx-decaf-harness-usage-attribution>',
      'Cost Attribution Theme Colors'
    ).template,
  }),
};
