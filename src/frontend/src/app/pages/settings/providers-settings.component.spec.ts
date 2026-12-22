/**
 * @module app/pages/settings/providers-settings.component.spec
 * @summary Save and read-only contract of the providers settings host: built-in provider settings
 * render read-only, an editable provider form submits one request at a time through
 * `PUT /providers/:id/settings`, and the pending state releases on success, failure and the limit.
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

const provider = (id = 'openai', baseUrl = 'https://api.openai.com/v1') => ({
  id,
  label: id === 'openai' ? 'OpenAI' : id,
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

/** Promise settled by the test. */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: Error) => void } {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

describe('ProvidersSettingsComponent', () => {
  let api: Record<string, Mock>;
  let fixture: ComponentFixture<ProvidersSettingsComponent>;
  let success: Mock;
  let failure: Mock;

  beforeEach(() => {
    api = {
      saveProviderSettings: vi.fn().mockResolvedValue({ id: 'custom-openai' }),
      aiProviders: vi.fn().mockResolvedValue([provider('custom-openai', 'https://saved.test/v1')]),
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
    vi.useRealTimers();
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function mount(id = 'custom-openai', editableProviderIds: readonly string[] = [id]): ComponentFixture<ProvidersSettingsComponent> {
    fixture = TestBed.createComponent(ProvidersSettingsComponent);
    fixture.componentRef.setInput('modelProviders', [provider(id)]);
    fixture.componentRef.setInput('editableProviderIds', editableProviderIds);
    fixture.detectChanges();
    return fixture;
  }

  function form(): HTMLFormElement {
    fixture.detectChanges();
    const element = root().querySelector<HTMLFormElement>('[data-slot="settings-form"]');
    expect(element).toBeTruthy();
    return element!;
  }

  function field(name = 'baseUrl'): HTMLInputElement {
    return form().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  }

  function saveButton(): HTMLButtonElement | null {
    fixture.detectChanges();
    return root().querySelector<HTMLButtonElement>('[data-testid="provider-settings-save"] button');
  }

  function submit(value = 'https://example.test/v1'): void {
    const input = field();
    input.value = value;
    form().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
  }

  it('renders a built-in provider settings form read-only without calling the API', () => {
    mount('openai', []);
    expect(root().querySelector('[data-slot="settings-readonly"]')).not.toBeNull();
    expect(field().disabled).toBe(true);
    expect(saveButton()).toBeNull();

    submit();
    expect(api['saveProviderSettings']).not.toHaveBeenCalled();
  });

  it('sends one save at a time with a pending state and keeps the fields editable', async () => {
    const pending = deferred<unknown>();
    api['saveProviderSettings'].mockReturnValue(pending.promise);
    mount();
    submit();
    await vi.waitFor(() =>
      expect(api['saveProviderSettings']).toHaveBeenCalledWith('custom-openai', {
        baseUrl: 'https://example.test/v1',
      })
    );
    expect(saveButton()?.disabled).toBe(true);
    expect(root().querySelector('[data-testid="provider-settings-save"] ngx-decaf-spinner')).not.toBeNull();
    expect(root().querySelector('app-providers-settings')?.getAttribute('aria-busy') ?? root().getAttribute('aria-busy')).toBe('true');
    expect(field().disabled).toBe(false);

    submit('https://second.test/v1');
    expect(api['saveProviderSettings']).toHaveBeenCalledTimes(1);

    pending.resolve({ id: 'custom-openai' });
    await vi.waitFor(() => expect(success).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(saveButton()?.disabled).toBe(false));
    expect(api['aiProviders']).toHaveBeenCalledTimes(1);
    expect(failure).not.toHaveBeenCalled();
  });

  it('releases the pending state and reports the error when the save fails', async () => {
    api['saveProviderSettings'].mockRejectedValue(new Error('save refused'));
    mount();
    submit();
    await vi.waitFor(() => expect(failure).toHaveBeenCalledTimes(1));
    expect(String(failure.mock.calls[0][0])).toContain('save refused');
    await vi.waitFor(() => expect(saveButton()?.disabled).toBe(false));
    expect(success).not.toHaveBeenCalled();
    expect(api['aiProviders']).not.toHaveBeenCalled();
    expect(root().querySelector('[data-testid="provider-custom-openai"]')).not.toBeNull();
  });

  it('releases the pending state when the save passes the 30 s limit', async () => {
    api['saveProviderSettings'].mockReturnValue(deferred<unknown>().promise);
    mount();
    vi.useFakeTimers();
    submit();
    await vi.advanceTimersByTimeAsync(0);
    expect(saveButton()?.disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(30_000);
    await vi.waitFor(() => expect(failure).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(saveButton()?.disabled).toBe(false));
    expect(String(failure.mock.calls[0][0])).toContain('30');
    expect(success).not.toHaveBeenCalled();
  });
});
