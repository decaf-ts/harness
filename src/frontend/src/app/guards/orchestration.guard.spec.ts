import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import {
  HARNESS_WORKSPACE_PAGE,
  HarnessUiApi,
  setActivePlugins,
} from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessNoticesService, applyPluginStatuses } from '@decaf-ts/harness-core/ui/shell';
import { afterEach, describe, expect, it } from 'vitest';
import { orchestrationEntryGuard, orchestrationGuard } from './orchestration.guard';

const BOARD = [{ id: 'board', name: '@decaf-ts/harness-board', enabled: true }];

describe('orchestration guards', () => {
  afterEach(() => setActivePlugins(null));

  function configure(statuses: unknown[], options: { activeWorkspaceId?: string | null; workspaces?: unknown[] } = {}) {
    applyPluginStatuses(statuses as never);
    const ready = Promise.resolve();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DcfHarnessNoticesService, useValue: { ready } },
        {
          provide: HARNESS_WORKSPACE_PAGE,
          useValue: { activeWorkspaceId: signal(options.activeWorkspaceId ?? null) },
        },
        {
          provide: HarnessUiApi,
          useValue: { workspaces: () => of(options.workspaces ?? []) },
        },
      ],
    });
  }

  function run(guard: typeof orchestrationGuard): Promise<true | UrlTree> {
    return TestBed.runInInjectionContext(() => guard({} as never, {} as never)) as Promise<true | UrlTree>;
  }

  function urlOf(tree: UrlTree): string {
    return TestBed.inject(Router).serializeUrl(tree);
  }

  it('leads to Home while the plugin is off', async () => {
    configure([{ id: 'board', name: '@decaf-ts/harness-board', enabled: false }], {
      activeWorkspaceId: 'ws-1',
    });
    const guarded = await run(orchestrationGuard);
    expect(urlOf(guarded as UrlTree)).toBe('/home');

    TestBed.resetTestingModule();
    configure([{ id: 'board', name: '@decaf-ts/harness-board', enabled: false }], {
      activeWorkspaceId: 'ws-1',
    });
    const entry = await run(orchestrationEntryGuard);
    expect(urlOf(entry as UrlTree)).toBe('/home');
  });

  it('opens the last workspace, else the first, else Home', async () => {
    configure(BOARD, { activeWorkspaceId: 'ws-last', workspaces: [{ workspaceId: 'ws-first' }] });
    expect(urlOf((await run(orchestrationEntryGuard)) as UrlTree)).toBe('/orchestration/ws-last');

    TestBed.resetTestingModule();
    configure(BOARD, {
      activeWorkspaceId: null,
      workspaces: [{ workspaceId: 'ws-first' }, { workspaceId: 'ws-second' }],
    });
    expect(urlOf((await run(orchestrationEntryGuard)) as UrlTree)).toBe('/orchestration/ws-first');

    TestBed.resetTestingModule();
    configure(BOARD, { activeWorkspaceId: null, workspaces: [] });
    expect(urlOf((await run(orchestrationEntryGuard)) as UrlTree)).toBe('/home');

    TestBed.resetTestingModule();
    configure(BOARD, { activeWorkspaceId: null });
    setActivePlugins(['board']);
    const guard = await run(orchestrationGuard);
    expect(guard).toBe(true);
  });
});
