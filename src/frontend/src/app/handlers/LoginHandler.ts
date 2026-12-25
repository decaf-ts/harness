/**
 * @module app/handlers/LoginHandler
 * @description Submit handler of the login form.
 * @summary Stores the pasted access token as the client's bearer token and opens the home page.
 */
import type { Injector } from "@angular/core";
import { NgxEventHandler } from "@decaf-ts/for-angular";
import { Router } from "@angular/router";
import { setHarnessApiToken } from "../services/harness-api.client";

/** What the handler receives from the renderer as its binding host. */
interface HandlerHost {
  readonly injector?: Injector;
  readonly router?: Router;
}

/**
 * @description Handles the login form submission
 * @summary Keeps the trimmed token for REST and live requests, then navigates to `/home`.
 * @class LoginHandler
 * @extends NgxEventHandler
 */
export class LoginHandler extends NgxEventHandler {
  override async handle(_event: unknown, data?: unknown, instance?: unknown): Promise<void> {
    const value = (data as { token?: unknown } | undefined)?.token;
    const token = typeof value === "string" ? value.trim() : "";
    if (!token) return;
    setHarnessApiToken(token);
    const host = instance as HandlerHost | undefined;
    const router = host?.router ?? host?.injector?.get(Router);
    await router?.navigateByUrl("/home");
  }
}
