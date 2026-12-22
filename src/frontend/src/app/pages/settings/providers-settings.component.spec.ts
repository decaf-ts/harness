/**
 * @module app/pages/settings/providers-settings.component.spec
 * @summary Save contract of the providers settings host: the form submit reaches
 * `PUT /providers/:id/settings`, refreshes the catalogue and reports the result.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { getNgxToast } from '@decaf-ts/for-angular';
import { HarnessApiClient } from '../../services/harness-api.client';
import { ProvidersSettingsComponent } from './providers-settings.component';

// The spec tsconfig maps this entry to a declaration file, so the run would load the plugin's built
// package outside the Angular linker. The mock keeps the providers page importable here.
vi.mock('@decaf-ts/harness-browser/ui', () => ({ BrowserSettings: class {} }));

const provider = (baseUrl = 'https://api.openai.com/v1') => ({
  id: 'openai',
  label: 'OpenAI',
  models: ['gpt-5-mini'],
  defaultModel: 'gpt-5-mini',
  baseUrl,
  settings: {
    fields: [
      {
        key: 'baseUrl',
        label: 'Base URL',
        type: 'string' as const,
        default: baseUrl,
      },
    ],
  },
});

describe('ProvidersSettingsComponent', () => {
  let api: Record<string, Mock>;
  let fixture: ComponentFixture<ProvidersSettingsComponent>;
  let success: Mock;
  let failure: Mock;

  beforeEach(() => {
    api = {
      saveProviderSettings: vi.fn().mockResolvedValue({ id: 'openai' }),
      aiProviders: vi.fn().mockResolvedValue([provider('https://saved.test/v1')]),
    };
    success = vi.spyOn(getNgxToast(), 'success').mockResolvedValue(undefined as never) as unknown as Mock;
    failure = vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never) as unknown as Mock;
    TestBed.configureTestingModule({
      imports: [ProvidersSettingsComponent],
      providers: [
        provideTranslateService(),
        { provide: HarnessApiClient, useValue: api },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function mount(): ComponentFixture<ProvidersSettingsComponent> {
    fixture = TestBed.createComponent(ProvidersSettingsComponent);
    fixture.componentRef.setInput('modelProviders', [provider()]);
    fixture.detectChanges();
    return fixture;
  }

  async function submit(): Promise<void> {
    fixture.detectChanges();
    const form = root().querySelector<HTMLFormElement>('[data-slot="settings-form"]')!;
    expect(form).toBeTruthy();
    const input = form.querySelector<HTMLInputElement>('[name="baseUrl"]')!;
    input.value = 'https://example.test/v1';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
  }

  it('sends the submitted settings, refreshes the catalogue and reports success', async () => {
    mount();
    await submit();
    await vi.waitFor(() =>
      expect(api['saveProviderSettings']).toHaveBeenCalledWith('openai', {
        baseUrl: 'https://example.test/v1',
      })
    );
    await vi.waitFor(() => expect(success).toHaveBeenCalledTimes(1));
    expect(api['aiProviders']).toHaveBeenCalledTimes(1);
    expect(failure).not.toHaveBeenCalled();
  });

  it('reports the save error and keeps the catalogue when the request fails', async () => {
    api['saveProviderSettings'].mockRejectedValue(new Error('save refused'));
    mount();
    await submit();
    await vi.waitFor(() => expect(failure).toHaveBeenCalledTimes(1));
    expect(String(failure.mock.calls[0][0])).toContain('save refused');
    expect(success).not.toHaveBeenCalled();
    expect(api['aiProviders']).not.toHaveBeenCalled();
    expect(root().querySelector('[data-testid="provider-openai"]')).not.toBeNull();
  });
});
