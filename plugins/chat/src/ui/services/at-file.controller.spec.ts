/**
 * @module harness-chat/ui/services/at-file.controller.spec
 * @summary The `@` file search of the composer on a chat with a host written in the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
});
