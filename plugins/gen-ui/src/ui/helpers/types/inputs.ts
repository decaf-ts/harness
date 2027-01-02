/**
 * @description Multi-line text editor bound to a field id
 * @typedef {Object} GenuiEditor
 * @property {"editor"} type Discriminator.
 * @property {string} id Field id.
 * @property {string} value Initial value.
 * @property {string} [label] Field label.
 * @property {string} [placeholder] Placeholder text.
 * @property {number} [rows] Visible row count.
 * @memberOf module:gen-ui
 */
export interface GenuiEditor {
  type: "editor";
  id: string;
  value: string;
  label?: string;
  placeholder?: string;
  rows?: number;
}

/**
 * @description Plain action button
 * @typedef {Object} GenuiButton
 * @property {"button"} type Discriminator.
 * @property {string} label Button label.
 * @property {"primary"|"danger"|"success"|"ghost"} [tone] Button tone.
 * @property {boolean} [full] Stretch to full width.
 * @property {boolean} [small] Compact size.
 * @property {string} [icon] Icon name.
 * @property {string} [action] Action name emitted on click.
 * @memberOf module:gen-ui
 */
export interface GenuiButton {
  type: "button";
  label: string;
  tone?: "primary" | "danger" | "success" | "ghost";
  full?: boolean;
  small?: boolean;
  icon?: string;
  action?: string;
}

/**
 * @description Single-line input bound to a field
 * @typedef {Object} GenuiInput
 * @property {"input"} type Discriminator.
 * @property {string} [label] Field label.
 * @property {string} [placeholder] Placeholder text.
 * @property {string} [value] Initial value.
 * @property {"text"|"email"|"password"|"color"|"number"} [inputType] Input type;
 * `password` marks the field secret.
 * @property {string} [action] Action emitted on change.
 * @property {string} [id] Field id.
 * @memberOf module:gen-ui
 */
export interface GenuiInput {
  type: "input";
  label?: string;
  placeholder?: string;
  value?: string;
  inputType?: "text" | "email" | "password" | "color" | "number";
  action?: string;
  id?: string;
}

/**
 * @description Dropdown select bound to a field
 * @typedef {Object} GenuiSelect
 * @property {"select"} type Discriminator.
 * @property {string} [label] Field label.
 * @property {string[]} options Option labels.
 * @property {string} [action] Action emitted on change.
 * @property {number} [selected] Initially selected index.
 * @property {string} [id] Field id.
 * @memberOf module:gen-ui
 */
export interface GenuiSelect {
  type: "select";
  label?: string;
  options: string[];
  action?: string;
  selected?: number;
  id?: string;
}

/**
 * @description Date picker for a single date or a range
 * @typedef {Object} GenuiDatePicker
 * @property {"date-picker"} type Discriminator.
 * @property {string} [label] Field label.
 * @property {"single"|"range"} [mode] Selection mode.
 * @property {string} [value] ISO date or `start/end` range value.
 * @property {string} [min] Earliest permitted ISO date.
 * @property {string} [max] Latest permitted ISO date.
 * @property {string} [id] Field id.
 * @memberOf module:gen-ui
 */
export interface GenuiDatePicker {
  type: "date-picker";
  label?: string;
  mode?: "single" | "range";
  value?: string;
  min?: string;
  max?: string;
  id?: string;
}

/**
 * @description Segmented single-choice control
 * @typedef {Object} GenuiSegmentedControl
 * @property {"segmented-control"} type Discriminator.
 * @property {string} [label] Field label.
 * @property {string[]} options Option labels.
 * @property {string} [value] Initially selected label.
 * @property {string} [id] Field id.
 * @property {string} [action] Action emitted on change.
 * @memberOf module:gen-ui
 */
export interface GenuiSegmentedControl {
  type: "segmented-control";
  label?: string;
  options: string[];
  value?: string;
  id?: string;
  action?: string;
}

/**
 * @description Checkbox, optionally part of a multi-select group
 * @typedef {Object} GenuiCheckbox
 * @property {"checkbox"} type Discriminator.
 * @property {string} label Checkbox label.
 * @property {boolean} [checked] Initial checked state.
 * @property {string} [action] Action emitted on toggle.
 * @property {string} [group] Multi-answer group id.
 * @memberOf module:gen-ui
 */
export interface GenuiCheckbox {
  type: "checkbox";
  label: string;
  checked?: boolean;
  action?: string;
  group?: string;
}

/**
 * @description One option in a choices node
 * @typedef {Object} GenuiChoiceItem
 * @property {string} label Choice label.
 * @property {string} [hint] Supporting hint.
 * @property {string} [meta] Metadata text.
 * @property {boolean} [recommended] Highlight as recommended.
 * @property {boolean} [disabled] Prevent selection.
 * @property {string} [reason] Reason shown when disabled.
 * @memberOf module:gen-ui
 */
export interface GenuiChoiceItem {
  label: string;
  hint?: string;
  meta?: string;
  recommended?: boolean;
  disabled?: boolean;
  reason?: string;
}

/**
 * @description Single- or multi-select choice card
 * @typedef {Object} GenuiChoices
 * @property {"choices"} type Discriminator.
 * @property {string} [title] Card title.
 * @property {string} [prompt] Prompt text.
 * @property {"single"|"multi"} [mode] Selection mode.
 * @property {GenuiChoiceItem[]} items Choice options.
 * @property {string} [submit] Submit button label.
 * @property {string} [action] Action emitted on submit.
 * @property {number} [max] Maximum selections in multi mode.
 * @property {string} [group] Answer group id.
 * @property {number|string} [answer] Correct answer for graded papers.
 * @property {string} [explanation] Explanation shown after grading.
 * @memberOf module:gen-ui
 */
export interface GenuiChoices {
  type: "choices";
  title?: string;
  prompt?: string;
  mode?: "single" | "multi";
  items: GenuiChoiceItem[];
  submit?: string;
  action?: string;
  max?: number;
  group?: string;
  answer?: number | string;
  explanation?: string;
}

/**
 * @description Radio group, optionally gradable
 * @typedef {Object} GenuiRadio
 * @property {"radio"} type Discriminator.
 * @property {string} [label] Group label.
 * @property {string[]} options Option labels.
 * @property {number} [selected] Initially selected index.
 * @property {string} [action] Action emitted on select.
 * @property {string} [group] Answer group id.
 * @property {number|string} [answer] Correct answer for grading.
 * @property {string} [explanation] Explanation shown after grading.
 * @memberOf module:gen-ui
 */
export interface GenuiRadio {
  type: "radio";
  label?: string;
  options: string[];
  selected?: number;
  action?: string;
  group?: string;
  answer?: number | string;
  explanation?: string;
}

/**
 * @description Form submit button, optionally scoped to groups
 * @typedef {Object} GenuiSubmit
 * @property {"submit"} type Discriminator.
 * @property {string} label Button label.
 * @property {string} [action] Action emitted on submit.
 * @property {string} [resetAction] Action emitted on reset.
 * @property {string[]} [groups] Groups required before submission.
 * @memberOf module:gen-ui
 */
export interface GenuiSubmit {
  type: "submit";
  label: string;
  action?: string;
  resetAction?: string;
  groups?: string[];
}

/**
 * @description Boolean switch
 * @typedef {Object} GenuiSwitch
 * @property {"switch"} type Discriminator.
 * @property {string} label Switch label.
 * @property {boolean} [checked] Initial state.
 * @property {string} [action] Action emitted on toggle.
 * @memberOf module:gen-ui
 */
export interface GenuiSwitch {
  type: "switch";
  label: string;
  checked?: boolean;
  action?: string;
}

/**
 * @description Numeric slider bound to a field
 * @typedef {Object} GenuiSlider
 * @property {"slider"} type Discriminator.
 * @property {string} [label] Field label.
 * @property {number} [min] Minimum value.
 * @property {number} [max] Maximum value.
 * @property {number} [step] Step increment.
 * @property {number} [value] Initial value.
 * @property {string} [action] Action emitted on change.
 * @property {string} [id] Field id.
 * @memberOf module:gen-ui
 */
export interface GenuiSlider {
  type: "slider";
  label?: string;
  min?: number;
  max?: number;
  step?: number;
  value?: number;
  action?: string;
  id?: string;
}

/**
 * @description Multi-line textarea bound to a field
 * @typedef {Object} GenuiTextarea
 * @property {"textarea"} type Discriminator.
 * @property {string} [label] Field label.
 * @property {string} [placeholder] Placeholder text.
 * @property {number} [rows] Visible row count.
 * @property {string} [value] Initial value.
 * @property {string} [action] Action emitted on change.
 * @property {string} [id] Field id.
 * @memberOf module:gen-ui
 */
export interface GenuiTextarea {
  type: "textarea";
  label?: string;
  placeholder?: string;
  rows?: number;
  value?: string;
  action?: string;
  id?: string;
}

/**
 * @description One answer option in a quiz
 * @typedef {Object} GenuiQuizOption
 * @property {string} label Option label.
 * @property {boolean} [correct] Whether this option is correct.
 * @property {string} [feedback] Feedback shown for this option.
 * @memberOf module:gen-ui
 */
export interface GenuiQuizOption {
  label: string;
  correct?: boolean;
  feedback?: string;
}

/**
 * @description Single-question quiz with local grading
 * @typedef {Object} GenuiQuiz
 * @property {"quiz"} type Discriminator.
 * @property {string} question Question text.
 * @property {GenuiQuizOption[]} options Answer options.
 * @property {string} [explanation] Explanation shown after grading.
 * @property {string} [id] Block/field id.
 * @property {string} [action] Action emitted on answering.
 * @memberOf module:gen-ui
 */
export interface GenuiQuiz {
  type: "quiz";
  question: string;
  options: GenuiQuizOption[];
  explanation?: string;
  id?: string;
  action?: string;
}
