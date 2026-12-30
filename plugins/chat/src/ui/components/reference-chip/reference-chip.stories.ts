import type { Meta, StoryObj } from '@storybook/angular-vite';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { DcfHarnessChatReferenceChipComponent } from './reference-chip.component';

/**
 * @module stories/reference-chip
 * @description Storybook stories for `DcfHarnessChatReferenceChipComponent`.
 * @summary Covers one browser pick chip with its rows, the file, folder, quote and browser
 * pick chips side by side (the kinds that reach the composer through the reference chip),
 * and the closing `Dark mode` story.
 */
const ROWS = [
  { name: 'Save', code: 'button · #save', page: 'https://a.test/' },
  { name: 'div · .box', code: 'div · .box', page: 'https://a.test/' },
];

const meta: Meta<DcfHarnessChatReferenceChipComponent> = {
  title: 'Libraries/Harness/Reference Chip',
  component: DcfHarnessChatReferenceChipComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      rows: { control: false },
    },
    args: {
      label: '2 elements',
      icon: 'pointer',
      rows: ROWS,
    },
  }),
};

export default meta;
type Story = StoryObj<DcfHarnessChatReferenceChipComponent>;

export const Default: Story = {};

export const Kinds: Story = {
  name: 'File, folder, quote and pick chips',
  render: () => ({
    template: `<div class="flex flex-wrap items-center gap-2 p-4">
      <ngx-decaf-harness-chat-reference-chip label="src/app.ts" icon="file" [rows]="[]"></ngx-decaf-harness-chat-reference-chip>
      <ngx-decaf-harness-chat-reference-chip label="src/components" icon="folder" [rows]="[]"></ngx-decaf-harness-chat-reference-chip>
      <ngx-decaf-harness-chat-reference-chip label="src/app.ts · lines 10–20" icon="quote" [rows]="[]"></ngx-decaf-harness-chat-reference-chip>
      <ngx-decaf-harness-chat-reference-chip label="2 elements" icon="pointer" [rows]="[]"></ngx-decaf-harness-chat-reference-chip>
    </div>`,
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
      '<ngx-decaf-harness-chat-reference-chip [label]="label" [icon]="icon" [rows]="rows"></ngx-decaf-harness-chat-reference-chip>',
      'Reference Chip Theme Colors'
    ),
    props: { ...args },
  }),
};
