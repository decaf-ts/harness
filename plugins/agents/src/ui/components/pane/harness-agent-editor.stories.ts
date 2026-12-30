import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { provideRouter } from '@angular/router';
import { HARNESS_PROVIDERS_API } from '@decaf-ts/harness-core/ui/common';
import type { AgentProfileView } from '@decaf-ts/harness/shared';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { AGENTS_TRANSPORT, type AgentsTransport } from '../../transport/agents.transport';
import { teamRunTransportStubs } from "../../testing/story-transport";
import { DcfHarnessAgentsPaneComponent } from './pane.component';

/**
 * @module stories/harness-agent-editor
 * @description Storybook stories for `DcfHarnessAgentsPaneComponent` (`ngx-decaf-harness-agents-pane`).
 * @summary Covers the published and changed agent of the pane, the header with the publication
 * state and the actions, saving a field, publishing, and the closing `Dark mode` story. The file
 * keeps its moved name and story names; the component of the agent form is the pane.
 */

const AGENT: AgentProfileView = {
  id: 'ops-orchestrator',
  name: 'Ops Orchestrator',
  role: 'Coordinator',
  department: 'Engineering',
  description: 'Coordinates operations work and delegates to specialists.',
  persona: 'You coordinate operations work, decompose requests and delegate to specialist agents.',
  provider: 'openai',
  model: 'gpt-5',
  toolsMode: 'all',
  tools: [],
  revision: 4,
  publishedRevision: 3,
  state: 'changed',
  createdAt: 0,
  updatedAt: 0,
  publishedAt: 0,
};

function transport(): AgentsTransport {
  const row = { ...AGENT };
  return {
    ...teamRunTransportStubs,
    list: async () => [row],
    create: async () => row,
    update: async (id, body) => ({ ...row, ...body }),
    remove: async (id) => ({ id, removed: true }),
    publish: async () => ({ id: 'v4', agentProfileId: row.id, revision: 4, contentHash: 'h', snapshot: { name: row.name, persona: row.persona, model: row.model, tools: [] }, createdAt: 1 }),
    versions: async () => [],
    restore: async () => row,
    test: async () => ({ agentProfileId: row.id, provider: 'openai', model: 'gpt-5', output: '', inputTokens: 0, outputTokens: 0, totalCost: 0, currency: 'USD' }),
    tools: async () => [],
  skills: async () => [],
    teams: async () => [],
    settings: async () => ({ id: 'agents', maxDepth: 1, maxChildren: 6, maxSteps: 4, maxTokens: 24000, maxOutputTokens: 1024, testCalls: 30, testSpend: 5, questionCardOnQuestion: true }),
    saveSettings: async () => ({ id: 'agents', maxDepth: 1, maxChildren: 6, maxSteps: 4, maxTokens: 24000, maxOutputTokens: 1024, testCalls: 30, testSpend: 5, questionCardOnQuestion: true }),
    rules: async () => [{ id: 'ask-user', name: 'Ask with the question card', text: 'Ask with the question card.', on: true, global: true, builtin: true }],
    createRule: async () => { throw new globalThis.Error('not used'); },
    updateRule: async () => { throw new globalThis.Error('not used'); },
    deleteRule: async () => { throw new globalThis.Error('not used'); },
    restoreRule: async () => { throw new globalThis.Error('not used'); },
    approvalAccess: async () => ({ secret: null }),
  };
}

const providers = [
  provideRouter([]),
  { provide: AGENTS_TRANSPORT, useValue: transport() },
  {
    provide: HARNESS_PROVIDERS_API,
    useValue: {
      aiProviders: async () => [
        { id: 'openai', label: 'OpenAI', models: ['gpt-5', 'gpt-5-mini'], efforts: ['low', 'medium', 'high'], active: true },
      ],
      providerDefault: async () => ({ provider: 'openai', model: 'gpt-5' }),
      setProviderDefault: async () => ({ provider: 'openai', model: 'gpt-5' }),
    },
  },
];

const meta: Meta<DcfHarnessAgentsPaneComponent> = {
  title: 'Libraries/Harness/Agent Editor',
  component: DcfHarnessAgentsPaneComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], providers, { args: { part: 'body' } }, 'page'),
};

export default meta;
type Story = StoryObj<DcfHarnessAgentsPaneComponent>;

export const Default: Story = {};

export const Draft: Story = {
  name: 'Draft',
  args: { part: 'header' },
};

export const NewProfile: Story = {
  name: 'New profile',
  args: { part: 'header' },
};

export const Validation: Story = {
  name: 'Validation',
  args: { part: 'header' },
  play: async ({ canvasElement }) => {
    const publish = await waitFor(() => {
      const button = canvasElement.querySelector('[data-testid="agents-publish"] button') as HTMLButtonElement | null;
      expect(button).not.toBeNull();
      return button as HTMLButtonElement;
    });
    expect(publish.disabled).toBe(false);
  },
};

export const Save: Story = {
  name: 'Save',
  play: async ({ canvasElement }) => {
    const input = await waitFor(() => {
      const found = canvasElement.querySelector('[data-testid="agents-name-input"] input') as HTMLInputElement | null;
      expect(found).not.toBeNull();
      return found as HTMLInputElement;
    });
    await userEvent.clear(input);
    await userEvent.type(input, 'Ops Orchestrator Updated');
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await waitFor(() => expect(input.value).toBe('Ops Orchestrator Updated'));
  },
};

export const Publish: Story = {
  name: 'Publish',
  args: { part: 'header' },
  play: async ({ canvasElement }) => {
    const publish = await waitFor(() => {
      const button = canvasElement.querySelector('[data-testid="agents-publish"] button') as HTMLButtonElement | null;
      expect(button).not.toBeNull();
      return button as HTMLButtonElement;
    });
    await userEvent.click(publish);
    await waitFor(() => expect(canvasElement.querySelector('[data-testid="agents-state"]')?.textContent).toContain('Version 4'));
  },
};

export const DarkMode: Story = {
  name: 'Dark mode',
  args: { part: 'body' },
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
      '<ngx-decaf-harness-agents-pane [part]="part"></ngx-decaf-harness-agents-pane>',
      'Agent Editor Theme Colors'
    ).template,
  }),
};
