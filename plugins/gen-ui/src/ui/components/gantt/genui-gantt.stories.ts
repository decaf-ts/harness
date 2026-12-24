import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { GenuiBlockState, DcfHarnessGenUiGanttComponent, type GenuiGantt, type GenuiNode } from '@decaf-ts/harness-genui/ui';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/gen-ui/genui-gantt
 * @description Storybook stories for `DcfHarnessGenUiGanttComponent` (`ngx-decaf-harness-gen-ui-gantt`).
 * @summary Covers the date roadmap drawn by the Gantt of the library, with a task group, a milestone, the
 * now line written under the chart and an action task wired to `fn()`, a group on a clock scale with its
 * own now line, the empty state, and the closing `Dark mode` story — it enters in dark and carries the
 * in-canvas theme toggle.
 */
const action = fn();

const ROADMAP: GenuiGantt = {
  type: 'gantt',
  title: 'Release roadmap',
  axis: { start: '2026-11-01', end: '2026-11-08' },
  now: '2026-11-03',
  nowLabel: 'Today',
  rows: [
    {
      group: 'Core',
      items: [
        { label: 'QA pass', start: '2026-11-03', end: '2026-11-04', progress: 55, tone: 'accent', hint: 'regression' },
      ],
    },
    { label: 'GA launch', start: '2026-11-06', end: '2026-11-06', milestone: true, tone: 'warning' },
    { label: 'Publish notes', start: '2026-11-05', end: '2026-11-06', progress: 40, action: 'publish-notes' },
  ],
};

const NIGHTLY: GenuiGantt = {
  type: 'gantt',
  title: 'Nightly windows',
  rows: [
    {
      group: 'Nightly',
      axis: { start: '22:00', end: '24:00' },
      now: '23:00',
      nowLabel: 'Current run',
      items: [
        { label: 'Nightly run', start: '22:30', end: '24:00', progress: 30, hint: 'full suite' },
        { label: 'Report', start: '23:00', end: '23:30' },
      ],
    },
  ],
};

function state(): GenuiBlockState {
  const value = new GenuiBlockState();
  value.configure({ items: [] }, { sessionId: 'story', blockId: 'gantt', specId: 'genui-gantt' }, new Set());
  value.onAction = action;
  return value;
}

const meta: Meta<DcfHarnessGenUiGanttComponent> = {
  title: 'Libraries/Gen UI/Gantt',
  component: DcfHarnessGenUiGanttComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      node: { control: false },
      state: { control: false },
    },
    args: {
      node: ROADMAP as GenuiNode,
      state: state(),
    },
  }),
};
export default meta;
type Story = StoryObj<DcfHarnessGenUiGanttComponent>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[role="region"][aria-label="Release roadmap"]')).not.toBeNull());
    expect(canvasElement.querySelector('[data-slot="now"]')?.textContent?.trim()).toBe('Today: 2026-11-03');
    // The library draws a bar only when the timeline has a width.
    const publish = await waitFor(() => {
      const bar = canvasElement.querySelector<HTMLElement>('[data-gantt-task-id][aria-label^="Publish notes"]');
      expect(bar).not.toBeNull();
      return bar as HTMLElement;
    });
    await userEvent.click(publish);
    await waitFor(() =>
      expect(action).toHaveBeenCalledWith('publish-notes', {
        type: 'gantt',
        label: 'Publish notes',
        start: '2026-11-05',
        end: '2026-11-06',
      })
    );
  },
};

export const GroupedAxis: Story = {
  name: 'Grouped axis',
  args: {
    node: NIGHTLY as GenuiNode,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('ngx-decaf-gantt [role="region"]')).not.toBeNull());
    expect(canvasElement.querySelector('[data-slot="now"]')?.textContent?.trim()).toBe('Nightly · Current run: 23:00');
    expect(canvasElement.querySelector('[data-slot="misread"], [data-slot="too-wide"]')).toBeNull();
  },
};

export const Empty: Story = {
  args: {
    node: { type: 'gantt', axis: { start: '08:00', end: '12:00' }, rows: [] } as GenuiNode,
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
    ...darkModeTemplate(
      '<ngx-decaf-harness-gen-ui-gantt [node]="node" [state]="state"></ngx-decaf-harness-gen-ui-gantt>',
      'Gen UI Gantt Theme Colors'
    ),
    props: { ...args },
  }),
};
