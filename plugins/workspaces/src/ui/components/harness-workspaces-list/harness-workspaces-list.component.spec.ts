/**
 * @module harness-workspaces/ui/components/harness-workspaces-list/harness-workspaces-list.component.spec
 * @summary Coverage for the "New workspace" toolbar action of {@link HarnessWorkspacesList}: the
 * button sits in the toolbar row, opens {@link DcfHarnessNewWorkspaceDialogComponent} in place
 * (no navigation), reloads the list when the dialog creates a workspace and does not reload on
 * cancel.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { provideTranslateService } from '@ngx-translate/core';

import { DcfHarnessNewWorkspaceDialogComponent } from '../harness-new-workspace-dialog/harness-new-workspace-dialog.component';
import { HarnessWorkspacesList } from './harness-workspaces-list.component';
import { HarnessUiApi } from '@decaf-ts/harness-core/ui/common';
import { createHarnessApi, workspaceView } from '@harness/testing/harness-fixtures';
import type { HarnessApiMethod } from '@harness/testing/harness-fixtures';
import { loadStoredDraft, markDraftAttachmentsUnloaded, saveDraft, workspaceDraftStorageKey } from '../../helpers/workspace-draft-state';

// `harness-ui-testing` is not used here: it imports `axe-core`, which this package does not install.

describe('HarnessWorkspacesList new-workspace action', () => {
  let api: Record<HarnessApiMethod, Mock>;

  beforeEach(() => {
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    api.workspaces.mockReturnValue(of([workspaceView({ workspaceId: 'ws-1', title: 'Main' })]));
    TestBed.configureTestingModule({
      imports: [HarnessWorkspacesList],
      providers: [
        { provide: HarnessUiApi, useValue: api },
        provideRouter([]),
        provideTranslateService(),
      ],
    });
  });

  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  function harnessRoot(fixture: ComponentFixture<HarnessWorkspacesList>): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function mountHarness(type: typeof HarnessWorkspacesList): ComponentFixture<HarnessWorkspacesList> {
    const fixture = TestBed.createComponent(type);
    fixture.detectChanges();
    return fixture;
  }

  function byTestId(fixture: ComponentFixture<HarnessWorkspacesList>, testId: string): HTMLElement | null {
    return harnessRoot(fixture).querySelector(`[data-testid="${testId}"]`);
  }

  function dialog(fixture: ComponentFixture<HarnessWorkspacesList>): DcfHarnessNewWorkspaceDialogComponent {
    return fixture.debugElement.query((node) => node.name === 'ngx-decaf-harness-new-workspace-dialog')
      .componentInstance as DcfHarnessNewWorkspaceDialogComponent;
  }

  function openDialog(fixture: ComponentFixture<HarnessWorkspacesList>): void {
    const button = byTestId(fixture, 'new-workspace-open')?.querySelector('button');
    expect(button, 'inner native button of the New workspace action').toBeTruthy();
    button!.click();
    fixture.detectChanges();
  }

  it('renders the New workspace button inside the toolbar row', () => {
    const fixture = mountHarness(HarnessWorkspacesList);
    const toolbar = harnessRoot(fixture).querySelector('[data-slot="toolbar"]');
    expect(toolbar?.querySelector('[data-testid="new-workspace-open"]')).not.toBeNull();
    expect(byTestId(fixture, 'new-workspace-form')).toBeNull();
  });

  it('opens the dialog in place without navigating', () => {
    const fixture = mountHarness(HarnessWorkspacesList);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    openDialog(fixture);
    expect(byTestId(fixture, 'new-workspace-form')).not.toBeNull();
    expect(byTestId(fixture, 'dialog-dialog')?.getAttribute('role')).toBe('dialog');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('reloads the list after the dialog creates a workspace', () => {
    const fixture = mountHarness(HarnessWorkspacesList);
    openDialog(fixture);
    expect(api.workspaces).toHaveBeenCalledTimes(1);
    api.workspaces.mockReturnValue(
      of([
        workspaceView({ workspaceId: 'ws-1', title: 'Main' }),
        workspaceView({ workspaceId: 'w1', title: 'Created' }),
      ])
    );

    const instance = dialog(fixture);
    instance.newPath.set('/work/created');
    instance.handleSubmit();
    fixture.detectChanges();

    expect(api.createWorkspace).toHaveBeenCalledWith({ path: '/work/created', projectId: null });
    expect(api.workspaces).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.workspaces().map((workspace) => workspace.workspaceId)).toEqual(['ws-1', 'w1']);
    expect(fixture.componentInstance.createOpen()).toBe(false);
    expect(byTestId(fixture, 'new-workspace-form')).toBeNull();
  });

  it('removes the drafts of a workspace when the delete succeeds', () => {
    (api as unknown as Record<string, Mock>)['deleteWorkspace'] = vi.fn(() => of({ deleted: true }));
    saveDraft(localStorage, 'ws-1', 'session-a', 'draft of deleted workspace');
    markDraftAttachmentsUnloaded(localStorage, 'ws-1', 'session-a');
    saveDraft(localStorage, 'ws-2', 'session-a', 'draft of kept workspace');
    const fixture = mountHarness(HarnessWorkspacesList);
    const instance = fixture.componentInstance as unknown as {
      deleteWorkspace(workspace: unknown): void;
    };
    instance.deleteWorkspace(workspaceView({ workspaceId: 'ws-1', title: 'Main' }));
    fixture.detectChanges();
    expect(localStorage.getItem(workspaceDraftStorageKey('ws-1', 'session-a'))).toBeNull();
    expect(localStorage.getItem('dcf-harness-workspace-draft-attachments:ws-1:session-a')).toBeNull();
    expect(loadStoredDraft(localStorage, 'ws-2', 'session-a')).toEqual({ text: 'draft of kept workspace' });
  });

  it('closes on cancel without reloading', () => {
    const fixture = mountHarness(HarnessWorkspacesList);
    openDialog(fixture);
    byTestId(fixture, 'new-workspace-cancel')!.querySelector('button')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.createOpen()).toBe(false);
    expect(byTestId(fixture, 'new-workspace-form')).toBeNull();
    expect(api.workspaces).toHaveBeenCalledTimes(1);
  });
});
