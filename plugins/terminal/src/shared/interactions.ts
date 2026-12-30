import type {
  TerminalInteractionKind,
  TerminalInteractionStatus,
} from "./models/TerminalInteraction";

/**
 * @description One selectable answer option
 * @interface TerminalQuestionOption
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalQuestionOption {
  /** Option label shown to the user. */
  label: string;
  /** Optional explanatory text rendered under the label. */
  description?: string;
}

/**
 * @description One structured question posed to the user
 * @interface TerminalQuestionItem
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalQuestionItem {
  /** The question text; must be non-empty. */
  question: string;
  /** Short heading used by the terminal surface. */
  header?: string;
  /** Selectable options; omitted for free-text answers. */
  options?: TerminalQuestionOption[];
  /** Whether more than one option may be selected. */
  multiSelect?: boolean;
  /**
   * Whether the answer is secret: it is never stored, shown or sent to the model, which only gets
   * the name of an environment variable.
   */
  secret?: boolean;
}

/**
 * @description Answer to one {@link TerminalQuestionItem}
 * @interface TerminalQuestionAnswer
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalQuestionAnswer {
  /** Selected option labels. */
  selected: string[];
  /** Free-text answer supplied alongside or instead of options. */
  custom?: string;
  /** The question was secret: the value is not here. */
  secret?: true;
  /** Environment variable that holds the secret in the agent's commands of the session. */
  variable?: string;
  /** The secret was too short to hide, so it was not kept. */
  tooShort?: true;
}

/**
 * @description A batched user-question request
 * @interface TerminalQuestionRequest
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalQuestionRequest {
  /** Questions asked together; at least one is required by the services. */
  questions: TerminalQuestionItem[];
}

/**
 * @description Answers returned for a {@link TerminalQuestionRequest}
 * @interface TerminalQuestionResult
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalQuestionResult {
  /** One answer per question, in request order. */
  answers: TerminalQuestionAnswer[];
}

/**
 * @description Request for an interactive tool approval
 * @interface TerminalApprovalRequest
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalApprovalRequest {
  /** Name of the tool awaiting approval. */
  toolName: string;
  /** Human-readable tool description. */
  toolDescription?: string;
  /** Tool arguments shown to the approver. */
  arguments?: Record<string, any>;
  /** Durable session the approval belongs to. */
  sessionId?: string;
  /** Why approval is required. */
  reason?: string;
}

/**
 * @description Decision returned for a {@link TerminalApprovalRequest}
 * @interface TerminalApprovalDecision
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalApprovalDecision {
  /** Whether the tool call may proceed. */
  approved: boolean;
  /** Human-readable denial reason. */
  reason?: string;
}

/**
 * @description Server-verified human identity attached to an approval decision
 * @summary Derived from an {@link ApprovalAccessGrant} after human credential
 * verification; never populated from request bodies.
 * @interface TerminalApprovalAuthorization
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalApprovalAuthorization {
  /** Actor derived from the verified human credential or nonce. */
  actor: string;
  /** Credential source that authorized the decision. */
  credentialSource: string;
}

/**
 * @description Serialized view of one terminal interaction
 * @summary This is the wire shape returned by the `/terminal/interactions`
 * routes and pushed to the web surface over SSE; it contains no service state.
 * @interface TerminalInteractionSnapshot
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalInteractionSnapshot {
  /** Interaction id. */
  id: string;
  /** Durable session the interaction belongs to. */
  sessionId: string;
  /** Whether this is a question or an approval. */
  kind: TerminalInteractionKind;
  /** Current lifecycle status. */
  status: TerminalInteractionStatus;
  /** Kind-specific request payload. */
  payload: Record<string, any>;
  /** Recorded answer once the interaction settles. */
  answer?: Record<string, any>;
  /** Cancellation or decision reason. */
  reason?: string;
  /** Verified human actor recorded on an approval decision. */
  actor?: string;
  /** Credential source that authorized an approval decision. */
  credentialSource?: string;
  /** Creation timestamp in epoch milliseconds. */
  createdAt: number;
  /** Last update timestamp in epoch milliseconds. */
  updatedAt: number;
  /** Expiry timestamp in epoch milliseconds, when a timeout applies. */
  expiresAt?: number;
}

/**
 * @description Answer body accepted when settling an interaction
 * @interface TerminalInteractionSubmission
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalInteractionSubmission {
  /** Answer object; `answers` for questions, `approved` for approvals. */
  answer: Record<string, any>;
  /** Optional reason recorded with the settlement. */
  reason?: string;
}

/**
 * @description Options controlling how long a terminal request waits
 * @summary A `timeoutMs` of `0` disables the timer; `signal` cancels a pending
 * wait and settles it as cancelled.
 * @interface TerminalWaitOptions
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalWaitOptions {
  /** Wait timeout in milliseconds; `0` disables the timer. */
  timeoutMs?: number;
  /** Abort signal that cancels the wait. */
  signal?: AbortSignal;
}

/**
 * @description A user-question request bound to a durable session
 * @summary Extends {@link TerminalQuestionRequest} with the session id the
 * persisted interaction belongs to.
 * @interface TerminalQuestionAskRequest
 * @extends TerminalQuestionRequest
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalQuestionAskRequest extends TerminalQuestionRequest {
  /** Durable session the questions belong to. */
  sessionId: string;
}

/**
 * @description Input accepted when creating a pending interaction
 * @interface TerminalInteractionCreateInput
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalInteractionCreateInput {
  /** Durable session the interaction belongs to. */
  sessionId: string;
  /** Whether the interaction is a question or an approval. */
  kind: TerminalInteractionKind;
  /** Kind-specific request payload. */
  payload: Record<string, any>;
  /** Wait timeout in milliseconds; defaults per interaction kind. */
  timeoutMs?: number;
  /** Cancellation or decision reason recorded at creation. */
  reason?: string;
}
