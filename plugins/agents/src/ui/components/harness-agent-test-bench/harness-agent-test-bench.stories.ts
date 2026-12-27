import type { Meta, StoryObj } from '@storybook/angular-vite';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import type { EnvironmentProviders, Provider } from '@angular/core';
import { provideRouter } from '@angular/router';
import { HarnessAgentTestBench } from './harness-agent-test-bench.component';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { Agents } from '@harness/stories/harness-story-data';
import { AGENTS_TRANSPORT, type AgentsTransport } from '../../transport/agents.transport';

const SETTINGS = { id: 'agents', maxDepth: 1, maxChildren: 6, maxSteps: 4, maxTokens: 24000, maxOutputTokens: 1024, testCalls: 30, testSpend: 5 };

/** The agents transport of the stories: only the test bench answers. */
function benchProviders(test: AgentsTransport['test']): (Provider | EnvironmentProviders)[] {
  const transport: AgentsTransport = {
    list: async () => [...Agents],
    create: async () => Agents[0],
    update: async (id, body) => ({ ...Agents[0], ...body, id }),
    remove: async (id) => ({ id, removed: true }),
    publish: async () => ({ id: 'v1', agentProfileId: Agents[0].id, revision: 1, contentHash: 'h', snapshot: { name: Agents[0].name, persona: Agents[0].persona, model: Agents[0].model, tools: [] }, createdAt: 0 }),
    versions: async () => [],
    restore: async () => Agents[0],
    test,
    tools: async () => [],
    teams: async () => [],
    settings: async () => SETTINGS,
    saveSettings: async () => SETTINGS,
    approvalAccess: async () => ({ secret: null }),
  };
  return [provideRouter([]), { provide: AGENTS_TRANSPORT, useValue: transport }];
}

const defaultTest: AgentsTransport['test'] = async (id) => ({
  agentProfileId: id,
  provider: 'openai',
  model: 'gpt-5-mini',
  output: 'Ticket classified as billing.',
  inputTokens: 10,
  outputTokens: 5,
  totalCost: 0.001,
  currency: 'USD',
});

/**
 * @module stories/harness-agent-test-bench
 * @description Storybook stories for `HarnessAgentTestBench` (`ngx-decaf-harness-agent-test-bench`).
 * @summary Covers the bound `agent` input, the prompt input and run action, the rendered output
 * with provider/model/token/cost metadata, the busy state, the error alert, the no-agent disabled
 * state, and the closing `Dark mode` story. The component exposes no outputs.
 */

// `valueOf` is a method of the component and would clash with `Object.valueOf` in the typed args.
type Args = Omit<HarnessAgentTestBench, 'valueOf'>;

const meta: Meta<Args> = {
  title: 'Libraries/Harness/Agent Test Bench',
  component: HarnessAgentTestBench,
  ...getStoryMeta([DcfThemeToggleButtonComponent], benchProviders(defaultTest), {
    argTypes: {
      agent: { control: false, description: 'Agent profile sent to the dry-run test endpoint' },
    },
    args: {
      agent: Agents[0],
    },
  }),
};

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const RunResult: Story = {
  name: 'Run result',
  play: async ({ canvasElement }) => {
    const input = await waitFor(() => {
      const element = canvasElement.querySelector('[data-testid="agent-test-input"] input') as HTMLInputElement | null;
      expect(element).not.toBeNull();
      return element as HTMLInputElement;
    });
    await userEvent.type(input, 'Classify the latest ticket.');
    await userEvent.click(canvasElement.querySelector('[data-testid="agent-test-run"] button') as HTMLButtonElement);
    await waitFor(() => {
      const result = canvasElement.querySelector('[data-testid="agent-test-result"]');
      expect(result).not.toBeNull();
      expect(canvasElement.querySelector('[data-testid="agent-test-output"]')?.textContent).toContain(
        'Ticket classified'
      );
      expect(canvasElement.querySelector('[data-testid="agent-test-meta"]')?.textContent).toContain('openai / gpt-5-mini');
    });
  },
};

export const NoAgent: Story = {
  name: 'No agent',
  args: { agent: undefined },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const run = canvasElement.querySelector('[data-testid="agent-test-run"] button') as HTMLButtonElement | null;
      expect(run?.disabled).toBe(true);
    });
  },
};

export const Busy: Story = {
  name: 'Busy',
  decorators: [
    applicationConfig({
      providers: benchProviders(() => new Promise(() => undefined)),
    }),
  ],
  play: async ({ canvasElement }) => {
    const input = await waitFor(() => {
      const element = canvasElement.querySelector('[data-testid="agent-test-input"] input') as HTMLInputElement | null;
      expect(element).not.toBeNull();
      return element as HTMLInputElement;
    });
    await userEvent.type(input, 'Classify the latest ticket.');
    const run = canvasElement.querySelector('[data-testid="agent-test-run"] button') as HTMLButtonElement;
    await userEvent.click(run);
    await waitFor(() => expect(run.disabled).toBe(true));
    expect(canvasElement.querySelector('[data-testid="agent-test-result"]')).toBeNull();
  },
};

export const Error: Story = {
  name: 'Error',
  decorators: [
    applicationConfig({
      providers: benchProviders(async () => {
        throw new globalThis.Error('Test bench unavailable.');
      }),
    }),
  ],
  play: async ({ canvasElement }) => {
    const input = await waitFor(() => {
      const element = canvasElement.querySelector('[data-testid="agent-test-input"] input') as HTMLInputElement | null;
      expect(element).not.toBeNull();
      return element as HTMLInputElement;
    });
    await userEvent.type(input, 'Classify the latest ticket.');
    await userEvent.click(canvasElement.querySelector('[data-testid="agent-test-run"] button') as HTMLButtonElement);
    await waitFor(() => {
      const alert = canvasElement.querySelector('[data-testid="agent-test-error"]');
      expect(alert?.getAttribute('role')).toBe('alert');
      expect(alert?.textContent).toContain('Test bench unavailable.');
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
    props: args,
    template: darkModeTemplate(
      '<ngx-decaf-harness-agent-test-bench [agent]="agent"></ngx-decaf-harness-agent-test-bench>',
      'Agent Test Bench Theme Colors'
    ).template,
  }),
};
