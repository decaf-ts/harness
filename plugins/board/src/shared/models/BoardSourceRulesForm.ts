/**
 * @module harness-board/shared/models/BoardSourceRulesForm
 * @description The reading rules of a board source, as a person fills them.
 */
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";

/** One choice of the direction select. */
export interface BoardSourceDirectionOption {
  readonly value: string;
  readonly text: string;
}

let directions: readonly BoardSourceDirectionOption[] = [];

/** Gives the directions the form offers, translated, before the form is drawn. */
export function setDirectionOptions(options: readonly BoardSourceDirectionOption[]): void {
  directions = options;
}

/**
 * @description Fields of the reading rules of a Jira source
 * @summary No row: the rules live in the binding config. The project keys and the JQL filter exist only for Jira.
 * @class BoardSourceRulesForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class BoardSourceRulesForm extends Model {
  constructor(data?: ModelArg<BoardSourceRulesForm>) {
    super(data);
  }

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.projectKeys",
    type: "text",
    autocomplete: "off",
  })
  projectKeys?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.jql",
    type: "text",
    autocomplete: "off",
  })
  jql?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.direction",
    type: "select",
    required: true,
    startEmpty: false,
    // The options are translated names, not translation keys.
    translatable: false,
    options: () => [...directions],
  })
  direction!: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.everyMinutes",
    helperText: "harness.board.sources.everyMinutesHelp",
    type: "number",
    min: 0,
    max: 1440,
  })
  everyMinutes!: number;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.createTasks",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  createTasks!: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeStatus",
    helperText: "harness.board.sources.writeStatusHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeStatus?: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeEvidence",
    helperText: "harness.board.sources.writeEvidenceHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeEvidence?: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeChange",
    helperText: "harness.board.sources.writeChangeHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeChange?: boolean;
}

/**
 * @description Fields of the reading rules of a GitHub source
 * @summary The same rules as Jira, without the project keys and the JQL filter. GitHub and GitLab
 * share it: `onlyLabels` keeps only the issues that carry every label named.
 * @class BoardGithubRulesForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class BoardGithubRulesForm extends Model {
  constructor(data?: ModelArg<BoardGithubRulesForm>) {
    super(data);
  }

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.onlyLabels",
    helperText: "harness.board.sources.onlyLabelsHelp",
    type: "text",
    autocomplete: "off",
  })
  onlyLabels?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.direction",
    type: "select",
    required: true,
    startEmpty: false,
    // The options are translated names, not translation keys.
    translatable: false,
    options: () => [...directions],
  })
  direction!: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.everyMinutes",
    helperText: "harness.board.sources.everyMinutesHelp",
    type: "number",
    min: 0,
    max: 1440,
  })
  everyMinutes!: number;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.createTasks",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  createTasks!: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeStatus",
    helperText: "harness.board.sources.writeStatusHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeStatus?: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeEvidence",
    helperText: "harness.board.sources.writeEvidenceHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeEvidence?: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeChange",
    helperText: "harness.board.sources.writeChangeHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeChange?: boolean;
}

/**
 * @description Fields of the reading rules of a Linear source
 * @summary The common rules without the project keys, the JQL filter or the labels of the other sources.
 * @class BoardLinearRulesForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class BoardLinearRulesForm extends Model {
  constructor(data?: ModelArg<BoardLinearRulesForm>) {
    super(data);
  }

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.direction",
    type: "select",
    required: true,
    startEmpty: false,
    // The options are translated names, not translation keys.
    translatable: false,
    options: () => [...directions],
  })
  direction!: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.everyMinutes",
    helperText: "harness.board.sources.everyMinutesHelp",
    type: "number",
    min: 0,
    max: 1440,
  })
  everyMinutes!: number;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.createTasks",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  createTasks!: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeStatus",
    helperText: "harness.board.sources.writeStatusHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeStatus?: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeEvidence",
    helperText: "harness.board.sources.writeEvidenceHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeEvidence?: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeChange",
    helperText: "harness.board.sources.writeChangeHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeChange?: boolean;
}

/**
 * @description Fields of the reading rules of a Zendesk source
 * @summary The common rules with the Zendesk search filter and the help of a private note for the result comment.
 * @class BoardZendeskRulesForm
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form")
@model()
export class BoardZendeskRulesForm extends Model {
  constructor(data?: ModelArg<BoardZendeskRulesForm>) {
    super(data);
  }

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.zendeskQuery",
    type: "text",
    autocomplete: "off",
  })
  query?: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.direction",
    type: "select",
    required: true,
    startEmpty: false,
    // The options are translated names, not translation keys.
    translatable: false,
    options: () => [...directions],
  })
  direction!: string;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.everyMinutes",
    helperText: "harness.board.sources.everyMinutesHelp",
    type: "number",
    min: 0,
    max: 1440,
  })
  everyMinutes!: number;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.createTasks",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  createTasks!: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeStatus",
    helperText: "harness.board.sources.writeStatusHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeStatus?: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeEvidence",
    helperText: "harness.board.sources.writeEvidenceZendesk",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeEvidence?: boolean;

  @uielement("ngx-decaf-crud-field", {
    label: "harness.board.sources.writeChange",
    helperText: "harness.board.sources.writeChangeHelp",
    type: "checkbox",
    switcher: true,
    readonly: false,
  })
  writeChange?: boolean;
}
