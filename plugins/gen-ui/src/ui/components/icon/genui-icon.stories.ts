import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, waitFor } from 'storybook/test';
import { DcfHarnessGenUiIconComponent } from '@decaf-ts/harness-genui/ui';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/** Every tone, on a plate and without one. */
const TONES = `<div class="flex flex-wrap gap-3">
  @for (tone of ['default', 'muted', 'info', 'success', 'warning', 'danger']; track tone) {
    <ngx-decaf-harness-gen-ui-icon name="Nodes" [tone]="tone" />
    <ngx-decaf-harness-gen-ui-icon name="Nodes" [tone]="tone" [tile]="true" />
  }
</div>`;

/**
 * @module stories/gen-ui/genui-icon
 * @description Storybook stories for `DcfHarnessGenUiIconComponent` (`ngx-decaf-harness-gen-ui-icon`).
 * @summary Covers an inline icon, one that loads on first use, the dot of an unknown name, the sizes, the tones with
 * and without a plate, and the closing `Dark mode` story.
 */
const meta: Meta<DcfHarnessGenUiIconComponent> = {
  title: 'Libraries/Gen UI/Icon',
  component: DcfHarnessGenUiIconComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      name: { control: 'text' },
      tone: { control: 'select', options: ['default', 'muted', 'info', 'success', 'warning', 'danger'] },
      size: { control: 'select', options: [16, 20, 24, 32] },
      tile: { control: 'boolean' },
      label: { control: 'text' },
    },
    args: { name: 'Nodes', tone: 'info', size: 24, tile: false, label: 'Cluster' },
  }),
};
export default meta;
type Story = StoryObj<DcfHarnessGenUiIconComponent>;

export const Default: Story = {};

export const LoadedOnFirstUse: Story = {
  name: 'Loaded on first use',
  args: { name: 'Calendar', label: 'Calendar' },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="glyph"]')).not.toBeNull());
  },
};

export const UnknownName: Story = { name: 'Unknown name', args: { name: 'NoSuchIcon' } };

export const Sizes: Story = {
  render: () => ({
    template: `<div class="flex items-center gap-3">
      @for (size of [16, 20, 24, 32]; track size) {
        <ngx-decaf-harness-gen-ui-icon name="Compass" [size]="size" />
      }
    </div>`,
  }),
};

export const Tones: Story = { render: () => ({ template: TONES }) };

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
  render: () => ({ ...darkModeTemplate(TONES, 'Gen UI Icon Theme Colors') }),
};
