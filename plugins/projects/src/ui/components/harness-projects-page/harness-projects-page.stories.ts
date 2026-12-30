import type { Meta, StoryObj } from '@storybook/angular-vite';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { NEVER, of, throwError } from 'rxjs';
import { HarnessProjectsPage } from './harness-projects-page.component';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import type { ProjectsOverview } from '@decaf-ts/harness/shared';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { createHarnessStoryApi, harnessStoryProviders } from '@harness/stories/harness-story-data';
import { projectLine, workspaceView } from '@harness/testing/harness-fixtures';

/**
 * @module stories/harness-projects-page
 * @description Storybook stories for `HarnessProjectsPage` (`ngx-decaf-harness-projects-page`).
 * @summary Covers the server numbers, the selection, the create window, the loading, error and
 * empty states and the closing `Dark mode` story.
 */

const OVERVIEW: ProjectsOverview = {
  totals: {
    active: 1,
    paused: 1,
    archived: 0,
    openTasks: 4,
    running: 1,
    blocked: 1,
    attention: 1,
    spend: [{ amount: 42.8, currency: 'USD' }],
    priceUnknown: false,
    budgetLeft: [{ amount: 207.2, currency: 'USD' }],
    budgeted: 2,
  },
  projects: [
    projectLine({
      id: 'project-ops',
      name: 'Operations Hub',
      key: 'OPS',
      pinned: true,
      folder: 'harness',
      folders: 3,
      openTasks: 2,
      running: 1,
      blocked: 1,
      agents: [{ id: 'agent-1', name: 'Reviewer', open: 2, running: 1 }],
      spend: [{ amount: 28.1, currency: 'USD' }],
      budget: { limit: 150, spent: 28.1, left: 121.9, currency: 'USD', state: 'ok', alertAt: 80 },
      health: 'attention',
      reasons: ['blocked'],
    }),
    projectLine({
      id: 'project-hr',
      name: 'People Ops',
      key: 'HR',
      folder: 'careers',
      folders: 1,
      openTasks: 2,
      pausedAt: 1_700_000_000_000,
      spend: [{ amount: 14.7, currency: 'USD' }],
      budget: { limit: 50, spent: 14.7, left: 35.3, currency: 'USD', state: 'ok', alertAt: 80 },
      health: 'paused',
    }),
  ],
};

const WORKSPACES = [
  workspaceView({ workspaceId: 'ws-1', title: 'Harness', path: '/work/harness' }),
  workspaceView({ workspaceId: 'ws-2', title: 'Careers', path: '/work/careers' }),
];

function storyApi(overrides: Partial<Parameters<typeof createHarnessStoryApi>[0]> = {}) {
  return createHarnessStoryApi({
    projectsOverview: () => of(OVERVIEW),
    workspaces: () => of(WORKSPACES),
    ...overrides,
  });
}

const meta: Meta<HarnessProjectsPage> = {
  title: 'Libraries/Harness/Projects',
  component: HarnessProjectsPage,
  ...getStoryMeta(
    [DcfThemeToggleButtonComponent],
    harnessStoryProviders(storyApi()),
    {
      args: {},
    },
    'page'
  ),
};

export default meta;
type Story = StoryObj<HarnessProjectsPage>;

export const Default: Story = {};

export const Selection: Story = {
  name: 'Selection',
  play: async ({ canvasElement }) => {
    const nav = canvasElement.querySelector('[data-testid="project-nav-project-hr"] button') as HTMLButtonElement | null;
    expect(nav).not.toBeNull();
    await userEvent.click(nav as HTMLButtonElement);
    await waitFor(() => expect(nav?.getAttribute('aria-current')).toBe('true'));
  },
};

export const CreateDialog: Story = {
  name: 'Create dialog',
  play: async ({ canvasElement }) => {
    const trigger = canvasElement.querySelector('[data-testid="projects-new"] button') as HTMLButtonElement | null;
    expect(trigger).not.toBeNull();
    await userEvent.click(trigger as HTMLButtonElement);
    await waitFor(() => expect(canvasElement.querySelector('[data-testid="projects-create-form"]')).not.toBeNull());
  },
};

export const Loading: Story = {
  name: 'Loading',
  decorators: [
    applicationConfig({
      providers: harnessStoryProviders(storyApi({ projectsOverview: () => NEVER })),
    }),
  ],
};

export const Error: Story = {
  name: 'Error',
  decorators: [
    applicationConfig({
      providers: harnessStoryProviders(
        storyApi({ projectsOverview: () => throwError(() => new globalThis.Error('Projects unavailable.')) })
      ),
    }),
  ],
};

export const Empty: Story = {
  name: 'Empty',
  decorators: [
    applicationConfig({
      providers: harnessStoryProviders(
        storyApi({
          projectsOverview: () =>
            of({
              totals: {
                active: 0,
                paused: 0,
                archived: 0,
                openTasks: 0,
                running: 0,
                blocked: 0,
                attention: 0,
                spend: [],
                priceUnknown: false,
                budgetLeft: [],
                budgeted: 0,
              },
              projects: [],
            } satisfies ProjectsOverview),
        })
      ),
    }),
  ],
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
  render: () => ({
    template: darkModeTemplate(
      '<ngx-decaf-harness-projects-page></ngx-decaf-harness-projects-page>',
      'Projects Theme Colors'
    ).template,
  }),
};
