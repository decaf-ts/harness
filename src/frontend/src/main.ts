/**
 * @description Browser entry point of the harness web client
 * @summary Publishes the generated client environment as browser globals,
 * then bootstraps the standalone {@link AppComponent} with zone change
 * detection and the providers from {@link appConfig}. A failed bootstrap is
 * reported through the decaf logger instead of being left unhandled.
 * @category Client
 */
import { provideZoneChangeDetection } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { Logging } from "@decaf-ts/logging";
import { AppComponent } from "./app/app.component";
import { appConfig } from "./app/app.config";
import { applyEnvironmentToGlobals } from "./app/runtime/browser-environment";
import { installHarnessFetchCredentials } from "./app/services/api-credentials";
import { removeSplash } from "./app/start/start.service";

applyEnvironmentToGlobals();
installHarnessFetchCredentials();

bootstrapApplication(AppComponent, {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    ...appConfig.providers,
  ],
}).catch((error) => {
  removeSplash();
  Logging.for("HarnessClientBootstrap").error(
    "Failed to bootstrap the harness client",
    error,
  );
});
