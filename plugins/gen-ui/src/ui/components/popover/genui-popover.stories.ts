import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { DcfHarnessGenUiPopoverComponent } from '@decaf-ts/harness-genui/ui';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { POPOVER_PLACEMENTS } from '../../../shared/genui/runtime/schema';

const panel = (root: HTMLElement): Element | null => root.querySelector('[data-slot="panel"]');

/**
 * @module stories/gen-ui/genui-popover
 * @description Storybook stories for `DcfHarnessGenUiPopoverComponent` (`ngx-decaf-harness-gen-ui-popover`).
 * @summary Covers the popover by click and by hover, the twelve placements, a long text that scrolls, and the closing
 * `Dark mode` story.
 */
const meta: Meta<DcfHarnessGenUiPopoverComponent> = {
  title: 'Libraries/Gen UI/Popover',
  component: DcfHarnessGenUiPopoverComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      label: { control: 'text' },
      content: { control: 'text' },
      trigger: { control: 'select', options: ['click', 'hover'] },
      placement: { control: 'select', options: [...POPOVER_PLACEMENTS] },
    },
    args: { label: 'What is SLA?', content: 'The response time we promise.', trigger: 'click', placement: 'bottom' },
  }),
};
export default meta;
type Story = StoryObj<DcfHarnessGenUiPopoverComponent>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('button')).not.toBeNull());
    await userEvent.click(canvasElement.querySelector('button')!);
    await waitFor(() => expect(panel(canvasElement)).not.toBeNull());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(panel(canvasElement)).toBeNull());
  },
};

export const Hover: Story = { args: { label: 'What is SLO?', content: 'The target we measure.', trigger: 'hover' } };

export const Placements: Story = {
  render: () => ({
    template: `<div class="grid grid-cols-3 justify-items-center gap-16 p-24">
      @for (placement of placements; track placement) {
        <ngx-decaf-harness-gen-ui-popover
          [label]="placement"
          content="The response time we promise."
          [placement]="placement"
          trigger="hover"
        />
      }
    </div>`,
    props: { placements: POPOVER_PLACEMENTS },
  }),
};

export const LongText: Story = {
  name: 'Long text',
  args: { content: 'The response time we promise to every customer of the plan. '.repeat(40) },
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
      '<ngx-decaf-harness-gen-ui-popover [label]="label" [content]="content" [trigger]="trigger" [placement]="placement" />',
      'Gen UI Popover Theme Colors'
    ),
    props: { ...args },
  }),
};
