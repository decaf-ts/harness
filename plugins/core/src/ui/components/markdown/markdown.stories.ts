/**
 * @module stories/core/markdown
 * @description Storybook stories for `DcfHarnessMarkdownComponent` (`ngx-decaf-harness-markdown`).
 * @summary Everything the reader draws, what it keeps as text, a growing answer and the dark palette.
 */
import { Component, DestroyRef, inject, input, signal } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/angular-vite';
import { darkModeTemplate, enterDarkMode } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { DcfHarnessMarkdownComponent } from './markdown.component';

const EVERYTHING = `# Release notes

Some **bold with a [link](./docs) inside**, *italic*, ***both***, ~~gone~~ and \`code\`. A bare address: https://a.test/x_(y) and a hard\\
line break.

## Lists

1. First step

   \`\`\`bash
   npm run build
   \`\`\`
2. Second step
   - nested item
   - another

> A quote with a list:
>
> - one
> - two

### Table

| Name | Value |
| --- | --- |
| \`a \\| b\` | **strong** |
| plain | [out](https://b.test "Title") |

---

Ordinary text: 2 * 3 * 4, snake_case_name, [0, 1).`;

const AS_TEXT = `[javascript](javascript:alert(1)), [data](data:text/html,x) and [host](//evil.example) are only labels.

<b>Raw HTML</b> is text.

- [x] a checkbox too`;

/** Types a source a few characters at a time, once. */
@Component({
  selector: 'story-growing-markdown',
  imports: [DcfHarnessMarkdownComponent],
  template: `<ngx-decaf-harness-markdown [text]="shown()" [streaming]="shown().length < text().length" />`,
})
export class StoryGrowingMarkdownComponent {
  /** The whole source. */
  readonly text = input('');
  /** What arrived so far. */
  protected readonly shown = signal('');

  constructor() {
    const timer = setInterval(() => {
      this.shown.set(this.text().slice(0, this.shown().length + 6));
    }, 60);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}

const meta: Meta<DcfHarnessMarkdownComponent> = {
  title: 'Libraries/Core/Markdown',
  component: DcfHarnessMarkdownComponent,
  excludeStories: ['StoryGrowingMarkdownComponent'],
  ...getStoryMeta([StoryGrowingMarkdownComponent], [], { args: { text: EVERYTHING, streaming: false } }),
};
export default meta;
type Story = StoryObj<DcfHarnessMarkdownComponent>;

/** What the reader draws. */
export const Default: Story = {};

/** Unsafe addresses, raw HTML and checkboxes stay text. */
export const KeptAsText: Story = { name: 'Kept as text', args: { text: AS_TEXT } };

/** An answer cut in the middle of a bold: open syntax is drawn closed, with the caret after it. */
export const Streaming: Story = { args: { text: 'The answer is **still being writ', streaming: true } };

/** A whole answer as it arrives, with the fade of the new text. */
export const Growing: Story = {
  render: (args) => ({ props: args, template: '<story-growing-markdown [text]="text" />' }),
};

/** The reader in the dark palette, with the in-canvas theme toggle. */
export const DarkMode: Story = {
  name: 'Dark mode',
  decorators: [enterDarkMode()],
  render: (args) => ({ ...darkModeTemplate('<ngx-decaf-harness-markdown [text]="text" />', 'Markdown'), props: args }),
};
