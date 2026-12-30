/**
 * @module app/guards/workspace-entry.guard.spec
 * @description C17: the bare workspace entry redirect keeps the four address parts.
 */
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { workspaceEntryGuard } from './workspace-entry.guard';

describe('workspaceEntryGuard', () => {
  it('C17 keeps sessionId, split and splitWorkspace in its redirect', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const router = TestBed.inject(Router);
    const route = {
      queryParamMap: {
        get: (name: string) =>
          ({
            workspaceId: 'w',
            sessionId: 'a',
            split: 'b',
            splitWorkspace: 'x',
          })[name] ?? null,
      },
    };
    const result = TestBed.runInInjectionContext(() => workspaceEntryGuard(route as never, {} as never)) as UrlTree;
    expect(router.serializeUrl(result)).toBe('/workspace/w?sessionId=a&split=b&splitWorkspace=x');
  });
});
