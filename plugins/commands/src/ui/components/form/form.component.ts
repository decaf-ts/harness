/**
 * @module harness-commands/ui/components/form
 * @description Window that creates or edits a custom command: the model `CommandForm` drawn by the renderer.
 */
import {
  ChangeDetectionStrategy,
  Component,
  EnvironmentInjector,
  computed,
  effect,
  inject,
  untracked,
  viewChild,
} from "@angular/core";
import type { FormGroup } from "@angular/forms";
import {
  DcfButtonComponent,
  DcfCrudFieldComponent,
  DcfRendererComponent,
  DcfTranslatePipe,
  Dynamic,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import { DcfHarnessModalComponent } from "@harness/ui";
import { TranslateService } from "@ngx-translate/core";
import { CommandForm, setScopeOptions } from "../../../shared/models/CommandForm.js";
import { DcfHarnessCommandsService } from "../../services/state.service";
import { harnessCommandsFormTheme, type IHarnessCommandsFormTheme } from "./theme";

// The fields are drawn by name: the reference keeps the component in the build.
void DcfCrudFieldComponent;

/**
 * @description Create and edit window (`ngx-decaf-harness-commands-form`)
 * @class DcfHarnessCommandsFormComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-commands-form",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfButtonComponent, DcfHarnessModalComponent, DcfRendererComponent, DcfTranslatePipe],
  templateUrl: "./form.component.html",
  styleUrl: "./form.component.scss",
})
export class DcfHarnessCommandsFormComponent {
  protected readonly state = inject(DcfHarnessCommandsService);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly renderer = viewChild(DcfRendererComponent);
  protected readonly theme: IHarnessCommandsFormTheme = harnessCommandsFormTheme;

  /** The open form with the model and the options that draw it. */
  protected readonly window = computed(() => {
    const open = this.state.form();
    if (!open) return null;
    // Read by the scope field when it is drawn.
    setScopeOptions(untracked(this.state.scopeOptions));
    const { name, scope, description, argumentHint, prompt } = open;
    return {
      ...open,
      model: new CommandForm({ name, scope, description, argumentHint, prompt }),
      globals: {
        operation: open.id ? "update" : "create",
        locale: "settings.commands",
        buttons: { clear: false },
        theme: { buttonsGrid: "hidden" },
      },
    };
  });

  /** Enter in a field saves, as the button does. */
  protected readonly handlers = { [ComponentEventNames.Submit]: (): Promise<void> => this.save() };

  constructor() {
    effect(() => {
      const { name, prompt } = this.state.formErrors();
      untracked(() => {
        this.refuse("name", name);
        this.refuse("prompt", prompt);
      });
    });
  }

  protected save(): Promise<void> {
    return this.state.save(this.group()?.value ?? {});
  }

  /** The library confirmation of a delete; true when the user confirms. */
  protected readonly confirmDelete = async (): Promise<boolean> => {
    const modal = await presentModalConfirm(
      {
        title: this.translate.instant("settings.commands.delete"),
        message: this.translate.instant("settings.commands.deleteConfirm"),
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    return (await modal.onDidDismiss()).role === "confirm";
  };

  private group(): FormGroup | undefined {
    return (this.renderer() as unknown as { ownedSession?: { formGroup?: FormGroup } } | undefined)?.ownedSession
      ?.formGroup;
  }

  /** Shows a problem on a field until the user changes it. */
  private refuse(field: string, key?: string): void {
    const control = key && this.group()?.get(field);
    if (!control) return;
    // The field shows an error only once it is touched, and looks when the errors change.
    control.markAsTouched();
    control.setErrors({ ...control.errors, server: this.translate.instant(key) });
  }
}
