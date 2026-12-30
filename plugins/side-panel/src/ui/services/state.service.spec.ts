import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { registerRightPanelPage } from '../registry';
import { DcfHarnessSidePanelStateService, PANEL_WORKSPACES_MAX } from './state.service';

const disposers: Array<() => void> = [];

function setup() {
  const activeSessionId = signal<string | null>(null);
  const activeWorkspaceId = signal<string | null>('w1');
  const draftSessionId = signal<string | null>(null);
  const sessions = signal<Array<{ sessionId: string }>>([]);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({});
  disposers.push(
    registerRightPanelPage({
      sessionId: activeSessionId,
      draftSessionId,
      workspaceId: activeWorkspaceId,
      workspacePath: () => undefined,
      hasSession: (id) => sessions().some((session) => session.sessionId === id),
    })
  );
  const store = TestBed.inject(DcfHarnessSidePanelStateService);
  TestBed.tick();
  return { store, activeSessionId, activeWorkspaceId, draftSessionId, sessions };
}

afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  TestBed.resetTestingModule();
});

const tab = (workspaceId: string, key: string) => ({
  id: `${workspaceId}-${key}`,
  entryId: 'x',
  context: { key, workspaceId, workspacePath: '' },
});

describe('DcfHarnessSidePanelStateService', () => {
  it('gives the first message the tabs and the open state of the empty conversation', () => {
    const { store, activeSessionId } = setup();
    store.patch('draft:w1', { open: true });
    store.tabs.set([tab('w1', 'draft:w1')]);
    activeSessionId.set('s9');
    TestBed.tick();
    expect(store.state('s9')).toEqual({ open: true });
    expect(store.state('draft:w1')).toBeUndefined();
    expect(store.tabs().map((item) => item.context!.key)).toEqual(['s9']);
  });

  it('leaves the draft alone when an existing session that is not listed yet comes on screen', () => {
    const { store, activeSessionId, draftSessionId } = setup();
    draftSessionId.set('d1');
    TestBed.tick();
    store.tabs.set([tab('w1', 'draft:w1')]);
    activeSessionId.set('old');
    TestBed.tick();
    expect(store.tabs().map((item) => item.context!.key)).toEqual(['draft:w1']);
    activeSessionId.set(null);
    TestBed.tick();
    activeSessionId.set('d1');
    TestBed.tick();
    expect(store.tabs().map((item) => item.context!.key)).toEqual(['d1']);
  });

  it(`keeps the panels of the ${PANEL_WORKSPACES_MAX} workspaces used last`, () => {
    const { store, activeWorkspaceId } = setup();
    for (let index = 1; index <= PANEL_WORKSPACES_MAX + 1; index += 1) {
      activeWorkspaceId.set(`w${index}`);
      TestBed.tick();
      store.tabs.update((tabs) => [...tabs, tab(`w${index}`, `draft:w${index}`)]);
    }
    expect(store.tabs()).toHaveLength(PANEL_WORKSPACES_MAX);
    expect(store.tabs()[0].context!.workspaceId).toBe('w2');
  });

  it('offers as many closed tabs as the setting says', () => {
    const { store } = setup();
    const close = (id: string) =>
      store.remember({ id, entryId: 'x', context: { key: 's1', workspaceId: 'w1', workspacePath: '' } });
    expect(store.settings()).toEqual({ closedTabs: 8, openInNewConversation: false, closeWithLastTab: true });
    for (let index = 0; index < 9; index += 1) close(`t${index}`);
    expect(store.closedTabs()['s1']).toHaveLength(8);
    store.settings.set({ ...store.settings(), closedTabs: 3 });
    TestBed.tick();
    expect(store.closedTabs()['s1']).toHaveLength(3);
    store.settings.set({ ...store.settings(), closedTabs: 0 });
    TestBed.tick();
    expect(store.closedTabs()['s1']).toHaveLength(0);
  });

  it('follows a page with no workspace, gives nothing of the page behind it, and goes back to that page', () => {
    const { store } = setup();
    store.patch('draft:w1', { open: true });
    store.tabs.set([tab('w1', 'draft:w1')]);
    const dispose = registerRightPanelPage({
      sessionId: () => 'p1',
      workspaceId: () => null,
      workspacePath: () => '/project',
    });
    disposers.push(dispose);
    TestBed.tick();
    expect(store.key()).toBe('p1');
    expect(store.tabs().map((item) => item.context!.key)).toEqual(['draft:w1']);
    expect(store.state('p1')).toBeUndefined();
    expect(store.isOpen('p1')).toBe(false);
    expect(store.state('draft:w1')).toEqual({ open: true });
    dispose();
    TestBed.tick();
    expect(store.key()).toBe('draft:w1');
  });
});
