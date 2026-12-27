import type { Meta, StoryObj } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { HarnessAgentEditor } from './harness-agent-editor.component';
import { type AgentProfileView } from '@decaf-ts/harness-core/ui/common';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { Agents } from '@harness/stories/harness-story-data';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';

/**
 * @module stories/harness-agent-editor
 * @description Storybook stories for `HarnessAgentEditor` (`ngx-decaf-harness-agent-editor`).
 * @summary Covers the populated published profile form, an unpublished draft profile, the new
 * profile form with publish disabled, empty-profile validation/submit behavior, save and publish
 * outputs, and the closing `Dark mode` story.
 */

const PUBLISHED_AGENT: AgentProfileView = {
  ...Agents[0],
  settings: { temperature: 0.2, maxTokens: 4096, costCap: 5 },
};
const DRAFT_AGENT: AgentProfileView = Agents[2];

// `valueOf` is a method of the component and would clash with `Object.valueOf` in the typed args.
type Args = Omit<HarnessAgentEditor, 'valueOf'>;

const meta: Meta<Args> = {
  title: 'Libraries/Harness/Agent Editor',
  component: HarnessAgentEditor,
  ...getStoryMeta([DcfThemeToggleButtonComponent], [], {
    argTypes: {
      agent: { control: false },
    },
    args: {
      agent: PUBLISHED_AGENT,
      save: fn(),
      publish: fn(),
    },
  }),
};

export default meta;
type Story = StoryObj<Args>;

export const Default: Story = {};

export const Draft: Story = {
  name: 'Draft',
  args: { agent: DRAFT_AGENT },
};

export const NewProfile: Story = {
  name: 'New profile',
  args: { agent: undefined },
};

export const Validation: Story = {
  name: 'Validation',
  args: { agent: undefined },
  play: async ({ canvasElement, args }) => {
    const publish = canvasElement.querySelector('[data-testid="agent-publish"] button') as HTMLButtonElement;
    expect(publish.disabled).toBe(true);
    await userEvent.click(canvasElement.querySelector('[data-testid="agent-save"] button') as HTMLButtonElement);
    await waitFor(() => expect(args.save).toHaveBeenCalled());
  },
};

export const Save: Story = {
  name: 'Save',
  play: async ({ canvasElement, args }) => {
    const nameInput = canvasElement.querySelector('[data-testid="agent-name-input"] input') as HTMLInputElement;
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, 'Ops Orchestrator Updated');
    await userEvent.click(canvasElement.querySelector('[data-testid="agent-save"] button') as HTMLButtonElement);
    await waitFor(() => expect(args.save).toHaveBeenCalled());
    expect(nameInput.value).toBe('Ops Orchestrator Updated');
  },
};

export const Publish: Story = {
  name: 'Publish',
  play: async ({ canvasElement, args }) => {
    const publish = canvasElement.querySelector('[data-testid="agent-publish"] button') as HTMLButtonElement;
    await userEvent.click(publish);
    await waitFor(() => expect(args.publish).toHaveBeenCalled());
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
    props: args,
    template: darkModeTemplate(
      '<ngx-decaf-harness-agent-editor [agent]="agent"></ngx-decaf-harness-agent-editor>',
      'Agent Editor Theme Colors'
    ).template,
  }),
};
