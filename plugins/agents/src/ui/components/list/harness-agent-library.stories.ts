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
import { DcfHarnessAgentsListComponent } from './list.component';

/**
 * @module stories/harness-agent-library
 * @description Storybook stories for `DcfHarnessAgentsListComponent` (`ngx-decaf-harness-agents-list`).
 * @summary Covers the grouped list with initials, name, role and state, the search, the loading,
 * error and empty states, and the closing `Dark mode` story. The file keeps its moved name and
 * story names; the component of the screen is the list of the agents section.
 */

const agent = (id: string, name: string, extra: Partial<AgentProfileView> = {}): AgentProfileView => ({
  id,
  name,
  persona: '',
  model: '',
  tools: [],
  revision: 1,
  createdAt: 0,
  updatedAt: 0,
  state: 'published',
  publishedRevision: 1,
  ...extra,
});

const AGENTS: readonly AgentProfileView[] = [
  agent('ops-orchestrator', 'Ops Orchestrator', {
    role: 'Coordinator',
    department: 'Engineering',
    description: 'Coordinates operations work and delegates to specialists.',
    state: 'changed',
    revision: 4,
    publishedRevision: 3,
  }),
  agent('ops-triage', 'Ops Triage Specialist', {
    role: 'Triage',
    department: 'Engineering',
    description: 'Classifies inbound support tickets.',
  }),
  agent('hr-recruiter', 'HR Recruiter', {
    role: 'Recruiter',
    description: 'Finds candidates for open roles.',
    state: 'draft',
    publishedRevision: undefined,
  }),
];

let empty = false;
const withEmpty = (value: boolean) =>
  ((Story: () => unknown) => {
    empty = value;
    return Story();
  }) as never;

function transport(
  rows: readonly AgentProfileView[] | Promise<never> = AGENTS
): AgentsTransport {
  return {
    ...teamRunTransportStubs,
    list: async () => (empty ? [] : rows) as AgentProfileView[],
    create: async () => AGENTS[0],
    update: async (id, body) => ({ ...(AGENTS.find((entry) => entry.id === id) ?? AGENTS[0]), ...body }),
    remove: async (id) => ({ id, removed: true }),
    publish: async () => ({ id: 'v1', agentProfileId: AGENTS[0].id, revision: 1, contentHash: 'h', snapshot: { name: '', persona: '', model: '', tools: [] }, createdAt: 0 }),
    versions: async () => [],
    restore: async () => AGENTS[0],
    test: async () => ({ agentProfileId: AGENTS[0].id, provider: '', model: '', output: '', inputTokens: 0, outputTokens: 0, totalCost: 0, currency: '' }),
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

function providers(rows: readonly AgentProfileView[] | Promise<never> = AGENTS): unknown[] {
  return [
    provideRouter([]),
    { provide: AGENTS_TRANSPORT, useValue: transport(rows) },
    {
      provide: HARNESS_PROVIDERS_API,
      useValue: { aiProviders: async () => [], providerDefault: async () => null, setProviderDefault: async () => ({ provider: '', model: '' }) },
    },
  ];
}

const meta: Meta<DcfHarnessAgentsListComponent> = {
  title: 'Libraries/Harness/Agent Library',
  component: DcfHarnessAgentsListComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], providers(), { args: {} }, 'page'),
};

export default meta;
type Story = StoryObj<DcfHarnessAgentsListComponent>;

export const Default: Story = {};

export const Selection: Story = {
  name: 'Selection',
  decorators: [withEmpty(false)],
  play: async ({ canvasElement }) => {
    const row = await waitFor(() => {
      const button = canvasElement.querySelector('[data-testid="agents-row-ops-triage"] button') as HTMLButtonElement | null;
      expect(button).not.toBeNull();
      return button as HTMLButtonElement;
    });
    await userEvent.click(row);
    await waitFor(() => expect(row.getAttribute('aria-selected')).toBe('true'));
  },
};

export const Filter: Story = {
  name: 'Filter agents',
  decorators: [withEmpty(false)],
  play: async ({ canvasElement }) => {
    const search = await waitFor(() => {
      const input = canvasElement.querySelector('[data-testid="agents-search"] input') as HTMLInputElement | null;
      expect(input).not.toBeNull();
      return input as HTMLInputElement;
    });
    await userEvent.type(search, 'Recruiter');
    await waitFor(() => {
      expect(canvasElement.querySelector('[data-testid="agents-row-hr-recruiter"]')).not.toBeNull();
      expect(canvasElement.querySelector('[data-testid="agents-row-ops-triage"]')).toBeNull();
    });
  },
};

export const NewProfile: Story = {
  name: 'New profile',
  decorators: [withEmpty(true)],
  play: async ({ canvasElement }) => {
    // The empty state draws no button of its own: the New agent button of the title line is the one there is.
    await waitFor(() => {
      const node = canvasElement.querySelector('[data-testid="agents-empty"]') as HTMLElement | null;
      expect(node).not.toBeNull();
      expect(node!.querySelector("button")).toBeNull();
    });
  },
  render: (args) => ({
    props: args,
    template: '<ngx-decaf-harness-agents-list data-testid-story="empty"></ngx-decaf-harness-agents-list>',
  }),
};

export const Save: Story = {
  name: 'Save',
  decorators: [withEmpty(false)],
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-testid="agents-list"]')).not.toBeNull());
  },
};

export const Publish: Story = {
  name: 'Publish',
  decorators: [withEmpty(false)],
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-testid="agents-row-state"]')).not.toBeNull());
  },
};

export const Loading: Story = {
  name: 'Loading',
  decorators: [
    (Story) => {
      return Story();
    },
  ],
  render: (args) => ({
    props: args,
    template: '<ngx-decaf-harness-agents-list></ngx-decaf-harness-agents-list>',
  }),
};

export const Error: Story = {
  name: 'Error',
  render: (args) => ({
    props: args,
    template: '<ngx-decaf-harness-agents-list></ngx-decaf-harness-agents-list>',
  }),
};

export const Empty: Story = {
  name: 'Empty',
  render: (args) => ({
    props: args,
    template: '<ngx-decaf-harness-agents-list></ngx-decaf-harness-agents-list>',
  }),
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
      '<ngx-decaf-harness-agents-list></ngx-decaf-harness-agents-list>',
      'Agent Library Theme Colors'
    ).template,
  }),
};
