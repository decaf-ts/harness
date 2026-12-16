import { Component, EventEmitter, Input, Output } from "@angular/core";
import { FormControl, ReactiveFormsModule, Validators } from "@angular/forms";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { CreatorSettingsModel } from "../../../../../../../plugins/creator/src/shared/models/creator-settings.model";

export type CreatorUnlockState =
  | "loading"
  | "locked"
  | "unlocked"
  | "unavailable"
  | "error";

export type CreatorUnlockError = "wrongKey" | "unlock" | null;

@Component({
  selector: "ngx-harness-creator-unlock",
  standalone: true,
  imports: [ReactiveFormsModule, DecafTranslatePipe],
  templateUrl: "./creator-unlock.component.html",
  styleUrls: ["./creator-unlock.component.scss"],
})
export class CreatorUnlockComponent {
  @Input({ required: true }) model!: CreatorSettingsModel;
  @Input() state: CreatorUnlockState = "locked";
  @Input() busy = false;
  @Input() error: CreatorUnlockError = null;

  @Output() readonly unlockRequest = new EventEmitter<string>();
  @Output() readonly lockRequest = new EventEmitter<void>();

  readonly key = new FormControl("", {
    nonNullable: true,
    validators: [Validators.required],
  });

  get disabled(): boolean {
    return this.busy || this.state === "unavailable" || this.state === "loading";
  }

  get canSubmit(): boolean {
    return !this.disabled && this.key.value.length > 0;
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    this.submit();
  }

  submit(): void {
    this.key.markAsTouched();
    if (!this.canSubmit) return;
    this.unlockRequest.emit(this.key.value);
  }

  lock(): void {
    if (this.busy) return;
    this.lockRequest.emit();
  }

  clear(): void {
    this.key.setValue("");
    this.key.markAsUntouched();
    this.key.markAsPristine();
  }
}
