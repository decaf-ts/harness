/**
 * @module harness-providers/ui/handlers/form.handler
 * @description Behaviour of the provider form, which is the model `CustomProvider`.
 * @summary The form has no button: a field saves when it is left, on Enter, or when a select
 * changes.
 */
import type { Injector } from "@angular/core";
import { NgxEventHandler } from "@decaf-ts/for-angular";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import {
  DcfHarnessProvidersService,
  type ProviderFormRef,
} from "../services/providers.service";

/**
 * What the library gives a handler: its members are called on the component that hosts them, never on
 * the handler.
 */
interface HandlerHost {
  readonly injector: Injector;
}

/**
 * @description Handler of the provider form
 * @summary `render` hands the form to the service; `handle` is the submit that Enter triggers.
 * @class ProvidersFormHandler
 * @extends NgxEventHandler
 */
export class ProvidersFormHandler extends NgxEventHandler {
  override async render(component: unknown): Promise<void> {
    (component as HandlerHost).injector
      .get(DcfHarnessProvidersService)
      .attach(component as ProviderFormRef);
  }

  override async handle(
    _event: unknown,
    _data?: unknown,
    instance?: unknown
  ): Promise<void> {
    (instance as HandlerHost).injector.get(DcfHarnessProvidersService).commitForm();
  }
}

/** Render globals and handlers of the provider form: every field saves itself, with no button. */
export const PROVIDER_FORM = {
  globals: {
    operation: "create",
    locale: "harness.ai.providers",
    buttons: { clear: false },
    theme: { buttonsGrid: "hidden" },
  },
  handlers: {
    render: ProvidersFormHandler,
    [ComponentEventNames.Submit]: ProvidersFormHandler,
  },
} as const;
