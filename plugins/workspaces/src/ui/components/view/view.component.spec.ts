/**
 * @module harness-workspaces/ui/components/view/view.component.spec
 * @summary The other view of the side menu: host inputs, one component for each workspace, failure with Retry.
 */
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessWorkspacesViewComponent } from './view.component';

@Component({
  selector: 'dcf-test-view',
  template: '<p>{{ workspaceId() }}|{{ treeOnly() }}|{{ treeTitle() }}|{{ focusRequest() }}</p><button type="button" (click)="closeEvent.emit()">x</button>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StubViewComponent {
  readonly workspaceId = input('');
  readonly treeOnly = input(false);
  readonly treeTitle = input('');
  readonly focusRequest = input<number | string | null>(null);
  readonly closeEvent = output<void>();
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
      hostInputs: ['workspaceId', 'treeOnly', 'treeTitle', 'focusRequest'],
    });
    fixture.componentRef.setInput('workspaceId', 'w1');
    fixture.componentRef.setInput('title', 'repo');
    fixture.detectChanges();
    return fixture;
  };

  it('mounts the component with the inputs its entry names, again for another workspace', async () => {
    const fixture = mount(async () => StubViewComponent);
    const host = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('dcf-test-view p')?.textContent?.trim()).toBe('w1|true|repo|');
    });
    fixture.componentRef.setInput('focusRequest', 3);
    fixture.detectChanges();
    expect(host.querySelector('dcf-test-view p')?.textContent?.trim()).toBe('w1|true|repo|3');
    fixture.componentRef.setInput('focusRequest', null);
    const first = host.querySelector('dcf-test-view');
    fixture.componentRef.setInput('workspaceId', 'w2');
    fixture.detectChanges();
    expect(host.querySelector('dcf-test-view p')?.textContent?.trim()).toBe('w2|true|repo|');
    expect(host.querySelector('dcf-test-view')).not.toBe(first);
  });

  it('emits closeEvent when the mounted component asks to close', async () => {
    const fixture = mount(async () => StubViewComponent);
    const host = fixture.nativeElement as HTMLElement;
    const closed = vi.fn();
    fixture.componentInstance.closeEvent.subscribe(closed);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('dcf-test-view')).not.toBeNull();
    });
    host.querySelector<HTMLButtonElement>('dcf-test-view button')!.click();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('says a load failed and loads again on Retry', async () => {
    const load = vi.fn<() => Promise<Type<unknown>>>().mockRejectedValueOnce(new Error('no')).mockResolvedValue(StubViewComponent);
    const fixture = mount(load);
    const host = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[role="alert"]')).not.toBeNull();
    });
    expect(host.querySelector('[data-testid="workspaces-view-close"]')).not.toBeNull();
    host.querySelector<HTMLButtonElement>('[data-testid="workspaces-view-retry"] button')?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('dcf-test-view')).not.toBeNull();
    });
  });

  it('gives the failure and the loading line a Close button', async () => {
    let fail!: (reason?: unknown) => void;
    const failing = mount(
      () =>
        new Promise<Type<unknown>>((_, reject) => {
          fail = reject;
        })
    );
    const host = failing.nativeElement as HTMLElement;
    const closed = vi.fn();
    failing.componentInstance.closeEvent.subscribe(closed);
    await vi.waitFor(() => {
      failing.detectChanges();
      expect(host.querySelector('[data-testid="workspaces-view-loading"]')).not.toBeNull();
    });
    expect(host.querySelector('[data-testid="workspaces-view-close"]')).not.toBeNull();
    host.querySelector<HTMLButtonElement>('[data-testid="workspaces-view-close"] button')?.click();
    expect(closed).toHaveBeenCalledOnce();
    fail(new Error('no'));
    await vi.waitFor(() => {
      failing.detectChanges();
      expect(host.querySelector('[role="alert"]')).not.toBeNull();
    });
    const text = host.querySelector('[role="alert"]')?.textContent ?? '';
    expect(text).toContain('harness.workspace.rightPanel.retry');
    expect(text).toContain('harness.workspace.rightPanel.close');
    host.querySelector<HTMLButtonElement>('[data-testid="workspaces-view-close"] button')?.click();
    expect(closed).toHaveBeenCalledTimes(2);
    failing.destroy();
  });
});
