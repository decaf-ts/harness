/**
 * @module for-angular/stories/at-file-composer
 * @summary Storybook stories for the `@path` workspace reference composer.
 * @description Covers {@link AtFileComposerComponent} (draft, running, disabled and
 * settings-unavailable states) and {@link AtFileSettingsComponent} (the
 * standalone settings panel). The composer needs the files plugin backend for real
 * `@path` suggestions; without it the settings request fails and the composer
 * renders its localized error state, which counts as a covered state. The
 * closing `Dark mode` story enters dark through `enterDarkMode()` and carries
 * the in-canvas theme toggle.
 */
import { provideHttpClient } from '@angular/common/http';
import type { Meta, StoryObj } from '@storybook/angular-vite';
import { fn } from 'storybook/test';
import { AtFileSettingsComponent } from '../at-file-settings/at-file-settings.component';
import { AtFileComposerComponent } from './at-file-composer.component';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { darkModeTemplate, enterDarkMode } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

const valueChange = fn();
const sendEvent = fn();
const stopEvent = fn();
const slashQueryEvent = fn();
const openPathEvent = fn();

const meta: Meta<AtFileComposerComponent> = {
  title: 'Libraries/Files/At File Composer',
  component: AtFileComposerComponent,
  ...getStoryMeta([AtFileSettingsComponent, DcfThemeToggleButtonComponent], [provideHttpClient()], {
    args: {
      value: 'Summarize @src/index.ts for the release notes',
      sessionId: null,
      running: false,
      disabled: false,
      placeholder: null,
      valueChange,
      sendEvent,
      stopEvent,
      slashQueryEvent,
      openPathEvent,
    },
  }),
};
export default meta;
type Story = StoryObj<AtFileComposerComponent>;

/** A composer with a draft referencing a workspace path. */
export const Default: Story = {};

/** The composer while an agent roundtrip is in flight. */
export const Running: Story = {
  args: { running: true },
};

/** The composer fully disabled. */
export const Disabled: Story = {
  args: { disabled: true },
};

/**
 * The composer when the files plugin backend is unavailable: the settings
 * request fails and the localized error state renders.
 */
export const BackendUnavailable: Story = {};

/** The standalone settings panel for a workspace. */
export const Settings: Story = {
  name: 'Settings panel',
  render: () => ({
    template: '<ngx-decaf-harness-at-file-settings [workspace]="workspace" />',
    props: { workspace: '/work/app' },
  }),
};

/** The composer in dark mode, with the in-canvas theme toggle. */
export const DarkMode: Story = {
  name: 'Dark mode',
  decorators: [enterDarkMode()],
  render: (args) => ({
    ...darkModeTemplate(
      '<ngx-decaf-harness-at-file-composer [value]="value" [running]="running" [disabled]="disabled" [placeholder]="placeholder"></ngx-decaf-harness-at-file-composer>',
      'At File Composer Theme Colors',
      { frame: false }
    ),
    props: { ...args },
  }),
};
