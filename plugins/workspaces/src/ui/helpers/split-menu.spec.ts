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

  it('Split view is in the menu and in Open in, and the key S opens it once', () => {
    const calls = actions();
    const target = row();
    const menu = conversationMenu(target, calls, { canDelete: false, openInApps: [] });
    const ids = menu.map((entry) => entry.id);
    expect(ids.slice(0, 2)).toEqual(['open-in', 'split']);
    const top = menu.find((entry) => entry.id === 'split')! as IHarnessListMenuItem;
    expect([top.label, top.key, top.icon]).toEqual(['harness.sessionsList.session.splitView', 'S', 'layout-columns']);
    const openIn = menu.find((entry) => entry.id === 'open-in')! as IHarnessListMenuItem;
    const child = openIn.children!.find((entry) => entry.id === 'split')! as IHarnessListMenuItem;
    expect(child.key).toBeUndefined();
    const withKey = menu.filter((entry) => entry.key?.toLowerCase() === 's');
    expect(withKey).toEqual([top]);
    withKey[0].run?.();
    expect(calls.split).toHaveBeenCalledExactlyOnceWith(target);
    const noSplit = conversationMenu(target, { ...calls, split: undefined }, { canDelete: false, openInApps: [] });
    expect(noSplit.some((entry) => entry.id === 'split')).toBe(false);
    expect(noSplit.find((entry) => entry.id === 'open-in')!.children!.some((entry) => entry.id === 'split')).toBe(false);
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
