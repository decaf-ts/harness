import { Component, inject } from "@angular/core";
import { DecafTranslatePipe } from "@decaf-ts/for-angular";
import { HarnessApprovalAccessService } from "../../services/harness-approval-access.service";

let approvalCredentialSequence = 0;

@Component({
  selector: "ngx-harness-approval-credential-prompt",
  standalone: true,
  imports: [DecafTranslatePipe],
  template: `
    @if (approvalAccess.requiresAuthentication()) {
      <section
        class="harness-approval-credential"
        role="region"
        [attr.aria-labelledby]="titleId"
        data-testid="approval-credential-prompt"
      >
        <p [id]="titleId" class="harness-approval-credential__title">
          {{ "harness.approvals.auth.required" | translate }}
        </p>
        <div class="harness-approval-credential__row">
          <label
            class="harness-approval-credential__label"
            [attr.for]="kindId"
          >
            {{ "harness.approvals.auth.kindLabel" | translate }}
          </label>
          <select
            class="harness-approval-credential__field"
            [id]="kindId"
            data-testid="approval-credential-kind"
            [value]="approvalAccess.kind()"
            (change)="setKind($event)"
          >
            <option value="approval-token">
              {{ "harness.approvals.auth.kind.approvalToken" | translate }}
            </option>
            <option value="desktop-secret">
              {{ "harness.approvals.auth.kind.desktopSecret" | translate }}
            </option>
            <option value="nonce">
              {{ "harness.approvals.auth.kind.nonce" | translate }}
            </option>
          </select>
        </div>
        <div class="harness-approval-credential__row">
          <label
            class="harness-approval-credential__label"
            [attr.for]="valueId"
          >
            {{ "harness.approvals.auth.credentialLabel" | translate }}
          </label>
          <input
            class="harness-approval-credential__field"
            [id]="valueId"
            data-testid="approval-credential-input"
            type="password"
            autocomplete="off"
            [attr.placeholder]="
              'harness.approvals.auth.credentialPlaceholder' | translate
            "
            [value]="approvalAccess.value()"
            (input)="setValue($event)"
          />
          <button
            type="button"
            class="harness-approval-credential__submit"
            data-testid="approval-credential-submit"
            [disabled]="
              !approvalAccess.value().trim() ||
              approvalAccess.state() === 'verifying'
            "
            (click)="submitCredential()"
          >
            {{ "harness.approvals.auth.submit" | translate }}
          </button>
        </div>
        <p class="harness-approval-credential__hint">
          {{ "harness.approvals.auth.hint" | translate }}
        </p>
        @if (approvalAccess.error(); as authFailure) {
          <p
            class="harness-approval-credential__error"
            role="alert"
            data-testid="approval-credential-error"
          >
            {{ authFailure.key | translate }}
            @if (authFailure.detail) {
              <span>{{ authFailure.detail }}</span>
            }
          </p>
        }
      </section>
    }
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .harness-approval-credential {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        border: 1px solid var(--dsw-alias-border-l3);
        border-radius: var(--dsw-radius-md, 8px);
        background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-layer-1));
        color: var(--dsw-alias-label-primary);
        font-size: 13px;
        line-height: 20px;
      }

      .harness-approval-credential__title,
      .harness-approval-credential__hint,
      .harness-approval-credential__error {
        margin: 0;
      }

      .harness-approval-credential__title {
        color: var(--dsw-alias-state-warning-primary, var(--dsw-alias-label-primary));
      }

      .harness-approval-credential__row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .harness-approval-credential__label {
        color: var(--dsw-alias-label-secondary);
      }

      .harness-approval-credential__field {
        min-height: 32px;
        padding: 0 8px;
        border: 0.5px solid var(--dsw-alias-border-l3);
        border-radius: var(--dsw-radius-sm, 6px);
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
        font: inherit;
      }

      .harness-approval-credential__field:focus-visible,
      .harness-approval-credential__submit:focus-visible {
        outline: 2px solid var(--dsw-alias-state-business-primary);
        outline-offset: 2px;
      }

      .harness-approval-credential__submit {
        min-height: 32px;
        padding: 0 10px;
        border: 1px solid var(--dsw-alias-state-business-primary);
        border-radius: var(--dsw-radius-sm, 6px);
        background: var(--dsw-alias-state-business-primary);
        color: var(--dsw-alias-label-on-color);
        font: inherit;
        cursor: pointer;
      }

      .harness-approval-credential__submit:disabled {
        cursor: not-allowed;
        opacity: 0.5;
      }

      .harness-approval-credential__hint {
        color: var(--dsw-alias-label-secondary);
      }

      .harness-approval-credential__error {
        color: var(--dsw-alias-state-error-primary, var(--dsw-alias-label-primary));
      }
    `,
  ],
})
/**
 * @description Inline prompt for entering a human approval credential or nonce
 * @summary Renders only while {@link HarnessApprovalAccessService.requiresAuthentication}
 * reports authentication is needed, letting the user choose a credential kind,
 * enter the secret, and verify it before an approval action is attempted.
 * @class HarnessApprovalCredentialPromptComponent
 * @category Client
 */
export class HarnessApprovalCredentialPromptComponent {
  /** Shared human approval credential service driving the prompt state. */
  readonly approvalAccess = inject(HarnessApprovalAccessService);
  /** Stable id of the prompt title element for `aria-labelledby`. */
  readonly titleId = `harness-approval-credential-title-${++approvalCredentialSequence}`;
  /** Stable id of the credential kind select element. */
  readonly kindId = `harness-approval-credential-kind-${approvalCredentialSequence}`;
  /** Stable id of the credential value input element. */
  readonly valueId = `harness-approval-credential-value-${approvalCredentialSequence}`;

  /**
   * @description Updates the selected credential kind from the select element
   * @param {Event} event The select change event.
   * @return {void}
   */
  setKind(event: Event): void {
    this.approvalAccess.setKindFromEvent(event);
  }

  /**
   * @description Updates the raw credential value from the input element
   * @param {Event} event The input event.
   * @return {void}
   */
  setValue(event: Event): void {
    this.approvalAccess.setValueFromEvent(event);
  }

  /**
   * @description Verifies and stores the entered approval credential
   * @return {Promise<void>} resolves when the credential verification settles.
   */
  async submitCredential(): Promise<void> {
    await this.approvalAccess.submitCredential();
  }
}
