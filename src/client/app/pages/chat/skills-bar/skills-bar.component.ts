import {
  Component,
  ElementRef,
  computed,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";

/**
 * @description One catalogued skill offered by the chat skills bar
 * @interface HarnessSkillOption
 * @memberOf module:harness.client.chat
 */
export interface HarnessSkillOption {
  /** Skill name entered after the slash when invoked. */
  readonly name: string;
  /** One-line description shown under the name. */
  readonly description?: string;
  /** Catalog source (plugin or filesystem). */
  readonly source?: string;
}

let skillsBarSequence = 0;

/**
 * @description Keyboard-accessible skill catalog strip for the chat page
 * @summary Surfaces the merged skill catalog next to the composer so a user can
 * invoke a skill the same way the model does (`/name`). The toggle is a native
 * button with `aria-expanded`/`aria-controls`; the panel is a list of native
 * buttons so Tab/Enter/Space work without custom key handling. Escape closes the
 * panel and returns focus to the toggle. Selecting a skill emits its name for the
 * host to insert into the draft.
 * @class ChatSkillsBarComponent
 * @example
 * ```html
 * <ngx-harness-chat-skills-bar
 *   [skills]="skills()"
 *   (select)="insertSkill($event)"
 * />
 * ```
 */
@Component({
  selector: "ngx-harness-chat-skills-bar",
  templateUrl: "./skills-bar.component.html",
  styleUrls: ["./skills-bar.component.scss"],
  imports: [DecafTranslatePipe],
  standalone: true,
})
export class ChatSkillsBarComponent {
  /** Skills offered by the bar. */
  readonly skills = input<HarnessSkillOption[]>([]);
  /** Emits the name of the selected skill. */
  readonly select = output<string>();

  /** Panel instance id for the toggle's `aria-controls`. */
  readonly panelId = `harness-chat-skills-bar-${++skillsBarSequence}`;

  /** Whether the panel is open. */
  readonly open = signal(false);

  /** Toggle button reference, used to restore focus on close. */
  readonly toggleButton = viewChild<ElementRef<HTMLButtonElement>>("skillsToggle");

  /** Whether the catalog has any skills to offer. */
  readonly hasSkills = computed(() => this.skills().length > 0);

  /** Number of skills, rendered in the toggle label. */
  readonly count = computed(() => this.skills().length);

  /** Opens or closes the panel. */
  toggle(): void {
    this.open.update((value) => !value);
  }

  /** Closes the panel and returns focus to the toggle. */
  close(): void {
    this.open.set(false);
    this.toggleButton()?.nativeElement.focus();
  }

  /** Handles Escape while the panel is open. */
  onKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape" && this.open()) {
      event.preventDefault();
      this.close();
    }
  }

  /** Emits the selected skill and closes the panel. */
  choose(skill: HarnessSkillOption): void {
    this.select.emit(skill.name);
    this.open.set(false);
  }
}
