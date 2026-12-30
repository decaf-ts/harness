import type { Meta, StoryObj } from '@storybook/angular-vite';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { NEVER, of, throwError } from 'rxjs';
import { HARNESS_PAGE_UPDATES } from '@decaf-ts/harness-core/ui/common';
import { HarnessWorkflowCanvas } from './harness-workflow-canvas.component';
import type { HarnessPageUpdates } from '@decaf-ts/harness-core/ui/common';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { createHarnessStoryApi, harnessStoryProviders } from '@harness/stories/harness-story-data';

/**
 * @module stories/harness-workflow-canvas
 * @description Storybook stories for `HarnessWorkflowCanvas` (`ngx-decaf-harness-workflow-canvas`).
 * @summary Covers the API auto-loaded workflow with its palette, stage canvas and block inspector,
 * the last-used workflow remembered in localStorage, adding and selecting blocks, the scrollable
 * stage region, saving, publishing, recorded and started runs with their event log, valid and
 * invalid document validation, the loading, error and empty states, and the closing `Dark mode`
 * story. The component exposes no inputs or outputs.
 */

const LAST_WORKFLOW_KEY = 'decaf.harness.workflow.last';

/** The updates entry of the story: it says the watched item started, as the real entry does. */
const storyUpdates: HarnessPageUpdates = {
  observe: (_name, _id, changed) => {
    queueMicrotask(() => changed());
    return () => undefined;
  },
};

function storyProviders(overrides: Record<string, unknown> = {}) {
  return [
    ...harnessStoryProviders(createHarnessStoryApi(overrides as never)),
    { provide: HARNESS_PAGE_UPDATES, useValue: storyUpdates },
  ];
}

const meta: Meta<HarnessWorkflowCanvas> = {
  title: 'Libraries/Harness/Workflow Canvas',
  component: HarnessWorkflowCanvas,
  ...getStoryMeta(
    [DcfThemeToggleButtonComponent],
    storyProviders(),
    {
      args: {},
    },
    'page'
  ),
};

export default meta;
type Story = StoryObj<HarnessWorkflowCanvas>;

export const Default: Story = {};

export const SelectNode: Story = {
  name: 'Select node',
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll('li[data-testid^="workflow-node-"]').length).toBeGreaterThan(0)
    );
    const node = canvasElement.querySelector(
      'li[data-testid^="workflow-node-"][data-block-kind="llm"]'
    ) as HTMLElement | null;
    expect(node).not.toBeNull();
    await userEvent.click(node as HTMLElement);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="inspector-kind"]')?.textContent?.trim()).toBe('llm')
    );
  },
};

export const AddBlock: Story = {
  name: 'Add block',
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll('li[data-testid^="workflow-node-"]')).toHaveLength(5));
    const trigger = canvasElement.querySelector('[data-testid="workflow-add-block"] button') as HTMLButtonElement | null;
    expect(trigger).not.toBeNull();
    await userEvent.click(trigger as HTMLButtonElement);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="workflow-add-block-menu-llm"]')).not.toBeNull()
    );
    await userEvent.click(
      canvasElement.querySelector('[data-testid="workflow-add-block-menu-llm"]') as HTMLButtonElement
    );
    await waitFor(() => expect(canvasElement.querySelectorAll('li[data-testid^="workflow-node-"]')).toHaveLength(6));
    expect(canvasElement.querySelector('[data-testid="inspector-kind"]')?.textContent?.trim()).toBe('llm');
  },
};

export const CanvasScroll: Story = {
  name: 'Canvas scroll',
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-testid="workflow-stage-scroll"]')).not.toBeNull());
    const region = canvasElement.querySelector('[data-testid="workflow-stage-scroll"]') as HTMLElement;
    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(canvasElement.querySelector('[data-testid="workflow-stage-scroll-hint"]')).not.toBeNull();
  },
};

export const LastUsed: Story = {
  name: 'Last used workflow',
  decorators: [
    (Story) => {
      window.localStorage.setItem(LAST_WORKFLOW_KEY, 'wf-hr-onboarding');
      return Story();
    },
  ],
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const input = canvasElement.querySelector('[data-testid="workflow-name-input"] input') as HTMLInputElement | null;
      expect(input?.value).toBe('HR Onboarding Flow');
    });
    window.localStorage.removeItem(LAST_WORKFLOW_KEY);
  },
};

export const Save: Story = {
  name: 'Save',
  play: async ({ canvasElement }) => {
    const save = canvasElement.querySelector('[data-testid="workflow-save"] button') as HTMLButtonElement | null;
    expect(save).not.toBeNull();
    await userEvent.click(save as HTMLButtonElement);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="workflow-status"]')?.textContent).toContain('Saved')
    );
  },
};

export const Publish: Story = {
  name: 'Publish',
  play: async ({ canvasElement }) => {
    const publish = canvasElement.querySelector('[data-testid="workflow-publish"] button') as HTMLButtonElement | null;
    expect(publish).not.toBeNull();
    await userEvent.click(publish as HTMLButtonElement);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="workflow-status"]')?.textContent).toContain('Published')
    );
  },
};

export const RecordedRun: Story = {
  name: 'Recorded run',
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-testid="workflow-run-run-wf-1"]')).not.toBeNull());
    await userEvent.click(canvasElement.querySelector('[data-testid="workflow-run-run-wf-1"] button') as HTMLButtonElement);
    await waitFor(() => {
      expect(canvasElement.querySelector('[data-testid="workflow-run-detail"]')).not.toBeNull();
      expect(canvasElement.querySelector('[data-testid="workflow-run-status"]')?.getAttribute('data-status')).toBe(
        'succeeded'
      );
      expect(canvasElement.querySelector('[data-testid="workflow-log-entry-1"]')).not.toBeNull();
    });
  },
};

export const Run: Story = {
  name: 'Run',
  play: async ({ canvasElement }) => {
    const start = canvasElement.querySelector('[data-testid="workflow-run-start"] button') as HTMLButtonElement | null;
    expect(start).not.toBeNull();
    await userEvent.click(start as HTMLButtonElement);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="workflow-run-status"]')?.getAttribute('data-status')).toBe(
        'succeeded'
      )
    );
  },
};

export const ValidValidation: Story = {
  name: 'Validation valid',
  play: async ({ canvasElement }) => {
    const validate = canvasElement.querySelector('[data-testid="workflow-validate"] button') as HTMLButtonElement | null;
    expect(validate).not.toBeNull();
    await userEvent.click(validate as HTMLButtonElement);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="workflow-validation"]')?.getAttribute('data-valid')).toBe(
        'true'
      )
    );
  },
};

export const InvalidValidation: Story = {
  name: 'Validation invalid',
  decorators: [
    applicationConfig({
      providers: storyProviders({
        validateWorkflowDocument: () =>
          of({
            valid: false,
            issues: [{ code: 'EMPTY_WORKFLOW', message: 'Workflow has no blocks.' }],
            order: [],
            badge: 'deterministic' as const,
          }),
      }),
    }),
  ],
  play: async ({ canvasElement }) => {
    const validate = canvasElement.querySelector('[data-testid="workflow-validate"] button') as HTMLButtonElement | null;
    expect(validate).not.toBeNull();
    await userEvent.click(validate as HTMLButtonElement);
    await waitFor(() => {
      const validation = canvasElement.querySelector('[data-testid="workflow-validation"]');
      expect(validation?.getAttribute('data-valid')).toBe('false');
      expect(validation?.textContent).toContain('Workflow has no blocks.');
    });
  },
};

export const Loading: Story = {
  name: 'Loading',
  decorators: [
    applicationConfig({
      providers: storyProviders({ workflows: () => NEVER }),
    }),
  ],
};

export const Error: Story = {
  name: 'Error',
  decorators: [
    applicationConfig({
      providers: storyProviders({
        workflows: () => throwError(() => new globalThis.Error('Workflow list unavailable.')),
      }),
    }),
  ],
};

export const Empty: Story = {
  name: 'Empty',
  decorators: [
    applicationConfig({
      providers: storyProviders({ workflows: () => of([]) }),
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
      '<ngx-decaf-harness-workflow-canvas></ngx-decaf-harness-workflow-canvas>',
      'Workflow Canvas Theme Colors'
    ).template,
  }),
};
