import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { AtFilePickerComponent } from './at-file-picker.component';
import { type AtFileEntry } from '@decaf-ts/harness-core/ui/common';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate, enterDarkMode } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/files/at-file-picker
 * @description Storybook stories for `AtFilePickerComponent` (`ngx-decaf-harness-at-file-picker`).
 * @summary Covers the ranked workspace entry list (`files`), the active `query` filter, the
 * `loading` status, the `truncated` index note, the `disabled` selection guard, the empty state,
 * the `pickEvent` output wired with `fn()` and driven by `play`, and the closing `Dark mode` story — it
 * enters in dark and carries the in-canvas theme toggle.
 */
const pickEvent = fn();

const FILES: AtFileEntry[] = [
  { path: '/workspace/zeta.txt', relative: 'zeta.txt', kind: 'file' },
  { path: '/workspace/src', relative: 'src', kind: 'dir' },
  { path: '/workspace/src/index.ts', relative: 'src/index.ts', kind: 'file' },
  { path: '/workspace/src/indigo.ts', relative: 'src/indigo.ts', kind: 'file' },
  { path: '/workspace/alpha.txt', relative: 'alpha.txt', kind: 'file' },
];

const meta: Meta<AtFilePickerComponent> = {
  title: 'Libraries/Files/At File Picker',
  component: AtFilePickerComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      files: { control: false },
      query: { control: 'text' },
      loading: { control: 'boolean' },
      truncated: { control: 'boolean' },
      disabled: { control: 'boolean' },
    },
    args: {
      files: FILES,
      query: '',
      loading: false,
      truncated: false,
      disabled: false,
      pickEvent,
    },
  }),
};
export default meta;
type Story = StoryObj<AtFilePickerComponent>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const row = canvasElement.querySelector('.at-file-picker__row') as HTMLElement | null;
    expect(row).not.toBeNull();
    await userEvent.click(row as HTMLElement);
    await waitFor(() => expect(pickEvent).toHaveBeenCalledWith(FILES[1]));
  },
};

export const Query: Story = {
  name: 'Query',
  args: { query: 'ind' },
};

export const Loading: Story = {
  name: 'Loading',
  args: { loading: true },
};

export const Truncated: Story = {
  name: 'Truncated',
  args: { truncated: true },
};

export const Disabled: Story = {
  name: 'Disabled',
  args: { disabled: true },
};

export const Empty: Story = {
  name: 'Empty',
  args: { files: [], query: 'no-match' },
};

export const DarkMode: Story = {
  name: 'Dark mode',
  decorators: [enterDarkMode()],
  render: (args) => ({
    ...darkModeTemplate(
      '<ngx-decaf-harness-at-file-picker [files]="files" [query]="query" [loading]="loading" [truncated]="truncated" [disabled]="disabled"></ngx-decaf-harness-at-file-picker>',
      'At File Picker Theme Colors'
    ),
    props: { ...args },
  }),
};
