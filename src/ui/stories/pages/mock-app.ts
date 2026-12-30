/**
 * @module stories/pages/mock-app
 * @description The one mock environment of the page stories: the real application, with a fake server.
 * @summary Mounts `AppComponent` with the application providers, a disabled initial navigation and the
 * mock server replacing `fetch` for the API base. Every page story shares this environment.
 */
import { HashLocationStrategy, LocationStrategy } from '@angular/common';
import { provideHttpClient, withFetch } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EnvironmentProviders,
  Provider,
  effect,
  inject,
  input,
  provideEnvironmentInitializer,
} from '@angular/core';
import { Router, provideRouter, withDisabledInitialNavigation } from '@angular/router';
import { NgxMenuService } from '@decaf-ts/for-angular';
import { HARNESS_UPDATES, ReadCache, type HarnessUpdates } from '@decaf-ts/harness-core/ui/shell';
import { provideIonicAngular } from '@ionic/angular';
import { applicationConfig, moduleMetadata, type Meta } from '@storybook/angular-vite';
import { AppComponent } from '../../../frontend/src/app/app.component';
import { appConfig } from '../../../frontend/src/app/app.config';
import { HARNESS_PLUGINS } from '../../../frontend/src/app/plugins/plugins.generated';
import { resolveHarnessApiBase } from '../../../frontend/src/app/services/harness-api.client';
import { MockServer, type MockServerConstructor } from './mock-server';
import { SESSIONS } from './sessions';
import type { MockSession } from './session-fixture';

/** Storage key of the sidebar choice; the story clears it so every run starts expanded. */
const SIDEBAR_STATE_KEY = NgxMenuService.STORAGE_MENU_STATE_KEY;

/**
 * @description Host component of every page story: navigates the real application to an address.
 * @class MockAppComponent
 * @memberOf module:stories/pages/mock-app
 */
@Component({
  selector: 'harness-mock-app',
  imports: [AppComponent],
  template: '<ngx-harness-root />',
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MockAppComponent {
  /** Address inside the application. */
  readonly url = input.required<string>();

  constructor() {
    const router = inject(Router);
    effect(() => void router.navigateByUrl(this.url()));
  }
}

/**
 * @description Providers of the mock environment: the real application and the fake API server.
 * @param {readonly MockSession[]} [sessions=SESSIONS] - mock sessions served by the fake server.
 * @param {MockServerConstructor} [Server=MockServer] - fake server class the page story uses.
 * @return {(Provider | EnvironmentProviders)[]} providers for a story or a test bootstrap.
 * @function mockAppProviders
 * @memberOf module:stories/pages/mock-app
 */
export function mockAppProviders(
  sessions: readonly MockSession[] = SESSIONS,
  Server: MockServerConstructor = MockServer
): (Provider | EnvironmentProviders)[] {
  const holder: { server?: MockServer } = {};
  return [
    provideEnvironmentInitializer(() => {
      clearSidebarState();
      // Before the app initializers, which already fetch.
      const real = globalThis.fetch;
      const server = new Server(
        resolveHarnessApiBase(),
        sessions,
        HARNESS_PLUGINS.map(({ id }) => id),
        real.bind(globalThis)
      );
      holder.server = server as MockServer;
      globalThis.fetch = server.fetch;
      inject(DestroyRef).onDestroy(() => {
        server.stop();
        if (globalThis.fetch === server.fetch) globalThis.fetch = real;
      });
    }),
    // The page follows a conversation and the notices through the entry, over the mock's own events.
    {
      provide: HARNESS_UPDATES,
      useFactory: (): HarnessUpdates => {
        let entry: HarnessUpdates | undefined;
        const reads = new ReadCache();
        return {
          read: (name, key, load) => reads.read(name, key, load),
          drop: (name) => reads.drop(name),
          observe: (name, id, changed, options) => {
            entry ??= holder.server?.updates();
            return entry ? entry.observe(name, id, changed, options) : () => undefined;
          },
        };
      },
    },
    provideRouter([], withDisabledInitialNavigation()),
    // Storybook compiles the application and the library as separate modules, so the Ionic input
    // binding that `ion-router-outlet` needs to bind route data comes from this copy (as in preview.ts).
    provideIonicAngular(),
    ...appConfig.providers,
    provideHttpClient(withFetch()),
    { provide: LocationStrategy, useClass: HashLocationStrategy },
  ];
}

function clearSidebarState(): void {
  try {
    localStorage.removeItem(SIDEBAR_STATE_KEY);
  } catch {
    // Storage is unavailable; the story starts clean anyway.
  }
}

/**
 * @description Story meta of a page story: the mock environment applied around `<harness-mock-app>`.
 * @param {MockServerConstructor} [Server=MockServer] - fake server class the page story uses.
 * @return {Partial<Meta<MockAppComponent>>} the decorators and render function of the page story.
 * @function mockPage
 * @memberOf module:stories/pages/mock-app
 */
export function mockPage(Server: MockServerConstructor = MockServer): Partial<Meta<MockAppComponent>> {
  return {
    tags: ['!autodocs'],
    decorators: [
      applicationConfig({ providers: mockAppProviders(SESSIONS, Server) }),
      moduleMetadata({ imports: [MockAppComponent] }),
    ],
    render: (args) => ({
      template: '<ion-app><harness-mock-app [url]="url" /></ion-app>',
      props: args,
    }),
  };
}
