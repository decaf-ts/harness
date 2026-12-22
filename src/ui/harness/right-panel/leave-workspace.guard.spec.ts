import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { WorkspaceService } from '../workspaces/workspace.service';
import { registerRightPanelLeaveGuard } from './harness-right-panel/right-panel.registry';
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
        { provide: WorkspaceService, useValue: { activeWorkspaceId } },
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
});
