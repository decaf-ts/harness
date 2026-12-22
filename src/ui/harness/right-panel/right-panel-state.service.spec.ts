import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { WorkspaceService } from '../workspaces/workspace.service';
import { DcfHarnessRightPanelStateService, PANEL_WORKSPACES_MAX } from './right-panel-state.service';

function setup() {
  const activeSessionId = signal<string | null>(null);
  const activeWorkspaceId = signal('w1');
  const draftSessionId = signal<string | null>(null);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: WorkspaceService, useValue: { activeSessionId, activeWorkspaceId, draftSessionId, sessions: signal([]) } }],
  });
  const store = TestBed.inject(DcfHarnessRightPanelStateService);
  TestBed.tick();
  return { store, activeSessionId, activeWorkspaceId, draftSessionId };
}

const tab = (workspaceId: string, key: string) => ({
  id: `${workspaceId}-${key}`,
  entryId: 'x',
  context: { key, workspaceId, workspacePath: '' },
});

describe('DcfHarnessRightPanelStateService', () => {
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
});
