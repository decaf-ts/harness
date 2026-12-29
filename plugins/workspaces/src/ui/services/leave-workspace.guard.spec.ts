import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { DcfHarnessPanesService } from './panes.service';
import { registerRightPanelLeaveGuard } from '@decaf-ts/harness-side-panel/ui/registry';
import { leaveWorkspaceGuard } from './leave-workspace.guard';

@Component({ standalone: true, template: '' })
class TestPageComponent {}

describe('leaveWorkspaceGuard', () => {
  it('keeps the user in the workspace on every route out while the answer is no', async () => {
    const activeWorkspaceId = signal('a');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'workspace/:workspaceId', component: TestPageComponent, canDeactivate: [leaveWorkspaceGuard], runGuardsAndResolvers: 'paramsChange' },
          { path: 'settings', component: TestPageComponent },
        ]),
        { provide: DcfHarnessPanesService, useValue: { firstWorkspaceId: activeWorkspaceId } },
      ],
    });
    const router = TestBed.inject(Router);
    const harness = await import('@angular/router/testing').then((m) => m.RouterTestingHarness.create('/workspace/a'));
    const dispose = registerRightPanelLeaveGuard(async () => false);
    for (const url of ['/workspace/b', '/settings']) {
      expect(await router.navigateByUrl(url), url).toBe(false);
      expect(router.url).toBe('/workspace/a');
    }
    dispose();
    expect(await router.navigateByUrl('/settings')).toBe(true);
    harness.fixture.destroy();
  });

  it('asks before going to the orchestration page of the same workspace', async () => {
    const activeWorkspaceId = signal('a');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'workspace/:workspaceId', component: TestPageComponent, canDeactivate: [leaveWorkspaceGuard], runGuardsAndResolvers: 'paramsChange' },
          { path: 'orchestration/:workspaceId', component: TestPageComponent },
        ]),
        { provide: DcfHarnessPanesService, useValue: { firstWorkspaceId: activeWorkspaceId } },
      ],
    });
    const router = TestBed.inject(Router);
    const harness = await import('@angular/router/testing').then((m) => m.RouterTestingHarness.create('/workspace/a'));
    const dispose = registerRightPanelLeaveGuard(async () => false);
    expect(await router.navigateByUrl('/orchestration/a')).toBe(false);
    expect(router.url).toBe('/workspace/a');
    dispose();
    expect(await router.navigateByUrl('/orchestration/a')).toBe(true);
    harness.fixture.destroy();
  });
});
