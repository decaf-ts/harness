import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { setActivePlugins } from '@decaf-ts/harness-core/ui/common';
import { afterEach, describe, expect, it } from 'vitest';
import { DcfHarnessNoticesService, applyPluginStatuses } from '@decaf-ts/harness-core/ui/shell';
import { projectsGuard } from './projects.guard';

describe('projectsGuard', () => {
  afterEach(() => setActivePlugins(null));

  function enter(pluginStatuses: () => Promise<unknown>) {
    const ready = Promise.resolve()
      .then(pluginStatuses)
      .then(
        (statuses) => void applyPluginStatuses((Array.isArray(statuses) ? statuses : []) as never),
        () => undefined
      );
    const useValue = { ready };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: DcfHarnessNoticesService, useValue }],
    });
    return TestBed.runInInjectionContext(() => projectsGuard({} as never, {} as never)) as Promise<true | UrlTree>;
  }

  it('leads to Home while the plugin is off', async () => {
    let answer!: (statuses: unknown) => void;
    const result = enter(() => new Promise((resolve) => (answer = resolve)));
    let settled = false;
    void result.then(() => (settled = true));
    await new Promise((resolve) => setTimeout(resolve));
    expect(settled).toBe(false);
    answer([{ id: 'projects', name: '@decaf-ts/harness-projects', enabled: false }]);
    expect(TestBed.inject(Router).serializeUrl((await result) as UrlTree)).toBe('/home');
  });

  it('opens the page while the plugin is on, and when the list cannot be read', async () => {
    expect(await enter(async () => [{ id: 'projects', name: '@decaf-ts/harness-projects', enabled: true }])).toBe(true);
    TestBed.resetTestingModule();
    setActivePlugins(null);
    expect(await enter(() => Promise.reject(new Error('offline')))).toBe(true);
  });
});
