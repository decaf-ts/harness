/**
 * @description Framework-free contracts shared by the control backend and any UI
 * layer that wires a storyboard adapter into the control surface.
 */

/**
 * @description URL prefix of the dcp-1 control protocol routes
 * @const CONTROL_API_PREFIX
 * @category Control
 */
export const CONTROL_API_PREFIX = "/control/v1";

/**
 * @description Manifest plugin id of the control plugin
 * @const CONTROL_PLUGIN_ID
 * @category Control
 */
export const CONTROL_PLUGIN_ID = "control";

/**
 * @description Decaf service key of the control service
 * @const CONTROL_SERVICE_KEY
 * @category Control
 */
export const CONTROL_SERVICE_KEY = "harness-control";

/**
 * @description Event bus channel carrying redacted control audit records
 * @const CONTROL_AUDIT_CHANNEL
 * @category Control
 */
export const CONTROL_AUDIT_CHANNEL = "control/audit";

/**
 * @description Event bus channel carrying published control events
 * @const CONTROL_EVENT_CHANNEL
 * @category Control
 */
export const CONTROL_EVENT_CHANNEL = "control/event";

/**
 * @description Event bus channel notified when the active policy changes
 * @const CONTROL_POLICY_CHANNEL
 * @category Control
 */
export const CONTROL_POLICY_CHANNEL = "control/policy";

/**
 * @description Default server name advertised in the dcp-1 descriptor
 * @const CONTROL_DEFAULT_SERVER_NAME
 * @category Control
 */
export const CONTROL_DEFAULT_SERVER_NAME = "harness";

/**
 * @description Default server version advertised in the dcp-1 descriptor
 * @const CONTROL_DEFAULT_SERVER_VERSION
 * @category Control
 */
export const CONTROL_DEFAULT_SERVER_VERSION = "1.0.0";

/**
 * @description Result of resolving a dictated utterance to a control operation
 * @summary Returned by `ControlService.voiceResolve` and
 * `POST /control/v1/voice/resolve` when a policy-allowed phrase matches; the
 * caller still decides whether to execute the resolved op.
 * @interface ControlVoiceResolution
 * @category Control
 */
export interface ControlVoiceResolution {
  surface: string;
  op: string;
  args: Record<string, unknown>;
  channel: "voice";
  policyRev: string;
}

/**
 * @description Control action attached to a storyboard step
 * @summary Lets a UI storyboard describe a step in terms of a control op
 * without embedding UI-specific code; `surface`, `op`, optional `target`, and
 * optional `args` are forwarded when the step action runs.
 * @interface StoryboardStepAction
 * @category Control
 */
export interface StoryboardStepAction {
  type: "control";
  surface: string;
  op: string;
  target?: string;
  args?: Record<string, unknown>;
}

/**
 * @description One storyboard step
 * @summary Supports semantic control actions and optional selector/screenshot
 * fallbacks; a selector or screenshot is only valid when `fallback` is `true`.
 * Unknown fields are preserved for adapter-specific UI metadata.
 * @interface StoryboardStep
 * @category Control
 */
export interface StoryboardStep {
  id?: string;
  title?: string;
  description?: string;
  targetRef?: string;
  action?: StoryboardStepAction;
  selector?: string;
  screenshot?: boolean | string;
  fallback?: true;
  controlSession?: string;
  [key: string]: unknown;
}

/**
 * @description Mutable server-side storyboard run record
 * @summary Includes lifecycle timestamps, completed step ids, whitelisted
 * refs, and the current step pointer managed by a {@link StoryboardAdapter}.
 * @interface StoryboardRun
 * @category Control
 */
export interface StoryboardRun {
  run: string;
  rev: number;
  title?: string;
  status: "running" | "completed" | "aborted";
  controlSession?: string;
  whitelistRefs: string[];
  targetRef?: string;
  currentStep?: string;
  steps: StoryboardStep[];
  completedSteps: string[];
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
  reason?: string;
}

/**
 * @description Patch applied to an existing storyboard run
 * @interface StoryboardPatch
 * @category Control
 */
export interface StoryboardPatch {
  title?: string;
  steps?: StoryboardStep[];
  currentStep?: string;
  targetRef?: string;
  whitelistRefs?: string[];
}

/**
 * @description Immutable snapshot of a storyboard run returned by a {@link StoryboardAdapter}
 * @interface StoryboardState
 * @category Control
 */
export interface StoryboardState {
  run: string;
  rev: number;
  status: StoryboardRun["status"];
  title?: string;
  controlSession?: string;
  currentStep?: string;
  completedSteps: string[];
  steps: StoryboardStep[];
  whitelistRefs: string[];
  targetRef?: string;
  startedAt: string;
  updatedAt: string;
  finishedAt?: string;
}

/**
 * @description Contract a UI host implements to back the `storyboard` control surface
 * @summary The default backend implementation is
 * `InMemoryStoryboardAdapter`. A UI layer (Child D) can replace it through
 * `ControlService.setStoryboardAdapter` so every `storyboard.*` op and the
 * `storyboard` queries/events read and mutate the UI's own storyboard state.
 * Every method receives the `controlSession` context and must enforce session
 * scoping; lifecycle methods return the new {@link StoryboardState} plus
 * optional {@link StoryboardEventDraft}s the backend publishes as control
 * events.
 * @interface StoryboardAdapter
 * @category Control
 */
export interface StoryboardAdapter {
  /**
   * Lists storyboard runs, newest first, optionally filtered by status and bounded by `limit`.
   * @param {{ status?: string, limit?: number }} input - status filter and result limit.
   * @param {{ controlSession?: string }} context - current control session scope.
   * @return {Promise<{ runs: StoryboardState[] }>} the matching runs.
   * @function list
   */
  list(
    input: { status?: string; limit?: number },
    context: { controlSession?: string }
  ): Promise<{ runs: StoryboardState[] }>;
  /**
   * Reads one storyboard run scoped to the control session.
   * @param {{ run: string }} input - the run id to read.
   * @param {{ controlSession?: string }} context - current control session scope.
   * @return {Promise<{ run: StoryboardState }>} the run state.
   * @function get
   */
  get(
    input: { run: string },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState }>;
  /**
   * Starts a new storyboard run and optionally emits the initial `step.shown` event.
   * @param {Object} input - title, validated steps, target/whitelist refs, and optional control session.
   * @param {{ controlSession?: string }} context - current control session scope.
   * @return {Promise<Object>} the new run state and optional event drafts.
   * @function start
   */
  start(
    input: {
      title?: string;
      steps?: StoryboardStep[];
      targetRef?: string;
      whitelistRefs?: string[];
      controlSession?: string;
    },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; event?: StoryboardEventDraft; events?: StoryboardEventDraft[] }>;
  /**
   * Applies a title/step/target/current-step patch with optional revision CAS.
   * @param {{ run: string, patch: StoryboardPatch, rev?: number }} input - run id, patch, and expected revision.
   * @param {{ controlSession?: string }} context - current control session scope.
   * @return {Promise<Object>} the updated run state and optional event drafts.
   * @function patch
   */
  patch(
    input: { run: string; patch: StoryboardPatch; rev?: number },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; event?: StoryboardEventDraft; events?: StoryboardEventDraft[] }>;
  /**
   * Moves the current step by id, index, or `next`/`prev` direction.
   * @param {{ run: string, to?: string | number, direction?: "next" | "prev" }} input - run id and navigation target.
   * @param {{ controlSession?: string }} context - current control session scope.
   * @return {Promise<Object>} the updated run state and optional event drafts.
   * @function nav
   */
  nav(
    input: { run: string; to?: string | number; direction?: "next" | "prev" },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; event?: StoryboardEventDraft; events?: StoryboardEventDraft[] }>;
  /**
   * Marks a step complete and advances to the next step or finishes the run.
   * @param {{ run: string, step?: string }} input - run id and optional step id.
   * @param {{ controlSession?: string }} context - current control session scope.
   * @return {Promise<Object>} the updated run state and optional event drafts.
   * @function complete
   */
  complete(
    input: { run: string; step?: string },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; event?: StoryboardEventDraft; events?: StoryboardEventDraft[] }>;
  /**
   * Aborts a running storyboard run with an optional reason.
   * @param {{ run: string, reason?: string }} input - run id and abort reason.
   * @param {{ controlSession?: string }} context - current control session scope.
   * @return {Promise<Object>} the aborted run state and optional event drafts.
   * @function abort
   */
  abort(
    input: { run: string; reason?: string },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; event?: StoryboardEventDraft; events?: StoryboardEventDraft[] }>;
  /**
   * Ends a running storyboard run successfully.
   * @param {{ run: string }} input - run id to finish.
   * @param {{ controlSession?: string }} context - current control session scope.
   * @return {Promise<Object>} the completed run state and optional event drafts.
   * @function end
   */
  end(
    input: { run: string },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState; event?: StoryboardEventDraft; events?: StoryboardEventDraft[] }>;
  /**
   * Reads the compact state of one storyboard run.
   * @param {{ run: string }} input - run id to read.
   * @param {{ controlSession?: string }} context - current control session scope.
   * @return {Promise<{ run: StoryboardState }>} the run state.
   * @function state
   */
  state(
    input: { run: string },
    context: { controlSession?: string }
  ): Promise<{ run: StoryboardState }>;
}

/**
 * @description Event draft emitted by a storyboard adapter and published on the control event buffer
 * @summary `step.shown`, `step.completed`, and `run.finished` are published
 * through `ControlService.publishEvent` with the run id as the default target.
 * @interface StoryboardEventDraft
 * @category Control
 */
export interface StoryboardEventDraft {
  name: "step.shown" | "step.completed" | "run.finished";
  payload: Record<string, unknown>;
  target?: string;
}
