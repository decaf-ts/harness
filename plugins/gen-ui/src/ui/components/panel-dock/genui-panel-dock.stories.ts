import { provideHttpClient } from '@angular/common/http';
import type { Meta, StoryObj } from '@storybook/angular-vite';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { DcfHarnessGenUiPanelDockComponent, GenuiPanelService, provideGenui, type GenuiRenderContext, type GenuiSpec } from '@decaf-ts/harness-genui/ui';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/gen-ui/genui-panel-dock
 * @description Storybook stories for `DcfHarnessGenUiPanelDockComponent` (`ngx-decaf-harness-gen-ui-panel-dock`).
 * @summary Covers the open dock rendering a published session panel with the `action` and
 * `openLink` outputs wired with `fn()` and driven by `play`, the localized `panel.empty` empty
 * state, a tabbed panel switching tabs, the close button clearing the session and emitting
 * `closed`, and the closing `Dark mode` story — it enters in dark and carries the in-canvas theme
 * toggle.
 */
const action = fn();
const openLink = fn();
const closed = fn();

const CONTEXT: GenuiRenderContext = {
  sessionId: 'panel-story',
  blockId: 'block-1',
  specId: 'spec-1',
};

const DEFAULT_SPEC: GenuiSpec = {
  title: 'Release overview',
  items: [
    { type: 'callout', tone: 'info', content: 'All checks are green.' },
    { type: 'button', label: 'Approve release', action: 'approve' },
    { type: 'link', label: 'Open release notes', href: '/docs/release' },
  ],
} as GenuiSpec;

const TABS_SPEC: GenuiSpec = {
  title: 'Release overview',
  items: [
    {
      type: 'tabs',
      tabs: [
        { label: 'Summary', items: [{ type: 'text', content: 'Summary tab content' }] },
        { label: 'Checks', items: [{ type: 'callout', tone: 'success', content: 'Checks tab content' }] },
      ],
    },
  ],
} as GenuiSpec;

function panelDecorator(spec: GenuiSpec) {
  return applicationConfig({
    providers: [
      {
        provide: GenuiPanelService,
        useFactory: () => {
          const service = new GenuiPanelService();
          service.publish(CONTEXT.sessionId, spec);
          return service;
        },
      },
    ],
  });
}

const meta: Meta<DcfHarnessGenUiPanelDockComponent> = {
  title: 'Libraries/Gen UI/Panel Dock',
  component: DcfHarnessGenUiPanelDockComponent,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [provideHttpClient(), ...provideGenui({ autoRelay: false })], {
    argTypes: {
      context: { control: false },
    },
    args: {
      context: CONTEXT,
      action,
      openLink,
      closed,
    },
  }),
};
export default meta;
type Story = StoryObj<DcfHarnessGenUiPanelDockComponent>;

export const Default: Story = {
  decorators: [panelDecorator(DEFAULT_SPEC)],
  play: async ({ canvasElement }) => {
    const button = canvasElement.querySelector('[data-testid="genui-button"] button') as HTMLButtonElement | null;
    const link = canvasElement.querySelector('[data-testid="genui-node"] a[href]') as HTMLAnchorElement | null;
    expect(button).not.toBeNull();
    expect(link).not.toBeNull();
    const guard = (event: Event): void => event.preventDefault();
    canvasElement.addEventListener('click', guard, true);
    try {
      await userEvent.click(button as HTMLButtonElement);
      await userEvent.click(link as HTMLAnchorElement);
    } finally {
      canvasElement.removeEventListener('click', guard, true);
    }
    await waitFor(() => expect(action).toHaveBeenCalled());
    await waitFor(() =>
      expect(openLink).toHaveBeenCalledWith({ href: '/docs/release', blockId: 'block-1', specId: 'spec-1' })
    );
  },
};

export const Empty: Story = {
  name: 'Empty',
  decorators: [
    applicationConfig({
      providers: [{ provide: GenuiPanelService, useFactory: () => new GenuiPanelService() }],
    }),
  ],
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="body"] [data-slot="empty"]')).not.toBeNull());
    expect(canvasElement.querySelector('ngx-decaf-harness-gen-ui-block')).toBeNull();
  },
};

export const Tabs: Story = {
  name: 'Tabs',
  decorators: [panelDecorator(TABS_SPEC)],
  play: async ({ canvasElement }) => {
    const tabs = canvasElement.querySelectorAll('[role="tablist"] [role="tab"]');
    expect(tabs).toHaveLength(2);
    await userEvent.click(tabs[1] as HTMLButtonElement);
    await waitFor(() =>
      expect(canvasElement.querySelector('[role="tabpanel"]:not([hidden])')?.textContent).toContain(
        'Checks tab content'
      )
    );
  },
};

export const Close: Story = {
  name: 'Close',
  decorators: [panelDecorator(DEFAULT_SPEC)],
  play: async ({ canvasElement }) => {
    const close = canvasElement.querySelector('[data-slot="close"] button') as HTMLButtonElement | null;
    expect(close).not.toBeNull();
    await userEvent.click(close as HTMLButtonElement);
    await waitFor(() => expect(closed).toHaveBeenCalled());
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="body"] [data-slot="empty"]')).not.toBeNull());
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
    panelDecorator(DEFAULT_SPEC),
  ],
  render: (args) => ({
    ...darkModeTemplate(
      '<ngx-decaf-harness-gen-ui-panel-dock [context]="context"></ngx-decaf-harness-gen-ui-panel-dock>',
      'Gen UI Panel Dock Theme Colors'
    ),
    props: { ...args },
  }),
};
