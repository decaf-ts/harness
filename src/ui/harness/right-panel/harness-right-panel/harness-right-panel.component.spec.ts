import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HARNESS_UI_API_BASE } from '../../api/harness-api.service';
import { WorkspaceService } from '../../workspaces/workspace.service';
import { HarnessRightPanelComponent } from './harness-right-panel.component';
import {
  acknowledgeRightPanelRequest,
  pendingRightPanelRequest,
  registerRightPanelEntry,
  requestRightPanelEntry,
} from './right-panel.registry';
import type { RightPanelEntry } from './right-panel.registry';

const SKILL_SOURCE_ID = 'skill.source';

@Component({
  standalone: true,
  selector: 'ngx-test-skill-preview',
  template: `<div data-testid="test-skill-preview">{{ name() }}</div>`,
})
class TestSkillPreviewComponent {
  readonly name = input('');
}

function entry(): RightPanelEntry {
  return {
    id: SKILL_SOURCE_ID,
    labelKey: 'test.skillSource.label',
    descriptionKey: 'test.skillSource.description',
    icon: 'sparkles',
    order: 40,
    registrant: 'test',
    component: TestSkillPreviewComponent,
    showInLauncher: false,
  };
}

let disposeEntry: (() => void) | undefined;

function configure(): void {
  TestBed.configureTestingModule({
    imports: [HarnessRightPanelComponent],
    providers: [
      provideTranslateService(),
      {
        provide: WorkspaceService,
        useValue: { activeSessionId: signal<string | null>(null) },
      },
      { provide: HARNESS_UI_API_BASE, useValue: 'http://127.0.0.1:9' },
    ],
  });
}

function mount(): ComponentFixture<HarnessRightPanelComponent> {
  const fixture = TestBed.createComponent(HarnessRightPanelComponent);
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<HarnessRightPanelComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function previewName(fixture: ComponentFixture<HarnessRightPanelComponent>): string | null {
  return (
    element(fixture).querySelector('[data-testid="test-skill-preview"]')?.textContent?.trim() ?? null
  );
}

describe('HarnessRightPanelComponent external requests', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
    requestRightPanelEntry('skill.source', undefined);
    const stale = pendingRightPanelRequest();
    if (stale) acknowledgeRightPanelRequest(stale.token);
    disposeEntry = registerRightPanelEntry(entry());
  });

  afterEach(() => {
    const stale = pendingRightPanelRequest();
    if (stale) acknowledgeRightPanelRequest(stale.token);
    disposeEntry?.();
    disposeEntry = undefined;
    TestBed.resetTestingModule();
  });

  it('[C35] opens the requested entry tab, hides it from the launcher and updates its data', async () => {
    configure();
    const fixture = mount();
    const host = element(fixture);

    expect(host.querySelector('[data-testid="harness-right-panel-launcher"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="harness-right-panel-card-skill.source"]')).toBeNull();

    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'review-pr' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previewName(fixture)).toBe('review-pr');
    });
    expect(host.querySelector('[data-testid="harness-right-panel-card-skill.source"]')).toBeNull();
    expect(host.querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(1);
    expect(pendingRightPanelRequest()).toBeNull();

    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'only-user' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previewName(fixture)).toBe('only-user');
    });
    expect(host.querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(1);
    expect(pendingRightPanelRequest()).toBeNull();
    fixture.destroy();
  });

  it('[C35] serves a request issued before the panel mounted and not again on a remount', async () => {
    configure();
    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'review-pr' });
    const fixture = mount();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previewName(fixture)).toBe('review-pr');
    });
    expect(pendingRightPanelRequest()).toBeNull();
    fixture.destroy();

    const remounted = mount();
    expect(previewName(remounted)).toBeNull();
    expect(element(remounted).querySelector('[data-testid="harness-right-panel-panel"]')).toBeNull();
    expect(element(remounted).querySelector('[data-testid="harness-right-panel-launcher"]')).not.toBeNull();
    remounted.destroy();
  });

  it('[C35] opens a new tab when the tab was closed in between', async () => {
    configure();
    const fixture = mount();
    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'review-pr' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previewName(fixture)).toBe('review-pr');
    });

    const close = element(fixture).querySelector(
      '[data-testid="harness-right-panel-tab-close"]'
    ) as HTMLButtonElement;
    close.click();
    fixture.detectChanges();
    expect(previewName(fixture)).toBeNull();

    requestRightPanelEntry(SKILL_SOURCE_ID, { name: 'second-skill' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(previewName(fixture)).toBe('second-skill');
    });
    expect(element(fixture).querySelectorAll('[data-testid="harness-right-panel-tab"]')).toHaveLength(1);
    fixture.destroy();
  });
});
