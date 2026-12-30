/**
 * @module harness-chat/ui/components/chat/reference-remove.spec
 * @summary Removing a composer reference chip from the chat drops its block from the next send.
 */
import { TestBed } from '@angular/core/testing';
import { DcfHarnessComposerInsertService } from '@decaf-ts/harness-core/ui/common';
import { describe, expect, it, vi } from 'vitest';
import { setupChat } from './testing';

describe('DcfHarnessChatComponent reference chip removal', () => {
  it('clicking the chip X removes it, tells the writer, and leaves its block out of the sent message', async () => {
    const chat = await setupChat({ fn: vi.fn });
    try {
      const store = TestBed.inject(DcfHarnessComposerInsertService);
      const remove = vi.fn();
      store.writeReference('', {
        label: 'app.ts',
        text: 'BLOCK',
        rows: [],
        removeRow: vi.fn(),
        remove,
      });
      await chat.flush();
      const button = chat.root().querySelector<HTMLButtonElement>(
        '[data-testid="composer-reference-remove"] button'
      );
      expect(button).not.toBeNull();
      button!.click();
      await chat.flush();
      expect(store.readReference('')).toBeUndefined();
      expect(remove).toHaveBeenCalledTimes(1);
      expect(chat.root().querySelector('ngx-decaf-harness-chat-reference-chip')).toBeNull();

      chat.type('look at this');
      chat.key('Enter');
      await chat.flush();
      expect(chat.host.sendMessage).toHaveBeenCalledWith('look at this', [], false);
    } finally {
      chat.destroy();
    }
  });
});
