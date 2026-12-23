/**
 * @module harness-providers/ui/handlers/form.handler
 * @description Behaviour of the provider form, which is the model `CustomProvider`.
 */
import type { Injector } from "@angular/core";
import type { AbstractControl, FormGroup } from "@angular/forms";
import { NgxEventHandler, getNgxToast } from "@decaf-ts/for-angular";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import { TranslateService } from "@ngx-translate/core";
import { take } from "rxjs";
import { providerAddress, providerHostChanged } from "../../shared/address";
import type { ProviderWriteRequest } from "../../shared/contracts";
import { CustomProvider } from "../../shared/models/CustomProvider";
import { reasonOf, textOf } from "../helpers/values";
import {
  DcfHarnessProvidersService,
  type ProviderFormRef,
} from "../services/providers.service";

/** Name of the event of the cancel button. */
const CANCEL = "cancel";

/**
 * What the library gives a handler: its members are called on the component that hosts them, never on
 * the handler.
 */
interface HandlerHost {
  readonly injector: Injector;
  readonly ownedSession?: { readonly formGroup?: FormGroup };
}

/** Forms with a save in flight: a second submit of the same one is ignored. */
const saving = new WeakSet<FormGroup>();

/**
 * @description Show a problem on a field until the user changes it
 * @param {AbstractControl | null | undefined} control - the control of the field.
 * @param {string} message - the text, already translated.
 * @return {void}
 * @function refuseField
 */
export function refuseField(
  control: AbstractControl | null | undefined,
  message: string
): void {
  // The field shows an error only once it is touched, and looks when the errors change.
  control?.markAsTouched();
  control?.setErrors({ ...control.errors, server: message });
}

/**
 * @description Handler of the provider form
 * @summary `render` hands the form to the service, which fills it to edit a provider. `handle`
 * settles the address with the rule the server uses too, writes the result in the field or refuses
 * it there, and saves. A provider with a stored key that moves to another host is not sent without
 * a key: the problem shows on the key field. `cancel` empties the form.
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
    data?: unknown,
    instance?: unknown
  ): Promise<void> {
    const { injector, ownedSession } = instance as HandlerHost;
    const form = ownedSession?.formGroup;
    if (!form || saving.has(form)) return;
    const values = (data ?? {}) as Partial<ProviderWriteRequest>;
    const translate = injector.get(TranslateService);
    const control = form.get("baseUrl");
    const { address, problem } = providerAddress(values.baseUrl);
    if (problem) {
      refuseField(
        control,
        translate.instant(`harness.ai.providers.address.${problem}`)
      );
      return;
    }
    control?.setValue(address);
    const apiKey = textOf(values.apiKey).trim();
    const editing = injector.get(DcfHarnessProvidersService).editing();
    if (!apiKey && editing?.hasCredential && providerHostChanged(editing.baseUrl, address)) {
      const key = form.get("apiKey");
      refuseField(key, translate.instant("harness.ai.providers.keyForNewHost"));
      // Going back to the saved address is an answer too.
      control?.valueChanges.pipe(take(1)).subscribe(() => key?.updateValueAndValidity());
      return;
    }
    saving.add(form);
    try {
      const saved = await injector.get(DcfHarnessProvidersService).save(textOf(values.id).trim(), {
        label: textOf(values.label).trim(),
        protocol: values.protocol,
        baseUrl: address,
        models: form.get("models")?.value,
        ...(apiKey ? { apiKey } : {}),
      });
      void getNgxToast().success(
        translate.instant("harness.ai.providers.successNotice", {
          provider: saved.label,
        })
      );
    } catch (error) {
      void getNgxToast().error(
        translate.instant("harness.ai.providers.submitError", {
          message: reasonOf(error),
        })
      );
    } finally {
      saving.delete(form);
    }
  }

  /** The cancel button: leaves the edit and empties the form. */
  async cancel(
    _event: unknown,
    _data?: unknown,
    instance?: unknown
  ): Promise<void> {
    (instance as HandlerHost).injector
      .get(DcfHarnessProvidersService)
      .fill(null, false);
  }
}

/** Inputs that make the library renderer draw the provider form. */
export const PROVIDER_FORM = {
  model: new CustomProvider(),
  // The form of the settings pages: one row per field.
  tag: "ngx-decaf-harness-settings-form",
  globals: {
    operation: "create",
    locale: "harness.ai.providers",
    buttons: {
      clear: false,
      submit: { label: "saveProvider" },
      secondary: {
        text: "harness.ai.providers.cancel",
        event: CANCEL,
        fill: "outline",
      },
    },
  },
  handlers: {
    render: ProvidersFormHandler,
    [ComponentEventNames.Submit]: ProvidersFormHandler,
    [CANCEL]: ProvidersFormHandler,
  },
} as const;
