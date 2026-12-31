import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { provideRouter } from '@angular/router';
import { HARNESS_PROVIDERS_API } from '@decaf-ts/harness-core/ui/common';
import type { AgentProfileView } from '@decaf-ts/harness/shared';
import { DEFAULT_AGENTS_SETTINGS, HarnessError } from '@decaf-ts/harness/shared';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { AGENTS_TRANSPORT, type AgentsTransport } from '../../transport/agents.transport';
import { teamRunTransportStubs } from "../../testing/story-transport";
import { DcfHarnessAgentsBenchComponent } from './bench.component';

/**
 * @module stories/harness-agent-test-bench
 * @description Storybook stories for `DcfHarnessAgentsBenchComponent` (`ngx-decaf-harness-agents-bench`).
 * @summary Covers the warning of the cost, the message and the run action, the answer with
 * provider, model, tokens and cost, the busy state, the error, the no-agent state and the closing
 * `Dark mode` story. The file keeps its moved name and story names.
 */

const AGENT: AgentProfileView = {
  id: 'ops-orchestrator',
  name: 'Ops Orchestrator',
  persona: 'You coordinate operations work.',
  provider: 'openai',
  model: 'gpt-5',
  toolsMode: 'all',
  tools: [],
  revision: 1,
  state: 'published',
  publishedRevision: 1,
  createdAt: 0,
  updatedAt: 0,
};

type Mode = 'ok' | 'never' | 'error';
let behaviour: { mode: Mode; noAgents: boolean } = { mode: 'ok', noAgents: false };

const SETTINGS = { ...DEFAULT_AGENTS_SETTINGS };

const transport: AgentsTransport = {
  ...teamRunTransportStubs,
  list: async () => (behaviour.noAgents ? [] : [{ ...AGENT }]),
  create: async () => AGENT,
  update: async (id, body) => ({ ...AGENT, ...body, id }) as AgentProfileView,
  remove: async (id) => ({ id, removed: true }),
  publish: async () => ({ id: 'v1', agentProfileId: AGENT.id, revision: 1, contentHash: 'h', snapshot: { name: AGENT.name, persona: AGENT.persona, model: AGENT.model, tools: [] }, createdAt: 0 }),
  versions: async () => [],
  restore: async () => AGENT,
  pause: async () => ({ ...AGENT, paused: { reason: '', since: 0 } }),
  resume: async () => AGENT,
  test: async (id, input) => {
    if (behaviour.mode === 'never') return new Promise(() => undefined);
    if (behaviour.mode === 'error') throw new HarnessError('Test bench unavailable.', 'TestBenchError', 502);
    return {
      agentProfileId: id,
      provider: 'openai',
      model: 'gpt-5-mini',
      output: `Ticket classified as billing (${input.length} characters).`,
      inputTokens: 10,
      outputTokens: 5,
      totalCost: 0.001,
      currency: 'USD',
    };
  },
  tools: async () => [],
  skills: async () => [],
  teams: async () => [],
  settings: async () => SETTINGS,
  saveSettings: async () => SETTINGS,
  rules: async () => [{ id: 'ask-user', name: 'Ask with the question card', text: 'Ask with the question card.', on: true, global: true, builtin: true }],
  createRule: async () => { throw new globalThis.Error('not used'); },
  updateRule: async () => { throw new globalThis.Error('not used'); },
  deleteRule: async () => { throw new globalThis.Error('not used'); },
  restoreRule: async () => { throw new globalThis.Error('not used'); },
  approvalAccess: async () => ({ secret: null }),
};

const withBehaviour = (mode: Mode, noAgents = false) =>
  ((Story: () => unknown) => {
    behaviour = { mode, noAgents };
    return Story();
  }) as never;

const providers = [
  provideRouter([]),
  { provide: AGENTS_TRANSPORT, useValue: transport },
  {
    provide: HARNESS_PROVIDERS_API,
    useValue: { aiProviders: async () => [], providerDefault: async () => null, setProviderDefault: async () => ({ provider: '', model: '' }) },
  },
];

const meta: Meta<DcfHarnessAgentsBenchComponent> = {
  title: 'Libraries/Harness/Agent Test Bench',
  component: DcfHarnessAgentsBenchComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], providers, { args: { open: true } }, 'page'),
};

export default meta;
type Story = StoryObj<DcfHarnessAgentsBenchComponent>;

export const Default: Story = {
  decorators: [withBehaviour('ok')],
};

export const RunResult: Story = {
  name: 'Run result',
  decorators: [withBehaviour('ok')],
  play: async ({ canvasElement }) => {
    const input = await waitFor(() => {
      const element = canvasElement.querySelector('[data-testid="agents-bench-input"] textarea') as HTMLTextAreaElement | null;
      expect(element).not.toBeNull();
      return element as HTMLTextAreaElement;
    });
    await userEvent.type(input, 'Classify the latest ticket.');
    await userEvent.click(canvasElement.querySelector('[data-testid="agents-bench-run"] button') as HTMLButtonElement);
    await waitFor(() => expect(canvasElement.querySelector('[data-testid="agents-bench-result"]')).not.toBeNull());
    expect(canvasElement.querySelector('[data-testid="agents-bench-output"]')?.textContent).toContain('Ticket classified as billing');
    expect(canvasElement.querySelector('[data-testid="agents-bench-meta"]')?.textContent).toContain('gpt-5-mini, by openai');
  },
};

export const NoAgent: Story = {
  name: 'No agent',
  decorators: [withBehaviour('ok', true)],
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const run = canvasElement.querySelector('[data-testid="agents-bench-run"] button') as HTMLButtonElement | null;
      expect(run?.disabled).toBe(true);
    });
  },
};

export const Busy: Story = {
  name: 'Busy',
  decorators: [withBehaviour('never')],
  play: async ({ canvasElement }) => {
    const input = await waitFor(() => {
      const element = canvasElement.querySelector('[data-testid="agents-bench-input"] textarea') as HTMLTextAreaElement | null;
      expect(element).not.toBeNull();
      return element as HTMLTextAreaElement;
    });
    await userEvent.type(input, 'Classify the latest ticket.');
    const run = canvasElement.querySelector('[data-testid="agents-bench-run"] button') as HTMLButtonElement;
    await userEvent.click(run);
    await waitFor(() => expect(run.disabled).toBe(true));
    expect(canvasElement.querySelector('[data-testid="agents-bench-result"]')).toBeNull();
  },
};

export const Error: Story = {
  name: 'Error',
  decorators: [withBehaviour('error')],
  play: async ({ canvasElement }) => {
    const input = await waitFor(() => {
      const element = canvasElement.querySelector('[data-testid="agents-bench-input"] textarea') as HTMLTextAreaElement | null;
      expect(element).not.toBeNull();
      return element as HTMLTextAreaElement;
    });
    await userEvent.type(input, 'Classify the latest ticket.');
    await userEvent.click(canvasElement.querySelector('[data-testid="agents-bench-run"] button') as HTMLButtonElement);
    await waitFor(() => {
      const alert = canvasElement.querySelector('[data-testid="agents-bench-error"]');
      expect(alert?.getAttribute('role')).toBe('alert');
      expect(alert?.textContent).toContain('Test bench unavailable.');
    });
  },
};

export const DarkMode: Story = {
  name: 'Dark mode',
  decorators: [
    withBehaviour('ok'),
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
      '<ngx-decaf-harness-agents-bench [open]="open"></ngx-decaf-harness-agents-bench>',
      'Agent Test Bench Theme Colors'
    ).template,
  }),
};
