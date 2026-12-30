import type { Meta, StoryObj } from '@storybook/angular-vite';
import { applicationConfig } from '@storybook/angular-vite';
import { NEVER, of, throwError } from 'rxjs';
import { RunGraphMini } from './run-graph-mini.component';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { createHarnessStoryApi, harnessStoryProviders, harnessStoryValue } from '@harness/stories/harness-story-data';

/**
 * @module stories/harness-run-graph-mini
 * @description Storybook stories for `RunGraphMini` (`ngx-decaf-harness-run-graph-mini`).
 * @summary Covers the API-loaded compact summary, the supplied `graph` input, `projectId` scoping,
 * the `rootTaskId` subtree, the `label` input, loading/error/empty states and the closing
 * `Dark mode` story. The mini graph exposes no outputs.
 */

const storyGraph = harnessStoryValue(createHarnessStoryApi().graph());

const meta: Meta<RunGraphMini> = {
  title: 'Libraries/Harness/Run Graph Mini',
  component: RunGraphMini,
  ...getStoryMeta([DcfThemeToggleButtonComponent], harnessStoryProviders(createHarnessStoryApi()), {
    argTypes: {
      graph: { control: false, description: 'Pre-supplied task graph' },
      projectId: { control: 'text', description: 'Project whose graph loads when no graph is supplied' },
      rootTaskId: { control: 'text', description: 'Optional subtree root task id' },
      label: { control: 'text', description: 'Visible title override' },
    },
    args: {
      graph: null,
      projectId: 'project-ops',
      rootTaskId: null,
      label: '',
    },
  }),
};

export default meta;
type Story = StoryObj<RunGraphMini>;

export const Default: Story = {};

export const SuppliedGraph: Story = {
  name: 'Supplied graph',
  args: { projectId: null, graph: storyGraph },
};

export const RootSubtree: Story = {
  name: 'Root subtree',
  args: { rootTaskId: 'task-ops-1' },
};

export const CustomLabel: Story = {
  name: 'Custom label',
  args: { label: 'Digest run graph' },
};

export const Loading: Story = {
  name: 'Loading',
  decorators: [
    applicationConfig({
      providers: harnessStoryProviders(createHarnessStoryApi({ graph: () => NEVER })),
    }),
  ],
};

export const Error: Story = {
  name: 'Error',
  decorators: [
    applicationConfig({
      providers: harnessStoryProviders(
        createHarnessStoryApi({ graph: () => throwError(() => new globalThis.Error('Graph unavailable.')) })
      ),
    }),
  ],
};

export const Empty: Story = {
  name: 'Empty',
  decorators: [
    applicationConfig({
      providers: harnessStoryProviders(
        createHarnessStoryApi({ graph: () => of({ nodes: [], edges: [], order: [] }) })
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
  render: (args) => ({
    props: args,
    template: darkModeTemplate(
      `<ngx-decaf-harness-run-graph-mini
        [graph]="graph"
        [projectId]="projectId"
        [rootTaskId]="rootTaskId"
        [label]="label"
      ></ngx-decaf-harness-run-graph-mini>`,
      'Run Graph Mini Theme Colors'
    ).template,
  }),
};
