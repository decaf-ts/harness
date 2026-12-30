import type { Meta, StoryObj } from '@storybook/angular-vite';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import { NEVER, of, throwError } from 'rxjs';
import { HarnessProjectSettings } from './harness-project-settings.component';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { createHarnessStoryApi, harnessStoryProviders } from '@harness/stories/harness-story-data';

/**
 * @module stories/harness-project-settings
 * @description Storybook stories for `HarnessProjectSettings` (`ngx-decaf-harness-project-settings`).
 * @summary Covers the settings cards of one project with its scoped credentials and integrations
 * panels, the loading, error and empty states, and the closing `Dark mode` story.
 */

const meta: Meta<HarnessProjectSettings> = {
  title: 'Libraries/Harness/Project Settings',
  component: HarnessProjectSettings,
  ...getStoryMeta(
    [DcfThemeToggleButtonComponent],
    harnessStoryProviders(createHarnessStoryApi()),
    {
      args: { projectId: 'p1' },
    },
    'page'
  ),
};

export default meta;
type Story = StoryObj<HarnessProjectSettings>;

export const Default: Story = {};

export const EditPanel: Story = {
  name: 'Edit panel',
  play: async ({ canvasElement }) => {
    const name = canvasElement.querySelector('[data-testid="settings-name-input"] input') as HTMLInputElement | null;
    expect(name).not.toBeNull();
    expect(name?.value).toBeTruthy();
  },
};

export const Save: Story = {
  name: 'Save',
  play: async ({ canvasElement }) => {
    const name = canvasElement.querySelector('[data-testid="settings-name-input"] input') as HTMLInputElement | null;
    expect(name).not.toBeNull();
    await userEvent.clear(name as HTMLInputElement);
    await userEvent.type(name as HTMLInputElement, 'Changed');
    const save = canvasElement.querySelector('[data-testid="settings-save"] button') as HTMLButtonElement | null;
    expect(save).not.toBeNull();
    await userEvent.click(save as HTMLButtonElement);
    await waitFor(() => expect(canvasElement.querySelector('[data-testid="settings-saved"]')).not.toBeNull());
  },
};

export const Loading: Story = {
  name: 'Loading',
  decorators: [
    applicationConfig({
      providers: harnessStoryProviders(createHarnessStoryApi({ projectDetail: () => NEVER })),
    }),
  ],
};

export const Error: Story = {
  name: 'Error',
  decorators: [
    applicationConfig({
      providers: harnessStoryProviders(
        createHarnessStoryApi({
          projectDetail: () => throwError(() => new globalThis.Error('Project unavailable.')),
        })
      ),
    }),
  ],
};

export const Empty: Story = {
  name: 'Empty',
  args: { projectId: null },
  decorators: [
    applicationConfig({
      providers: harnessStoryProviders(createHarnessStoryApi({ projects: () => of([]) })),
    }),
  ],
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
  render: () => ({
    template: darkModeTemplate(
      '<ngx-decaf-harness-project-settings projectId="p1"></ngx-decaf-harness-project-settings>',
      'Project Settings Theme Colors'
    ).template,
  }),
};
