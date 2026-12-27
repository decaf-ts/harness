import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { AtFileDockComponent } from './at-file-dock.component';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate, enterDarkMode } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/files/at-file-dock
 * @description Storybook stories for `AtFileDockComponent` (`ngx-decaf-harness-at-file-dock`).
 * @summary Covers the reference dock with indexed `@path` draft tokens, the `removeEvent` and `openEvent`
 * outputs wired with `fn()` and driven by `play`, the disabled state (`enabled: false`), the
 * no-mention state that hides the dock, and the closing `Dark mode` story — it enters in dark and
 * carries the in-canvas theme toggle.
 */
const removeEvent = fn();
const openEvent = fn();

const DRAFT = 'Review @src/index.ts and @src/files/utils.ts before updating @missing.txt.';
const INDEXED = ['src/index.ts', 'src/files/utils.ts'];

const meta: Meta<AtFileDockComponent> = {
  title: 'Libraries/Files/At File Dock',
  component: AtFileDockComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      draft: { control: 'text' },
      indexed: { control: false },
      enabled: { control: 'boolean' },
    },
    args: {
      draft: DRAFT,
      indexed: INDEXED,
      enabled: true,
      removeEvent,
      openEvent,
    },
  }),
};
export default meta;
type Story = StoryObj<AtFileDockComponent>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const path = canvasElement.querySelector('.at-file-dock__path') as HTMLButtonElement | null;
    const trigger = canvasElement.querySelector('.at-file-dock__remove') as HTMLButtonElement | null;
    expect(path).not.toBeNull();
    expect(trigger).not.toBeNull();
    await userEvent.click(path as HTMLButtonElement);
    await userEvent.click(trigger as HTMLButtonElement);
    await waitFor(() => expect(openEvent).toHaveBeenCalledWith('src/index.ts'));
    await waitFor(() => expect(removeEvent).toHaveBeenCalled());
  },
};

export const Disabled: Story = {
  name: 'Disabled',
  args: { enabled: false },
};

export const NoMentions: Story = {
  name: 'No mentions',
  args: { draft: 'No workspace references in this draft.', indexed: INDEXED },
};

export const DarkMode: Story = {
  name: 'Dark mode',
  decorators: [enterDarkMode()],
  render: (args) => ({
    ...darkModeTemplate(
      '<ngx-decaf-harness-at-file-dock [draft]="draft" [indexed]="indexed" [enabled]="enabled"></ngx-decaf-harness-at-file-dock>',
      'At File Dock Theme Colors'
    ),
    props: { ...args },
  }),
};
