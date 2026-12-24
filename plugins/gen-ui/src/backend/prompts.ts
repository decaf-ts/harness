import { COMPONENT_SCHEMAS } from "../shared/genui/runtime/schema";

/**
 * @description Section name of the fence-teaching prompt
 * @const GENUI_FENCE_SECTION
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_FENCE_SECTION = "genui:fence";

/**
 * @description Section name of the component quick reference
 * @const GENUI_REFERENCE_SECTION
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_REFERENCE_SECTION = "genui:reference";

/**
 * @description Sort key for both GenUI sections
 * @summary Renders after the harness identity, workspace, guard, and web
 * sections, so the fence rules are the last structured-output guidance.
 * @const GENUI_PROMPT_ORDER
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_PROMPT_ORDER = 900;

const LOAD_GENUI_SKILL =
  "Before emitting UI, MUST call the skill tool to load `genui`.";

/**
 * @description Full fence teaching text
 * @summary The model actively renders suitable answers as components and uses
 * the fence for reply-body UI. Semantics mirror the audited upstream section:
 * language matching, secrets ban, validation-before-emit, local-first actions,
 * panel rules, and the resource limits enforced by the guard.
 * @const GENUI_FENCE_TEXT
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_FENCE_TEXT = `Render reply UI with a \`decaf-ui\` JSON block:

\`\`\`decaf-ui
{"items":[{"type":"callout","content":"One component per items entry"},{"type":"table","columns":["Component","Field"],"rows":[["callout","content"]]}]}
\`\`\`

${LOAD_GENUI_SKILL}
RFC2119: MUST = required; SHOULD = recommended; MAY = optional.

Current mode: full. For these tasks SHOULD prefer the smallest suitable component without waiting for the user:
- comparing options or trade-offs by shared dimensions -> table / choices; before/after visual differences -> compare.
- explaining trends, shares, or relationships across numbers -> chart / echart (preset bar, line, area, bigline, pie, radar, gauge) / table; flows and relations -> diagram / mermaid; a single number does not need a component.
- understanding ordering, branches, or structure -> steps / diagram / mermaid.
- custom layout, graphics, or operation -> visual (self-contained HTML/SVG/JS), e.g. a ticket, interface preview, or small tool.
- filtering, selecting, or calculating -> input / select / choices plus a result component.
Plain explanations and short lists stay prose; use components only when comparison, relationships, or interaction help. There is no component quota and information is shown once. MUST obey an explicit request for plain text. card MAY be used as a container.
Emitting a fence does not change the repository; do not read source files, write files, or start a server for it. Do so only when the user asks to develop or debug.

Rules:
- LANGUAGE: MUST match reply and UI text to the conversation language; NEVER infer it from examples or tool names. Replace \`<user-language ...>\`; never emit the placeholder literally.
- JSON MUST be strictly valid. For specs with ≥3 nodes or any table, MUST call validate_decaf_ui, fix diagnostics, and re-validate. Once valid, MUST copy validated_json / repaired_json verbatim; do not rewrite it. Validate small fences too when a field is uncertain.
- warning=block_markdown: rewrite using the reported replacement and re-validate.
- Size: ≤200 nodes, nesting ≤8 levels (excess is truncated). Every component node needs a string \`type\`; fields follow the genui skill.
- LOCAL-FIRST + actions: state changes the UI can do locally stay local; use \`action\` only when the model must participate. Interactions return as [genui-action] name plus component data.
- Secrets ban: never request passwords, API keys, tokens, or recovery codes; refuse and explain when asked.
- Fence placement: write \`decaf-ui\` only in the reply body. A fence in reasoning/thinking is not rendered. Validate in thinking, then emit the same spec in the body.
- Panel: "panel":true renders into the session panel dock and updates in place; "append":true appends, capped at 200 nodes / 200 appends, then send a replacement. Reply to a panel action with one panel:true fence and at most one short confirmation line.`;

/**
 * @description Minimal fence teaching text
 * @summary Only teaches the syntax and makes usage optional.
 * @const GENUI_MINIMAL_FENCE_TEXT
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_MINIMAL_FENCE_TEXT = `fenceSection: minimal. RFC2119: MUST = required; MAY = optional.
MAY emit reply-body \`decaf-ui\` JSON; MUST follow user preference.
${LOAD_GENUI_SKILL}
Emitting a fence does not require editing files or starting an app.

\`\`\`decaf-ui
{"items":[{"type":"text","content":"Example"}]}
\`\`\``;

/**
 * @description Fallback component vocabulary
 * @summary Used when the model cannot or does not load the full skill. It lists
 * the exact allow-listed types and the minimum fields for the most common
 * components; the skill remains the authoritative field reference.
 * @const GENUI_QUICK_REFERENCE
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_QUICK_REFERENCE = [
  "## Component vocabulary (only these types are allowed)",
  Object.keys(COMPONENT_SCHEMAS)
    .map((type) => `\`${type}\``)
    .join(" · "),
  "- chart: kind (bars/line/donut), data [{label,value}]; table: columns + rows; callout: content, tone (info/success/warning/error).",
  "- visual: html (self-contained HTML with inline CSS, SVG or JavaScript), optional title; renders in an isolated sandboxed frame.",
  "- stat: label + value; keyvalue: pairs [{key,value}]; steps: steps [{title}]; file-tree: items [{name,type}] (file/dir).",
  "- schedule / gantt: axis {start,end} (optional on gantt; HH:mm, or YYYY-MM-DD / YYYY-MM-DD HH:mm on gantt), rows [{label,start,end,progress?,milestone?}] or [{group,items,axis?}]. On gantt, now/nowLabel are written as a text line under the chart, not drawn on it; its dates span 100 years at most, and no task date is before 0100-01-01 or from 1966-10-24 to 2001-09-16 (use a table).",
  "- x-post / linkedin-post: author {name}, plus posts [{text}] or text for a social post preview.",
  "- button/choices need an action to reply to the model. Call validate_decaf_ui when available for structural or field diagnostics.",
  "Reply and write UI text in the conversation language. Never request passwords, API keys, tokens, or recovery codes. Validate complex specs with validate_decaf_ui and fix diagnostics. For panels, panel:true replaces the panel; append:true appends, within 200 nodes and 200 appends. Respond to panel actions with an updated panel.",
].join("\n");
