import { provideHttpClient } from '@angular/common/http';
import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { DcfHarnessGenUiBlockComponent, provideGenui, type GenuiRenderContext, type GenuiSpec } from '@decaf-ts/harness-genui/ui';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/gen-ui/genui-block
 * @description Storybook stories for `DcfHarnessGenUiBlockComponent` (`ngx-decaf-harness-gen-ui-block`).
 * @summary Covers the titled block rendering its node tree with the localized `Panel` badge, the
 * panel-scoped fallback without items, an action click that reaches the service and renders the sent
 * action provenance, an empty items list, and the closing `Dark mode` story — it enters in dark and
 * carries the in-canvas theme toggle.
 */
const action = fn();
const openLink = fn();

const CONTEXT: GenuiRenderContext = {
  sessionId: 'block-story',
  blockId: 'block-1',
  specId: 'spec-1',
};

const DEFAULT_SPEC: GenuiSpec = {
  title: 'Release overview',
  items: [
    { type: 'callout', tone: 'info', content: 'All checks are green.' },
    { type: 'text', content: 'Everything is on track.' },
  ],
};

const PANEL_SPEC: GenuiSpec = {
  panel: true,
  title: 'Session panel',
  items: [{ type: 'text', content: 'Panel content' }],
};

const ACTION_SPEC: GenuiSpec = {
  title: 'Release approval',
  items: [{ type: 'button', label: 'Approve release', action: 'approve' }],
};

const EMPTY_SPEC: GenuiSpec = {
  items: [],
};

const meta: Meta<DcfHarnessGenUiBlockComponent> = {
  title: 'Libraries/Gen UI/Block',
  component: DcfHarnessGenUiBlockComponent,
  ...getStoryMeta(
    [DcfThemeToggleButtonComponent],
    [provideHttpClient(), ...provideGenui({ autoRelay: false })],
    {
      argTypes: {
        spec: { control: false },
        context: { control: false },
      },
      args: {
        spec: DEFAULT_SPEC,
        context: CONTEXT,
        persist: false,
        action,
        openLink,
      },
    }
  ),
};
export default meta;
type Story = StoryObj<DcfHarnessGenUiBlockComponent>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    expect(canvasElement.querySelector('[data-slot="header"]')).not.toBeNull();
    expect(canvasElement.querySelector('[data-slot="header"] [data-slot="badge"]')?.textContent?.trim()).toBe('Panel');
    expect(canvasElement.querySelector('[data-slot="header"] [data-slot="title"]')?.textContent).toContain('Release overview');
    expect(canvasElement.querySelector('[data-testid="genui-text"]')).not.toBeNull();
    expect(canvasElement.querySelector('ngx-decaf-harness-gen-ui-action-provenance [data-slot="root"]')).toBeNull();
  },
};

export const Panel: Story = {
  name: 'Panel',
  args: {
    spec: PANEL_SPEC,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="panel-hint"]')).not.toBeNull());
    expect(canvasElement.querySelector('[data-slot="panel-hint"]')?.textContent).toContain(
      'This block is rendered in the session panel.'
    );
    expect(canvasElement.querySelector('[data-slot="items"]')).toBeNull();
    expect(canvasElement.querySelector('ngx-decaf-harness-gen-ui-node')).toBeNull();
  },
};

export const ActionProvenance: Story = {
  name: 'Action provenance',
  args: {
    spec: ACTION_SPEC,
  },
  play: async ({ canvasElement }) => {
    const button = canvasElement.querySelector('[data-testid="genui-button"] button') as HTMLButtonElement | null;
    expect(button).not.toBeNull();
    const guard = (event: Event): void => event.preventDefault();
    canvasElement.addEventListener('click', guard, true);
    try {
      await userEvent.click(button as HTMLButtonElement);
    } finally {
      canvasElement.removeEventListener('click', guard, true);
    }
    await waitFor(() =>
      expect(canvasElement.querySelector('ngx-decaf-harness-gen-ui-action-provenance [data-slot="root"]')?.getAttribute('data-status')).toBe('sent')
    );
    expect(canvasElement.querySelector('[data-slot="name"]')?.textContent?.trim()).toBe('approve');
    await waitFor(() => expect(action).toHaveBeenCalled());
  },
};

export const Empty: Story = {
  name: 'Empty',
  args: {
    spec: EMPTY_SPEC,
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="items"]')).not.toBeNull());
    expect(canvasElement.querySelectorAll('ngx-decaf-harness-gen-ui-node')).toHaveLength(0);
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
      '<ngx-decaf-harness-gen-ui-block [spec]="spec" [context]="context" [persist]="persist"></ngx-decaf-harness-gen-ui-block>',
      'Gen UI Block Theme Colors'
    ),
    props: { ...args },
  }),
};
