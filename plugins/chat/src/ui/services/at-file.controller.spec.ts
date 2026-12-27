/**
 * @module harness-chat/ui/services/at-file.controller.spec
 * @summary The `@` file search of the composer on a chat with a host written in the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessComposerInsertService } from '@decaf-ts/harness-core/ui/common';
import { setupChat } from '../components/chat/testing';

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
    expect(host.className).toContain('w-full');
    expect(host.className).toContain('max-w-[var(--dcf-chat-width,768px)]');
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
