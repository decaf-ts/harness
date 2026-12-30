import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { DcfHarnessGenUiFileTreeComponent } from '@decaf-ts/harness-genui/ui';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/gen-ui/genui-file-tree
 * @description Storybook stories for `DcfHarnessGenUiFileTreeComponent` (`ngx-decaf-harness-gen-ui-file-tree`).
 * @summary Covers a tree of several levels that closes and opens, an empty folder, names longer than the space
 * they have, and the closing `Dark mode` story.
 */
const meta: Meta<DcfHarnessGenUiFileTreeComponent> = {
  title: 'Libraries/Gen UI/File tree',
  component: DcfHarnessGenUiFileTreeComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: { items: { control: 'object' } },
    args: {
      items: [
        {
          name: 'src',
          type: 'dir',
          children: [
            { name: 'components', children: [{ name: 'button.ts', type: 'file' }, { name: 'card.ts', type: 'file' }] },
            { name: 'main.ts', type: 'file' },
          ],
        },
        { name: 'package.json', type: 'file' },
        { name: 'README.md', type: 'file' },
      ],
    },
  }),
};
export default meta;
type Story = StoryObj<DcfHarnessGenUiFileTreeComponent>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.textContent).toContain('button.ts'));
    const folder = canvasElement.querySelector('button') as HTMLButtonElement;
    await userEvent.click(folder);
    await waitFor(() => expect(folder.getAttribute('aria-expanded')).toBe('false'));
    expect(canvasElement.textContent).not.toContain('button.ts');
    await userEvent.click(folder);
    await waitFor(() => expect(canvasElement.textContent).toContain('button.ts'));
  },
};

export const EmptyFolder: Story = {
  name: 'Empty folder',
  args: { items: [{ name: 'dist', type: 'dir' }, { name: 'index.ts', type: 'file' }] },
};

export const LongNames: Story = {
  name: 'Long names',
  args: {
    items: [
      {
        name: 'a-folder-with-a-name-that-does-not-fit-in-the-width-of-a-narrow-answer',
        type: 'dir',
        children: [{ name: 'a-file-with-a-name-that-does-not-fit-in-the-width-of-a-narrow-answer.component.ts', type: 'file' }],
      },
    ],
  },
  render: (args) => ({
    template: '<div class="w-64"><ngx-decaf-harness-gen-ui-file-tree [items]="items" /></div>',
    props: { ...args },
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
    ...darkModeTemplate(
      '<ngx-decaf-harness-gen-ui-file-tree [items]="items"></ngx-decaf-harness-gen-ui-file-tree>',
      'Gen UI File Tree Theme Colors'
    ),
    props: { ...args },
  }),
};
