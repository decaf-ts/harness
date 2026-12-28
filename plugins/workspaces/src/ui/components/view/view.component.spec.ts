/**
 * @module harness-workspaces/ui/components/view/view.component.spec
 * @summary The other view of the side menu: host inputs, one component for each workspace, failure with Retry.
 */
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessWorkspacesViewComponent } from './view.component';

@Component({
  selector: 'dcf-test-view',
  template: '{{ workspaceId() }}|{{ treeOnly() }}',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StubViewComponent {
  readonly workspaceId = input('');
  readonly treeOnly = input(false);
}

describe('DcfHarnessWorkspacesViewComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  const mount = (loadComponent: () => Promise<Type<unknown>>) => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DcfHarnessWorkspacesViewComponent);
    fixture.componentRef.setInput('entry', {
      id: 'x.view',
      labelKey: 'x.name',
      icon: 'folders',
      loadComponent,
      hostInputs: ['workspaceId', 'treeOnly'],
    });
    fixture.componentRef.setInput('workspaceId', 'w1');
    fixture.detectChanges();
    return fixture;
  };

  it('mounts the component with the inputs its entry names, again for another workspace', async () => {
    const fixture = mount(async () => StubViewComponent);
    const host = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.textContent?.trim()).toBe('w1|true');
    });
    const first = host.querySelector('dcf-test-view');
    fixture.componentRef.setInput('workspaceId', 'w2');
    fixture.detectChanges();
    expect(host.textContent?.trim()).toBe('w2|true');
    expect(host.querySelector('dcf-test-view')).not.toBe(first);
  });

  it('says a load failed and loads again on Retry', async () => {
    const load = vi.fn<() => Promise<Type<unknown>>>().mockRejectedValueOnce(new Error('no')).mockResolvedValue(StubViewComponent);
    const fixture = mount(load);
    const host = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[role="alert"]')).not.toBeNull();
    });
    host.querySelector<HTMLButtonElement>('[data-testid="workspaces-view-retry"] button')?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('dcf-test-view')).not.toBeNull();
    });
  });
});
