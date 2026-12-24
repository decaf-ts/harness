/**
 * @module harness-providers/ui/components/list/list.component.spec
 * @summary The list of the providers alone, over the real service: its states, the keyboard of its tabs and what it saves on the way out.
 */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en as appEn } from '../../../../../../src/ui/harness/testing/catalogs';
import pluginEn from '../../i18n/en.json';
import { DcfHarnessProvidersService } from '../../services/providers.service';
import { PROVIDERS_TRANSPORT } from '../../transport/providers.transport';
import { DcfHarnessProvidersListComponent } from './list.component';

const app = appEn as any;
const en = {
  ...app,
  harness: { ...app.harness, ai: { ...app.harness.ai, providers: { ...pluginEn.harness.ai.providers, ...app.harness.ai.providers } } },
};

const provider = (id: string) => ({
  id,
  label: `Provider ${id}`,
  baseUrl: `https://${id}.test/v1`,
  protocol: 'openai-completions',
  models: [{ id: 'alpha' }],
  enabled: true,
  hasCredential: false,
  createdAt: 1,
  updatedAt: 1,
});

describe('DcfHarnessProvidersListComponent', () => {
  let fixture: ComponentFixture<DcfHarnessProvidersListComponent>;
  let transport: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    transport = {
      list: vi.fn(async () => [provider('a'), provider('b'), provider('c')]),
      update: vi.fn(async (id: string, body: object) => ({ ...provider(id), ...body })),
      create: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
        { provide: PROVIDERS_TRANSPORT, useValue: transport },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  function mount(): void {
    fixture = TestBed.createComponent(DcfHarnessProvidersListComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  it('C57 tells its states apart', async () => {
    let answer!: (rows: unknown[]) => void;
    transport['list'].mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    mount();
    expect(find('[data-testid="provider-loading"]')).not.toBeNull();
    expect(find('[data-testid="provider-empty"]')).toBeNull();
    expect(find('[data-testid="provider-load-error"]')).toBeNull();
    answer([]);
    await until(() => expect(find('[data-testid="provider-empty"]')).not.toBeNull());
    expect(find('[data-testid="provider-loading"]')).toBeNull();
    fixture.destroy();
    document.body.replaceChildren();

    transport['list'].mockRejectedValueOnce(new Error('offline'));
    mount();
    await until(() => expect(find('[data-testid="provider-load-error"]')!.textContent).toContain('offline'));
    expect(find('[data-testid="provider-empty"]')).toBeNull();
    expect(find('[data-testid="provider-loading"]')).toBeNull();
    const reads = transport['list'].mock.calls.length;
    find('[data-testid="provider-retry"] button')!.click();
    await until(() => expect(find('[data-testid="provider-tab-a"]')).not.toBeNull());
    expect(transport['list']).toHaveBeenCalledTimes(reads + 1);
    expect(find('[data-testid="provider-load-error"]')).toBeNull();
  });

  it('C58 moves with the keyboard', async () => {
    mount();
    const tab = (id: string) => find<HTMLButtonElement>(`[data-testid="provider-tab-${id}"] button`)!;
    await until(() => expect(tab('a')).not.toBeNull());
    const press = async (from: string, key: string, to: string): Promise<void> => {
      tab(from).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await until(() => expect(document.activeElement).toBe(tab(to)));
      for (const id of ['a', 'b', 'c']) {
        expect(tab(id).getAttribute('aria-selected')).toBe(String(id === to));
        expect(tab(id).getAttribute('tabindex')).toBe(id === to ? '0' : '-1');
      }
    };
    await press('a', 'ArrowUp', 'c');
    await press('c', 'ArrowDown', 'a');
    await press('a', 'ArrowLeft', 'c');
    await press('c', 'ArrowRight', 'a');
    await press('a', 'End', 'c');
    await press('c', 'Home', 'a');
  });

  it('C59 saves on the way out', async () => {
    const state = TestBed.inject(DcfHarnessProvidersService);
    // The form of the section, which its handler hands to the service.
    const group = new FormGroup({ protocol: new FormControl(''), baseUrl: new FormControl(''), apiKey: new FormControl('') });
    mount();
    await until(() => expect(state.selectedId()).toBe('a'));
    state.attach({ formGroup: group, uid: () => 'none' });
    await until(() => expect(group.get('baseUrl')!.value).toBe('https://a.test/v1'));
    group.get('baseUrl')!.setValue('https://a.test/v2');
    fixture.destroy();
    await vi.waitFor(() => expect(transport['update']).toHaveBeenCalledExactlyOnceWith('a', { baseUrl: 'https://a.test/v2' }));

    mount();
    await until(() => expect(find('[data-testid="provider-tab-a"]')).not.toBeNull());
    state.add();
    group.get('baseUrl')!.setValue('ftp://draft.test');
    fixture.destroy();
    expect(state.draft()).toBeNull();
    expect(transport['create']).not.toHaveBeenCalled();
  });
});
