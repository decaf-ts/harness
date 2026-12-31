# Use the plugins in another Angular application

Complete example of another Angular 21 application that turns on the providers plugin and shows its list on a page.
`<harness-checkout>` stands for a checkout of this repository: today the other application compiles the plugins from
its source (Limits (a) in `../SKILL.md`).

## 1. What the server must offer

A harness server of this repository reachable by the browser (sessions, tools, stored rows and the plugin routes). The
plugins turned on must be enabled on the server too (`GET /plugins` says `enabled: true`).

## 2. `tsconfig.json` — the entries from the source

Copy the paths the application uses from `src/frontend/tsconfig.json:33-116`, pointing at `<harness-checkout>`:

```jsonc
{
  "compilerOptions": {
    "strict": true,
    "skipLibCheck": true,
    "target": "es2022",
    "module": "es2022",
    "moduleResolution": "bundler",
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "useDefineForClassFields": false,
    "resolveJsonModule": true,
    "lib": ["es2022", "DOM", "DOM.Iterable"],
    "types": [],
    "paths": {
      "@decaf-ts/core/ram": ["node_modules/@decaf-ts/core/lib/ram"],
      "@decaf-ts/overrides/ui-decorators": ["node_modules/@decaf-ts/ui-decorators/lib/esm/model/overrides.js"],
      "@decaf-ts/harness/shared": ["<harness-checkout>/src/shared/index.ts"],
      "@decaf-ts/harness-plugin-sdk": ["<harness-checkout>/harness-plugin-sdk/lib/types/index.d.mts"],
      "@decaf-ts/harness-plugin-sdk/utils": ["<harness-checkout>/harness-plugin-sdk/src/shared/utils.ts"],
      "@decaf-ts/harness-core/ui": ["<harness-checkout>/plugins/core/src/ui/public-api.ts"],
      "@decaf-ts/harness-core/ui/common": ["<harness-checkout>/plugins/core/src/ui/common.ts"],
      "@decaf-ts/harness-core/ui/shell": ["<harness-checkout>/plugins/core/src/ui/shell.ts"],
      "@decaf-ts/harness-core/ui/slots": ["<harness-checkout>/plugins/core/src/ui/slots/public-api.ts"],
      "@decaf-ts/harness-providers/ui": ["<harness-checkout>/plugins/providers/src/ui/public-api.ts"],
      "@decaf-ts/harness-providers/ui/shell": ["<harness-checkout>/plugins/providers/src/ui/shell.ts"],
      "@decaf-ts/harness-providers/shared": ["<harness-checkout>/plugins/providers/src/shared/index.ts"],
      "@decaf-ts/harness-workspaces/ui/shell": ["<harness-checkout>/plugins/workspaces/src/ui/shell.ts"]
    }
  },
  "angularCompilerOptions": { "strictTemplates": true }
}
```

Every plugin the app imports needs its `/ui`, `/ui/shell` and `/shared` paths; the core entries it reaches are those
of this list. `src/frontend/tsconfig.spec.json` and `src/frontend/src/app/plugins/tsconfig.browser-app.json` list the
whole set for every plugin today.

## 3. Styles

`src/tailwind.css` (Tailwind 4):

```css
@import "@decaf-ts/for-angular/assets/tailwind.consumer.css";
@source "./**/*.{html,ts}";
@source "<harness-checkout>/plugins/core/src/ui/**/*.{html,ts}";
@source "<harness-checkout>/plugins/providers/src/ui/**/*.{html,ts}";
```

Add one `@source` line for each plugin whose templates the app compiles, as `src/frontend/src/tailwind.css` does.
`.postcssrc.json`:

```json
{ "plugins": { "@tailwindcss/postcss": {} } }
```

`angular.json` build `styles`:

```json
["src/tailwind.css", "<harness-checkout>/plugins/core/src/ui/styles/variables.css"]
```

`variables.css` imports the for-angular sheets and `tokens.css` (the `--dcf-harness-*` values, light on `:root` and
dark on `.dcf-palette-dark`). Put `class="dcf-palette-dark"` on `<html>` in `index.html` for a dark first paint, as
`src/frontend/src/index.html` does.

## 4. `src/main.ts`

```ts
import "reflect-metadata";
import { bootstrapApplication } from "@angular/platform-browser";
import { AppComponent } from "./app/AppComponent";
import { appConfig } from "./app/app.config";

bootstrapApplication(AppComponent, appConfig);
```

`src/polyfills.ts` adds the Node-style globals the decaf packages read (`src/frontend/src/polyfills.ts`):

```ts
import "zone.js";
(globalThis as any).process ??= { env: {} };
(globalThis as any).Buffer ??= [];
```

`src/app/AppComponent.ts`:

```ts
import { ChangeDetectionStrategy, Component } from "@angular/core";
import { RouterOutlet } from "@angular/router";

@Component({
  selector: "app-root",
  standalone: true,
  imports: [RouterOutlet],
  template: "<router-outlet />",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {}
```

## 5. `src/app/app.config.ts`

```ts
import { ApplicationConfig, inject, provideAppInitializer, provideZoneChangeDetection } from "@angular/core";
import { provideHttpClient } from "@angular/common/http";
import { provideTranslateService } from "@ngx-translate/core";
import {
  CPTKN,
  provideDecafDarkMode,
  provideDecafDynamicComponents,
  provideDecafRoutes,
} from "@decaf-ts/for-angular";
import type { BrandingTarget } from "@decaf-ts/harness/shared";
import {
  DEFAULT_THEME_MODE,
  HARNESS_PREFERENCES_API,
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  type HarnessGeneralValues,
  type HarnessPreferencesApi,
  type HarnessPreferencesDocument,
  type HarnessWorkspaceValues,
} from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessNoticesService, generalSettingsValues, provideHarnessPageTransition, provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { provideHarnessProviders, ProvidersPlugin } from "@decaf-ts/harness-providers/ui/shell";
import { workspaceSettingsValues } from "@decaf-ts/harness-workspaces/ui/shell";
import { AppRoutes } from "./AppRoutes";

/** The preferences contract of the core over the REST routes of the server. */
class HarnessPreferencesClient implements HarnessPreferencesApi {
  readonly generalDefaults: HarnessGeneralValues = generalSettingsValues();
  readonly workspaceDefaults: HarnessWorkspaceValues = workspaceSettingsValues();

  constructor(private readonly baseUrl: string, private readonly token: () => string | undefined) {}

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const token = this.token();
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        accept: "application/json",
        ...(body !== undefined && { "content-type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}`);
    return (await response.json()) as T;
  }

  settings(): Promise<HarnessPreferencesDocument> {
    return this.call<HarnessPreferencesDocument>("GET", "/settings");
  }

  generalSettings(): Promise<HarnessGeneralValues> {
    return this.call<HarnessGeneralValues>("GET", "/general-settings");
  }

  saveGeneralSettings(values: Partial<HarnessGeneralValues>): Promise<HarnessGeneralValues> {
    return this.call<HarnessGeneralValues>("PUT", "/general-settings", values);
  }

  workspaceSettings(): Promise<HarnessWorkspaceValues> {
    return this.call<HarnessWorkspaceValues>("GET", "/workspace-settings");
  }

  saveWorkspaceSettings(values: Partial<HarnessWorkspaceValues>): Promise<HarnessWorkspaceValues> {
    return this.call<HarnessWorkspaceValues>("PUT", "/workspace-settings", values);
  }

  uploadBrandingAsset(target: BrandingTarget, upload: { contentType: string; data: string }): Promise<{ version: number }> {
    return this.call<{ version: number }>("PUT", `/branding/${encodeURIComponent(target)}`, upload);
  }

  async deleteBrandingAsset(target: BrandingTarget): Promise<void> {
    await fetch(`${this.baseUrl}/branding/${encodeURIComponent(target)}`, {
      method: "DELETE",
      headers: { ...(this.token() && { Authorization: `Bearer ${this.token()}` }) },
    });
  }

  brandingAssetUrl(target: BrandingTarget, version: number): string {
    return `${this.baseUrl}/branding/${encodeURIComponent(target)}?v=${encodeURIComponent(String(version))}`;
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: CPTKN, useValue: provideDecafDynamicComponents() },
    provideHarnessPageTransition(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideDecafDarkMode(DEFAULT_THEME_MODE),
    provideDecafRoutes(AppRoutes),
    provideHttpClient(),
    provideTranslateService({ fallbackLang: "en", lang: "en" }),
    // Address and token of the harness server.
    { provide: HARNESS_UI_API_BASE, useValue: "http://127.0.0.1:3000" },
    { provide: HARNESS_UI_API_TOKEN, useValue: () => undefined },
    // The contracts the core asks from outside a plugin.
    {
      provide: HARNESS_PREFERENCES_API,
      useFactory: (baseUrl: string, token: () => string | undefined) => new HarnessPreferencesClient(baseUrl, token),
      deps: [HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN],
    },
    provideHarnessProviders(),
    // Reads `GET /plugins` (the server says which plugin is on) and follows the notices.
    provideAppInitializer(() => {
      inject(DcfHarnessNoticesService).start();
    }),
    // Turns the plugin on (its injector, providers, texts and start()) without putting anything in this page.
    provideHarnessPlugins([new ProvidersPlugin()]),
  ],
};
```

Replace the address and the token reader with the values of the server. The text size, language and other values the
preferences service reads come from the server rows; the client above only answers the core contract.

## 6. `src/app/AppRoutes.ts`

```ts
import type { DcfPageComponent, IDcfUiRouteConfig } from "@decaf-ts/for-angular";
import { uipage, uiroutes } from "@decaf-ts/for-angular";

@uiroutes()
export class AppRoutes {
  @uipage({ path: "", redirectTo: "providers", pathMatch: "full" })
  root!: IDcfUiRouteConfig;

  @uipage<DcfPageComponent>({
    path: "providers",
    model: () => import("./pages/providers/ProvidersPage").then((m) => m.ProvidersPage),
    isCrud: false,
    title: "providers.title",
    page: { fullscreen: true, card: "blank" },
  })
  providers!: IDcfUiRouteConfig;
}
```

## 7. `src/app/pages/providers/ProvidersPage.ts`

```ts
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { HarnessPageModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessProvidersListComponent } from "@decaf-ts/harness-providers/ui";

@uilayout("ngx-decaf-section", true, 1)
@model()
export class ProvidersPage extends HarnessPageModel {
  static ngxProviders = [DcfHarnessProvidersListComponent];

  constructor(args: ModelArg<ProvidersPage> = {}) {
    super(args);
  }

  @uislot(DcfHarnessProvidersListComponent, { enableDarkMode: false })
  override main!: string;
}
```

## 8. Check

```bash
npx tsc -p tsconfig.app.json --noEmit
```

The plugins of `provideHarnessPlugins` must be enabled on the server (`GET /plugins`). The texts of the plugins are
added to the translate service by `provideHarnessPlugins`; the application catalogue may override any key.

`provideHarnessPlugins(plugins)` leaves its second argument out: a plugin turns on and runs its `start()`, but puts
nothing in this application's page. Pass `true` (`provideHarnessPlugins(plugins, true)`) only when the plugins should
register themselves in the page: their panels in the slots, their declared shortcuts and their `page()`. A component
put by hand on a page (`@uislot`) of a plugin declared in `HarnessPlugin.components` finds the plugin's `providers`
either way, while the plugin is on.
