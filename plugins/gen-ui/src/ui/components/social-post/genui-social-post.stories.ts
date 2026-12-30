import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { GenuiBlockState, DcfHarnessGenUiSocialPostComponent, type GenuiNode } from '@decaf-ts/harness-genui/ui';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/gen-ui/genui-social-post
 * @description Storybook stories for `DcfHarnessGenUiSocialPostComponent`
 * (`ngx-decaf-harness-gen-ui-social-post`).
 * @summary Covers the X thread with three posts, a quote and weighted counters (asserted in the
 * `Default` play), a single X post, the LinkedIn feed preview with its estimated fold expanded and
 * switched to the mobile layout through the `LinkedIn` play, and the closing `Dark mode` story —
 * it enters in dark and carries the in-canvas theme toggle.
 */
const X_THREAD: GenuiNode = {
  type: 'x-post',
  id: 'release-thread',
  author: { name: 'Alex Example', handle: '@alex', verified: true },
  timestamp: 'Draft',
  posts: [
    { text: 'Shipping the release pipeline today. A short thread on what changed.' },
    { text: 'The gateway now routes by workflow, not by path. Docs at https://example.com/release/pipeline' },
    { text: 'Quote of the day', quote: { name: 'Someone', handle: '@someone', text: 'The original post.' } },
  ],
} as GenuiNode;

const SINGLE: GenuiNode = {
  type: 'x-post',
  id: 'single-post',
  author: { name: 'Alex Example', handle: '@alex' },
  posts: [{ text: 'One post, one counter.' }],
} as GenuiNode;

const LINKEDIN: GenuiNode = {
  type: 'linkedin-post',
  id: 'linkedin-preview',
  author: { name: 'Sam Sample', headline: 'Product designer' },
  device: 'desktop',
  timestamp: '2h',
  text:
    'Most posts lose the reader before the fold. ' +
    'Here is what I changed in how I review drafts, and why the first three lines now get more attention than the rest of the post combined. '.repeat(
      2
    ),
} as GenuiNode;

const meta: Meta<DcfHarnessGenUiSocialPostComponent> = {
  title: 'Libraries/Gen UI/Social Post',
  component: DcfHarnessGenUiSocialPostComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      node: { control: false },
      state: { control: false },
    },
    args: {
      node: X_THREAD,
      state: new GenuiBlockState(),
    },
  }),
};
export default meta;
type Story = StoryObj<DcfHarnessGenUiSocialPostComponent>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const root = canvasElement.querySelector('[data-genui-x-post]');
    expect(root).not.toBeNull();
    const cards = Array.from(root?.querySelectorAll(':scope > [role="group"]') ?? []);
    expect(cards).toHaveLength(3);
    const counters = Array.from(root?.querySelectorAll('[role="status"][data-level]') ?? []).map(
      (node) => node.textContent?.trim()
    );
    expect(counters).toHaveLength(3);
    expect(counters[0]).toMatch(/^\d+\/280$/);
  },
};

export const Single: Story = {
  name: 'Single',
  args: {
    node: SINGLE,
  },
};

export const LinkedIn: Story = {
  name: 'LinkedIn',
  args: {
    node: LINKEDIN,
  },
  play: async ({ canvasElement }) => {
    const seeMore = canvasElement.querySelector('[data-genui-see-more] button') as HTMLButtonElement | null;
    expect(seeMore).not.toBeNull();
    expect(seeMore?.textContent?.trim()).toBe('…see more');
    await userEvent.click(seeMore as HTMLButtonElement);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-genui-see-more] button')?.textContent?.trim()).toBe('show less')
    );

    const mobile = Array.from(canvasElement.querySelectorAll('[data-genui-device-switch] button')).find(
      (button) => button.textContent?.trim() === 'Mobile'
    ) as HTMLButtonElement;
    await userEvent.click(mobile);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-device]')?.getAttribute('data-device')).toBe('mobile')
    );
    expect(canvasElement.querySelector('[data-genui-see-more] button')?.textContent?.trim()).toBe('…see more');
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
      '<ngx-decaf-harness-gen-ui-social-post [node]="node" [state]="state"></ngx-decaf-harness-gen-ui-social-post>',
      'Gen UI Social Post Theme Colors'
    ),
    props: { ...args },
  }),
};
