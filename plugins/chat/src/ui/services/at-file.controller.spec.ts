/**
 * @module harness-chat/ui/services/at-file.controller.spec
 * @summary The `@` file search of the composer on a chat with a host written in the test.
 */
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessComposerInsertService, HARNESS_PROVIDERS_API } from '@decaf-ts/harness-core/ui/common';
import { scanAgentCalls } from '@decaf-ts/harness/shared';
import { setupChat } from '../components/chat/testing';
import { HARNESS_CHAT_AGENTS, type HarnessChatAgent, type HarnessChatAgentsSource } from '../tokens/agent-mentions.tokens';

const agents: HarnessChatAgent[] = [
  { callName: 'reviewer', name: 'Reviewer', description: 'Reviews changes' },
  { callName: 'ops-helper', name: 'Ops Helper', description: 'Handles operations' },
];

function agentSource(list: readonly HarnessChatAgent[] = agents, fails = false): HarnessChatAgentsSource {
  const current = signal<readonly HarnessChatAgent[]>([]);
  const loaded = signal(false);
  return {
    agents: current.asReadonly(),
    loaded: loaded.asReadonly(),
    load: vi.fn(async () => {
      if (fails) throw new Error('agents unavailable');
      current.set(list);
      loaded.set(true);
      return list;
    }),
    bind: vi.fn(() => () => undefined),
  };
}


function controllableAgentSource(loader: () => Promise<readonly HarnessChatAgent[]>) {
  const current = signal<readonly HarnessChatAgent[]>([]);
  const loaded = signal(false);
  const load = vi.fn(async () => {
    const list = await loader();
    current.set(list);
    loaded.set(true);
    return list;
  });
  const source: HarnessChatAgentsSource = {
    agents: current.asReadonly(),
    loaded: loaded.asReadonly(),
    load,
    bind: vi.fn(() => () => undefined),
  };
  return { source, load, current, loaded };
}

describe('DcfHarnessChatAtFileController', () => {
  let chat: Awaited<ReturnType<typeof setupChat>>;
  const picker = () => chat.root().querySelector('[data-testid="harness-at-file-picker"]');
  const selected = () =>
    chat.root().querySelector('[data-testid^="harness-at-file-picker-option-"][aria-selected="true"]')?.textContent?.trim();

  beforeEach(async () => {
    vi.clearAllMocks();
    chat = await setupChat({
      fn: vi.fn,
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockResolvedValue({
          files: [
            { relative: 'a.ts', kind: 'file', name: 'a.ts' },
            { relative: 'b.ts', kind: 'file', name: 'b.ts' },
          ],
          truncated: false,
        });
      },
    });
  });

  afterEach(() => chat.destroy());

  it('C66 offers the agents above the files', async () => {
    chat.destroy();
    chat = await setupChat({
      fn: vi.fn,
      providers: [{ provide: HARNESS_CHAT_AGENTS, useValue: agentSource() }],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockResolvedValue({
          files: [
            { relative: 'a.ts', kind: 'file', name: 'a.ts' },
            { relative: 'ops.ts', kind: 'file', name: 'ops.ts' },
          ],
          truncated: false,
        });
      },
    });
    const rows = () =>
      Array.from(chat.root().querySelectorAll<HTMLElement>('[role="option"]')).map((row) => ({
        kind: row.dataset['kind'],
        name: row.textContent?.trim() ?? '',
      }));
    chat.type('@');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(rows().length).toBeGreaterThan(0);
    });
    expect(rows().slice(0, 2).map((row) => row.kind)).toEqual(['agent', 'agent']);
    expect(rows().slice(2).every((row) => row.kind !== 'agent')).toBe(true);
    expect(chat.root().querySelector('[data-testid="harness-at-file-picker-agents-heading"]')).not.toBeNull();
    expect(chat.root().querySelector('[data-testid="harness-at-file-picker-files-heading"]')).not.toBeNull();

    chat.type('@rev');
    await chat.flush();
    await chat.flush();
    expect(rows().map((row) => row.kind)).toEqual(['agent']);
    chat.key('Enter');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@agent:reviewer ');
    });

    chat.type('@helper');
    await chat.flush();
    await chat.flush();
    chat.key('Tab');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@agent:ops-helper ');
    });

    chat.type('@rev');
    await chat.flush();
    await chat.flush();
    chat.root().querySelector<HTMLElement>('[role="option"][data-kind="agent"]')!.click();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@agent:reviewer ');
    });
  });

  it('C66 keeps the agents when the files are off and keeps files alone without agents', async () => {
    chat.destroy();
    chat = await setupChat({
      fn: vi.fn,
      providers: [{ provide: HARNESS_CHAT_AGENTS, useValue: agentSource() }],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: false });
      },
    });
    await chat.flush();
    await chat.flush();
    chat.type('@');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.root().querySelector('[data-testid="harness-at-file-picker-agents-heading"]')).not.toBeNull();
    });
    expect(chat.root().querySelector('[data-testid="harness-at-file-picker-files-heading"]')).toBeNull();
    expect(chat.host.loadFileIndex).not.toHaveBeenCalled();

    chat.destroy();
    chat = await setupChat({
      fn: vi.fn,
      providers: [{ provide: HARNESS_CHAT_AGENTS, useValue: agentSource(agents, true) }],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockResolvedValue({
          files: [{ relative: 'a.ts', kind: 'file', name: 'a.ts' }],
          truncated: false,
        });
      },
    });
    await chat.flush();
    await chat.flush();
    chat.type('@');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.root().querySelector('[data-kind="file"]')).not.toBeNull();
    });
    expect(chat.root().querySelector('[data-testid="harness-at-file-picker-agents-heading"]')).toBeNull();
    expect(chat.root().querySelector('[data-testid="harness-at-file-picker-files-heading"]')).toBeNull();
    expect(chat.root().querySelector('[data-kind="agent"]')).toBeNull();
  });

  it('reads the agents again when the menu opens, keeps the old list meanwhile and drops a removed agent', async () => {
    chat.destroy();
    let list: HarnessChatAgent[] = [{ callName: 'reviewer', name: 'Reviewer' }];
    let gate = Promise.resolve();
    let gated = false;
    let release: () => void = () => undefined;
    const { source, load } = controllableAgentSource(async () => {
      if (gated) await gate;
      return list;
    });
    const agentRows = () =>
      Array.from(chat.root().querySelectorAll<HTMLElement>('[role="option"][data-kind="agent"]')).map(
        (row) => row.textContent?.trim() ?? ''
      );
    chat = await setupChat({
      fn: vi.fn,
      providers: [{ provide: HARNESS_CHAT_AGENTS, useValue: source }],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockResolvedValue({
          files: [{ relative: 'README.md', kind: 'file', name: 'README.md' }],
          truncated: false,
        });
      },
    });
    await chat.flush();
    await chat.flush();
    const before = load.mock.calls.length;
    list = [];
    gated = true;
    gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    chat.type('@rev');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(load).toHaveBeenCalledTimes(before + 1);
    });
    expect(agentRows().some((text) => text.includes('Reviewer'))).toBe(true);
    release();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(agentRows()).toEqual([]);
    });
    chat.type('Look @agent:reviewer now');
    await chat.flush();
    await chat.flush();
    expect(chat.root().querySelector('[data-testid="composer-mention-layer"] [data-mention-agent]')).toBeNull();
    expect(chat.textarea().value).toBe('Look @agent:reviewer now');
  });

  it('offers a first agent created after the chat was opened when the menu opens again', async () => {
    chat.destroy();
    let list: HarnessChatAgent[] = [];
    const { source } = controllableAgentSource(async () => list);
    const agentRows = () =>
      Array.from(chat.root().querySelectorAll<HTMLElement>('[role="option"][data-kind="agent"]')).map(
        (row) => row.textContent?.trim() ?? ''
      );
    chat = await setupChat({
      fn: vi.fn,
      providers: [{ provide: HARNESS_CHAT_AGENTS, useValue: source }],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockResolvedValue({
          files: [{ relative: 'a.ts', kind: 'file', name: 'a.ts' }],
          truncated: false,
        });
      },
    });
    await chat.flush();
    await chat.flush();
    chat.type('@');
    await chat.flush();
    await chat.flush();
    chat.key('Escape');
    await chat.flush();
    list = [{ callName: 'reviewer', name: 'Reviewer' }];
    chat.type('@');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(agentRows().some((text) => text.includes('Reviewer'))).toBe(true);
    });
  });

  it('asks again for a failed agent list only when the menu opens', async () => {
    chat.destroy();
    const load = vi.fn(async () => {
      throw new Error('agents unavailable');
    });
    const source: HarnessChatAgentsSource = {
      agents: signal<readonly HarnessChatAgent[]>([]).asReadonly(),
      loaded: signal(false).asReadonly(),
      load,
      bind: vi.fn(() => () => undefined),
    };
    chat = await setupChat({
      fn: vi.fn,
      providers: [{ provide: HARNESS_CHAT_AGENTS, useValue: source }],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockResolvedValue({
          files: [{ relative: 'a.ts', kind: 'file', name: 'a.ts' }],
          truncated: false,
        });
      },
    });
    await chat.flush();
    await chat.flush();
    const initial = load.mock.calls.length;
    chat.type('@');
    await chat.flush();
    await chat.flush();
    expect(load).toHaveBeenCalledTimes(initial + 1);
    chat.type('@r');
    await chat.flush();
    chat.type('@re');
    await chat.flush();
    chat.type('@rev');
    await chat.flush();
    expect(load).toHaveBeenCalledTimes(initial + 1);
    chat.key('Escape');
    await chat.flush();
    chat.type('@');
    await chat.flush();
    await chat.flush();
    expect(load).toHaveBeenCalledTimes(initial + 2);
  });

  it('asks again for a failed file list only when the menu opens', async () => {
    chat.host.loadFileIndex.mockRejectedValue(new Error('no index'));
    chat.type('@');
    await chat.flush();
    await chat.flush();
    expect(chat.host.loadFileIndex).toHaveBeenCalledTimes(1);
    chat.type('@r');
    await chat.flush();
    chat.type('@re');
    await chat.flush();
    chat.type('@rev');
    await chat.flush();
    expect(chat.host.loadFileIndex).toHaveBeenCalledTimes(1);
    chat.key('Escape');
    await chat.flush();
    chat.type('@');
    await chat.flush();
    await chat.flush();
    expect(chat.host.loadFileIndex).toHaveBeenCalledTimes(2);
  });

  it('picks a file by name over an agent found only by its description', async () => {
    chat.destroy();
    chat = await setupChat({
      fn: vi.fn,
      providers: [
        {
          provide: HARNESS_CHAT_AGENTS,
          useValue: agentSource([
            { callName: 'auditor', name: 'Auditor', description: 'Reads the code and tests it' },
          ]),
        },
      ],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockResolvedValue({
          files: [
            { relative: 'README.md', kind: 'file', name: 'README.md' },
            { relative: 'src/test.ts', kind: 'file', name: 'test.ts' },
          ],
          truncated: false,
        });
      },
    });
    await chat.flush();
    await chat.flush();
    const active = () =>
      chat.root().querySelector<HTMLElement>('[role="option"][aria-selected="true"]');
    chat.type('@read');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(active()?.dataset['kind']).toBe('file');
    });
    expect(active()?.textContent).toContain('README.md');
    chat.key('Enter');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@README.md ');
    });
    chat.type('@test');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(active()?.dataset['kind']).toBe('file');
    });
    expect(active()?.textContent).toContain('test.ts');
    chat.key('Enter');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@src/test.ts ');
    });
  });

  it('ranks exact over prefix and prefers a file when the name match ties', async () => {
    const again = async (list: HarnessChatAgent[], files: { relative: string; kind: 'file'; name: string }[]) => {
      chat.destroy();
      chat = await setupChat({
        fn: vi.fn,
        providers: [{ provide: HARNESS_CHAT_AGENTS, useValue: agentSource(list) }],
        host: (host) => {
          host.loadFileSettings.mockResolvedValue({ enabled: true });
          host.loadFileIndex.mockResolvedValue({ files, truncated: false });
        },
      });
      await chat.flush();
      await chat.flush();
    };
    const active = () =>
      chat.root().querySelector<HTMLElement>('[role="option"][aria-selected="true"]');

    await again([{ callName: 'release', name: 'Release' }], [
      { relative: 'release.ts', kind: 'file', name: 'release.ts' },
      { relative: 'note.txt', kind: 'file', name: 'note.txt' },
    ]);
    chat.type('@release');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(active()?.dataset['kind']).toBe('agent');
    });

    await again([{ callName: 'release', name: 'Release' }], [
      { relative: 'release', kind: 'file', name: 'release' },
      { relative: 'release.ts', kind: 'file', name: 'release.ts' },
      { relative: 'note.txt', kind: 'file', name: 'note.txt' },
    ]);
    chat.type('@release');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(active()?.dataset['kind']).toBe('file');
    });
    expect(active()?.textContent).toContain('release');

    await again([{ callName: 'the-auditor', name: 'The Auditor' }], [
      { relative: 'auditor.ts', kind: 'file', name: 'auditor.ts' },
      { relative: 'note.txt', kind: 'file', name: 'note.txt' },
    ]);
    chat.type('@audit');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(active()?.dataset['kind']).toBe('file');
    });
    expect(active()?.textContent).toContain('auditor.ts');
  });

  it('keeps the chosen row when the agents arrive while the files are shown', async () => {
    chat.destroy();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { source } = controllableAgentSource(async () => {
      await gate;
      return [{ callName: 'ops-helper', name: 'Ops Helper' }];
    });
    chat = await setupChat({
      fn: vi.fn,
      providers: [{ provide: HARNESS_CHAT_AGENTS, useValue: source }],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockResolvedValue({
          files: [
            { relative: 'a.ts', kind: 'file', name: 'a.ts' },
            { relative: 'reader.ts', kind: 'file', name: 'reader.ts' },
          ],
          truncated: false,
        });
      },
    });
    await chat.flush();
    chat.type('@');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.root().querySelectorAll('[role="option"][data-kind="file"]').length).toBe(2);
    });
    chat.key('ArrowDown');
    await chat.flush();
    expect(selected()).toContain('reader.ts');
    release();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.root().querySelector('[role="option"][data-kind="agent"]')).not.toBeNull();
    });
    expect(selected()).toContain('reader.ts');
  });

  it('waits for the files on Tab while loading unless the person moved to an agent', async () => {
    chat.destroy();
    let releaseIndex: (value: { files: { relative: string; kind: 'file'; name: string }[]; truncated: boolean }) => void =
      () => undefined;
    chat = await setupChat({
      fn: vi.fn,
      providers: [
        {
          provide: HARNESS_CHAT_AGENTS,
          useValue: agentSource([{ callName: 'auditor', name: 'Auditor', description: 'Reads code' }]),
        },
      ],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockReturnValue(
          new Promise((resolve) => {
            releaseIndex = resolve;
          })
        );
      },
    });
    await chat.flush();
    await chat.flush();
    chat.type('@read');
    await chat.flush();
    chat.key('Tab');
    await chat.flush();
    expect(chat.textarea().value).toBe('@read');
    releaseIndex({
      files: [{ relative: 'README.md', kind: 'file', name: 'README.md' }],
      truncated: false,
    });
    await vi.waitFor(async () => {
      await chat.flush();
      expect(selected()).toContain('README.md');
    });
    chat.key('Tab');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@README.md ');
    });

    chat.destroy();
    let releaseAgentsFile: (value: { files: { relative: string; kind: 'file'; name: string }[]; truncated: boolean }) => void =
      () => undefined;
    chat = await setupChat({
      fn: vi.fn,
      providers: [
        {
          provide: HARNESS_CHAT_AGENTS,
          useValue: agentSource([
            { callName: 'auditor', name: 'Auditor', description: 'Reads code' },
            { callName: 'ops-helper', name: 'Ops Helper', description: 'Reads operations' },
          ]),
        },
      ],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockReturnValue(
          new Promise((resolve) => {
            releaseAgentsFile = resolve;
          })
        );
      },
    });
    await chat.flush();
    await chat.flush();
    chat.type('@read');
    await chat.flush();
    chat.key('ArrowDown');
    await chat.flush();
    expect(selected()).toContain('Ops Helper');
    chat.key('Tab');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@agent:ops-helper ');
    });
    releaseAgentsFile({ files: [], truncated: false });
    await chat.flush();
  });

  it('with only @ typed shows the agents first and chooses the first row', async () => {
    chat.destroy();
    chat = await setupChat({
      fn: vi.fn,
      providers: [
        {
          provide: HARNESS_CHAT_AGENTS,
          useValue: agentSource([
            { callName: 'reviewer', name: 'Reviewer' },
            { callName: 'ops-helper', name: 'Ops Helper' },
          ]),
        },
      ],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockResolvedValue({
          files: [{ relative: 'README.md', kind: 'file', name: 'README.md' }],
          truncated: false,
        });
      },
    });
    await chat.flush();
    await chat.flush();
    chat.type('@');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(selected()).toContain('Reviewer');
    });
    chat.key('Enter');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@agent:reviewer ');
    });
  });

  it('waits on Enter and Tab while the files load unless the person moved to an agent', async () => {
    chat.destroy();
    let releaseIndex: (value: { files: { relative: string; kind: 'file'; name: string }[]; truncated: boolean }) => void =
      () => undefined;
    chat = await setupChat({
      fn: vi.fn,
      providers: [
        {
          provide: HARNESS_CHAT_AGENTS,
          useValue: agentSource([{ callName: 'auditor', name: 'Auditor', description: 'Reads the code' }]),
        },
      ],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockReturnValue(
          new Promise((resolve) => {
            releaseIndex = resolve;
          })
        );
      },
    });
    await chat.flush();
    await chat.flush();
    chat.type('@read');
    await chat.flush();
    expect(selected()).toContain('Auditor');
    chat.key('Enter');
    await new Promise((resolve) => setTimeout(resolve, 120));
    await chat.flush();
    expect(chat.textarea().value).toBe('@read');
    expect(chat.host.sendMessage).not.toHaveBeenCalled();
    chat.key('Tab');
    await chat.flush();
    expect(chat.textarea().value).toBe('@read');
    releaseIndex({
      files: [{ relative: 'README.md', kind: 'file', name: 'README.md' }],
      truncated: false,
    });
    await vi.waitFor(async () => {
      await chat.flush();
      expect(selected()).toContain('README.md');
    });
    chat.key('Enter');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@README.md ');
    });

    chat.destroy();
    let releaseEmptyIndex: (value: { files: never[]; truncated: boolean }) => void = () => undefined;
    chat = await setupChat({
      fn: vi.fn,
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockReturnValue(
          new Promise((resolve) => {
            releaseEmptyIndex = resolve;
          })
        );
      },
    });
    await chat.flush();
    await chat.flush();
    chat.type('@read');
    await chat.flush();
    chat.key('Enter');
    await new Promise((resolve) => setTimeout(resolve, 120));
    await chat.flush();
    expect(chat.textarea().value).toBe('@read');
    expect(chat.host.sendMessage).not.toHaveBeenCalled();
    releaseEmptyIndex({ files: [], truncated: false });
    await chat.flush();

    chat.destroy();
    let releaseMovedIndex: (value: { files: never[]; truncated: boolean }) => void = () => undefined;
    chat = await setupChat({
      fn: vi.fn,
      providers: [
        {
          provide: HARNESS_CHAT_AGENTS,
          useValue: agentSource([
            { callName: 'auditor', name: 'Auditor', description: 'Reads code' },
            { callName: 'ops-helper', name: 'Ops Helper', description: 'Reads operations' },
          ]),
        },
      ],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockReturnValue(
          new Promise((resolve) => {
            releaseMovedIndex = resolve;
          })
        );
      },
    });
    await chat.flush();
    await chat.flush();
    chat.type('@read');
    await chat.flush();
    chat.key('ArrowDown');
    await chat.flush();
    expect(selected()).toContain('Ops Helper');
    chat.key('Enter');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@agent:ops-helper ');
    });
    releaseMovedIndex({ files: [], truncated: false });
    await chat.flush();
  });

  it('pastes an address without a hidden marker and keeps every pasted agent plain', async () => {
    chat.destroy();
    chat = await setupChat({
      fn: vi.fn,
      providers: [{ provide: HARNESS_CHAT_AGENTS, useValue: agentSource() }],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: false });
      },
    });
    await chat.flush();
    await chat.flush();
    const composer = chat.root().querySelector('[data-testid="workspace-composer"]')!;
    const pasted = [
      '@agent:reviewer',
      '(@agent:reviewer)',
      '_@agent:reviewer_',
      '-@agent:reviewer',
      'step 1.@agent:reviewer',
      'see me@agent:reviewer',
      'me@x.com',
    ].join(' | ');
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => pasted },
    });
    composer.dispatchEvent(event);
    await chat.flush();
    await chat.flush();
    expect(chat.textarea().value).toBe(
      [
        '@\u2060agent:reviewer',
        '(@\u2060agent:reviewer)',
        '_@\u2060agent:reviewer_',
        '-@\u2060agent:reviewer',
        'step 1.@\u2060agent:reviewer',
        'see me@\u2060agent:reviewer',
        'me@x.com',
      ].join(' | ')
    );
    expect(scanAgentCalls(chat.textarea().value)).toEqual([]);
    expect(chat.root().querySelector('[data-testid="composer-mention-layer"] [data-mention-agent]')).toBeNull();
  });

  it('C68 no agents for a program with its own tools', async () => {
    chat.destroy();
    chat = await setupChat({
      fn: vi.fn,
      providers: [
        { provide: HARNESS_CHAT_AGENTS, useValue: agentSource() },
        {
          provide: HARNESS_PROVIDERS_API,
          useValue: {
            aiProviders: vi.fn(async () => [
              { id: 'claude-cli', label: 'Claude Code', models: ['model'], ownTools: true },
            ]),
            providerDefault: vi.fn(async () => null),
            setProviderDefault: vi.fn(),
          },
        },
      ],
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockResolvedValue({
          files: [{ relative: 'a.ts', kind: 'file', name: 'a.ts' }],
          truncated: false,
        });
        host.selectedModel.set({ id: 'model', name: 'model', providerId: 'claude-cli', provider: 'Claude Code' });
      },
    });
    await chat.flush();
    await chat.flush();
    chat.type('@');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.root().querySelector('[data-kind="file"]')).not.toBeNull();
    });
    expect(chat.root().querySelector('[data-testid="harness-at-file-picker-agents-heading"]')).toBeNull();
    expect(chat.root().querySelector('[data-kind="agent"]')).toBeNull();
  });

  it('C30 the file search works with the keyboard', async () => {
    chat.type('@');
    await chat.flush();
    await chat.flush();
    expect(picker()).not.toBeNull();
    expect(chat.host.loadFileIndex).toHaveBeenCalledExactlyOnceWith('new-session');
    const first = selected();
    chat.key('ArrowDown');
    await chat.flush();
    expect(selected()).not.toBe(first);
    chat.key('ArrowUp');
    await chat.flush();
    expect(selected()).toBe(first);
    chat.key('Escape');
    await chat.flush();
    await vi.waitFor(async () => {
      await chat.flush();
      expect(picker()).toBeNull();
    });
    chat.type('@b');
    await chat.flush();
    chat.key('Enter');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@b.ts ');
    });
    expect(chat.host.sendMessage).not.toHaveBeenCalled();
  });

  it('asks the default place when the session is not known yet', async () => {
    chat.host.loadFileIndex.mockRejectedValueOnce(new Error('Unknown session'));
    chat.type('@');
    await chat.flush();
    await chat.flush();
    expect(chat.host.loadFileIndex.mock.calls).toEqual([['new-session'], []]);
  });

  it('keeps the picker closed when the page offers no file search', async () => {
    chat.destroy();
    chat = await setupChat({ fn: vi.fn });
    chat.type('@');
    await chat.flush();
    expect(picker()).toBeNull();
    expect(chat.host.loadFileIndex).not.toHaveBeenCalled();
  });

  it('drills into a highlighted folder with Tab, accepts a file with Tab and keeps Shift+Tab and ArrowRight', async () => {
    chat.host.loadFileIndex.mockResolvedValue({
      files: [
        { relative: 'src', kind: 'dir', name: 'src' },
        { relative: 'src/a.ts', kind: 'file', name: 'a.ts' },
      ],
      truncated: false,
    });
    chat.type('@src');
    await chat.flush();
    await chat.flush();
    expect(picker()).not.toBeNull();
    expect(selected()).toMatch(/^src/);

    chat.key('Tab');
    await chat.flush();
    await chat.flush();
    expect(chat.textarea().value).toBe('@src/');
    expect(picker()).not.toBeNull();

    chat.type('@src/a');
    await chat.flush();
    await chat.flush();
    expect(selected()).toMatch(/^a\.ts/);
    chat.key('Tab');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@src/a.ts ');
    });

    chat.type('@src');
    await chat.flush();
    await chat.flush();
    chat.textarea().dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    await vi.waitFor(async () => {
      await chat.flush();
      expect(picker()).toBeNull();
    });

    chat.type('@src');
    await chat.flush();
    await chat.flush();
    chat.key('ArrowRight');
    await chat.flush();
    expect(chat.textarea().value).toBe('@src/');
  });

  it('colours known mentions without chips and opens a file on a click', async () => {
    chat.host.loadFileIndex.mockResolvedValue({
      files: [
        { relative: 'README.md', kind: 'file', name: 'README.md' },
        { relative: 'src/wiki', kind: 'dir', name: 'wiki' },
      ],
      truncated: false,
    });
    const openFile = vi.fn();
    const insert = chat.fixture.debugElement.injector.get(DcfHarnessComposerInsertService);
    const dispose = insert.registerFileOpener(openFile);
    chat.type('Explica @README.md e @README.md e @src/wiki/ e @missing.ts ');
    await chat.flush();
    await chat.flush();
    const chips = () => Array.from(chat.root().querySelectorAll<HTMLElement>('[data-testid="composer-chips"] ngx-decaf-harness-chat-reference-chip'));
    expect(chips()).toEqual([]);
    const layerTokens = Array.from(chat.root().querySelectorAll<HTMLElement>('[data-testid="composer-mention-layer"] [data-mention-path]'));
    expect(layerTokens.map((token) => token.dataset['mentionPath'])).toEqual(['README.md', 'README.md', 'src/wiki']);

    const token = layerTokens[0]!;
    const folder = layerTokens[2]!;
    const rect = { left: 0, top: 0, right: 80, bottom: 20, width: 80, height: 20, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    token.getClientRects = () => [rect] as unknown as DOMRectList;
    folder.getClientRects = () => [rect] as unknown as DOMRectList;
    const textarea = chat.textarea();
    textarea.setSelectionRange(0, 0);
    textarea.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 10, detail: 1, button: 0 }));
    await chat.flush();
    expect(openFile).toHaveBeenCalledWith('README.md');

    token.getClientRects = () => [] as unknown as DOMRectList;
    layerTokens[1]!.getClientRects = () => [] as unknown as DOMRectList;
    textarea.setSelectionRange(0, 0);
    textarea.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 10, detail: 1, button: 0 }));
    await chat.flush();
    expect(openFile).toHaveBeenCalledTimes(1);

    chat.type('Explica e depois @src/wiki/ e @missing.ts ');
    await chat.flush();
    expect(
      Array.from(chat.root().querySelectorAll<HTMLElement>('[data-testid="composer-mention-layer"] [data-mention-path]')).map(
        (item) => item.dataset['mentionPath']
      )
    ).toEqual(['src/wiki']);
    dispose();
  });

  it('keeps an attachment chip separate from a mention in the text', async () => {
    chat.host.loadFileIndex.mockResolvedValue({
      files: [{ relative: 'README.md', kind: 'file', name: 'README.md' }],
      truncated: false,
    });
    const insert = chat.fixture.debugElement.injector.get(DcfHarnessComposerInsertService);
    const removed = vi.fn();
    const reference = {
      label: 'README.md',
      fullLabel: 'README.md',
      text: '@README.md',
      rows: [],
      removeRow: () => undefined,
      remove: removed,
    };
    chat.type('Explica @README.md e mais texto ');
    await chat.flush();
    await chat.flush();
    insert.writeReference('', reference);
    await chat.flush();
    const chip = () => chat.root().querySelector<HTMLElement>('[data-testid="composer-chips"] ngx-decaf-harness-chat-reference-chip');
    const mention = () =>
      Array.from(chat.root().querySelectorAll<HTMLElement>('[data-testid="composer-mention-layer"] [data-mention-path]'));
    expect(chip()).not.toBeNull();
    expect(mention().map((token) => token.dataset['mentionPath'])).toEqual(['README.md']);

    chip()!.querySelector<HTMLButtonElement>('[data-testid="composer-reference-remove"] button')!.click();
    await chat.flush();
    expect(chip()).toBeNull();
    expect(removed).toHaveBeenCalledTimes(1);
    expect(chat.textarea().value).toBe('Explica @README.md e mais texto ');
    expect(document.activeElement).toBe(chat.textarea());
    expect(mention()).toHaveLength(1);

    insert.writeReference('', { ...reference, remove: undefined });
    await chat.flush();
    chat.type('Explica e mais texto ');
    await chat.flush();
    expect(chip()).not.toBeNull();
    expect(mention()).toEqual([]);
    expect(chat.textarea().value).toBe('Explica e mais texto ');
  });

  it('loads the index for a restored draft that already has an @path and keeps unknown tokens plain', async () => {
    chat.type('Explica @a.ts e @unknown.ts e ');
    await chat.flush();
    await chat.flush();
    expect(chat.host.loadFileIndex).toHaveBeenCalled();
    const tokens = Array.from(chat.root().querySelectorAll<HTMLElement>('[data-testid="composer-mention-layer"] [data-mention-path]'));
    expect(tokens.map((token) => token.dataset['mentionPath'])).toEqual(['a.ts']);
    expect(chat.root().querySelector('[data-testid="composer-chips"] ngx-decaf-harness-chat-reference-chip')).toBeNull();
  });

  it('widths the picker to the chat column and exposes the active option to the textarea', async () => {
    chat.type('@');
    await chat.flush();
    await chat.flush();
    const host = chat.root().querySelector('ngx-decaf-harness-chat-at-file-picker') as HTMLElement;
    const dock = host.closest('[data-testid="workspace-composer-dock"]');
    expect(dock).not.toBeNull();
    expect(dock!.parentElement!.className).toContain('max-w-[var(--dcf-chat-width,768px)]');
    const listbox = chat.root().querySelector('[role="listbox"]') as HTMLElement;
    const active = chat.root().querySelector('[role="option"][aria-selected="true"]') as HTMLElement;
    const textarea = chat.textarea();
    expect(textarea.getAttribute('aria-controls')).toBe(listbox.id);
    expect(textarea.getAttribute('aria-expanded')).toBe('true');
    expect(textarea.getAttribute('aria-activedescendant')).toBe(active.id);
  });

  it('offers paths with spaces and inserts them quoted, and consumes Tab while the index loads', async () => {
    chat.host.loadFileIndex.mockResolvedValue({
      files: [
        { relative: 'my docs', kind: 'dir', name: 'my docs' },
        { relative: 'space file.md', kind: 'file', name: 'space file.md' },
        { relative: 'a.ts', kind: 'file', name: 'a.ts' },
      ],
      truncated: false,
    });
    chat.type('@my');
    await chat.flush();
    await chat.flush();
    const rows = Array.from(chat.root().querySelectorAll('[role="option"]')).map((row) => row.textContent?.trim());
    expect(rows.join(' ')).toContain('my docs');
    chat.key('Tab');
    await chat.flush();
    expect(chat.textarea().value).toBe('@"my docs/');
    expect(picker()).not.toBeNull();
    chat.type('@"my docs/" @space');
    await chat.flush();
    await chat.flush();
    chat.key('Enter');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@"my docs/" @"space file.md" ');
    });
    await chat.flush();
    const tokens = Array.from(chat.root().querySelectorAll<HTMLElement>('[data-testid="composer-mention-layer"] [data-mention-path]'));
    expect(tokens.map((token) => token.dataset['mentionPath'])).toEqual(['my docs', 'space file.md']);

    chat.destroy();
    let resolveIndex: (value: { files: never[]; truncated: boolean }) => void = () => undefined;
    chat = await setupChat({
      fn: vi.fn,
      host: (host) => {
        host.loadFileSettings.mockResolvedValue({ enabled: true });
        host.loadFileIndex.mockReturnValue(new Promise((resolve) => { resolveIndex = resolve; }));
      },
    });
    chat.type('@');
    await chat.flush();
    const textarea = chat.textarea();
    textarea.focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    textarea.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    resolveIndex({ files: [], truncated: false });
    await chat.flush();
  });

  it('keeps the menu open while typing inside a drilled folder with a space and closes the quote on the pick', async () => {
    chat.host.loadFileIndex.mockResolvedValue({
      files: [
        { relative: 'my docs', kind: 'dir', name: 'my docs' },
        { relative: 'my docs/plan.md', kind: 'file', name: 'plan.md' },
      ],
      truncated: false,
    });
    chat.type('@my');
    await chat.flush();
    await chat.flush();
    expect(selected()).toMatch(/^my docs/);
    chat.key('Tab');
    await chat.flush();
    await chat.flush();
    expect(chat.textarea().value).toBe('@"my docs/');
    expect(picker()).not.toBeNull();

    chat.type('@"my docs/pl');
    await chat.flush();
    await chat.flush();
    expect(picker()).not.toBeNull();
    expect(selected()).toMatch(/^plan\.md/);
    chat.key('Enter');
    await vi.waitFor(async () => {
      await chat.flush();
      expect(chat.textarea().value).toBe('@"my docs/plan.md" ');
    });
  });

  it('clears the active @ token when the picker is dismissed, so arrows and Enter work again', async () => {
    chat.type('@');
    await chat.flush();
    await chat.flush();
    chat.textarea().dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    await chat.flush();
    expect(chat.root().querySelector('[data-testid="harness-at-file-picker"]')).toBeNull();
    expect(chat.textarea().getAttribute('aria-activedescendant')).toBeNull();
    chat.key('Enter');
    await chat.flush();
    expect(chat.host.sendMessage).toHaveBeenCalledWith('@', [], false);
  });
});
