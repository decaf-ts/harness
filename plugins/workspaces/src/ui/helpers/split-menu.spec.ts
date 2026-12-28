/**
 * @module harness-workspaces/ui/helpers/split-menu.spec
 * @summary C30: Open in has Split view for an active conversation, and not for an archived one.
 */
import { describe, expect, it, vi } from 'vitest';
import { conversationMenu } from './conversation-menu';
import type { IHarnessSessionRow } from '../components/list/harness-session-list.model';
import type { IHarnessListMenuItem } from './conversation-menu';

const row = (over: Partial<IHarnessSessionRow> = {}): IHarnessSessionRow =>
  ({ sessionId: 's', title: 'S', workspaceId: 'ws', archived: false, pinned: false, unread: false, ...over }) as IHarnessSessionRow;

const actions = () => ({
  archive: vi.fn(), unarchive: vi.fn(), pin: vi.fn(), unpin: vi.fn(), markUnread: vi.fn(), markRead: vi.fn(),
  rename: vi.fn(), fork: vi.fn(), export: vi.fn(), delete: vi.fn(), newWindow: vi.fn(), openInApp: vi.fn(), split: vi.fn(),
});

describe('conversation split menu', () => {
  it('C30 opens a conversation in split view from the list', () => {
    const calls = actions();
    const target = row();
    const menu = conversationMenu(target, calls, { canDelete: false, openInApps: [] });
    const openIn = menu.find((entry) => entry.id === 'open-in')! as IHarnessListMenuItem;
    expect(openIn.children!.map((entry) => entry.id)).toEqual(['new-window', 'split']);
    const split = openIn.children!.find((entry) => entry.id === 'split')! as IHarnessListMenuItem;
    expect(split.label).toBe('harness.sessionsList.session.splitView');
    split.run?.();
    expect(calls.split).toHaveBeenCalledWith(target);
    expect(conversationMenu(row({ archived: true }), calls, { canDelete: false, openInApps: [] }).some((entry) => entry.id === 'open-in')).toBe(false);
  });

  it('F5 hides New window only in the desktop application', () => {
    const calls = actions();
    const target = row();
    const children = (desktop?: boolean) =>
      conversationMenu(target, calls, { canDelete: false, openInApps: [], ...(desktop === undefined ? {} : { desktop }) })
        .find((entry) => entry.id === 'open-in')!
        .children!.map((entry) => entry.id);
    expect(children()).toEqual(['new-window', 'split']);
    expect(children(false)).toEqual(['new-window', 'split']);
    expect(children(true)).toEqual(['split']);
  });
});
