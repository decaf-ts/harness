import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { getNgxToast } from '@decaf-ts/for-angular';

// The spec tsconfig maps this entry to a declaration file, so the run would load the plugin's
// built package outside the Angular linker; this section never opens the browser section.
vi.mock('@decaf-ts/harness-browser/ui', () => ({ BrowserSettings: class {} }));

import { SettingsMenuComponent } from '../components/settings-menu/settings-menu.component';
import { MainComponent } from '../components/main/main.component';
import { PLUGIN_SETTINGS } from '../pages/settings/plugin-settings.registry';
import { HarnessApiClient } from '../services/harness-api.client';
import { HarnessPreferencesService } from '@harness/ui';
import {
  SkillPreferencesSettings,
  parseSkillListText,
  skillListToText,
} from './SkillPreferencesSettings';

@Component({
  imports: [SettingsMenuComponent, MainComponent],
  template: `<app-settings-menu /><app-main model="settings" title="settings" plugin="settings" />`,
})
class SettingsHostComponent {}

@Component({ template: '' })
class BlankComponent {}

describe('SkillPreferencesSettings section', () => {
  let api: Record<string, Mock>;
  let stored: Record<string, unknown>;
  let fixture: ComponentFixture<SettingsHostComponent>;
  let success: Mock;
  let failure: Mock;

  beforeEach(() => {
    stored = {
      catalogDescriptionMaxLength: 100,
      excludedSkills: ['review-pr'],
      customRoots: ['/opt/skills'],
      watch: false,
    };
    api = {
      settings: vi.fn(async () => ({ id: 'settings', values: { skills: stored }, updatedAt: '' })),
      updateSettings: vi.fn(async (values: Record<string, Record<string, unknown>>) => {
        stored = { ...values['skills'] };
        return { id: 'settings', values, updatedAt: '' };
      }),
      pluginStatuses: vi.fn().mockResolvedValue([]),
      setPluginEnabled: vi.fn(),
    };
    success = vi.spyOn(getNgxToast(), 'success').mockResolvedValue(undefined as never) as unknown as Mock;
    failure = vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never) as unknown as Mock;
    TestBed.configureTestingModule({
      imports: [SettingsHostComponent],
      providers: [
        provideRouter([{ path: '**', component: BlankComponent }]),
        provideTranslateService(),
        { provide: HarnessApiClient, useValue: api },
        { provide: HarnessPreferencesService, useValue: { branding: vi.fn().mockReturnValue({}) } },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const field = (name: string): HTMLInputElement | null =>
    root().querySelector<HTMLInputElement>(`[data-name="${name}"] input`);
  const row = (name: string): HTMLElement | null =>
    root().querySelector<HTMLElement>(`[data-name="${name}"]`);
  const watch = (): HTMLInputElement =>
    root().querySelector<HTMLInputElement>('input[name="watch"]')!;

  async function until(assertion: () => void): Promise<void> {
    await vi.waitFor(() => {
      fixture.detectChanges();
      assertion();
    });
  }

  function type(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  }

  function submit(): void {
    const button = root().querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(button, 'submit button').toBeTruthy();
    button!.click();
    fixture.detectChanges();
  }

  async function openSkills(): Promise<void> {
    await TestBed.inject(Router).navigateByUrl('/settings/skills');
    fixture = TestBed.createComponent(SettingsHostComponent);
    await until(() => expect(field('catalogDescriptionMaxLength')?.value).toBe('100'));
  }

  it('[C23] renders the Skills section from the decorated model with number, text and toggle fields', async () => {
    const entry = PLUGIN_SETTINGS.find((candidate) => candidate.key === 'skills');
    expect(entry, 'skills settings registry entry').toBeTruthy();
    expect(entry?.label).toBe('settings.menu.skills');
    expect(entry?.model).toBe(SkillPreferencesSettings);
    await openSkills();

    const cap = field('catalogDescriptionMaxLength')!;
    expect(cap.type).toBe('number');
    expect(field('excludedSkills')?.value).toBe('review-pr');
    expect(field('customRoots')?.value).toBe('/opt/skills');
    expect(watch().checked).toBe(false);
    expect(root().querySelector('[data-testid="main-title"]')?.textContent).toContain(
      'settings.menu.skills'
    );
  });

  it('[C23] converts comma-separated lists to and from the stored shape', () => {
    expect(parseSkillListText('')).toEqual([]);
    expect(parseSkillListText('review-pr, only-user ,')).toEqual(['review-pr', 'only-user']);
    expect(parseSkillListText(undefined)).toEqual([]);
    expect(skillListToText(['/opt/a', '/opt/b'])).toBe('/opt/a, /opt/b');
    expect(skillListToText('not-a-list')).toBe('');
  });

  it('[C23] saves the skills group with the parsed lists and the toggle value', async () => {
    await openSkills();
    type(field('catalogDescriptionMaxLength')!, '250');
    type(field('excludedSkills')!, 'review-pr, only-user');
    type(field('customRoots')!, ' /opt/a , /opt/b ');
    watch().click();
    fixture.detectChanges();
    submit();

    await until(() =>
      expect(api['updateSettings']).toHaveBeenCalledWith({
        skills: {
          catalogDescriptionMaxLength: 250,
          excludedSkills: ['review-pr', 'only-user'],
          customRoots: ['/opt/a', '/opt/b'],
          watch: true,
        },
      })
    );
    await until(() => expect(success).toHaveBeenCalledTimes(1));
    await until(() => expect(field('catalogDescriptionMaxLength')?.value).toBe('250'));
  });

  it('[C23] shows an inline message on the cap row and saves nothing for an invalid cap', async () => {
    await openSkills();
    api['updateSettings'].mockClear();
    const cap = field('catalogDescriptionMaxLength')!;
    const errorOf = (): HTMLElement | null =>
      row('catalogDescriptionMaxLength')?.querySelector('ngx-decaf-field-error') ?? null;

    for (const invalid of ['1', '2001']) {
      type(cap, invalid);
      submit();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(errorOf()?.textContent?.trim()).toBeTruthy();
      });
      const message = errorOf()!.textContent!.trim();
      expect(message).not.toContain('settings.skills.catalogDescriptionMaxLength');
      expect(message).toMatch(/minimum|maximum|3|2000|min|max/i);
    }
    expect(api['updateSettings']).not.toHaveBeenCalled();
    expect(stored['catalogDescriptionMaxLength']).toBe(100);
    expect(failure).not.toHaveBeenCalled();
  });
});
