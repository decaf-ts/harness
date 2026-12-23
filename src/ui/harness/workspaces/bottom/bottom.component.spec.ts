import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component, DestroyRef, inject, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from '../../api/harness-api.service';
import { setActivePlugins } from '../../right-panel/harness-right-panel/plugin-activity';
import { WorkspaceService } from '../workspace.service';
import { DcfHarnessWorkspacesBottomComponent } from './bottom.component';
import { registerWorkspaceBottomEntry, workspaceBottomEntry } from './bottom.registry';
import { workspacesBottomTheme } from './theme';

const log: string[] = [];

@Component({ selector: 'ngx-test-seat', template: '{{ sessionId() }}' })
class SeatComponent {
  readonly workspaceId = input<string>();
  readonly sessionId = input<string>();
  readonly apiBaseUrl = input<string>();
  readonly apiToken = input<string>();
  readonly instanceKey = input<string>();
  readonly takeFocus = input<boolean>();
  constructor() {
    log.push('created');
    inject(DestroyRef).onDestroy(() => log.push('destroyed'));
  }
}

@Component({
  imports: [DcfHarnessWorkspacesBottomComponent],
  template: `<button aria-controls="region"></button><footer id="region"><ngx-decaf-harness-workspaces-bottom /></footer>`,
})
class HostComponent {}

const HOST_INPUTS = ['workspaceId', 'sessionId', 'apiBaseUrl', 'apiToken', 'instanceKey', 'takeFocus'];

describe('DcfHarnessWorkspacesBottomComponent', () => {
  const activeWorkspaceId = signal<string | null>('w1');
  const activeSessionId = signal<string | null>('s1');
  const draftSessionId = signal<string | null>(null);
  let height = 0;
  let resized: () => void = () => undefined;
  let dispose: (() => void) | undefined;

  beforeEach(() => {
    log.length = 0;
    height = 0;
    activeWorkspaceId.set('w1');
    activeSessionId.set('s1');
    draftSessionId.set(null);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe(): void {}
        disconnect(): void {}
      }
    );
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => height });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideRouter([]),
        { provide: HARNESS_UI_API_BASE, useValue: 'http://x' },
        { provide: HARNESS_UI_API_TOKEN, useValue: () => 'token' },
        { provide: WorkspaceService, useValue: { activeWorkspaceId, activeSessionId, draftSessionId } },
      ],
    });
  });

  afterEach(() => {
    dispose?.();
    setActivePlugins(null);
    Reflect.deleteProperty(HTMLElement.prototype, 'clientHeight');
    vi.unstubAllGlobals();
  });

  function mount(loadComponent?: () => Promise<typeof SeatComponent>) {
    dispose = registerWorkspaceBottomEntry({
      id: 'seat',
      labelKey: 'seat.label',
      pluginId: 'seat',
      settingsKey: 'seat-settings',
      hostInputs: HOST_INPUTS,
      loadComponent,
    });
    const fixture = TestBed.createComponent(HostComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async (): Promise<void> => {
      for (let turn = 0; turn < 3; turn += 1) {
        TestBed.tick();
        fixture.detectChanges();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    };
    return {
      fixture,
      el,
      settle,
      show: async (size: number): Promise<void> => {
        height = size;
        resized();
        await settle();
      },
      find: (id: string) => el.querySelector<HTMLElement>(`[data-testid="workspaces-bottom${id}"]`),
      seat: () => fixture.debugElement.query(By.directive(SeatComponent))?.componentInstance as SeatComponent,
    };
  }

  it('loads and mounts nothing until it is shown, then gives the host values', async () => {
    const load = vi.fn(async () => SeatComponent);
    const { el, settle, show, seat } = mount(load);
    await settle();
    expect(load).not.toHaveBeenCalled();
    el.querySelector('button')!.focus();
    await show(260);
    expect(load).toHaveBeenCalledOnce();
    expect(
      Object.fromEntries(HOST_INPUTS.map((name) => [name, (seat() as unknown as Record<string, () => unknown>)[name]()]))
    ).toEqual({
      workspaceId: 'w1',
      sessionId: 's1',
      apiBaseUrl: 'http://x',
      apiToken: 'token',
      instanceKey: 'bottom.w1',
      takeFocus: true,
    });
  });

  it('keeps the component while hidden and through a change of conversation', async () => {
    const { settle, show, seat } = mount(async () => SeatComponent);
    await show(260);
    expect(seat().takeFocus()).toBe(false);
    await show(0);
    await show(260);
    activeSessionId.set(null);
    draftSessionId.set('d1');
    await settle();
    expect(seat().sessionId()).toBe('d1');
    expect(log).toEqual(['created']);
  });

  it('creates another one for another workspace, only when it is shown', async () => {
    const { settle, show, seat } = mount(async () => SeatComponent);
    await show(260);
    await show(0);
    activeWorkspaceId.set('w2');
    await settle();
    expect([log, seat().workspaceId()]).toEqual([['created'], 'w1']);
    await show(260);
    expect([...log].sort()).toEqual(['created', 'created', 'destroyed']);
    expect(seat().instanceKey()).toBe('bottom.w2');
  });

  it('says that no workspace is open', async () => {
    activeWorkspaceId.set(null);
    const load = vi.fn(async () => SeatComponent);
    const { show, find } = mount(load);
    await show(260);
    expect(find('-empty')?.getAttribute('role')).toBe('status');
    expect(load).not.toHaveBeenCalled();
  });

  it('offers the settings while the plugin is off', async () => {
    setActivePlugins([]);
    const { show, find, seat } = mount();
    await show(260);
    expect(find('-off')?.querySelector('a')?.getAttribute('href')).toBe('/settings/seat-settings');
    for (const token of workspacesBottomTheme.enable.split(' ')) {
      expect(find('-off')?.querySelector('a')?.classList.contains(token), token).toBe(true);
    }
    expect(seat()).toBeUndefined();
  });

  it('asks again after a load that failed', async () => {
    const load = vi.fn<() => Promise<typeof SeatComponent>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(SeatComponent);
    const { show, settle, find, seat } = mount(load);
    await show(260);
    expect(find('-failed')?.getAttribute('role')).toBe('alert');
    find('-retry')!.querySelector('button')!.click();
    await settle();
    expect(seat()).toBeDefined();
  });

  it('removes only its own entry', () => {
    const first = registerWorkspaceBottomEntry({ id: 'a', labelKey: 'a' });
    dispose = registerWorkspaceBottomEntry({ id: 'b', labelKey: 'b' });
    first();
    expect(workspaceBottomEntry()?.id).toBe('b');
    dispose();
    expect(workspaceBottomEntry()).toBeNull();
  });
});
