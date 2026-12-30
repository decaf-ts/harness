import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { setActivePlugins } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessNoticesService, applyPluginStatuses } from '@decaf-ts/harness-core/ui/shell';
import { afterEach, describe, expect, it } from 'vitest';
import { workflowsGuard } from './workflows.guard';

describe('workflows guard', () => {
  afterEach(() => setActivePlugins(null));

  function configure(enabled: boolean): void {
    applyPluginStatuses([
      { id: 'studio.workflows', name: '@decaf-ts/harness-studio-workflows', enabled },
    ] as never);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DcfHarnessNoticesService, useValue: { ready: Promise.resolve() } },
      ],
    });
  }

  function run(): Promise<true | UrlTree> {
    return TestBed.runInInjectionContext(() => workflowsGuard({} as never, {} as never)) as Promise<true | UrlTree>;
  }

  it('leads to Home while the plugin is off', async () => {
    configure(false);
    const guarded = await run();
    expect(TestBed.inject(Router).serializeUrl(guarded as UrlTree)).toBe('/home');
  });

  it('opens the page while it is on', async () => {
    configure(true);
    const guard = await run();
    expect(guard).toBe(true);
  });
});
