import { type Preview } from '@storybook/angular-vite';
import type { TranslationObject } from '@ngx-translate/core';
import { storyDecorators } from './setup';

/** `en` and `pt` texts of every plugin with screens, by file path. */
const catalogs = import.meta.glob<TranslationObject>('../plugins/*/src/ui/i18n/{en,pt}.json', {
  eager: true,
  import: 'default',
});
const PLUGIN_TEXTS: Record<string, Record<string, TranslationObject>> = {};
for (const [path, texts] of Object.entries(catalogs)) {
  const parts = path.split('/');
  (PLUGIN_TEXTS[parts[2]] ??= {})[parts[parts.length - 1].replace('.json', '')] = texts;
}

const preview: Preview = {
  tags: ['autodocs'],
  // Central theme control: the toolbar selector flips `dcf-palette-dark` on the preview
  // document's <html> — the same class NgxMediaService toggles — so every story (and every
  // canvas on a docs page) reacts at once. This replaces the per-canvas toggle buttons.
  globalTypes: {
    colorScheme: {
      name: 'Theme',
      description: 'Component palette: light or dark (dcf-palette-dark)',
      defaultValue: 'light',
      toolbar: {
        icon: 'mirror',
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
        ],
      },
    },
  },
  decorators: storyDecorators(PLUGIN_TEXTS),
  parameters: {
    // The shell brings the padding; a padded body would push its last 16px out of the locked body.
    layout: 'fullscreen',
    // Show the story source as written. The computed snippet is asked from the dev server on every
    // story load with a fixed 300 ms limit, which it misses while it compiles TypeScript
    // (SB_CORE-COMMON_0015, core/story-docs.extractStoryDocs).
    docs: { source: { type: 'code' } },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
};

export default preview;
