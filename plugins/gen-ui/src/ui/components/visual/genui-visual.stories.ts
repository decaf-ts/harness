import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, waitFor } from 'storybook/test';
import { DcfHarnessGenUiVisualComponent } from '@decaf-ts/harness-genui/ui';
import { GENUI_LIMITS } from '../../../shared/genui/runtime/limits';
import { GENUI_VISUAL_BRIDGE } from '../../helpers/visual-document';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/gen-ui/genui-visual
 * @description Storybook stories for `DcfHarnessGenUiVisualComponent` (`ngx-decaf-harness-gen-ui-visual`).
 * @summary Covers the sandboxed visual document with title, the localized default iframe title when
 * no heading is given, the structured rejection for blank, non-string and oversized HTML, the child
 * error report relayed over the `postMessage` bridge, and the closing `Dark mode` story — it enters
 * in dark and carries the in-canvas theme toggle.
 */
const VISUAL_HTML = `<style>
  .card { font-family: system-ui, sans-serif; padding: 16px; border-radius: 12px; background: #eef2ff; color: #1f2430; }
  .card h2 { margin: 0 0 8px; font-size: 16px; }
  .card p { margin: 0 0 12px; font-size: 13px; }
  .card button { border: 0; border-radius: 8px; padding: 8px 12px; background: #3b5bdb; color: #fff; font-weight: 600; }
</style>
<article class="card">
  <h2>Deployment summary</h2>
  <p>12 services healthy · 0 failing checks</p>
  <button type="button">Run check</button>
</article>`;

const OVERSIZED = 'x'.repeat(GENUI_LIMITS.maxCode + 1);

const meta: Meta<DcfHarnessGenUiVisualComponent> = {
  title: 'Libraries/Gen UI/Visual',
  component: DcfHarnessGenUiVisualComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      html: { control: false },
      title: { control: 'text' },
    },
    args: {
      html: VISUAL_HTML,
      title: 'Deployment card',
    },
  }),
};
export default meta;
type Story = StoryObj<DcfHarnessGenUiVisualComponent>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const frame = canvasElement.querySelector('iframe') as HTMLIFrameElement | null;
    expect(frame).not.toBeNull();
    await waitFor(() => expect(frame?.srcdoc ?? frame?.getAttribute('srcdoc') ?? '').toContain('Deployment summary'));
    expect(frame?.getAttribute('sandbox')).toBe('allow-scripts');
  },
};

export const NoTitle: Story = {
  name: 'No title',
  args: {
    html: '<p>Status: all green</p>',
    title: null,
  },
};

export const InvalidBlank: Story = {
  name: 'Invalid blank',
  args: {
    html: '   ',
    title: 'Blank fragment',
  },
};

export const InvalidType: Story = {
  name: 'Invalid type',
  args: {
    html: 42,
    title: 'Non-string fragment',
  },
};

export const Oversized: Story = {
  name: 'Oversized',
  args: {
    html: OVERSIZED,
    title: 'Oversized fragment',
  },
};

export const ReportedError: Story = {
  name: 'Reported error',
  args: {
    title: 'Fragment error report',
  },
  play: async ({ canvasElement }) => {
    const frame = canvasElement.querySelector('iframe') as HTMLIFrameElement | null;
    expect(frame).not.toBeNull();
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { bridge: GENUI_VISUAL_BRIDGE, type: 'error', value: 'Fragment script failed' },
        origin: 'null',
        source: frame?.contentWindow ?? null,
      })
    );
    await waitFor(() => expect(canvasElement.querySelector('.genui-visual__error')).not.toBeNull());
    expect(canvasElement.querySelector('.genui-visual__error')?.textContent).toContain('Fragment script failed');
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
      '<ngx-decaf-harness-gen-ui-visual [html]="html" [title]="title"></ngx-decaf-harness-gen-ui-visual>',
      'Gen UI Visual Theme Colors'
    ),
    props: { ...args },
  }),
};
