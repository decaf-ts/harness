import type { Meta, StoryObj } from '@storybook/angular-vite';
import { applicationConfig } from '@storybook/angular-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { NEVER, firstValueFrom, of, throwError } from 'rxjs';
import { HarnessWorkspaceFilesTab } from './tab.component';
import { DcfThemeToggleButtonComponent } from '@decaf-ts/for-angular';
import { directoryResult } from '../../../../../../src/ui/harness/testing/harness-fixtures';
import { darkModeTemplate } from '@harness/stories/dark-mode';
import { getStoryMeta } from '@harness/stories/story-meta';
import { createHarnessStoryApi } from '@harness/stories/harness-story-data';
import type { HarnessUiApi, WorkspaceDirectoryEntry } from '@harness/ui';
import { WORKSPACE_FILES_TRANSPORT } from '../../transport/workspace.transport';
import { WORKSPACE_FILES_CHAT } from '../../transport/chat';
import { WORKSPACE_FILES_EXTRAS } from '../../transport/extras.transport';
import { WorkspaceFilesRequestError } from '../../../shared/workspace-files';

/**
 * @module stories/harness-workspace-files-tab
 * @description Storybook stories for `HarnessWorkspaceFilesTab` (`ngx-decaf-harness-workspace-files-tab`).
 * @summary Covers the `workspaceId` input and `fileSelected` output, the directory tree with
 * folder expansion and collapse, the inline preview and its close action, the no-workspace,
 * loading, empty and error states, the preview error and the closing `Dark mode` story.
 */

/** Providers of the files tab transport and extras, backed by the story fixtures. */
function workspaceProviders(
  overrides: Partial<HarnessUiApi> = {},
  apps: readonly { id: string; name: string; kind: string; icon: null }[] = [],
  search?: (workspaceId: string, query: { query: string }) => Promise<{
    query: string;
    matches: { path: string; type: 'file' | 'directory' }[];
    count: number;
    truncated: boolean;
    incomplete: boolean;
  }>
) {
  const api = createHarnessStoryApi(overrides);
  const list = async (workspaceId: string, path: string) => {
    const result = await firstValueFrom(api.workspaceFiles(workspaceId, { path }));
    return { path: result.path, entries: result.entries, truncated: result.truncated };
  };
  const transport = {
    list,
    tree: list,
    read: (workspaceId: string, path: string) => firstValueFrom(api.workspaceFile(workspaceId, { path })),
    content: async () => {
      throw new WorkspaceFilesRequestError('not found', 404);
    },
    watch: (_workspaceId: string, _dirs: readonly string[], _handlers: unknown, signal?: AbortSignal) =>
      new Promise<void>((resolve) => {
        if (signal?.aborted) {
          resolve();
          return;
        }
        signal?.addEventListener('abort', () => resolve(), { once: true });
      }),
    apps: async () => ({ apps }),
    settings: async () => ({ pinnedApps: [] }),
    blob: async () => new Blob(),
    download: async () => new Blob(),
    search:
      search ??
      (async (_workspaceId: string, query: { query: string }) => ({
        query: query.query,
        matches: [],
        count: 0,
        truncated: false,
        incomplete: false,
      })),
    reveal: async (_workspaceId: string, path: string) => ({ opened: true, path, action: 'reveal' }),
    launch: async (_workspaceId: string, appId: string) => ({ opened: true, appId }),
    openDefault: async (_workspaceId: string, path: string) => ({ opened: true, path, action: 'open' }),
    create: async (_workspaceId: string, path: string, kind: string) => ({ path, kind }),
    rename: async (_workspaceId: string, path: string, name: string) => ({
      path: path.includes('/') ? `${path.slice(0, path.lastIndexOf('/') + 1)}${name}` : name,
    }),
    remove: async (_workspaceId: string, path: string) => ({ path }),
    upload: async (_workspaceId: string, path: string) => ({ path, size: 1 }),
    save: async (_workspaceId: string, path: string) => ({ path, version: 'v1', size: 0 }),
    saveSetting: async () => ({ pinnedApps: [] }),
  };
  return [
    { provide: WORKSPACE_FILES_TRANSPORT, useValue: transport },
    { provide: WORKSPACE_FILES_EXTRAS, useValue: { list: async () => [], file: async () => new Blob([]) } },
  ];
}

const meta: Meta<HarnessWorkspaceFilesTab> = {
  title: 'Libraries/Harness/Workspace Files Tab',
  component: HarnessWorkspaceFilesTab,
  ...getStoryMeta([DcfThemeToggleButtonComponent], workspaceProviders(), {
    argTypes: {
      workspaceId: { control: 'text', description: 'Workspace whose directory tree is listed' },
    },
    args: {
      workspaceId: 'ws-ops',
      fileSelected: fn(),
    },
  }),
};

export default meta;
type Story = StoryObj<HarnessWorkspaceFilesTab>;

function entryButton(canvasElement: HTMLElement, label: string): HTMLButtonElement | null {
  const entry = Array.from(canvasElement.querySelectorAll('[data-testid="workspace-files-entry"]')).find((element) =>
    (element.textContent ?? '').includes(label)
  );
  return entry?.querySelector('button') ?? null;
}

export const Default: Story = {};

export const DirectoryNavigation: Story = {
  name: 'Directory navigation',
  play: async ({ canvasElement }) => {
    const docs = await waitFor(() => {
      const button = entryButton(canvasElement, 'docs');
      expect(button).not.toBeNull();
      return button as HTMLButtonElement;
    });
    await userEvent.click(docs);
    const runbook = await waitFor(() => {
      const button = entryButton(canvasElement, 'runbook.md');
      expect(button).not.toBeNull();
      return button as HTMLButtonElement;
    });
    await userEvent.click(runbook);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-testid="workspace-files-file-view"]')?.textContent).toContain(
        'Incident runbook'
      )
    );
  },
};

export const FileSelected: Story = {
  name: 'File selected',
  play: async ({ canvasElement, args }) => {
    const readme = await waitFor(() => {
      const button = entryButton(canvasElement, 'README.md');
      expect(button).not.toBeNull();
      return button as HTMLButtonElement;
    });
    await userEvent.click(readme);
    await waitFor(() => {
      expect(args.fileSelected).toHaveBeenCalledWith({
        name: 'README.md',
        path: 'README.md',
        type: 'file',
      });
      expect(canvasElement.querySelector('[data-testid="workspace-files-file-view"]')).not.toBeNull();
    });
    await userEvent.click(canvasElement.querySelector('[data-testid="workspace-files-file-close"] button') as HTMLButtonElement);
    await waitFor(() => expect(canvasElement.querySelector('[data-testid="workspace-files-file-view"]')).toBeNull());
  },
};

export const PreviewError: Story = {
  name: 'Preview error',
  decorators: [
    applicationConfig({
      providers: workspaceProviders({
        workspaceFile: () => throwError(() => new globalThis.Error('File preview unavailable.')),
      }),
    }),
  ],
  play: async ({ canvasElement }) => {
    const readme = await waitFor(() => {
      const button = entryButton(canvasElement, 'README.md');
      expect(button).not.toBeNull();
      return button as HTMLButtonElement;
    });
    await userEvent.click(readme);
    await waitFor(() => {
      const alert = canvasElement.querySelector('[data-testid="workspace-files-file-error"]');
      expect(alert?.textContent).toContain('File preview unavailable.');
    });
  },
};

export const NoWorkspace: Story = {
  name: 'No workspace',
  args: { workspaceId: null },
};

export const Loading: Story = {
  name: 'Loading',
  decorators: [
    applicationConfig({
      providers: workspaceProviders({ workspaceFiles: () => NEVER }),
    }),
  ],
};

export const Error: Story = {
  name: 'Error',
  decorators: [
    applicationConfig({
      providers: workspaceProviders({
        workspaceFiles: () => throwError(() => new globalThis.Error('Files unavailable.')),
      }),
    }),
  ],
};

export const Empty: Story = {
  name: 'Empty',
  decorators: [
    applicationConfig({
      providers: workspaceProviders({ workspaceFiles: () => of(directoryResult({ path: '.', entries: [] })) }),
    }),
  ],
};

const DEEP_DEPTH = 14;
const LONG_FILE_NAME =
  'a-very-long-file-name-that-never-fits-inside-the-narrow-tree-panel-of-the-right-side-bar.ts';
const LONG_FOLDER_NAME = 'a-very-long-folder-name-that-never-fits-inside-the-narrow-tree-panel';
const DEEP_PATH = (level: number): string =>
  Array.from({ length: level }, (_, index) => `deep-folder-level-${index + 1}`).join('/');
const DEEP_LEAF_PATH = DEEP_PATH(DEEP_DEPTH);
const DEEP_LINK_PATH = `${DEEP_LEAF_PATH}/linked-file.ts`;

type DeepEntry = WorkspaceDirectoryEntry & { link?: boolean };

const DEEP_TREE: Record<string, DeepEntry[]> = (() => {
  const tree: Record<string, DeepEntry[]> = { '.': [] };
  for (let level = 1; level <= DEEP_DEPTH; level += 1) {
    const parent = level === 1 ? '.' : DEEP_PATH(level - 1);
    const path = DEEP_PATH(level);
    tree[parent] = [...(tree[parent] ?? []), { name: `deep-folder-level-${level}`, path, type: 'directory' }];
  }
  tree[DEEP_LEAF_PATH] = [
    { name: LONG_FILE_NAME, path: `${DEEP_LEAF_PATH}/${LONG_FILE_NAME}`, type: 'file' },
    { name: 'linked-file.ts', path: DEEP_LINK_PATH, type: 'file', link: true },
    {
      name: 'a-very-long-linked-file-name-that-never-fits-inside-the-narrow-tree-panel.ts',
      path: `${DEEP_LEAF_PATH}/a-very-long-linked-file-name-that-never-fits-inside-the-narrow-tree-panel.ts`,
      type: 'file',
      link: true,
    },
  ];
  tree['.'] = [
    ...tree['.'],
    { name: LONG_FOLDER_NAME, path: LONG_FOLDER_NAME, type: 'directory' },
    { name: LONG_FILE_NAME, path: LONG_FILE_NAME, type: 'file' },
  ];
  return tree;
})();

/** Deep folders and long names, with open-with applications for the root menu. */
export const DeepNames: Story = {
  name: 'Deep names',
  decorators: [
    applicationConfig({
      providers: [
        ...workspaceProviders(
          {
            workspaceFiles: (_workspaceId: string, query: { path?: string } = {}) =>
              of(
                directoryResult({
                  path: query.path ?? '.',
                  depth: 1,
                  entries: DEEP_TREE[query.path ?? '.'] ?? [],
                  truncated: false,
                })
              ),
          },
          [
            { id: 'code', name: 'Visual Studio Code', kind: 'editor', icon: null },
            { id: 'files', name: 'Files', kind: 'file-manager', icon: null },
          ],
          async (_workspaceId, query) => ({
            query: query.query,
            matches: LONG_FILE_NAME.includes(query.query.trim())
              ? [{ path: LONG_FILE_NAME, type: 'file' as const }]
              : [],
            count: LONG_FILE_NAME.includes(query.query.trim()) ? 1 : 0,
            truncated: false,
            incomplete: false,
          })
        ),
        { provide: WORKSPACE_FILES_CHAT, useValue: { addReference: () => undefined } },
      ],
    }),
  ],
  play: async ({ canvasElement }) => {
    for (let level = 1; level <= DEEP_DEPTH; level += 1) {
      const path = DEEP_PATH(level);
      const host = await waitFor(() => {
        const row = canvasElement.querySelector<HTMLElement>(
          `[data-testid="workspace-files-entry"][data-path="${path}"]`
        );
        expect(row).not.toBeNull();
        return row as HTMLElement;
      });
      await userEvent.click(host.querySelector('button') as HTMLButtonElement);
    }
    await waitFor(() =>
      expect(
        canvasElement.querySelector(`[data-testid="workspace-files-entry"][data-path="${DEEP_LINK_PATH}"]`)
      ).not.toBeNull()
    );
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
      '<ngx-decaf-harness-workspace-files-tab [workspaceId]="workspaceId"></ngx-decaf-harness-workspace-files-tab>',
      'Workspace Files Tab Theme Colors'
    ).template,
  }),
};
