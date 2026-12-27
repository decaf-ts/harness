/**
 * @module harness-agents/ui/components/create
 * @description Window that creates an agent: name, role and description.
 * @summary A new agent has nothing yet to save by itself, so the window holds the three fields and
 * creates it with Create. An empty name keeps the window open with the refusal in the field; with
 * a name the server creates the agent with every tool and the default model, it becomes the
 * selected agent and the focus goes to its persona.
 */
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal, untracked } from "@angular/core";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { textOf } from "../../helpers/values";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { harnessAgentsCreateTheme, type IHarnessAgentsCreateTheme } from "./theme";

/**
 * @description Create agent window (`ngx-decaf-harness-agents-create`)
 * @class DcfHarnessAgentsCreateComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-create",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTextAreaComponent,
    DcfHarnessModalComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./create.component.html",
  styleUrl: "./create.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsCreateComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessAgentsCreateTheme>>();
  protected readonly resolvedTheme = computed<IHarnessAgentsCreateTheme>(() => ({
    ...harnessAgentsCreateTheme,
    ...(this.theme() ?? {}),
  }));
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-agents-create-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly state = inject(DcfHarnessAgentsService);
  protected readonly textOf = textOf;
  protected readonly name = signal("");
  protected readonly role = signal("");
  protected readonly description = signal("");

  protected readonly nameId = computed(() => `${this.uid()}-name`);
  protected readonly roleId = computed(() => `${this.uid()}-role`);
  protected readonly descriptionId = computed(() => `${this.uid()}-description`);
  /** The refusal of the server on a field other than the three, when it names none. */
  protected readonly generalError = computed(() => {
    const create = this.state.create();
    return create.text && !create.field ? create.text : "";
  });

  constructor() {
    effect(() => {
      if (this.state.create().open) return;
      untracked(() => {
        this.name.set("");
        this.role.set("");
        this.description.set("");
      });
    });
  }

  /** Opens only while no creation runs. */
  protected onOpenChange(open: boolean): void {
    if (!open) this.state.closeCreate();
  }

  protected submit(): void {
    void this.state.createAgent({
      name: this.name(),
      role: this.role(),
      description: this.description(),
    });
  }
}
