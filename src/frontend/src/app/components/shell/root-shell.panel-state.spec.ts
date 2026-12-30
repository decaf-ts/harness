import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { generalSettingsValues } from '@decaf-ts/harness-core/ui';
import { workspaceSettingsValues } from '@decaf-ts/harness-workspaces/ui';
import { HARNESS_PREFERENCES_API, HARNESS_PROVIDERS_API, HARNESS_UI_API_BASE } from '@decaf-ts/harness-core/ui/common';
import { WorkspaceService } from '@decaf-ts/harness-workspaces/ui/shell';
import { DcfHarnessSidePanelStateService } from '@decaf-ts/harness-side-panel/ui/shell';
import { describe, expect, it, vi } from 'vitest';

import { RootShellComponent } from './root-shell.component';

describe('RootShellComponent and the panel of a session', () => {
  it('does not count applying the state of a session as a change of the user', () => {
    const key = signal('s1');
    const patch = vi.fn((_key: string, _change: object) => undefined);
    TestBed.configureTestingModule({
      imports: [RootShellComponent],
      providers: [
        provideTranslateService(),
        provideRouter([]),
        { provide: HARNESS_PREFERENCES_API, useValue: { generalDefaults: generalSettingsValues(), workspaceDefaults: workspaceSettingsValues(), settings: async () => ({ values: {} }) } },
        { provide: HARNESS_PROVIDERS_API, useValue: { providerDefault: async () => null } },
        { provide: HARNESS_UI_API_BASE, useValue: 'http://127.0.0.1:9' },
        { provide: WorkspaceService, useValue: { activeSessionId: signal(null), activeWorkspaceId: signal(null), activeWorkspace: signal(null) } },
        { provide: DcfHarnessSidePanelStateService, useValue: { key, isOpen: () => false, state: () => undefined, patch } },
      ],
    });
    const fixture = TestBed.createComponent(RootShellComponent);
    fixture.detectChanges();
    TestBed.tick();
    // The user widens the panel of s1; s2 then opens with its own width.
    fixture.componentInstance.rightWidth.set(520);
    TestBed.tick();
    expect(patch).toHaveBeenCalledWith('s1', expect.objectContaining({ width: 520 }));
    patch.mockClear();
    key.set('s2');
    TestBed.tick();
    fixture.detectChanges();
    TestBed.tick();
    expect(patch.mock.calls.filter(([, change]) => Object.keys(change).length)).toEqual([]);
  });
});
