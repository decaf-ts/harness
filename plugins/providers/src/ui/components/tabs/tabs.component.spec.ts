import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROVIDERS_TRANSPORT } from '../../transport/providers.transport';
import { DcfHarnessProvidersTabsComponent } from './tabs.component';
import { providersTabs, registerProvidersTab } from './tabs.registry';

@Component({ selector: 'ngx-decaf-test-screen', template: 'screen' })
class Screen {}

describe('DcfHarnessProvidersTabsComponent', () => {
  const cleanups: (() => void)[] = [];
  const fixtures: ComponentFixture<DcfHarnessProvidersTabsComponent>[] = [];
  const add = (id: string, order: number, loadComponent = async () => Screen) => {
    const dispose = registerProvidersTab({ id, title: id, order, loadComponent });
    cleanups.push(dispose);
    return dispose;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideTranslateService(), { provide: PROVIDERS_TRANSPORT, useValue: { list: async () => [], getDefault: async () => undefined } }],
    });
  });
  afterEach(() => {
    // A renderer that draws after its test ended asks for a registry the next file may have reset.
    fixtures.splice(0).forEach((fixture) => fixture.destroy());
    cleanups.splice(0).forEach((clean) => clean());
  });

  function mount() {
    const fixture = TestBed.createComponent(DcfHarnessProvidersTabsComponent);
    fixtures.push(fixture);
    const root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    const tab = (title: string) =>
      [...root.querySelectorAll<HTMLElement>('ngx-decaf-tab > div > [role="tablist"] [role="tab"]')].find((item) => item.textContent!.trim() === title)!;
    const until = (check: () => void) =>
      vi.waitFor(() => {
        fixture.detectChanges();
        check();
      });
    return { root, tab, until };
  }

  it('orders the tabs and takes them back', () => {
    const last = add('b', 2);
    add('a', 1);
    expect(providersTabs().map(({ id }) => id)).toEqual(['a', 'b']);
    last();
    expect(providersTabs().map(({ id }) => id)).toEqual(['a']);
  });

  it('loads a tab when it is first opened, and asks again after a failure', async () => {
    const load = vi.fn<() => Promise<typeof Screen>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(Screen);
    add('late', 1, load);
    const { root, tab, until } = mount();
    expect(load).not.toHaveBeenCalled();
    tab('late').click();
    await until(() => expect(root.querySelector('[data-testid="provider-tab-failed"] [role="alert"]')).not.toBeNull());
    root.querySelector<HTMLElement>('[data-testid="provider-tab-failed"] button')!.click();
    await until(() => expect(root.querySelector('ngx-decaf-test-screen')).not.toBeNull());
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('opens the first tab when the open one leaves, and stays there when it comes back', async () => {
    const dispose = add('gone', 1);
    const { root, tab, until } = mount();
    tab('gone').click();
    await until(() => expect(root.querySelector('ngx-decaf-test-screen')).not.toBeNull());
    dispose();
    await until(() => expect(root.querySelector('ngx-decaf-test-screen')).toBeNull());
    add('gone', 1);
    await until(() => expect(tab('gone').getAttribute('aria-selected')).toBe('false'));
    expect(root.querySelector('ngx-decaf-test-screen')).toBeNull();
  });
});
