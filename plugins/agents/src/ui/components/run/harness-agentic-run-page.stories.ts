import type { Meta, StoryObj } from '@storybook/angular-vite';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { NEVER, of, throwError } from 'rxjs';
import { HARNESS_PAGE_UPDATES } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessAgentsRunComponent } from './run.component';
import { AGENTS_TRANSPORT } from '../../transport/agents.transport';
import { storyTransport } from '../../testing/story-transport';
import type { AgenticRunEventFrame, HarnessPageUpdates } from '@decaf-ts/harness-core/ui/common';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { createHarnessStoryApi, harnessStoryProviders } from '@harness/stories/harness-story-data';

/**
 * @module stories/harness-agentic-run-page
 * @description Storybook stories for `DcfHarnessAgentsRunComponent` (`ngx-decaf-harness-agents-run`).
 * @summary Covers the `runId`, `session` and `hierarchy` inputs, the idle team-run surface, the
 * streamed frames with the delegation tree, warning, usage and budget exceeded states, the
 * transcript from durable session events, starting and stopping a run, the no-agents, loading and
 * error states, and the closing `Dark mode` story.
 */

function frame(type: string, overrides: Partial<AgenticRunEventFrame> = {}): AgenticRunEventFrame {
  return {
    runId: 'run-agentic-1',
    sessionId: 'session-ops-1',
    parentSessionId: null,
    agentId: 'ops-orchestrator',
    label: 'Operations triage',
    depth: 0,
    type,
    payload: {},
    ts: Date.now(),
    ...overrides,
  };
}

const STREAM_FRAMES: AgenticRunEventFrame[] = [
  frame('agentic/run-start'),
  frame('agentic/delegate', {
    payload: {
      childSessionId: 'session-ops-1-child-1',
      parentSessionId: 'session-ops-1',
      agentId: 'ops-triage',
      label: 'Triage specialist',
      depth: 1,
    },
  }),
  frame('agentic/warning', { payload: { message: 'Budget guardrail at 80%.' } }),
  frame('agentic/run-end', {
    payload: {
      status: 'done',
      usage: { inputTokens: 1240, outputTokens: 480, totalTokens: 1720 },
      budgetExceeded: true,
    },
  }),
];

const OPEN_FRAMES: AgenticRunEventFrame[] = [frame('agentic/run-start')];

function storyUpdates(frames: AgenticRunEventFrame[]): HarnessPageUpdates {
  return {
    observe: (_name, _id, changed) => {
      queueMicrotask(() => {
        changed();
        for (const piece of frames) changed(piece);
      });
      return () => undefined;
    },
  };
}

function streamProviders(frames: AgenticRunEventFrame[], overrides: Record<string, unknown> = {}) {
  const api = createHarnessStoryApi(overrides as never);
  return [
    ...harnessStoryProviders(api),
    { provide: AGENTS_TRANSPORT, useValue: storyTransport(api) },
    { provide: HARNESS_PAGE_UPDATES, useValue: storyUpdates(frames) },
  ];
}

// `valueOf` is a method of the component and would clash with `Object.valueOf` in the typed args.
type Args = Omit<DcfHarnessAgentsRunComponent, 'valueOf'>;

const meta: Meta<Args> = {
  title: 'Libraries/Harness/Agentic Run',
  component: DcfHarnessAgentsRunComponent,
  ...getStoryMeta(
    [DcfThemeToggleButtonComponent],
    streamProviders(OPEN_FRAMES),
    {
      argTypes: {
        runId: { control: 'text', description: 'Run id to open from a deep link' },
        session: { control: 'text', description: 'Session id to preselect inside the run' },
        team: { control: 'text', description: 'Team id of the address (?team=)' },
        hierarchy: { control: 'text', description: 'Team id input (older name)' },
      },
      args: {},
    },
    'page'
  ),
};

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const Streamed: Story = {
  name: 'Streamed run',
  args: {
    runId: 'run-agentic-1',
    session: 'session-ops-1',
  },
  decorators: [
    applicationConfig({
      providers: streamProviders(STREAM_FRAMES),
    }),
  ],
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      expect(canvasElement.querySelector('[data-testid="agentic-status"]')?.getAttribute('data-status')).toBe('done');
      expect(canvasElement.querySelectorAll('[data-testid="agentic-delegation"]')).toHaveLength(2);
      expect(canvasElement.querySelector('[data-testid="agentic-usage"]')?.textContent).toContain('1,240');
      expect(canvasElement.querySelector('[data-testid="agentic-budget-exceeded"]')).not.toBeNull();
      expect(canvasElement.querySelector('[data-testid="agentic-warning"]')?.textContent).toContain(
        'Budget guardrail at 80%.'
      );
      expect(canvasElement.querySelector('[data-testid="agentic-transcript"]')?.textContent).toContain(
        'Classify the open tickets'
      );
    });
  },
};

export const StartRun: Story = {
  name: 'Start run',
  decorators: [
    applicationConfig({
      providers: streamProviders(STREAM_FRAMES),
    }),
  ],
  play: async ({ canvasElement }) => {
    const request = await waitFor(() => {
      const textarea = canvasElement.querySelector('[data-testid="agentic-request"] textarea') as HTMLTextAreaElement | null;
      expect(textarea).not.toBeNull();
      return textarea as HTMLTextAreaElement;
    });
    await userEvent.type(request, 'Summarise the open tickets.');
    const run = canvasElement.querySelector('[data-testid="agentic-run"] button') as HTMLButtonElement;
    await waitFor(() => expect(run.disabled).toBe(false));
    await userEvent.click(run);
    await waitFor(() => {
      expect(canvasElement.querySelector('[data-testid="agentic-status"]')?.getAttribute('data-status')).toBe('done');
      expect(canvasElement.querySelector('[data-testid="agentic-delegation-tree"]')).not.toBeNull();
    });
  },
};

export const StopRun: Story = {
  name: 'Stop run',
  args: {
    runId: 'run-agentic-1',
  },
  decorators: [
    applicationConfig({
      providers: streamProviders(OPEN_FRAMES),
    }),
  ],
  play: async ({ canvasElement }) => {
    const stop = await waitFor(() => {
      const button = canvasElement.querySelector('[data-testid="agentic-stop"] button') as HTMLButtonElement | null;
      expect(button?.disabled).toBe(false);
      return button as HTMLButtonElement;
    });
    await userEvent.click(stop);
    await waitFor(() => {
      const status = canvasElement.querySelector('[data-testid="agentic-status"]');
      expect(status?.getAttribute('data-status')).toBe('cancelled');
      expect(status?.textContent).toContain('Stopped');
    });
  },
};

export const HierarchyRun: Story = {
  name: 'Hierarchy run',
  args: {
    hierarchy: 'hierarchy-ops',
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      expect(canvasElement.querySelector('[data-testid="agentic-hierarchy"]')?.textContent).toContain('Operations Pod');
      const orchestrator = canvasElement.querySelector('[data-testid="agentic-orchestrator"] [role="combobox"]');
      expect(orchestrator?.textContent).toContain('Ops Orchestrator');
    });
  },
};

export const NoAgents: Story = {
  name: 'No agents',
  decorators: [
    applicationConfig({
      providers: streamProviders(OPEN_FRAMES, { agents: () => of([]) }),
    }),
  ],
};

export const Loading: Story = {
  name: 'Loading',
  decorators: [
    applicationConfig({
      providers: streamProviders(OPEN_FRAMES, { agents: () => NEVER }),
    }),
  ],
};

export const RunError: Story = {
  name: 'Run error',
  args: {
    runId: 'run-agentic-error',
  },
  decorators: [
    applicationConfig({
      providers: streamProviders(OPEN_FRAMES, {
        agenticRun: () => throwError(() => new globalThis.Error('Agentic run unavailable.')),
      }),
    }),
  ],
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const alert = canvasElement.querySelector('[data-testid="agentic-error"]');
      expect(alert).not.toBeNull();
      expect(alert?.textContent).toContain('Agentic run unavailable.');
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
      `<ngx-decaf-harness-agents-run
        [runId]="runId"
        [session]="session"
        [hierarchy]="hierarchy"
      ></ngx-decaf-harness-agents-run>`,
      'Agentic Run Theme Colors'
    ).template,
  }),
};
