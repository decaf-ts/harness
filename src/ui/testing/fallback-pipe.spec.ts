/**
 * @module harness-ui/workspaces/fallback-pipe.spec
 * @summary The components outside the chat that take the fallback pipe from the library show the
 * fallback text of a key with no translation.
 */
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { describe, expect, it } from 'vitest';
import { AtFileComposerComponent } from '../files/components/at-file-composer/at-file-composer.component';
import { AtFileDockComponent } from '../files/components/at-file-dock/at-file-dock.component';
import { AtFilePickerComponent } from '../files/components/at-file-picker/at-file-picker.component';
import { AtFileSettingsComponent } from '../files/components/at-file-settings/at-file-settings.component';
import { HarnessRecoverableGroupComponent } from '../harness/recovery/harness-recoverable-group/harness-recoverable-group.component';
import { HarnessRecoveryCardComponent } from '../harness/recovery/harness-recovery-card/harness-recovery-card.component';
import { HarnessRewindConfirmComponent } from '../harness/chat/harness-rewind-confirm/harness-rewind-confirm.component';
import { HarnessSessionActivitiesComponent } from '../harness/chat/session-activities/harness-session-activities.component';

const CASES: Array<[string, Type<unknown>, Record<string, unknown>, string, ((component: any) => void)?]> = [
  [
    'session activities',
    HarnessSessionActivitiesComponent,
    { sections: [{ key: 'k', id: 'i', label: 'x', items: [{ id: 'a', title: 't', status: 'running' }] }] },
    'Activities',
  ],
  ['rewind confirm', HarnessRewindConfirmComponent, { open: true }, 'Retract this message?'],
  ['recoverable group', HarnessRecoverableGroupComponent, { items: [{ sessionId: 's', status: 'awaiting' }] }, 'Recoverable'],
  [
    'recovery card',
    HarnessRecoveryCardComponent,
    { view: { previousRun: 'settled', policy: 'ask', unsettledPolicy: 'ask', selectionLimit: 1, items: [{ sessionId: 's', status: 'awaiting' }], earlierRuns: [] } },
    'Some sessions were interrupted',
  ],
  ['file picker', AtFilePickerComponent, { files: [], query: 'x' }, 'No matching workspace paths'],
  ['file dock', AtFileDockComponent, { draft: '@a.txt', indexed: ['a.txt'] }, 'Referenced workspace paths'],
  ['file settings', AtFileSettingsComponent, {}, 'Workspace file mentions'],
  ['file composer', AtFileComposerComponent, {}, 'Workspace paths are unavailable.', (composer) => composer.error.set('harness.untranslated')],
];

describe('fallback pipe of the library', () => {
  it.each(CASES)('C4 the fallback pipe of the library shows the fallback text: %s', (_name, component, inputs, text, setup) => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideTranslateService(), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(component);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    setup?.(fixture.componentInstance);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).outerHTML + document.body.innerHTML).toContain(text);
  });
});
