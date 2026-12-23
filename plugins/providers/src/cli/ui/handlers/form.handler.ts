/**
 * @module harness-providers/cli/ui/handlers/form.handler
 * @description Behaviour of the form of a CLI, which is the model `CliProvider`.
 * @summary The form has no button: a field saves when it is left, on Enter, or when a select or a
 * switch changes.
 */
import type { Injector } from "@angular/core";
import { DcfCrudFormComponent, NgxEventHandler } from "@decaf-ts/for-angular";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import type { ProviderFormRef } from "../../../ui/services/providers.service";
import { CliProvider } from "../../shared/models/CliProvider";
import { DcfHarnessProvidersCliService } from "../services/cli.service";

/** What the library gives a handler: its members are called on the component that hosts them. */
interface HandlerHost {
  readonly injector: Injector;
}

/**
 * @description Handler of the form of a CLI
 * @summary `render` hands the form to the service; `handle` is the submit that Enter triggers.
 * @class CliFormHandler
 * @extends NgxEventHandler
 */
export class CliFormHandler extends NgxEventHandler {
  override async render(component: unknown): Promise<void> {
    // The engine runs the hook on the components around the form too.
    if (!(component instanceof DcfCrudFormComponent)) return;
    (component as unknown as HandlerHost).injector
      .get(DcfHarnessProvidersCliService)
      .attach(component as unknown as ProviderFormRef);
  }

  override async handle(_event: unknown, _data?: unknown, instance?: unknown): Promise<void> {
    (instance as HandlerHost).injector.get(DcfHarnessProvidersCliService).commitForm();
  }
}

/** Inputs that make the renderer draw the form of a CLI: every field saves itself, with no button. */
export const CLI_FORM = {
  model: new CliProvider(),
  globals: {
    operation: "create",
    locale: "harness.ai.cli",
    buttons: { clear: false },
    theme: { buttonsGrid: "hidden" },
  },
  handlers: {
    render: CliFormHandler,
    [ComponentEventNames.Submit]: CliFormHandler,
  },
} as const;
