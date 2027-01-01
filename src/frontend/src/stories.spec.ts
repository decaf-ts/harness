import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { reflectComponentType, type Type } from '@angular/core';
import { join, resolve } from 'node:path';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { moduleMetadata, setProjectAnnotations } from '@storybook/angular-vite';
import { composeStories, composeStory } from 'storybook/preview-api';
import { configure } from 'storybook/test';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storyDecorators } from '../../../.storybook/setup';
import * as s0 from '../../../plugins/chat/src/ui/components/plan-table/harness-plan-table.stories';
import * as s1 from '../../../plugins/core/src/ui/components/slot-outlet/slot-outlet.stories';
import * as s2 from '../../../plugins/files/src/ui/components/tab/harness-workspace-files-tab.stories';
import * as s3 from '../../../plugins/gen-ui/src/ui/components/action-provenance/genui-action-provenance.stories';
import * as s4 from '../../../plugins/gen-ui/src/ui/components/block/genui-block.stories';
import * as s5 from '../../../plugins/gen-ui/src/ui/components/block/genui-renderers.stories';
import * as s6 from '../../../plugins/gen-ui/src/ui/components/chart/genui-echart.stories';
import * as s7 from '../../../plugins/gen-ui/src/ui/components/diagram/genui-diagram.stories';
import * as s8 from '../../../plugins/gen-ui/src/ui/components/fence/genui-fence.stories';
import * as s9 from '../../../plugins/gen-ui/src/ui/components/gantt/genui-gantt.stories';
import * as s10 from '../../../plugins/gen-ui/src/ui/components/map/genui-map.stories';
import * as s11 from '../../../plugins/gen-ui/src/ui/components/mermaid/genui-mermaid.stories';
import * as s12 from '../../../plugins/gen-ui/src/ui/components/node/genui-node.stories';
import * as s13 from '../../../plugins/gen-ui/src/ui/components/panel-dock/genui-panel-dock.stories';
import * as s14 from '../../../plugins/gen-ui/src/ui/components/plot/genui-plot.stories';
import * as s15 from '../../../plugins/gen-ui/src/ui/components/scene3d/genui-scene3d.stories';
import * as s16 from '../../../plugins/gen-ui/src/ui/components/schedule/genui-schedule.stories';
import * as s17 from '../../../plugins/gen-ui/src/ui/components/social-post/genui-social-post.stories';
import * as s18 from '../../../plugins/gen-ui/src/ui/components/svg/genui-svg.stories';
import * as s19 from '../../../plugins/gen-ui/src/ui/components/visual/genui-visual.stories';
import * as s20 from '../../../plugins/usage/src/ui/components/attribution/harness-cost-attribution-page.stories';
import * as s21 from '../../../plugins/usage/src/ui/components/summary/harness-usage-page.stories';
import * as s22 from '../../../plugins/files/src/ui/undrawn/at-file-composer/at-file-composer.stories';
import * as s23 from '../../../plugins/files/src/ui/undrawn/at-file-dock/at-file-dock.stories';
import * as s24 from '../../../plugins/files/src/ui/undrawn/at-file-picker/at-file-picker.stories';
import * as s26 from '../../../plugins/board/src/ui/components/harness-board-page/harness-board-page.stories';
import * as s27 from '../../../plugins/core/src/ui/components/decisions/harness-decisions.stories';
import * as s29 from '../../../plugins/core/src/ui/undrawn/session-activities/harness-session-activities.stories';
import * as s30 from '../../../plugins/core/src/ui/undrawn/harness-command-palette/harness-command-palette.stories';
import * as s31 from '../../../plugins/evals/src/ui/components/harness-evals/harness-eval-results-page.stories';
import * as s32 from '../../../plugins/evals/src/ui/components/harness-evals/harness-eval-run-page.stories';
import * as s33 from '../../../plugins/evals/src/ui/components/harness-evals/harness-evals-page.stories';
import * as s34 from '../../../plugins/evals/src/ui/components/harness-evals/harness-prompt-eval-page.stories';
import * as s35 from '../../../plugins/projects/src/ui/components/graph-canvas/harness-graph-canvas.stories';
import * as s36 from '../../../plugins/core/src/ui/components/run-graph-mini/harness-run-graph-mini.stories';
import * as s37 from '../../../plugins/projects/src/ui/components/harness-integrations/harness-integrations-page.stories';
import * as s38 from '../../../plugins/memory/src/ui/components/harness-memory-skills/harness-memory-skills.stories';
import * as s39 from '../../../plugins/projects/src/ui/components/harness-project-settings/harness-project-settings.stories';
import * as s40 from '../../../plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.stories';
import * as s41 from '../../../plugins/core/src/ui/undrawn/harness-scoped-credentials/harness-scoped-credentials.stories';
import * as s42 from '../../../plugins/core/src/ui/undrawn/harness-scoped-integrations/harness-scoped-integrations.stories';
import * as s43 from '../../../plugins/projects/src/ui/components/harness-workspace-picker/harness-workspace-picker.stories';
import * as s44 from '../../../plugins/session-auto-resume/src/ui/components/harness-recoverable-group/harness-recoverable-group.stories';
import * as s45 from '../../../plugins/session-auto-resume/src/ui/components/harness-recovery-card/harness-recovery-card.stories';
import * as s46 from '../../../plugins/runners/src/ui/components/harness-runners/harness-runners-page.stories';
import * as s47 from '../../../plugins/core/src/ui/undrawn/harness-breadcrumb/harness-breadcrumb.stories';
import * as s48 from '../../../plugins/core/src/ui/undrawn/harness-rail/harness-rail.stories';
import * as s50 from '../../../plugins/agents/src/ui/components/pane/harness-agent-editor.stories';
import * as s52 from '../../../plugins/agents/src/ui/components/list/harness-agent-library.stories';
import * as s53 from '../../../plugins/agents/src/ui/components/bench/harness-agent-test-bench.stories';
import * as s54 from '../../../plugins/agents/src/ui/components/run/harness-agentic-run-page.stories';
import * as s55 from '../../../plugins/studio-workflows/src/ui/components/harness-block-inspector/harness-block-inspector.stories';
import * as s56 from '../../../plugins/studio-workflows/src/ui/undrawn/harness-block-palette/harness-block-palette.stories';
import * as s57 from '../../../plugins/studio-workflows/src/ui/components/harness-workflow-canvas/harness-workflow-canvas.stories';
import * as s58 from '../../../plugins/core/src/ui/components/harness-file-preview/harness-file-preview.stories';
import * as s59 from '../../../plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session-page.stories';
import * as s60 from '../../../plugins/workspaces/src/ui/undrawn/harness-workspaces-page/harness-workspaces-page.stories';
import * as s61 from './app/pages/workspace/WorkspacePage.stories';
import * as s62 from '../../../plugins/gen-ui/src/ui/components/file-tree/genui-file-tree.stories';
import * as s63 from '../../../plugins/gen-ui/src/ui/components/icon/genui-icon.stories';
import * as s64 from '../../../plugins/gen-ui/src/ui/components/popover/genui-popover.stories';
import * as s65 from '../../../plugins/core/src/ui/components/markdown/markdown.stories';
import * as s66 from '../../../plugins/chat/src/ui/components/reference-chip/reference-chip.stories';

/** Every story file of the Storybook, by its path in the repository. */
const FILES: Record<string, object> = {
  'plugins/chat/src/ui/components/plan-table/harness-plan-table.stories.ts': s0,
  'plugins/core/src/ui/components/slot-outlet/slot-outlet.stories.ts': s1,
  'plugins/files/src/ui/components/tab/harness-workspace-files-tab.stories.ts': s2,
  'plugins/gen-ui/src/ui/components/action-provenance/genui-action-provenance.stories.ts': s3,
  'plugins/gen-ui/src/ui/components/block/genui-block.stories.ts': s4,
  'plugins/gen-ui/src/ui/components/block/genui-renderers.stories.ts': s5,
  'plugins/gen-ui/src/ui/components/chart/genui-echart.stories.ts': s6,
  'plugins/gen-ui/src/ui/components/diagram/genui-diagram.stories.ts': s7,
  'plugins/gen-ui/src/ui/components/fence/genui-fence.stories.ts': s8,
  'plugins/gen-ui/src/ui/components/gantt/genui-gantt.stories.ts': s9,
  'plugins/gen-ui/src/ui/components/map/genui-map.stories.ts': s10,
  'plugins/gen-ui/src/ui/components/mermaid/genui-mermaid.stories.ts': s11,
  'plugins/gen-ui/src/ui/components/node/genui-node.stories.ts': s12,
  'plugins/gen-ui/src/ui/components/panel-dock/genui-panel-dock.stories.ts': s13,
  'plugins/gen-ui/src/ui/components/plot/genui-plot.stories.ts': s14,
  'plugins/gen-ui/src/ui/components/scene3d/genui-scene3d.stories.ts': s15,
  'plugins/gen-ui/src/ui/components/schedule/genui-schedule.stories.ts': s16,
  'plugins/gen-ui/src/ui/components/social-post/genui-social-post.stories.ts': s17,
  'plugins/gen-ui/src/ui/components/svg/genui-svg.stories.ts': s18,
  'plugins/gen-ui/src/ui/components/visual/genui-visual.stories.ts': s19,
  'plugins/usage/src/ui/components/attribution/harness-cost-attribution-page.stories.ts': s20,
  'plugins/usage/src/ui/components/summary/harness-usage-page.stories.ts': s21,
  'plugins/files/src/ui/undrawn/at-file-composer/at-file-composer.stories.ts': s22,
  'plugins/files/src/ui/undrawn/at-file-dock/at-file-dock.stories.ts': s23,
  'plugins/files/src/ui/undrawn/at-file-picker/at-file-picker.stories.ts': s24,
  'plugins/board/src/ui/components/harness-board-page/harness-board-page.stories.ts': s26,
  'plugins/core/src/ui/components/decisions/harness-decisions.stories.ts': s27,
  'plugins/core/src/ui/undrawn/session-activities/harness-session-activities.stories.ts': s29,
  'plugins/core/src/ui/undrawn/harness-command-palette/harness-command-palette.stories.ts': s30,
  'plugins/evals/src/ui/components/harness-evals/harness-eval-results-page.stories.ts': s31,
  'plugins/evals/src/ui/components/harness-evals/harness-eval-run-page.stories.ts': s32,
  'plugins/evals/src/ui/components/harness-evals/harness-evals-page.stories.ts': s33,
  'plugins/evals/src/ui/components/harness-evals/harness-prompt-eval-page.stories.ts': s34,
  'plugins/projects/src/ui/components/graph-canvas/harness-graph-canvas.stories.ts': s35,
  'plugins/core/src/ui/components/run-graph-mini/harness-run-graph-mini.stories.ts': s36,
  'plugins/projects/src/ui/components/harness-integrations/harness-integrations-page.stories.ts': s37,
  'plugins/memory/src/ui/components/harness-memory-skills/harness-memory-skills.stories.ts': s38,
  'plugins/projects/src/ui/components/harness-project-settings/harness-project-settings.stories.ts': s39,
  'plugins/projects/src/ui/components/harness-projects-page/harness-projects-page.stories.ts': s40,
  'plugins/core/src/ui/undrawn/harness-scoped-credentials/harness-scoped-credentials.stories.ts': s41,
  'plugins/core/src/ui/undrawn/harness-scoped-integrations/harness-scoped-integrations.stories.ts': s42,
  'plugins/projects/src/ui/components/harness-workspace-picker/harness-workspace-picker.stories.ts': s43,
  'plugins/session-auto-resume/src/ui/components/harness-recoverable-group/harness-recoverable-group.stories.ts': s44,
  'plugins/session-auto-resume/src/ui/components/harness-recovery-card/harness-recovery-card.stories.ts': s45,
  'plugins/runners/src/ui/components/harness-runners/harness-runners-page.stories.ts': s46,
  'plugins/core/src/ui/undrawn/harness-breadcrumb/harness-breadcrumb.stories.ts': s47,
  'plugins/core/src/ui/undrawn/harness-rail/harness-rail.stories.ts': s48,
  'plugins/agents/src/ui/components/pane/harness-agent-editor.stories.ts': s50,
  'plugins/agents/src/ui/components/list/harness-agent-library.stories.ts': s52,
  'plugins/agents/src/ui/components/bench/harness-agent-test-bench.stories.ts': s53,
  'plugins/agents/src/ui/components/run/harness-agentic-run-page.stories.ts': s54,
  'plugins/studio-workflows/src/ui/components/harness-block-inspector/harness-block-inspector.stories.ts': s55,
  'plugins/studio-workflows/src/ui/undrawn/harness-block-palette/harness-block-palette.stories.ts': s56,
  'plugins/studio-workflows/src/ui/components/harness-workflow-canvas/harness-workflow-canvas.stories.ts': s57,
  'plugins/core/src/ui/components/harness-file-preview/harness-file-preview.stories.ts': s58,
  'plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session-page.stories.ts': s59,
  'plugins/workspaces/src/ui/undrawn/harness-workspaces-page/harness-workspaces-page.stories.ts': s60,
  'src/frontend/src/app/pages/workspace/WorkspacePage.stories.ts': s61,
  'plugins/gen-ui/src/ui/components/file-tree/genui-file-tree.stories.ts': s62,
  'plugins/gen-ui/src/ui/components/icon/genui-icon.stories.ts': s63,
  'plugins/gen-ui/src/ui/components/popover/genui-popover.stories.ts': s64,
  'plugins/core/src/ui/components/markdown/markdown.stories.ts': s65,
  'plugins/chat/src/ui/components/reference-chip/reference-chip.stories.ts': s66,
};

const ROOT = resolve(process.cwd(), process.cwd().endsWith('frontend') ? '../..' : '.');

/** The story files below a folder of the repository; none when the folder does not exist. */
function storyFiles(folder: string): string[] {
  if (!existsSync(join(ROOT, folder))) return [];
  return readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.stories.ts'))
    .map((path) => `${folder}/${path}`);
}

const errors: string[] = [];

beforeEach(() => {
  errors.length = 0;
  for (const level of ['error', 'warn'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      errors.push(`${level}: ${args.map(String).join(' ')}`);
    });
  }
});
afterEach(() => vi.restoreAllMocks());

(globalThis as { STORYBOOK_ANGULAR_OPTIONS?: object }).STORYBOOK_ANGULAR_OPTIONS = { zoneless: false };

// jsdom has no ResizeObserver; the Gantt of the library subscribes to one when a story mounts it.
class NoopResizeObserver {
  observe(): void {
    // no-op
  }
  unobserve(): void {
    // no-op
  }
  disconnect(): void {
    // no-op
  }
}
vi.stubGlobal('ResizeObserver', NoopResizeObserver);
// What the stories leave would change the specs that run after in this worker: a component that finds a
// ResizeObserver acts as in a browser, the live map adds its style sheet to the page, and a story with the whole
// application allows dark mode on a static of the library.
afterAll(() => {
  vi.unstubAllGlobals();
  (NgxMediaService as unknown as { darkModeAllowed: boolean }).darkModeAllowed = false;
  document.getElementById('genui-maplibre-css')?.remove();
  // `storybook/test` patches `focus` and `blur` on the prototype of `HTMLElement` on the first user event;
  // in a worker that shares its document the patch outlives this file and changes how later specs focus.
  const patched = Object.getOwnPropertySymbols(HTMLElement.prototype).find((symbol) =>
    String(symbol).includes('patched focus/blur')
  );
  if (patched) {
    const originals = (
      Object.getOwnPropertyDescriptor(HTMLElement.prototype, patched)?.get as
        | (() => { focus: () => void; blur: () => void })
        | undefined
    )?.();
    if (originals) {
      Object.defineProperty(HTMLElement.prototype, 'focus', {
        configurable: true,
        writable: true,
        value: originals.focus,
      });
      Object.defineProperty(HTMLElement.prototype, 'blur', {
        configurable: true,
        writable: true,
        value: originals.blur,
      });
      delete (HTMLElement.prototype as unknown as Record<symbol, unknown>)[patched];
    }
  }
});
/**
 * Declares `meta.component` for the story. The renderer finds it by the decorator annotations, which only a
 * JIT build (Storybook) keeps; the AOT build of the specs does not.
 */
const declareComponent = (Story: () => unknown, context: { component?: never }) =>
  moduleMetadata({ imports: context.component ? [context.component] : [] })(Story as never, context as never);

/** The texts of each plugin, which `preview.ts` reads with a Vite glob. */
const PLUGIN_TEXTS = Object.fromEntries(
  readdirSync(join(ROOT, 'plugins')).flatMap((plugin) => {
    const folder = join(ROOT, 'plugins', plugin, 'src/ui/i18n');
    const read = (lang: string) => JSON.parse(readFileSync(join(folder, `${lang}.json`), 'utf8'));
    return existsSync(join(folder, 'en.json')) ? [[plugin, { en: read('en'), pt: read('pt') }]] : [];
  })
);

/** The application catalogs, which Storybook serves as static assets and this spec reads from disk. */
const APP_TEXTS = Object.fromEntries(
  ['en', 'pt'].map((lang) => [
    lang,
    JSON.parse(readFileSync(join(ROOT, 'src/frontend/src/assets/i18n', `${lang}.json`), 'utf8')),
  ])
);

setProjectAnnotations([
  { decorators: [declareComponent as never, ...(storyDecorators({ app: APP_TEXTS, ...PLUGIN_TEXTS }) as never[])] },
]);

/**
 * The template Storybook writes for a story that gives none: the selector of `meta.component` with a binding
 * for each input and output the args name. The renderer reads them from the decorator annotations, which the
 * AOT build of the specs does not keep, so they are read from the compiled component. It must be the innermost
 * decorator: the frames wrap the template.
 */
const writeTemplate = (Story: () => Record<string, unknown>, context: { component?: Type<unknown> }) => {
  const story = Story();
  const mirror = context.component && reflectComponentType(context.component);
  if (!mirror || story['template'] != null) return story;
  const props = (story['props'] ?? {}) as object;
  const inputs = mirror.inputs.filter((input) => input.templateName in props);
  const outputs = mirror.outputs.filter((output) => output.templateName in props);
  const bindings = [
    ...inputs.map(({ templateName }) => `[${templateName}]="${templateName}"`),
    ...outputs.map(({ templateName }) => `(${templateName})="${templateName}($event)"`),
  ].join(' ');
  return { ...story, template: `<${mirror.selector} ${bindings}></${mirror.selector}>` };
};

/** `composeStory` without the empty default of `composeStories`, so the annotations set above apply. */
const compose = (story: { decorators?: unknown[] }, meta: never, project: never, name: never) =>
  composeStory(
    { ...story, decorators: [writeTemplate, ...(story.decorators ?? [])] } as never,
    meta,
    project,
    undefined,
    name
  );

/**
 * Stories whose `play` needs what jsdom does not have, by `file#story`, with the reason. They are not run here:
 * open them in Storybook. An entry that names no story fails the run.
 */
const NEEDS_BROWSER: Record<string, string> = {
  'plugins/gen-ui/src/ui/components/gantt/genui-gantt.stories.ts#Default':
    'the Gantt of the library mounts no bar while the timeline has no width',
  'plugins/gen-ui/src/ui/components/map/genui-map.stories.ts#Default':
    'MapLibre is loaded from its CDN and draws with WebGL',
  'src/frontend/src/app/pages/workspace/WorkspacePage.stories.ts#Default':
    'the page story mounts the whole application and its meta.component is the decorated page model, not an Angular component, so the AOT story harness cannot compose it; mock-app.spec.ts covers the same page',
};

// The pages of the harness take over a second to render in jsdom, the default wait of a `play`.
configure({ asyncUtilTimeout: 8000 });

describe('stories', () => {
  it('names only stories that exist in the list of those that need a browser', () => {
    const all = Object.entries(FILES).flatMap(([file, module]) => Object.keys(module).map((name) => `${file}#${name}`));
    expect(Object.keys(NEEDS_BROWSER).filter((key) => !all.includes(key))).toEqual([]);
  });

  it('mounts every story file of the repository', () => {
    const found = [
      'src/ui',
      'src/frontend/src/app/pages',
      ...readdirSync(join(ROOT, 'plugins')).map((plugin) => `plugins/${plugin}/src/ui`),
    ].flatMap((folder) => storyFiles(folder));
    expect(found.sort()).toEqual(Object.keys(FILES).sort());
  });

  for (const [file, module] of Object.entries(FILES)) {
    describe(file, () => {
      for (const [name, story] of Object.entries(composeStories(module as never, {}, compose as never))) {
        const reason = NEEDS_BROWSER[`${file}#${name}`];
        it.skipIf(reason !== undefined)(reason ? `${name} (needs a browser: ${reason})` : name, async () => {
          await (story as { run: () => Promise<void> }).run();
          expect(errors).toEqual([]);
        });
      }
    });
  }
});
