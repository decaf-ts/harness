/**
 * @module workdocs/user-guide/storyboard.scenario
 * @description Runnable Decaf storyboard definition for the Phase-2 harness user
 * guide. The scenario is a plain {@link StoryboardTutorialScenario} consumed by
 * the real `@decaf-ts/for-angular/storyboard` player (`StoryboardTutorialEngine`,
 * `StoryboardTutorialComponent`); no bespoke player is introduced.
 *
 * Every step names the route it belongs to, the stable selector that proves the
 * screen/knob is mounted, the interaction the user actually performs
 * (`click`/`input`/`keys`), and the reason that target matters. Steps use the
 * `SpotlightFocusStrategy` (dimmed page, numbered rectangle, pointer and
 * "click here / type here" hint) and the `GuideCalloutMessageStrategy`
 * (instruction bubble with a numbered action header) so the guide reads as a
 * click-by-click walkthrough rather than a screenshot gallery.
 *
 * The companion `run-guide-recorder.mts` walks this same scenario against a
 * running client, resolves every selector, performs every action, and writes the
 * generated Markdown + annotated screenshots under `live/`.
 *
 * @summary Typed, action-driven storyboard scenario + flattened step list.
 */

import type {
  StoryboardTutorialScenario,
  StoryboardTutorialStep,
  TutorialActionDetection,
  TutorialContext,
} from "@decaf-ts/for-angular/storyboard";
import { SpotlightFocusStrategy } from "../../../for-angular/src/storyboard/components/storyboard-tutorial/storyboard-tutorial.focus";
import { GuideCalloutMessageStrategy } from "../../../for-angular/src/storyboard/components/storyboard-tutorial/storyboard-tutorial.message";

/** Storyboard context accumulated as the guide advances. */
export interface GuideContext extends TutorialContext {
  /** Chapters already walked. */
  chapters: string[];
  /** Screenshots captured for this run. */
  images: string[];
}

/** Extra guide metadata carried on each step. */
export interface GuideStepData {
  /** Index signature so the data is assignable to `StoryboardTutorialStep.data`. */
  [key: string]: unknown;
  chapter: string;
  /** Committed screenshot under `workdocs/user-guide/images/`. */
  image: string;
  /** Human-readable screen or knob name. */
  screen: string;
  /** One sentence explaining why this target is worth the user's attention. */
  why: string;
  /** Exact interaction the user performs, in words. */
  action: string;
  /** Controls/states the chapter demonstrates on this screen. */
  knobs: string[];
  /** Which plugin owns the surface, when it is plugin-contributed. */
  plugin?: string;
  /** Proof note for screenshots captured from a real backend run. */
  provenance?: string;
  /** Milliseconds to wait after the action before the next step resolves. */
  waitMs?: number;
}

/** The screenshot directory relative to this file. */
export const IMAGE_DIR = "images";

/** Directory the live recorder writes its annotated screenshots into. */
export const LIVE_IMAGE_DIR = "live";

/** One guide step with its public metadata. */
export type GuideStep = StoryboardTutorialStep<GuideContext> & {
  data: GuideStepData;
};

/** Numbered spotlight strategy shared by every guide step. */
export const SPOTLIGHT = new SpotlightFocusStrategy<GuideContext>();

/** Numbered callout bubble shared by every guide step. */
export const CALLOUT = new GuideCalloutMessageStrategy<GuideContext>();

/** A complete description of one click-by-click guide step. */
export interface StepSpec {
  /** Stable step id. */
  id: string;
  /** Client route (and optional query) the step belongs to. */
  route: string;
  /** Chapter grouping. */
  chapter: string;
  /** Stable selector that must resolve before the step runs. */
  target: string;
  /** Instruction title. */
  title: string;
  /** Instruction body shown in the callout bubble. */
  content: string;
  /** Why the highlighted target matters. */
  why: string;
  /** Exact interaction performed by the recorder. */
  action: string;
  /** Sample value typed by the recorder for an `input` action. */
  value?: string;
  /** Interaction kind the engine detects / the recorder performs. */
  detect: TutorialActionDetection;
  /** Controls/states the chapter demonstrates. */
  knobs: string[];
  /** Optional extra selectors kept interactive alongside the target. */
  whitelist?: string[];
  /** Placement of the callout bubble. */
  placement?: "top" | "bottom" | "left" | "right" | "center";
  /** Plugin that owns the surface, when applicable. */
  plugin?: string;
  /** Milliseconds to wait after the action (live LLM / async work). */
  waitMs?: number;
  /**
   * Expected number of skill cards on the with-ai catalogue after the action.
   * The recorder polls the live DOM for this count and fails loudly if it does
   * not converge, which is how the 76 → 194 → 76 proof is enforced.
   */
  expectSkills?: number;
  /** Marks the last step of the guide. */
  final?: boolean;
}

let stepIndex = 0;

/**
 * Builds one fully-actioned guide step.
 * @param spec the step description.
 * @returns the storyboard step, numbered in guide order.
 */
function guideStep(spec: StepSpec): GuideStep {
  const number = stepIndex + 1;
  const file = `guide-${String(number).padStart(2, "0")}-${spec.id}.png`;
  stepIndex += 1;
  return {
    id: spec.id,
    route: spec.route,
    target: spec.target,
    placement: spec.placement ?? "bottom",
    whitelist: spec.whitelist ?? [spec.target],
    title: spec.title,
    content: spec.content,
    focus: SPOTLIGHT,
    message: CALLOUT,
    action: spec.detect,
    final: spec.final,
    data: {
      chapter: spec.chapter,
      image: `${IMAGE_DIR}/${file}`,
      screen: spec.title,
      why: spec.why,
      action: spec.action,
      value: spec.value,
      knobs: spec.knobs,
      plugin: spec.plugin,
      waitMs: spec.waitMs,
      expectSkills: spec.expectSkills,
      provenance: `workdocs/user-guide/${LIVE_IMAGE_DIR}/${file}`,
    },
  };
}

/**
 * The click-by-click storyboard walked by the guide player and the live recorder.
 * @summary Every step declares a real action; no step is a passive screenshot.
 * Chapters cover boot and navigation, a live conversation, the plugin install →
 * README catalogue → enable → use → disable lifecycle, the graph, Studio agents
 * and hierarchy, a live agentic delegation, the creator runtime, a live workflow
 * run, workspace/project scoping, board routing, plugin slash commands and every
 * remaining feature screen with its empty/error states.
 */
export const GUIDE_SCENARIO: StoryboardTutorialScenario<GuideContext> = {
  id: "harness-phase2-user-guide",
  name: "with-ai harness — live click-by-click user guide",
  persist: false,
  context: { chapters: [], images: [] },
  focus: SPOTLIGHT,
  message: CALLOUT,
  labels: {
    previous: "Previous",
    next: "Next",
    finish: "Finish",
    abort: "Close guide",
    close: "Dismiss",
    progress: "{current} / {total}",
  },
  steps: [
    // ── Chapter 0 — boot, navigation and the command palette ────────────────
    guideStep({
      id: "boot-shell",
      route: "/chat",
      chapter: "ch0-boot",
      target: "[data-testid=harness-shell]",
      title: "Boot — the shell is live",
      content:
        "`npm run start` boots the for-nest API and the Angular client together. The shell mounting proves both halves answered and the plugin catalogue loaded.",
      why: "The shell is the app's root frame; nothing else can work until it mounts.",
      action: "Click the main region to focus the app.",
      detect: { type: "click", selector: "[data-testid=harness-main]" },
      knobs: ["API and web answer", "shell + navigation rail render", "no placeholder copy"],
    }),
    guideStep({
      id: "boot-first-paint",
      route: "/chat",
      chapter: "ch0-boot",
      target: "[data-testid=harness-main]",
      title: "First paint — conversation composer",
      content:
        "The main region and the conversation composer render with the session header. Focus the composer to start the first conversation.",
      why: "The composer is the primary input of the whole product.",
      action: "Click into the message composer.",
      detect: {
        type: "click",
        selector: ".harness-chat-page__composer textarea.chat-composer__input",
      },
      knobs: ["session header", "composer tools", "inspector tabs"],
    }),
    guideStep({
      id: "boot-command-palette",
      route: "/chat",
      chapter: "ch0-boot",
      target: "[data-testid=command-palette-trigger]",
      title: "Navigation — the command palette",
      content:
        "Every destination and action is reachable from one fuzzy command palette. Open it with the toolbar button or Ctrl/⌘K.",
      why: "The palette is the keyboard-first way to navigate without the rail.",
      action: "Click the Commands trigger to open the palette.",
      detect: { type: "click", selector: "[data-testid=command-palette-trigger]" },
      knobs: ["Ctrl/⌘K", "fuzzy search", "keyboard navigation"],
    }),
    guideStep({
      id: "boot-palette-search",
      route: "/chat",
      chapter: "ch0-boot",
      target: ".harness-palette__input",
      title: "Command palette — search a destination",
      content:
        "Type to filter. The active option is announced to assistive technology through the combobox/listbox pattern.",
      why: "Search narrows a large app to the one command you need.",
      action: 'Type "board" into the palette search.',
      detect: { type: "input", selector: ".harness-palette__input", minLength: 1 },
      value: "board",
      knobs: ["combobox + listbox", "active descendant", "command categories"],
    }),
    guideStep({
      id: "boot-palette-close",
      route: "/chat",
      chapter: "ch0-boot",
      target: ".harness-palette__input",
      title: "Command palette — close without running",
      content: "Escape closes the palette and returns focus to the page.",
      why: "A modal must always have a keyboard exit.",
      action: "Press Escape.",
      detect: { type: "keys", selector: ".harness-palette__input", keys: "Escape" },
      knobs: ["Escape", "focus return"],
    }),
    guideStep({
      id: "boot-theme",
      route: "/chat",
      chapter: "ch0-boot",
      target: "[data-testid=theme-toggle]",
      title: "Theme — light and dark",
      content:
        "The theme toggle cycles the colour scheme and persists the choice. Every screenshot in this guide is also captured in dark mode.",
      why: "The product ships light and dark as first-class themes, not an afterthought.",
      action: "Click the theme toggle.",
      detect: { type: "click", selector: "[data-testid=theme-toggle]" },
      knobs: ["system/light/dark", "persisted", "token parity"],
    }),

    // ── Chapter 1 — a live conversation ─────────────────────────────────────
    guideStep({
      id: "conversation-type",
      route: "/chat",
      chapter: "ch1-conversation",
      target: "textarea.chat-composer__input",
      title: "Conversation — type a prompt",
      content:
        "Type a task. The draft is local until you send it; the send button enables as soon as there is text.",
      why: "The textarea is the exact element that receives the user's prompt.",
      action: 'Type "Reply with exactly: GUIDE-CHAT-OK".',
      detect: { type: "input", selector: "textarea.chat-composer__input", minLength: 1 },
      value: "Reply with exactly: GUIDE-CHAT-OK",
      knobs: ["draft state", "send enablement", "model chip"],
    }),
    guideStep({
      id: "conversation-send",
      route: "/chat",
      chapter: "ch1-conversation",
      target: "button.chat-composer__action--send",
      title: "Conversation — send to the live model",
      content:
        "Send submits the prompt to the active runner. The transcript streams the answer back from a live DeepSeek model.",
      why: "Send is the action that actually starts a run and spends tokens.",
      action: "Click Send.",
      detect: { type: "click", selector: "button.chat-composer__action--send" },
      knobs: ["send vs stop", "streaming transcript", "live provider"],
      waitMs: 18_000,
    }),

    // ── Chapter 2 — plugin story end to end ─────────────────────────────────
    guideStep({
      id: "plugin-enable",
      route: "/plugins",
      chapter: "ch2-plugins",
      target: "article[data-plugin-name='@decaf-ts/harness-dummy']",
      title: "Plugin — enable it",
      content:
        "The dummy plugin is installed but starts disabled. Flip its switch on; the change is persisted without a restart.",
      why: "Enabling a plugin is what activates its contributions, routes and panels.",
      action: "Click the plugin's enable switch.",
      detect: {
        type: "click",
        selector:
          "article[data-plugin-name='@decaf-ts/harness-dummy'] [role=switch]",
      },
      knobs: ["per-plugin switch", "persisted", "no restart"],
      plugin: "dummy",
      waitMs: 900,
    }),
    guideStep({
      id: "plugin-panel",
      route: "/plugins",
      chapter: "ch2-plugins",
      target: "[data-contribution-id='dummy.ping']",
      title: "Plugin — its new panel appears",
      content:
        "Enabling the plugin mounts its contributed dock panel immediately. The panel is the plugin's own UI, not a harness placeholder.",
      why: "This proves the contribution was registered live and rendered.",
      action: 'Click the panel\'s "Click me" button.',
      detect: {
        type: "click",
        selector: "[data-contribution-id='dummy.ping'] .dummy-plugin-panel__button",
      },
      knobs: ["contribution id", "panel mounts without restart", "plugin-owned"],
      plugin: "dummy",
      waitMs: 900,
    }),
    guideStep({
      id: "plugin-use",
      route: "/plugins",
      chapter: "ch2-plugins",
      target: "[data-contribution-id='dummy.ping']",
      title: "Plugin — use it against its own route",
      content:
        'The panel calls the plugin\'s own backend route and renders "DUMMY PLUGIN OK" beside the button.',
      why: "This is end-to-end use: UI action → plugin route → visible result.",
      action: "Read the live result.",
      detect: {
        type: "click",
        selector: "[data-contribution-id='dummy.ping'] .dummy-plugin-panel__button",
      },
      knobs: ["real route call", "inline result", "no host changes"],
      plugin: "dummy",
      waitMs: 900,
    }),
    guideStep({
      id: "plugin-details",
      route: "/plugins",
      chapter: "ch2-plugins",
      target: "article[data-plugin-name='@decaf-ts/harness-dummy'] .harness-card__detail",
      title: "Plugin — open its detail and README",
      content:
        "Details opens the plugin's Info / README / Contributions tabs. The README is generated from the manifest, so it cannot drift from what the plugin actually contributes.",
      why: "The README is the contract a user reads before enabling a plugin.",
      action: "Click Details on the dummy plugin.",
      detect: {
        type: "click",
        selector: "article[data-plugin-name='@decaf-ts/harness-dummy'] .harness-card__detail",
      },
      knobs: ["Info/README/Contributions tabs", "generated README"],
      plugin: "dummy",
      waitMs: 1200,
    }),
    guideStep({
      id: "plugin-catalogue",
      route: "/plugins",
      chapter: "ch2-plugins",
      target: "[data-testid=plugin-readme-catalogue]",
      title: "Plugin — the generated contribution catalogue",
      content:
        "Every panel, command, tool, route, skill and service is listed with a description and the place to reach it. Backend-only, frontend-only and combined plugins all use the same catalogue.",
      why: "The catalogue is the per-plugin chapter of this guide.",
      action: "Click the catalogue search field.",
      detect: { type: "click", selector: "[data-testid=plugin-catalogue-search]" },
      knobs: ["contribution catalogue", "surfaces", "descriptions"],
      plugin: "dummy",
      waitMs: 600,
    }),
    guideStep({
      id: "plugin-catalogue-search",
      route: "/plugins",
      chapter: "ch2-plugins",
      target: "[data-testid=plugin-catalogue-search]",
      title: "Plugin — filter the catalogue",
      content: "Filter the contributions by name or surface to find an entry quickly.",
      why: "A large plugin can contribute many surfaces; search keeps them findable.",
      action: 'Type "panel".',
      detect: {
        type: "input",
        selector: "[data-testid=plugin-catalogue-search]",
        minLength: 1,
      },
      value: "panel",
      knobs: ["search", "surface groups", "entry count"],
      plugin: "dummy",
      waitMs: 600,
    }),

    // ── Chapter 3 — the task graph ──────────────────────────────────────────
    guideStep({
      id: "graph-open",
      route: "/graph",
      chapter: "ch3-graph",
      target: ".harness-graph",
      title: "Graph — the live task DAG",
      content:
        "The graph reads the same task store as the board and lays it out as a DAG: root on the left, children to the right.",
      why: "A decomposed task tree is easier to reason about as a graph than as columns.",
      action: "Click the canvas to focus it.",
      detect: { type: "click", selector: ".harness-graph__stage" },
      knobs: ["DAG layout", "task nodes", "edges"],
      plugin: "board",
    }),
    guideStep({
      id: "graph-validate",
      route: "/graph",
      chapter: "ch3-graph",
      target: ".harness-graph__button",
      title: "Graph — validate for cycles",
      content:
        "Validate runs the cycle check and reports the order used for layout. A cycle is rejected before a run can start.",
      why: "A task graph that contains a cycle can never execute.",
      action: "Click Validate graph.",
      detect: { type: "click", selector: ".harness-graph__button" },
      knobs: ["cycle detection", "topological order", "error message"],
      plugin: "board",
      waitMs: 800,
    }),

    guideStep({
      id: "graph-clear",
      route: "/graph",
      chapter: "ch3-graph",
      target: ".harness-graph__inspector-close",
      title: "Graph — close the auto-selected inspector",
      content:
        "The canvas auto-selects a node on load. Close the inspector to start from the full DAG, then pick the task you care about.",
      why: "The graph must be explorable, not stuck on an arbitrary first node.",
      action: "Click the inspector close button.",
      detect: { type: "click", selector: ".harness-graph__inspector-close" },
      knobs: ["auto-select", "dismiss inspector", "full DAG"],
      plugin: "board",
      waitMs: 400,
    }),
    guideStep({
      id: "graph-select",
      route: "/graph",
      chapter: "ch3-graph",
      target: "[data-graph-node][data-status=in_progress]",
      title: "Graph — inspect a task node",
      content:
        "Click the in-progress task. The inspector opens with its status, priority, owner, layer, and its parent, dependency and child relations.",
      why: "Selecting a node is how you read one task's context inside the DAG.",
      action: "Click the in-progress task node.",
      detect: { type: "click", selector: "[data-graph-node][data-status=in_progress]" },
      knobs: ["node selection", "status", "relations"],
      plugin: "board",
      waitMs: 700,
    }),
    guideStep({
      id: "graph-inspect",
      route: "/graph",
      chapter: "ch3-graph",
      target: ".harness-graph__inspector",
      title: "Graph — follow an edge from the inspector",
      content:
        "The inspector lists the node's relations. Click the child relation to move focus along the decomposition edge.",
      why: "A DAG is only useful if a user can jump from one task to its neighbours.",
      action: "Click the child relation in the inspector to follow the edge.",
      detect: { type: "click", selector: ".harness-graph__inspector-link" },
      knobs: ["inspector", "relations", "follow edge"],
      plugin: "board",
      waitMs: 700,
    }),
    guideStep({
      id: "graph-run-link",
      route: "/chat",
      chapter: "ch3-graph",
      target: "[data-testid=chat-run-graph-link]",
      title: "Graph — open the run graph from the conversation",
      content:
        "The chat inspector carries a live mini-graph and an Open full graph link. The link keeps the conversation's project and root-task scope, so the canvas opens on the same run.",
      why: "A conversation and its run graph should be one click apart, not two disconnected screens.",
      action: 'Click "Open full graph" in the inspector.',
      detect: { type: "click", selector: "[data-testid=chat-run-graph-link]" },
      knobs: ["chat inspector", "project scope", "root task scope"],
      plugin: "board",
      waitMs: 1200,
    }),
    guideStep({
      id: "graph-run-open",
      route: "/graph",
      chapter: "ch3-graph",
      target: ".harness-graph",
      title: "Graph — the run graph opened from the conversation",
      content:
        "The full canvas renders the same task DAG the inspector previewed, now with node inspection, validation and zoom.",
      why: "This closes the loop from a conversation to the graph that explains its work.",
      action: "Click the graph canvas to focus it.",
      detect: { type: "click", selector: ".harness-graph__stage" },
      knobs: ["same task scope", "DAG canvas", "node inspection"],
      plugin: "board",
      waitMs: 700,
    }),

    // ── Chapter 4 — Studio agents ───────────────────────────────────────────
    guideStep({
      id: "studio-library",
      route: "/studio/agents",
      chapter: "ch4-studio",
      target: "[data-testid=studio-agents-page]",
      title: "Studio — the agent library",
      content:
        "The library lists reusable agents with role, model and published revision. Both agents here were created live and published at v1.",
      why: "The library is the entry point for defining who an agent is and what it may do.",
      action: "Click New agent.",
      detect: { type: "click", selector: "[data-testid=studio-agent-new]" },
      knobs: ["agent list", "draft vs published", "per-agent model"],
      plugin: "studio-agents",
    }),
    guideStep({
      id: "studio-name",
      route: "/studio/agents",
      chapter: "ch4-studio",
      target: "[data-testid=agent-name-input]",
      title: "Studio — name the agent",
      content: "Give the agent a stable name; the name is how it is selected for delegation.",
      why: "Names are the human handle for an agent in the library and on tasks.",
      action: 'Type "Guide Reviewer".',
      detect: { type: "input", selector: "[data-testid=agent-name-input]", minLength: 1 },
      value: "Guide Reviewer",
      knobs: ["identity", "library card", "revision"],
      plugin: "studio-agents",
    }),
    guideStep({
      id: "studio-persona",
      route: "/studio/agents",
      chapter: "ch4-studio",
      target: "[data-testid=agent-persona-input]",
      title: "Studio — set the persona",
      content: "The persona/system prompt defines the agent's role, constraints and handoff rules.",
      why: "The persona is the instruction the agent receives on every delegated run.",
      action: 'Type "Review the change and report one blocker."',
      detect: {
        type: "input",
        selector: "[data-testid=agent-persona-input]",
        minLength: 1,
      },
      value: "Review the change and report one blocker.",
      knobs: ["persona", "tools", "memory scope"],
      plugin: "studio-agents",
    }),
    guideStep({
      id: "studio-save",
      route: "/studio/agents",
      chapter: "ch4-studio",
      target: "[data-testid=agent-save]",
      title: "Studio — save the draft",
      content: "Save writes a draft revision; publish freezes it into an immutable version.",
      why: "Saving transitions from form state to a real agent profile.",
      action: "Click Save.",
      detect: { type: "click", selector: "[data-testid=agent-save]" },
      knobs: ["draft revision", "validation", "library update"],
      plugin: "studio-agents",
      waitMs: 1200,
    }),
    guideStep({
      id: "studio-publish",
      route: "/studio/agents",
      chapter: "ch4-studio",
      target: "[data-testid=agent-publish]",
      title: "Studio — publish the agent",
      content: "Publish freezes the current content into an immutable vN that runs are pinned to.",
      why: "Published versions are what a run actually executes.",
      action: "Click Publish.",
      detect: { type: "click", selector: "[data-testid=agent-publish]" },
      knobs: ["immutable version", "content hash", "published · vN"],
      plugin: "studio-agents",
      waitMs: 1500,
    }),

    // ── Chapter 5 — the agent hierarchy ─────────────────────────────────────
    guideStep({
      id: "hierarchy-open",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=studio-hierarchy-page]",
      title: "Hierarchy — the orchestrator tree",
      content:
        "The seeded Guide Team hierarchy resolves a root orchestrator plus its child researchers, with per-agent instructions and a delegation depth cap.",
      why: "The hierarchy defines who an orchestrator may delegate to, and how deep.",
      action: "Click the Guide Team hierarchy.",
      detect: {
        type: "click",
        selector: "[data-testid=hierarchy-list] [role=button], [data-testid=hierarchy-tree]",
      },
      knobs: ["root + children", "per-agent instructions", "max depth"],
      plugin: "studio-agents",
      waitMs: 800,
    }),
    guideStep({
      id: "hierarchy-resolve",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=hierarchy-tree]",
      title: "Hierarchy — resolve the tree",
      content:
        "Resolve flattens the tree into the exact agent list a run will use, applying depth and node caps.",
      why: "What runs is the resolved tree, not the editor's draft.",
      action: "Click Resolve.",
      detect: { type: "click", selector: "[data-testid=hierarchy-resolve]" },
      knobs: ["resolved agents", "depth cap", "node cap"],
      plugin: "studio-agents",
      waitMs: 900,
    }),

    guideStep({
      id: "hierarchy-new",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=hierarchy-new]",
      title: "Hierarchy — start a new team",
      content:
        "New opens the create panel. A hierarchy is a named tree with a root orchestrator, per-node instructions, a maximum depth and a maximum node count.",
      why: "Creating a hierarchy is how a team of agents becomes a reusable execution plan.",
      action: "Click New hierarchy.",
      detect: { type: "click", selector: "[data-testid=hierarchy-new]" },
      knobs: ["create panel", "root agent", "depth/node caps"],
      plugin: "studio-agents",
      waitMs: 500,
    }),
    guideStep({
      id: "hierarchy-create-name",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=hierarchy-name]",
      title: "Hierarchy — name the team",
      content: "Name the hierarchy so it can be selected on Team run and referenced by runs.",
      why: "The name is the stable human handle for the execution tree.",
      action: 'Type "Guide Review Team".',
      detect: { type: "input", selector: "[data-testid=hierarchy-name]", minLength: 1 },
      value: "Guide Review Team",
      knobs: ["name", "description"],
      plugin: "studio-agents",
    }),
    guideStep({
      id: "hierarchy-create-root",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=hierarchy-root]",
      title: "Hierarchy — choose the orchestrator",
      content:
        "The root is the agent that receives the request and decides which children to delegate to. Pick Guide Director.",
      why: "The root's persona and delegate list drive the whole team run.",
      action: "Choose Guide Director as the root.",
      detect: {
        type: "input",
        selector: "[data-testid=hierarchy-root]",
        value: "Guide Director",
      } as unknown as TutorialActionDetection,
      value: "Guide Director",
      knobs: ["root orchestrator", "agents list", "depth/node caps"],
      plugin: "studio-agents",
      waitMs: 400,
    }),
    guideStep({
      id: "hierarchy-create",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=hierarchy-create]",
      title: "Hierarchy — create the team",
      content:
        "Create persists the hierarchy and opens its editor: metadata, the node tree, a resolved preview and a Run deep link.",
      why: "Creation transitions from a form to a persisted, runnable hierarchy.",
      action: "Click Create hierarchy.",
      detect: { type: "click", selector: "[data-testid=hierarchy-create]" },
      knobs: ["persisted hierarchy", "editor", "node tree"],
      plugin: "studio-agents",
      waitMs: 1400,
    }),
    guideStep({
      id: "hierarchy-add-agent",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=hierarchy-add-agent]",
      title: "Hierarchy — pick a child agent",
      content:
        "Choose the child to add under the selected parent. Only agents not already in the tree are offered.",
      why: "The child list is what the orchestrator is allowed to delegate to.",
      action: "Choose Guide Researcher.",
      detect: {
        type: "input",
        selector: "[data-testid=hierarchy-add-agent]",
        value: "Guide Researcher",
      } as unknown as TutorialActionDetection,
      value: "Guide Researcher",
      knobs: ["addable agents", "parent selector", "duplicate prevention"],
      plugin: "studio-agents",
      waitMs: 400,
    }),
    guideStep({
      id: "hierarchy-add-child",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=hierarchy-add-child]",
      title: "Hierarchy — add the child to the tree",
      content:
        "Add persists the child node under the chosen parent. The tree now shows the orchestrator and its researcher with depth 0 and 1.",
      why: "This is the delegation edge the runtime will follow.",
      action: "Click Add child.",
      detect: { type: "click", selector: "[data-testid=hierarchy-add-child]" },
      knobs: ["tree nodes", "depth", "immediate persistence"],
      plugin: "studio-agents",
      waitMs: 1000,
    }),
    guideStep({
      id: "hierarchy-edit-description",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=hierarchy-description]",
      title: "Hierarchy — describe the team",
      content:
        "Edit the team description and save. Metadata edits are explicit; node edits are persisted as you add them.",
      why: "The description is what a reviewer reads before running the team.",
      action: 'Type "Orchestrator delegates research to one child."',
      detect: {
        type: "input",
        selector: "[data-testid=hierarchy-description]",
        minLength: 1,
      },
      value: "Orchestrator delegates research to one child.",
      knobs: ["metadata edit", "unsaved indicator"],
      plugin: "studio-agents",
    }),
    guideStep({
      id: "hierarchy-save",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=hierarchy-save]",
      title: "Hierarchy — save the metadata",
      content:
        "Save writes the edited name, description and caps. Save is disabled until something actually changes.",
      why: "Explicit saves keep a shared hierarchy from changing mid-run.",
      action: "Click Save changes.",
      detect: { type: "click", selector: "[data-testid=hierarchy-save]" },
      knobs: ["dirty state", "save", "validation"],
      plugin: "studio-agents",
      waitMs: 900,
    }),
    guideStep({
      id: "hierarchy-resolve-created",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=hierarchy-resolve]",
      title: "Hierarchy — resolve the saved tree",
      content:
        "Resolve flattens the persisted tree into the exact ordered agent list a run will execute, applying the depth and node caps.",
      why: "What runs is the resolved tree, not the editor's draft.",
      action: "Click Resolve.",
      detect: { type: "click", selector: "[data-testid=hierarchy-resolve]" },
      knobs: ["resolved order", "depth cap", "node cap"],
      plugin: "studio-agents",
      waitMs: 900,
    }),
    guideStep({
      id: "hierarchy-run",
      route: "/studio/hierarchy",
      chapter: "ch5-hierarchy",
      target: "[data-testid=hierarchy-run]",
      title: "Hierarchy — run the team from Studio",
      content:
        "Run deep-links to Team run with this hierarchy preselected, so the tree you just created is the one executed.",
      why: "Creating a hierarchy is only useful if it can be executed from the same screen.",
      action: "Click Run.",
      detect: { type: "click", selector: "[data-testid=hierarchy-run]" },
      knobs: ["deep link", "hierarchyId", "team run"],
      plugin: "studio-agents",
      waitMs: 1400,
    }),
    guideStep({
      id: "hierarchy-run-request",
      route: "/studio/team-run",
      chapter: "ch5-hierarchy",
      target: "[data-testid=agentic-request]",
      title: "Hierarchy — ask the created team",
      content:
        "The orchestrator is preselected from the hierarchy deep link. Describe the goal and require a delegation so the run proves the tree: the orchestrator hands the task to its child.",
      why: "A hierarchy is proven by a real run, not by its editor.",
      action:
        'Type "Use the delegate tool to hand this task to the Guide Researcher child, then summarise the child\'s result. Task: research 2+2."',
      detect: {
        type: "input",
        selector: "[data-testid=agentic-request]",
        minLength: 1,
      },
      value:
        "Use the delegate tool to hand this task to the Guide Researcher child, then summarise the child's result. Task: research 2+2.",
      knobs: ["preselected hierarchy", "request", "budget"],
      plugin: "studio-agents",
    }),
    guideStep({
      id: "hierarchy-run-start",
      route: "/studio/team-run",
      chapter: "ch5-hierarchy",
      target: "[data-testid=agentic-run]",
      title: "Hierarchy — start the live run",
      content:
        "Run streams the orchestrator's work. The status chip moves from running to succeeded as the child returns.",
      why: "This is the live execution of the hierarchy just created.",
      action: "Click Run.",
      detect: { type: "click", selector: "[data-testid=agentic-run]" },
      knobs: ["live stream", "status", "stop"],
      plugin: "studio-agents",
      waitMs: 45_000,
    }),
    guideStep({
      id: "hierarchy-run-delegation",
      route: "/studio/team-run",
      chapter: "ch5-hierarchy",
      target: "[data-testid=agentic-delegation-tree]",
      title: "Hierarchy — read the delegation tree",
      content:
        "Each delegation is a node with its agent, depth and session. Click a delegated child to open its conversation.",
      why: "The tree proves the orchestrator followed the hierarchy you created.",
      action: "Click a delegated child.",
      detect: { type: "click", selector: '[data-testid=agentic-delegation][data-depth="1"]' },
      knobs: ["delegation depth", "child status", "session link"],
      plugin: "studio-agents",
      waitMs: 2500,
    }),
    guideStep({
      id: "hierarchy-run-conversation",
      route: "/studio/team-run",
      chapter: "ch5-hierarchy",
      target: "[data-testid=agentic-conversation]",
      title: "Hierarchy — read the child conversation",
      content:
        "The child's persisted transcript is replayed: the delegated prompt, its tool calls and the answer it returned to the orchestrator.",
      why: "Delegation is only trustworthy if the child's actual work is inspectable.",
      action: "Click a transcript message.",
      detect: { type: "click", selector: "[data-testid=agentic-message]" },
      knobs: ["child transcript", "tool calls", "usage"],
      plugin: "studio-agents",
    }),

    // ── Chapter 6 — a live agentic delegation ───────────────────────────────
    guideStep({
      id: "agentic-orchestrator",
      route: "/studio/team-run",
      chapter: "ch6-agentic",
      target: "[data-testid=agentic-orchestrator]",
      title: "Team run — pick the orchestrator",
      content:
        "The orchestrator is the root agent whose persona and delegates drive the run. Choose Guide Director, whose delegates include Guide Researcher.",
      why: "The orchestrator decides who to delegate to; choosing it is the first act of a run.",
      action: "Choose Guide Director.",
      detect: {
        type: "input",
        selector: "[data-testid=agentic-orchestrator]",
        value: "Guide Director",
      } as unknown as TutorialActionDetection,
      value: "Guide Director",
      knobs: ["orchestrator select", "delegates", "hierarchy"],
      plugin: "studio-agents",
      waitMs: 500,
    }),
    guideStep({
      id: "agentic-request",
      route: "/studio/team-run",
      chapter: "ch6-agentic",
      target: "[data-testid=agentic-request]",
      title: "Team run — ask the orchestrator",
      content:
        "Pick the orchestrator, then describe the goal and require a delegation. The orchestrator hands the work to a child from the hierarchy and reports the child's result.",
      why: "This is the agentic loop: request → delegation → child conversations → summary.",
      action:
        'Type "Use the delegate tool to hand this task to the Guide Researcher child, then summarise the child\'s result. Task: research 2+2."',
      detect: {
        type: "input",
        selector: "[data-testid=agentic-request]",
        minLength: 1,
      },
      value:
        "Use the delegate tool to hand this task to the Guide Researcher child, then summarise the child's result. Task: research 2+2.",
      knobs: ["orchestrator select", "request", "budget"],
      plugin: "studio-agents",
    }),
    guideStep({
      id: "agentic-run",
      route: "/studio/team-run",
      chapter: "ch6-agentic",
      target: "[data-testid=agentic-orchestrator]",
      title: "Team run — start the live delegation",
      content:
        "Run streams the live transcript. The status chip and stream state update as the model works; Stop cancels the run.",
      why: "Run is what starts a real multi-agent, token-spending execution.",
      action: "Click Run.",
      detect: { type: "click", selector: "[data-testid=agentic-run]" },
      knobs: ["live stream", "status", "stop"],
      plugin: "studio-agents",
      waitMs: 45_000,
    }),
    guideStep({
      id: "agentic-delegation",
      route: "/studio/team-run",
      chapter: "ch6-agentic",
      target: "[data-testid=agentic-delegation-tree]",
      title: "Team run — read the delegation tree",
      content:
        "Every delegation becomes a node in the tree with its agent, depth and session. Click a node to open that child conversation.",
      why: "The tree is the proof that the orchestrator delegated per the hierarchy.",
      action: "Click a delegated child.",
      detect: {
        type: "click",
        selector: '[data-testid=agentic-delegation][data-depth="1"]',
      },
      knobs: ["delegation depth", "child status", "session link"],
      plugin: "studio-agents",
      waitMs: 2500,
    }),
    guideStep({
      id: "agentic-conversation",
      route: "/studio/team-run",
      chapter: "ch6-agentic",
      target: "[data-testid=agentic-conversation]",
      title: "Team run — read the child conversation",
      content:
        "The child's actual conversation is replayed from its persisted session: prompt, tool calls, results and answer.",
      why: "Delegation is only trustworthy if you can read what the child actually did.",
      action: "Click a transcript message.",
      detect: {
        type: "click",
        selector: "[data-testid=agentic-message]",
      },
      knobs: ["child transcript", "tool calls", "usage"],
      plugin: "studio-agents",
    }),

    // ── Chapter 7 — creator runtime change ──────────────────────────────────
    guideStep({
      id: "creator-request",
      route: "/creator",
      chapter: "ch7-creator",
      target: "#creator-prompt",
      title: "Creator — ask for a runtime feature",
      content:
        "Natural language is the creator's input. The request is staged through request → plan → build → approve → apply, and secrets are never readable.",
      why: "Creator mode lets a user change the running application without a deploy.",
      action: 'Type "add a small status feature plugin".',
      detect: { type: "input", selector: "#creator-prompt", minLength: 1 },
      value: "add a small status feature plugin",
      knobs: ["NL request", "plan → build", "approval gate"],
      plugin: "creator",
    }),
    guideStep({
      id: "creator-submit",
      route: "/creator",
      chapter: "ch7-creator",
      target: ".plugin-form button[type=submit]",
      title: "Creator — submit the request",
      content:
        "Submit stages the pipeline. The run appears in the request list with its status; approval applies it live.",
      why: "This is the action that turns a sentence into a running plugin.",
      action: "Click Create request.",
      detect: { type: "click", selector: ".plugin-form button[type=submit]" },
      knobs: ["request list", "status", "rollback"],
      plugin: "creator",
      waitMs: 20_000,
    }),

    guideStep({
      id: "creator-plan",
      route: "/creator",
      chapter: "ch7-creator",
      target: ".plugin-card__actions",
      title: "Creator — plan the change",
      content:
        "The submitted request opens in the console. Plan derives the plugin identity, the source kind and the ordered stages, and records a plan hash.",
      why: "Planning is the first reviewable artifact: what will change and why.",
      action: 'Click "Plan".',
      detect: { type: "click", selector: '.plugin-card__actions button:text-is("Plan")' },
      knobs: ["plan stages", "plugin identity", "plan hash"],
      plugin: "creator",
      waitMs: 1600,
    }),
    guideStep({
      id: "creator-build",
      route: "/creator",
      chapter: "ch7-creator",
      target: ".plugin-card__actions",
      title: "Creator — build the preview and diff",
      content:
        "Build scaffolds the plugin in a hardened, confined sandbox (network and dependency install off by default) under the persistent creator-sandbox root, runs declared build/typecheck/test scripts, validates the manifest, and renders a preview plus a file diff. Hashing and policy fail closed on symlinks, oversized trees or files, and unreadable or unsupported content.",
      why: "A preview makes the change reviewable before anything is installed.",
      action: 'Click "Build preview".',
      detect: {
        type: "click",
        selector: '.plugin-card__actions button:text-is("Build preview")',
      },
      knobs: ["sandbox build", "preview", "diff"],
      plugin: "creator",
      waitMs: 3200,
    }),
    guideStep({
      id: "creator-approve",
      route: "/creator",
      chapter: "ch7-creator",
      target: ".plugin-card__actions",
      title: "Creator — approve the preview",
      content:
        "Approve records an explicit human approval through the creator endpoint. The console authenticates with a human credential or one-time session nonce; the server derives the actor, and approval is bound to the complete preview digest. Apply is rejected until this approval exists.",
      why: "A runtime change must have a deliberate, audited human decision.",
      action: 'Click "Approve".',
      detect: { type: "click", selector: '.plugin-card__actions button:text-is("Approve")' },
      knobs: ["explicit approval", "human credential", "audit"],
      plugin: "creator",
      waitMs: 1600,
    }),
    guideStep({
      id: "creator-apply",
      route: "/creator",
      chapter: "ch7-creator",
      target: ".plugin-card__actions",
      title: "Creator — apply the change live",
      content:
        "Apply re-verifies the approval digest and build tree, rejects tampered, extra, missing, or symlinked files, and hands only an immutable verified copy of the approved regular files to the plugin loader. Installation is separate from enablement, so the new plugin arrives disabled.",
      why: "This is the moment the running application actually changes.",
      action: 'Click "Apply".',
      detect: { type: "click", selector: '.plugin-card__actions button:text-is("Apply")' },
      knobs: ["plugin loader", "applied version", "install ≠ enable"],
      plugin: "creator",
      waitMs: 3200,
    }),
    guideStep({
      id: "creator-installed",
      route: "/plugins",
      chapter: "ch7-creator",
      target: "article[data-plugin-name='harness-add-a-small-status-feature-plugin']",
      title: "Creator — the new plugin is now installed",
      content:
        "The plugins list now contains the scaffolded plugin, disabled until an operator enables it. Its card links to the generated README and contributions.",
      why: "Seeing the package in the live catalogue proves the apply reached the running install.",
      action: "Click the new plugin card.",
      detect: {
        type: "click",
        selector: "article[data-plugin-name='harness-add-a-small-status-feature-plugin']",
      },
      knobs: ["live catalogue", "disabled on install", "generated README"],
      plugin: "creator",
      waitMs: 1500,
    }),
    guideStep({
      id: "creator-reopen",
      route: "/creator",
      chapter: "ch7-creator",
      target: ".plugin-list__actions .plugin-button",
      title: "Creator — reopen the applied request",
      content:
        "The request list keeps every change with its status. Open the applied request to inspect its result and roll it back.",
      why: "Every runtime change must be reversible from its original request.",
      action: "Click Open on the applied request.",
      detect: { type: "click", selector: ".plugin-list__actions .plugin-button" },
      knobs: ["request history", "applied status", "result"],
      plugin: "creator",
      waitMs: 900,
    }),
    guideStep({
      id: "creator-rollback",
      route: "/creator",
      chapter: "ch7-creator",
      target: ".plugin-card__actions",
      title: "Creator — roll back the change",
      content:
        "Roll back removes the installed package and restores the pre-apply state. The request keeps the full audit trail.",
      why: "A runtime change you cannot undo is a liability, not a feature.",
      action: 'Click "Roll back".',
      detect: { type: "click", selector: '.plugin-card__actions button:text-is("Roll back")' },
      knobs: ["rollback", "restored install", "audit trail"],
      plugin: "creator",
      waitMs: 2200,
    }),
    guideStep({
      id: "creator-rolled-back",
      route: "/creator",
      chapter: "ch7-creator",
      target: ".plugin-surface__toolbar .plugin-surface__badge",
      title: "Creator — the change is rolled back",
      content:
        "The request status is now Rolled back. The plugins list no longer contains the scaffolded package, so the running app matches its prior state.",
      why: "The guide ends the creator story on a proven, clean rollback.",
      action: "Click the status badge.",
      detect: { type: "click", selector: ".plugin-surface__toolbar .plugin-surface__badge" },
      knobs: ["rolled back", "package absent", "clean state"],
      plugin: "creator",
      waitMs: 500,
    }),

    // ── Chapter 8 — workflows ───────────────────────────────────────────────
    guideStep({
      id: "workflow-open",
      route: "/studio/workflows",
      chapter: "ch8-workflows",
      target: ".harness-workflow__chip",
      title: "Workflows — select the workflow",
      content:
        "The workflow editor shows the block palette, canvas and connections. Select Guide LLM workflow (Trigger → LLM → Notify) to load it.",
      why: "A workflow is a deterministic graph with LLM blocks where you want a model.",
      action: "Click the Guide LLM workflow chip.",
      detect: { type: "click", selector: ".harness-workflow__chip" },
      knobs: ["block palette", "connections", "publish"],
      plugin: "studio-workflows",
    }),
    guideStep({
      id: "workflow-run-input",
      route: "/studio/workflows",
      chapter: "ch8-workflows",
      target: "[data-testid=workflow-run-input]",
      title: "Workflows — provide the run input",
      content: "The run input is passed to the trigger block and is available to later blocks.",
      why: "A run needs an input before it can start.",
      action: 'Type "GUIDE-WORKFLOW".',
      detect: {
        type: "input",
        selector: "[data-testid=workflow-run-input]",
        minLength: 1,
      },
      value: "GUIDE-WORKFLOW",
      knobs: ["run input", "variables"],
      plugin: "studio-workflows",
    }),
    guideStep({
      id: "workflow-run-start",
      route: "/studio/workflows",
      chapter: "ch8-workflows",
      target: "[data-testid=workflow-run-start]",
      title: "Workflows — start a live run",
      content:
        "Start executes the trigger, the LLM block and the notify block. The LLM block calls the live provider; the run is cancellable while it is in flight.",
      why: "This is a real, token-spending workflow execution, not a fixture.",
      action: "Click Start run.",
      detect: { type: "click", selector: "[data-testid=workflow-run-start]" },
      knobs: ["live LLM block", "streamed status", "cancel"],
      plugin: "studio-workflows",
      waitMs: 100,
    }),
    guideStep({
      id: "workflow-run-stream",
      route: "/studio/workflows",
      chapter: "ch8-workflows",
      target: "[data-testid=workflow-run-cancel]",
      title: "Workflows — watch the blocks stream, then cancel",
      content:
        "While the run is active each block reports its status and the live log streams. Cancel stops the run mid-flight and moves it to cancelled.",
      why: "Being able to watch and stop a running graph is part of operating it.",
      action: "Click Cancel run while the blocks are running.",
      detect: { type: "click", selector: "[data-testid=workflow-run-cancel]" },
      knobs: ["live block status", "live log", "cancel"],
      plugin: "studio-workflows",
      waitMs: 1400,
    }),
    guideStep({
      id: "workflow-run-cancelled",
      route: "/studio/workflows",
      chapter: "ch8-workflows",
      target: "[data-testid=workflow-run-status]",
      title: "Workflows — confirm the run was cancelled",
      content:
        "The run status is cancelled and the run history keeps the stopped execution with its inputs and events.",
      why: "A cancelled run must still be auditable.",
      action: "Click the run status.",
      detect: { type: "click", selector: "[data-testid=workflow-run-status]" },
      knobs: ["cancelled state", "run history", "audit"],
      plugin: "studio-workflows",
      waitMs: 400,
    }),
    guideStep({
      id: "workflow-run-restart",
      route: "/studio/workflows",
      chapter: "ch8-workflows",
      target: "[data-testid=workflow-run-start]",
      title: "Workflows — run it again to completion",
      content:
        "Start a second run and let it finish. The same block graph now executes end to end against the live model.",
      why: "A successful run is the baseline a cancelled or failed run is compared against.",
      action: "Click Start run again.",
      detect: { type: "click", selector: "[data-testid=workflow-run-start]" },
      knobs: ["rerun", "live model", "block outputs"],
      plugin: "studio-workflows",
      waitMs: 100,
    }),
    guideStep({
      id: "workflow-run-succeeded",
      route: "/studio/workflows",
      chapter: "ch8-workflows",
      target: "[data-testid=workflow-run-blocks]",
      title: "Workflows — read the succeeded blocks",
      content:
        "Each block reports its status, output and timing. The LLM block's answer is visible, and the run status is succeeded.",
      why: "A run is only useful if its per-block outcome is inspectable.",
      action: "Click the block list to inspect the output.",
      detect: { type: "click", selector: "[data-testid=workflow-run-blocks]" },
      knobs: ["block status", "output", "run status"],
      plugin: "studio-workflows",
      waitMs: 7000,
    }),
    guideStep({
      id: "workflow-run-history",
      route: "/studio/workflows",
      chapter: "ch8-workflows",
      target: "[data-testid=workflow-runs]",
      title: "Workflows — open the run history",
      content:
        "The history lists every execution of this workflow, including the cancelled and succeeded runs, with their inputs and events.",
      why: "Run history is the audit record for what the workflow actually did.",
      action: "Click a run in history.",
      detect: { type: "click", selector: "[data-testid=workflow-runs]" },
      knobs: ["run history", "inputs", "events"],
      plugin: "studio-workflows",
      waitMs: 800,
    }),

    // ── Chapter 9 — workspaces, projects and scoping ────────────────────────
    guideStep({
      id: "project-open",
      route: "/projects",
      chapter: "ch9-scoping",
      target: "[data-testid^=project-edit-]",
      title: "Projects — open the project settings",
      content:
        "Edit opens the project dialog: name, key, workspace, default branch and visibility. These are the bindings a run inherits.",
      why: "Every project setting is a binding that scoped resources resolve against.",
      action: "Click Edit on Atlas Program.",
      detect: { type: "click", selector: "[data-testid^=project-edit-]" },
      knobs: ["project settings", "branch", "visibility"],
      plugin: "projects",
      waitMs: 900,
    }),
    guideStep({
      id: "project-workspace",
      route: "/projects",
      chapter: "ch9-scoping",
      target: "[data-testid=project-workspace-picker-select]",
      title: "Projects — assign a workspace",
      content:
        "Choose Guide Workspace. The project is now bound to that working directory, so runs and files resolve against it.",
      why: "A project without a workspace cannot run code or hold files.",
      action: "Choose Guide Workspace.",
      detect: {
        type: "input",
        selector: "[data-testid=project-workspace-picker-select]",
        value: "Guide Workspace",
      } as unknown as TutorialActionDetection,
      value: "Guide Workspace",
      knobs: ["workspace assignment", "picker search", "project↔workspace"],
      plugin: "projects",
      waitMs: 900,
    }),
    guideStep({
      id: "project-save",
      route: "/projects",
      chapter: "ch9-scoping",
      target: ".harness-projects__dialog button[type=submit]",
      title: "Projects — save the workspace binding",
      content:
        "Save persists the project's workspace. Every scoped credential and integration resolution for this project now has a workspace to inherit from.",
      why: "Selecting a workspace is a draft until it is saved.",
      action: "Click Save.",
      detect: { type: "click", selector: ".harness-projects__dialog button[type=submit]" },
      knobs: ["persisted binding", "dialog close", "inheritance base"],
      plugin: "projects",
      waitMs: 1500,
    }),
    guideStep({
      id: "workspaces-page",
      route: "/workspaces",
      chapter: "ch9-scoping",
      target: "[data-testid=workspaces-page]",
      title: "Workspaces — the directory list",
      content:
        "Workspaces are working directories with their sessions and resources. The Guide Workspace is the one bound to Atlas Program.",
      why: "Workspaces are the filesystem boundary for a project.",
      action: "Click the Guide Workspace card.",
      detect: { type: "click", selector: "[data-testid=workspaces-page]" },
      knobs: ["directory list", "sessions", "resources"],
      plugin: "workspaces",
    }),

    guideStep({
      id: "scope-project-tab",
      route: "/integrations",
      chapter: "ch9-scoping",
      target: "[data-testid=integration-bindings-scope-project]",
      title: "Scoping — switch to project bindings",
      content:
        "The bindings panel resolves credentials and integrations at the scope you select. Project scope shows direct project bindings plus everything inherited from the workspace and organization.",
      why: "Effective resolution depends on which scope you are editing.",
      action: "Click the Project scope tab.",
      detect: {
        type: "click",
        selector: "[data-testid=integration-bindings-scope-project]",
      },
      knobs: ["scope tabs", "project select", "inheritance"],
      plugin: "extensions-marketplace",
      waitMs: 900,
    }),
    guideStep({
      id: "scope-project-credentials",
      route: "/integrations",
      chapter: "ch9-scoping",
      target: "[data-testid=credentials-section]",
      title: "Scoping — read effective project credentials",
      content:
        "GUIDE_PROJECT_KEY resolves to the project override, while GUIDE_WORKSPACE_ONLY is inherited from the workspace and GUIDE_ORG_KEY from the organization. Only secret references are shown, never values.",
      why: "The effective source is what a run actually uses; the label must say where it came from.",
      action: "Click the GUIDE_PROJECT_KEY row to inspect its effective source.",
      detect: {
        type: "click",
        selector: "[data-testid=credential-row-GUIDE_PROJECT_KEY]",
      },
      knobs: ["project override", "workspace fallback", "organization fallback", "masked values"],
      plugin: "extensions-marketplace",
      waitMs: 500,
    }),
    guideStep({
      id: "scope-project-integrations",
      route: "/integrations",
      chapter: "ch9-scoping",
      target: "[data-testid=integration-binding-row-github]",
      title: "Scoping — read effective project integrations",
      content:
        "github is inherited from the workspace and uses the workspace credential; jira is a project override using the project credential. The row names the effective source and the credential used at runtime.",
      why: "An integration binding is only trustworthy if its effective scope and credential are visible.",
      action: "Click the github binding row.",
      detect: {
        type: "click",
        selector: "[data-testid=integration-binding-row-github]",
      },
      knobs: ["effective binding", "credential used", "inherited vs override"],
      plugin: "extensions-marketplace",
      waitMs: 500,
    }),
    guideStep({
      id: "scope-workspace-tab",
      route: "/integrations",
      chapter: "ch9-scoping",
      target: "[data-testid=integration-bindings-scope-workspace]",
      title: "Scoping — switch to workspace bindings",
      content:
        "Workspace scope edits the bindings every project in that directory inherits. Select the workspace whose bindings you want to inspect.",
      why: "Workspace bindings are the fallback layer for every project under it.",
      action: "Click the Workspace scope tab.",
      detect: {
        type: "click",
        selector: "[data-testid=integration-bindings-scope-workspace]",
      },
      knobs: ["workspace scope", "workspace select", "inherited layer"],
      plugin: "extensions-marketplace",
      waitMs: 800,
    }),
    guideStep({
      id: "scope-workspace-select",
      route: "/integrations",
      chapter: "ch9-scoping",
      target: "[data-testid=integration-bindings-workspace-select]",
      title: "Scoping — choose Guide Workspace",
      content: "Choose Guide Workspace to see the bindings that Atlas Program inherits.",
      why: "The workspace selector scopes the whole bindings panel.",
      action: "Choose Guide Workspace.",
      detect: {
        type: "input",
        selector: "[data-testid=integration-bindings-workspace-select]",
        value: "Guide Workspace",
      } as unknown as TutorialActionDetection,
      value: "Guide Workspace",
      knobs: ["workspace picker", "scoped list"],
      plugin: "extensions-marketplace",
      waitMs: 900,
    }),
    guideStep({
      id: "scope-workspace-credentials",
      route: "/integrations",
      chapter: "ch9-scoping",
      target: "[data-testid=credentials-section]",
      title: "Scoping — read workspace credentials",
      content:
        "GUIDE_PROJECT_KEY and GUIDE_WORKSPACE_ONLY are workspace overrides here; GUIDE_ORG_KEY is still inherited from the organization. The same key can resolve differently at each scope.",
      why: "This is the override the project scope inherited for GUIDE_WORKSPACE_ONLY.",
      action: "Click the GUIDE_PROJECT_KEY row.",
      detect: {
        type: "click",
        selector: "[data-testid=credential-row-GUIDE_PROJECT_KEY]",
      },
      knobs: ["workspace override", "organization fallback", "same key, different scope"],
      plugin: "extensions-marketplace",
      waitMs: 500,
    }),
    guideStep({
      id: "scope-workspace-integrations",
      route: "/integrations",
      chapter: "ch9-scoping",
      target: "[data-testid=integration-binding-row-github]",
      title: "Scoping — read workspace integrations",
      content:
        "github is a direct workspace binding using the workspace credential. Atlas Program inherits this binding and its credential.",
      why: "This is the source project scope showed as inherited.",
      action: "Click the github binding row.",
      detect: {
        type: "click",
        selector: "[data-testid=integration-binding-row-github]",
      },
      knobs: ["workspace binding", "credential used", "project inheritance"],
      plugin: "extensions-marketplace",
      waitMs: 500,
    }),
    guideStep({
      id: "scope-empty-workspace",
      route: "/integrations",
      chapter: "ch9-scoping",
      target: "[data-testid=integration-bindings-workspace-select]",
      title: "Scoping — choose a workspace with no bindings",
      content:
        "Choose Empty Workspace, which has no credentials or integrations. This is the natural empty state for both scoped panels.",
      why: "Empty and inherited states must both be visible; a blank panel is not the same as a zero-binding scope.",
      action: "Choose Empty Workspace.",
      detect: {
        type: "input",
        selector: "[data-testid=integration-bindings-workspace-select]",
        value: "Empty Workspace",
      } as unknown as TutorialActionDetection,
      value: "Empty Workspace",
      knobs: ["empty scope", "no bindings", "zero state"],
      plugin: "extensions-marketplace",
      waitMs: 900,
    }),
    guideStep({
      id: "scope-empty-credentials-fallback",
      route: "/integrations",
      chapter: "ch9-scoping",
      target: "[data-testid=credential-row-GUIDE_ORG_KEY]",
      title: "Scoping — only the organization fallback remains",
      content:
        "Empty Workspace has no direct or workspace credential bindings, so the only credential is the organization fallback. The panel is not blank because inheritance still applies; a genuinely zero-binding scope would show the empty state with Add.",
      why: "This is the difference between an empty list and a list that is satisfied entirely by inheritance.",
      action: "Click the inherited organization credential row.",
      detect: {
        type: "click",
        selector: "[data-testid=credential-row-GUIDE_ORG_KEY]",
      },
      knobs: ["organization fallback", "no direct binding", "inheritance"],
      plugin: "extensions-marketplace",
      waitMs: 400,
    }),
    guideStep({
      id: "scope-empty-integrations",
      route: "/integrations",
      chapter: "ch9-scoping",
      target: "[data-testid=integrations-bindings-empty]",
      title: "Scoping — the empty integrations state",
      content:
        "The integrations panel has its own empty state and Add action. No placeholder provider rows are rendered for plugins that are disabled or unbound.",
      why: "Disabled or unbound integrations must be absent, not greyed-out placeholders.",
      action: "Click the empty-state message.",
      detect: { type: "click", selector: "[data-testid=integrations-bindings-empty]" },
      knobs: ["empty state", "no placeholders", "add affordance"],
      plugin: "extensions-marketplace",
      waitMs: 400,
    }),

    // ── Chapter 10 — board routing ──────────────────────────────────────────
    guideStep({
      id: "board-open",
      route: "/board",
      chapter: "ch10-board",
      target: "[data-testid=board-page]",
      title: "Board — the live kanban",
      content:
        "The board shows every task by status. Intake buttons pull from Harness, GitHub and Jira; New task adds one manually.",
      why: "The board is the control surface for task routing.",
      action: "Click a task card.",
      detect: {
        type: "click",
        selector: "[data-testid^=board-card-]",
      },
      knobs: ["columns", "intake sources", "priority"],
      plugin: "board",
      waitMs: 900,
    }),
    guideStep({
      id: "board-assign-agent",
      route: "/board",
      chapter: "ch10-board",
      target: "[data-testid=board-drawer]",
      title: "Board — route a task to an agent",
      content:
        "Open a task's drawer to assign it to an agent or a workflow, or open a simple chat about it. Routing creates a linked conversation.",
      why: "A task is only worked once it is routed to an executor.",
      action: "Choose Guide Director in the drawer.",
      detect: {
        type: "input",
        selector: "[data-testid=board-drawer-agent-select]",
        value: "Guide Director",
      } as unknown as TutorialActionDetection,
      value: "Guide Director",
      knobs: ["agent route", "workflow route", "route status"],
      plugin: "board",
      waitMs: 900,
    }),
    guideStep({
      id: "board-route-agent",
      route: "/board",
      chapter: "ch10-board",
      target: "[data-testid=board-route-agent]",
      title: "Board — run the routed agent",
      content:
        "Route to agent starts a run with that task as context; the drawer shows the run status and a link to the conversation.",
      why: "This is the task → agent execution path.",
      action: "Click Route to agent.",
      detect: { type: "click", selector: "[data-testid=board-route-agent]" },
      knobs: ["run status", "linked session", "live LLM"],
      plugin: "board",
      waitMs: 20_000,
    }),
    guideStep({
      id: "board-select-workflow",
      route: "/board",
      chapter: "ch10-board",
      target: "[data-testid=board-drawer-workflow-select]",
      title: "Board — route the task to a workflow",
      content:
        "The same drawer can route the task to a workflow instead of an agent. Choose Guide LLM workflow.",
      why: "Some tasks need a deterministic graph, not an autonomous agent.",
      action: "Choose Guide LLM workflow.",
      detect: {
        type: "input",
        selector: "[data-testid=board-drawer-workflow-select]",
        value: "Guide LLM workflow",
      } as unknown as TutorialActionDetection,
      value: "Guide LLM workflow",
      knobs: ["workflow route", "agent route", "single task"],
      plugin: "board",
      waitMs: 600,
    }),
    guideStep({
      id: "board-route-workflow",
      route: "/board",
      chapter: "ch10-board",
      target: "[data-testid=board-route-workflow]",
      title: "Board — run the workflow for the task",
      content:
        "Run workflow starts the selected workflow with the task as context and records the routing on the task.",
      why: "This is the task → workflow execution path that complements the agent route.",
      action: "Click Run workflow.",
      detect: { type: "click", selector: "[data-testid=board-route-workflow]" },
      knobs: ["workflow run", "task context", "route status"],
      plugin: "board",
      waitMs: 6000,
    }),
    guideStep({
      id: "board-chat-task",
      route: "/board",
      chapter: "ch10-board",
      target: "[data-testid=board-route-chat]",
      title: "Board — chat about the task",
      content:
        "Chat creates a lightweight conversation linked to the task so a human and the agent can discuss it without a full run.",
      why: "Sometimes the next step is a conversation, not an autonomous run.",
      action: "Click Chat about task.",
      detect: { type: "click", selector: "[data-testid=board-route-chat]" },
      knobs: ["linked conversation", "readable transcript"],
      plugin: "board",
      waitMs: 1500,
    }),

    // ── Chapter 11 — plugin slash commands ──────────────────────────────────
    guideStep({
      id: "slash-new-session",
      route: "/chat",
      chapter: "ch11-slash",
      target: "[data-testid=new-session]",
      title: "Slash commands — start a clean conversation",
      content:
        "Start a new session so the composer is empty. Slash commands only trigger when the composer begins with /.",
      why: "A predictable starting point keeps the command demonstration reproducible.",
      action: "Click New session.",
      detect: { type: "click", selector: "[data-testid=new-session]" },
      knobs: ["new session", "empty composer"],
      waitMs: 1200,
    }),
    guideStep({
      id: "slash-open",
      route: "/chat",
      chapter: "ch11-slash",
      target: "textarea.chat-composer__input",
      title: "Slash commands — open the palette",
      content:
        "Type / in the composer to open the command palette. Built-in commands and plugin-contributed commands share one list.",
      why: "Slash commands are the in-conversation entry point to plugin features.",
      action: 'Type "/" to open the palette.',
      detect: {
        type: "input",
        selector: "textarea.chat-composer__input",
      } as unknown as TutorialActionDetection,
      value: "/",
      knobs: ["built-in + plugin commands", "keyboard nav", "descriptions"],
      waitMs: 600,
    }),
    guideStep({
      id: "slash-plugin-command",
      route: "/chat",
      chapter: "ch11-slash",
      target: "[data-testid=chat-slash-palette]",
      title: "Slash commands — run a plugin command",
      content:
        "dummy.echo is contributed by the dummy plugin. Selecting it dispatches the command and appends the result to the conversation.",
      why: "This proves a plugin can extend the conversation itself.",
      action: "Click /dummy.echo.",
      detect: {
        type: "click",
        selector: "[data-command='dummy.echo']",
      },
      knobs: ["plugin command", "dispatch result", "command event"],
      plugin: "dummy",
      waitMs: 2500,
    }),
    guideStep({
      id: "slash-disable-plugin",
      route: "/plugins",
      chapter: "ch11-slash",
      target: "article[data-plugin-name='@decaf-ts/harness-dummy']",
      title: "Slash commands — disable removes them",
      content:
        "Disable the dummy plugin and its command disappears from the palette, its route answers 404 and no reference remains outside /plugins.",
      why: "A disabled plugin must be absent, not a greyed-out placeholder.",
      action: "Click the dummy switch to disable it.",
      detect: {
        type: "click",
        selector: "article[data-plugin-name='@decaf-ts/harness-dummy'] [role=switch]",
      },
      knobs: ["command absent", "route 404", "zero external refs"],
      plugin: "dummy",
      waitMs: 1200,
    }),

    guideStep({
      id: "plugin-absent-palette",
      route: "/chat",
      chapter: "ch11-slash",
      target: "[data-testid=command-palette-trigger]",
      title: "Disabled plugin — open the command palette",
      content:
        "With the dummy plugin disabled, the command palette is the fastest place to prove its commands are gone from the rest of the app.",
      why: "A disabled plugin must leave no command behind outside /plugins.",
      action: "Click Commands to open the palette.",
      detect: { type: "click", selector: "[data-testid=command-palette-trigger]" },
      knobs: ["command palette", "disabled plugin", "zero references"],
      plugin: "dummy",
      waitMs: 600,
    }),
    guideStep({
      id: "plugin-absent-search",
      route: "/chat",
      chapter: "ch11-slash",
      target: ".harness-palette__input",
      title: "Disabled plugin — search for its command",
      content:
        "Type dummy. The palette filters every registered command; the disabled plugin's command is not in the list at all.",
      why: "Searching proves absence rather than relying on a visual scan of a long list.",
      action: 'Type "dummy".',
      detect: {
        type: "input",
        selector: ".harness-palette__input",
        minLength: 1,
      },
      value: "dummy",
      knobs: ["fuzzy search", "no match", "absent command"],
      plugin: "dummy",
      waitMs: 600,
    }),
    guideStep({
      id: "plugin-absent-proof",
      route: "/chat",
      chapter: "ch11-slash",
      target: ".harness-palette__empty",
      title: "Disabled plugin — no command matches",
      content:
        "The palette reports no matching commands. This is the live proof that disabling the plugin removed its contributions outside /plugins, where the disabled card is still listed for re-enabling.",
      why: "This is the acceptance proof for disabled-plugin absence: absent, not a placeholder.",
      action: "Click the empty result.",
      detect: { type: "click", selector: ".harness-palette__empty" },
      knobs: ["empty result", "absence proof", "no placeholder"],
      plugin: "dummy",
      waitMs: 400,
    }),
    guideStep({
      id: "plugin-absent-close",
      route: "/chat",
      chapter: "ch11-slash",
      target: ".harness-palette__input",
      title: "Disabled plugin — close the palette",
      content: "Escape closes the palette and returns focus to the conversation.",
      why: "The proof ends with the app back in its normal state.",
      action: "Press Escape.",
      detect: { type: "keys", selector: ".harness-palette__input", keys: "Escape" },
      knobs: ["Escape", "focus return"],
      plugin: "dummy",
      waitMs: 300,
    }),

    // ── Chapter 12 — every remaining feature screen ─────────────────────────
    guideStep({
      id: "providers",
      route: "/providers",
      chapter: "ch12-features",
      target: "[data-testid=providers-page]",
      title: "Providers — model providers",
      content:
        "Providers lists every registered model provider, its models, pricing and status. Selecting one sets the default model.",
      why: "Providers and costs are the first thing to check when a run behaves unexpectedly.",
      action: "Click the OpenAI provider card.",
      detect: { type: "click", selector: "[data-testid=provider-openai]" },
      knobs: ["provider list", "models", "pricing"],
      plugin: "providers",
    }),
    guideStep({
      id: "runners",
      route: "/runners",
      chapter: "ch12-features",
      target: "[data-testid=runners-page]",
      title: "Runners — task executors",
      content:
        "Runners are the agent executables (native, OpenCode, Claude Code, Codex). Each shows availability and capabilities.",
      why: "A task runs on a runner; choosing the right one changes what the agent can do.",
      action: "Click the native runner.",
      detect: { type: "click", selector: "[data-testid=runner-native]" },
      knobs: ["runner list", "availability", "capabilities"],
      plugin: "runners",
    }),
    guideStep({
      id: "usage",
      route: "/usage",
      chapter: "ch12-features",
      target: "[data-testid=usage-cost-page]",
      title: "Usage and cost — attributed spend",
      content:
        "Usage attributes tokens, calls and cost by project, model and provider. Export writes CSV or JSON from the same attributed rows.",
      why: "Cost evidence has to leave the UI for finance and audits.",
      action: "Click Export CSV.",
      detect: { type: "click", selector: "[data-testid=usage-export-csv]" },
      knobs: ["CSV/JSON", "per-model attribution", "disabled when empty"],
      plugin: "usage",
    }),
    guideStep({
      id: "evals",
      route: "/evals",
      chapter: "ch12-features",
      target: "[data-testid=evals-page]",
      title: "Evals — suites, runs and gates",
      content:
        "Evals pairs each suite with a frozen dataset, graders, a regression gate and recent runs. The empty state explains how to add a suite.",
      why: "Evals are the quality gate before an agent or prompt is promoted.",
      action: "Click the suite search field.",
      detect: { type: "click", selector: "[data-testid=evals-search]" },
      knobs: ["suite list", "pass rate", "regression gate", "empty state"],
      plugin: "evals",
    }),
    guideStep({
      id: "prompt-eval",
      route: "/evals/prompt",
      chapter: "ch12-features",
      target: "[data-testid=prompt-eval-page]",
      title: "Prompt evaluation — compare variants",
      content:
        "Prompt eval runs two prompt variants against the dataset and compares pass rate, delta and cost, then promotes the leader.",
      why: "Prompts change model behaviour as much as code; they need a test gate.",
      action: "Click Run comparison.",
      detect: { type: "click", selector: "[data-testid=prompt-eval-run]" },
      knobs: ["variants", "delta", "promote"],
      plugin: "evals",
      waitMs: 12_000,
    }),
    guideStep({
      id: "integrations",
      route: "/integrations",
      chapter: "ch12-features",
      target: "[data-testid=integrations-page]",
      title: "Integrations — connections and bindings",
      content:
        "Integrations connect ticketing, code and notify providers and bind the credential each uses at project or workspace scope, with inherited fallback.",
      why: "Integrations are how external systems feed tasks and receive evidence.",
      action: "Click the bindings scope tab.",
      detect: {
        type: "click",
        selector: "[data-testid=integration-bindings-scope-project]",
      },
      knobs: ["provider list", "masked tokens", "scope bindings"],
      plugin: "extensions-marketplace",
    }),
    guideStep({
      id: "settings",
      route: "/settings",
      chapter: "ch12-features",
      target: "[data-testid=model-selection]",
      title: "Settings — model, permissions, theme",
      content:
        "Settings holds the default model, masked secrets, the permission posture and the theme/language controls.",
      why: "Settings is where a fresh install is configured before any run.",
      action: "Click the model selector.",
      detect: { type: "click", selector: "[data-testid=model-selection]" },
      knobs: ["model", "secrets (masked)", "permission auto/ask/never"],
      plugin: "settings",
    }),
    guideStep({
      id: "terminal",
      route: "/terminal",
      chapter: "ch12-features",
      target: ".harness-terminal-page",
      title: "Terminal — the shell surface",
      content:
        "The terminal hosts persistent shells and approval questions. Tabs track each session; the live indicator shows streaming output.",
      why: "Some work needs a real shell, and approvals must be visible.",
      action: "Click + New terminal.",
      detect: {
        type: "click",
        selector: ".harness-terminal-page__button",
      },
      knobs: ["tabs", "persistent bash", "approvals"],
      plugin: "terminal",
    }),
    guideStep({
      id: "inbox",
      route: "/inbox",
      chapter: "ch12-features",
      target: ".plugin-surface",
      title: "Inbox — attention items",
      content:
        "Inbox projects the items that need a human: approvals, failures and mentions. Mark all read clears the queue.",
      why: "A human-in-the-loop system needs one place for what needs a person.",
      action: "Click Refresh.",
      detect: {
        type: "click",
        selector: "main button",
      },
      knobs: ["attention items", "mark all read", "empty state"],
      plugin: "inbox",
    }),
    guideStep({
      id: "audit",
      route: "/audit",
      chapter: "ch12-features",
      target: ".plugin-surface",
      title: "Audit — the append-only trail",
      content:
        "Audit is derived from harness events: who did what, when, with filters by actor and kind.",
      why: "An enterprise system must be able to explain any change after the fact.",
      action: "Click the audit kind filter.",
      detect: {
        type: "click",
        selector: ".plugin-surface select",
      },
      knobs: ["append-only", "filters", "actor"],
      plugin: "audit",
    }),
    guideStep({
      id: "with-ai-locked",
      route: "/plugins",
      chapter: "ch12-features",
      target: "ngx-harness-creator-unlock",
      title: "with-ai — locked skill catalogue",
      content:
        "with-ai skills stay locked until the user supplies a decryption key. The key is memory-only and never logged.",
      why: "Private skills should require explicit consent to load.",
      action: "Click the unlock key field.",
      detect: { type: "click", selector: "#harness-creator-key" },
      knobs: ["locked state", "memory-only key", "unlock form"],
      plugin: "creator",
    }),

    // ── Chapter 13 — with-ai: unlock, decrypt and lock ──────────────────────
    guideStep({
      id: "with-ai-chapter-locked",
      route: "/plugins",
      chapter: "ch13-with-ai",
      target: ".harness-creator__status",
      title: "with-ai — the catalogue starts locked",
      content:
        "A fresh catalogue exposes the 76 skills contributed by the installed plugins. The 118 with-ai skills stay encrypted until a key is supplied, and the status line names the locked state explicitly.",
      why: "The locked baseline is the proof that the private skills are gated, not merely hidden by a filter.",
      action: "Click the decryption key field.",
      detect: { type: "click", selector: "#harness-creator-key" },
      knobs: ["locked state", "76 installed skills", "memory-only key"],
      plugin: "creator",
      expectSkills: 76,
    }),
    guideStep({
      id: "with-ai-chapter-enter-key",
      route: "/plugins",
      chapter: "ch13-with-ai",
      target: "#harness-creator-key",
      title: "with-ai — enter the decryption key",
      content:
        "The key is typed into the memory-only field and submitted. It is read from the repo `.with-ai` file at run time, never printed, never written to storage, and never placed in a URL; the field is cleared after a successful unlock.",
      why: "Supplying consent is an explicit action, and the secret must not leak into logs, storage or screenshots.",
      action: "Type the with-ai key into the field (never logged) and submit the unlock form.",
      detect: {
        type: "input",
        selector: "#harness-creator-key",
      } as unknown as TutorialActionDetection,
      value: "$WITH_AI_KEY",
      knobs: ["secret input", "POST /creator/unlock", "cleared after success"],
      plugin: "creator",
      waitMs: 1500,
      expectSkills: 194,
    }),
    guideStep({
      id: "with-ai-chapter-decrypted",
      route: "/plugins",
      chapter: "ch13-with-ai",
      target: "article.harness-card--skill[data-skill-name='as-graph']",
      title: "with-ai — the decrypted skills appear",
      content:
        "A successful runtime unlock decrypts 118 decaf-ts skills and adds them to the 76 installed skills: the catalogue grows from 76 to 194 with no page reload. `as-graph` is one of the newly decrypted skills.",
      why: "This is the 76 → 194 proof: the same page now exposes the private skill set that was absent a moment ago.",
      action: "Click the freshly decrypted `as-graph` skill card.",
      detect: {
        type: "click",
        selector: "article.harness-card--skill[data-skill-name='as-graph']",
      },
      knobs: ["76 → 194 skills", "no reload", "decrypted subset"],
      plugin: "creator",
      waitMs: 500,
      expectSkills: 194,
    }),
    guideStep({
      id: "with-ai-chapter-decrypted-catalogue",
      route: "/plugins",
      chapter: "ch13-with-ai",
      target: "article.harness-card--skill[data-skill-name='core']",
      title: "with-ai — the full decrypted catalogue",
      content:
        "The catalogue now contains the whole decrypted subset, including `core` and `as-zod-model-bridge`. The unlock metadata reports 118 unlocked skills and the runtime source.",
      why: "The user can see and use the private skills only while the key is loaded.",
      action: "Click the decrypted `core` skill card.",
      detect: {
        type: "click",
        selector: "article.harness-card--skill[data-skill-name='core']",
      },
      knobs: ["118 unlocked", "runtime source", "decrypted catalogue"],
      plugin: "creator",
      waitMs: 400,
      expectSkills: 194,
    }),
    guideStep({
      id: "with-ai-chapter-lock",
      route: "/plugins",
      chapter: "ch13-with-ai",
      target: ".harness-creator__lock",
      title: "with-ai — lock the catalogue again",
      content:
        "Locking clears the decrypted subset and returns the catalogue to the 76 installed skills, without a restart. The key is dropped from memory.",
      why: "Withdrawal of consent must remove the private skills just as cleanly as unlock added them.",
      action: "Click Lock.",
      detect: { type: "click", selector: ".harness-creator__lock" },
      knobs: ["lock", "decrypted skills removed", "no restart"],
      plugin: "creator",
      waitMs: 1200,
      expectSkills: 76,
    }),
    guideStep({
      id: "with-ai-chapter-relocked",
      route: "/plugins",
      chapter: "ch13-with-ai",
      target: ".harness-creator__status",
      title: "with-ai — locked again, 194 → 76",
      content:
        "The status line is back to locked and the catalogue is the original 76 skills. The round trip proves unlock → decrypt → lock is reversible against the live backend.",
      why: "A gated private skill set is only safe if locking reliably removes it again.",
      action: "Click the decryption key field to start another unlock.",
      detect: { type: "click", selector: "#harness-creator-key" },
      knobs: ["locked again", "194 → 76", "reversible"],
      plugin: "creator",
      expectSkills: 76,
    }),

    // ── Chapter 14 — plugin contribution surfaces + residual flows ──────────
    guideStep({
      id: "plugin-live-extensions",
      route: "/extensions",
      chapter: "ch14-plugin-live",
      target: ".harness-plugins-page__tabs",
      title: "Extensions — the installed plugin marketplace",
      content:
        "The Extensions route renders the installed plugin packs and the marketplace, creator, inbox and audit tabs a user can open from here. Every plugin pack on this page is a real contribution reported by the live plugin plane.",
      why: "The Extensions tab bar is the route-specific entry point to the installed plugin marketplace and the plugin-contributed surfaces.",
      action: "Click the Marketplace tab in the Extensions tab bar.",
      detect: {
        type: "click",
        selector: ".harness-plugins-page__tabs .harness-plugins-page__tab:nth-of-type(2)",
      },
      knobs: ["installed plugins", "marketplace entry", "contribution packs"],
      plugin: "extensions.marketplace",
    }),
    guideStep({
      id: "plugin-live-board-sources",
      route: "/board",
      chapter: "ch14-plugin-live",
      target: "[data-testid=board-page]",
      title: "Board — local, GitHub and Jira sources",
      content:
        "The board exposes the local store and the GitHub and Jira board-source providers side by side. The intake buttons are the UI for the board-github and board-jira boardSource contributions.",
      why: "External board sources are plugin contributions; this is where a user selects them.",
      action: "Click the board columns to focus the live board.",
      detect: { type: "click", selector: "[data-testid=board-columns]" },
      knobs: ["local source", "GitHub source", "Jira source", "board columns"],
      plugin: "board.github",
      waitMs: 700,
    }),
    guideStep({
      id: "plugin-live-files-panel",
      route: "/plugin-demo",
      chapter: "ch14-plugin-live",
      target: "[data-contribution-id='files.settings']",
      title: "Files — the @-file settings panel",
      content:
        "The files plugin contributes a sidebar settings panel. It configures workspace file search and @-mention behaviour, backed by the files plugin's own model, controller and services.",
      why: "Panel contributions mount from the catalog, not from host edits; this is the files panel rendered live.",
      action: "Click the files settings panel.",
      detect: { type: "click", selector: "[data-contribution-id='files.settings']" },
      knobs: ["sidebar panel", "path mentions", "ignored files"],
      plugin: "files",
      waitMs: 500,
    }),
    guideStep({
      id: "plugin-live-genui-panel",
      route: "/plugin-demo",
      chapter: "ch14-plugin-live",
      target: "[data-contribution-id='genui.settings']",
      title: "GenUI — the generation settings panel",
      content:
        "The genui plugin contributes its own settings panel for the ```decaf-ui fence, the render_ui and validate_decaf_ui tools, and the action relay back to the model.",
      why: "A generated-UI plugin must expose its render, validation and feedback controls to the user.",
      action: "Click the GenUI settings panel.",
      detect: { type: "click", selector: "[data-contribution-id='genui.settings']" },
      knobs: ["fence feedback", "render UI tool", "action relay"],
      plugin: "genui",
      waitMs: 500,
    }),
    guideStep({
      id: "plugin-live-memory-panel",
      route: "/plugin-demo",
      chapter: "ch14-plugin-live",
      target: "[data-contribution-id='memory.settings']",
      title: "Memory — the layered memory settings panel",
      content:
        "The memory plugin contributes a sidebar panel for its master switch, working and project layers, snapshot strategies and provider routing.",
      why: "Layered memory is configured by the user through this panel, not by editing host code.",
      action: "Click the memory settings panel.",
      detect: { type: "click", selector: "[data-contribution-id='memory.settings']" },
      knobs: ["master switch", "working layer", "project layer", "snapshots"],
      plugin: "memory",
      waitMs: 500,
    }),
    guideStep({
      id: "plugin-live-modlens-panel",
      route: "/plugin-demo",
      chapter: "ch14-plugin-live",
      target: "[data-contribution-id='modlens.settings']",
      title: "Modlens — the vision provider settings panel",
      content:
        "The modlens plugin contributes a sidebar panel for image understanding: remote image policy, preferred provider order and failover behaviour.",
      why: "Vision provider selection and failover are user-facing controls contributed by the plugin.",
      action: "Click the modlens settings panel.",
      detect: { type: "click", selector: "[data-contribution-id='modlens.settings']" },
      knobs: ["remote images", "preferred provider", "failover order"],
      plugin: "modlens",
      waitMs: 500,
    }),
    guideStep({
      id: "plugin-live-terminal-panel",
      route: "/plugin-demo",
      chapter: "ch14-plugin-live",
      target: "[data-contribution-id='terminal.settings']",
      title: "Terminal — the interaction settings panel",
      content:
        "The terminal plugin contributes a settings panel for questions, approvals and interaction timeouts. The terminal controller and PTY services remain live on the shell surface.",
      why: "Question and approval behaviour are plugin contributions the user configures here.",
      action: "Click the terminal settings panel.",
      detect: { type: "click", selector: "[data-contribution-id='terminal.settings']" },
      knobs: ["questions enabled", "approval timeout", "interaction model"],
      plugin: "terminal",
      waitMs: 500,
    }),
    guideStep({
      id: "plugin-live-workflow-panel",
      route: "/plugin-demo",
      chapter: "ch14-plugin-live",
      target: "[data-contribution-id='workflow.settings']",
      title: "Workflow — pstack, role and subagent settings",
      content:
        "The workflow plugin contributes a settings panel for bundled, pstack and vendored skills, role configuration, preferences and the subagent delegation tools.",
      why: "pstack subagent delegation, role configuration and the read-only guard are configured through this panel.",
      action: "Click the workflow settings panel.",
      detect: { type: "click", selector: "[data-contribution-id='workflow.settings']" },
      knobs: ["bundled skills", "pstack skills", "roles", "subagents"],
      plugin: "workflow",
      waitMs: 500,
    }),
    guideStep({
      id: "plugin-live-office-open",
      route: "/plugins",
      chapter: "ch14-plugin-live",
      target: "article[data-plugin-name='@decaf-ts/harness-office'] .harness-card__detail",
      title: "Office — open the office plugin detail",
      content:
        "The office plugin is backend-only: it contributes the office_render, office_convert and office_recalculate tools plus the office kit service. Its plugin page is where a user inspects those contributions.",
      why: "A backend-only plugin still has a live surface: its plugin detail page.",
      action: "Click Details on the office plugin.",
      detect: {
        type: "click",
        selector:
          "article[data-plugin-name='@decaf-ts/harness-office'] .harness-card__detail",
      },
      knobs: ["plugin detail", "README", "contribution catalogue"],
      plugin: "office",
      waitMs: 1200,
    }),
    guideStep({
      id: "plugin-live-office-contributions",
      route: "/plugins",
      chapter: "ch14-plugin-live",
      target: "[data-testid=plugin-readme-catalogue]",
      title: "Office — the document tool contributions",
      content:
        "The office detail catalogue lists every contribution the plugin reports: render, convert and recalculate tools, each with its reachable location and description.",
      why: "This proves the backend-only office contributions are registered and readable in the live plugin plane.",
      action: "Click the Contributions tab.",
      detect: { type: "click", selector: "[data-testid=plugin-tab-contributions]" },
      knobs: ["tool contributions", "locations", "descriptions"],
      plugin: "office",
      waitMs: 700,
    }),
    // ── Chapter 15 — the first-grade control plugin ─────────────────────────
    guideStep({
      id: "control-what-it-is",
      route: "/workspace",
      chapter: "ch15-control",
      target: "[data-testid=root-shell-main]",
      title: "Control — first-grade and OpenSky-independent",
      content:
        "The harness control plugin exposes one first-class control surface over `/control/v1` (describe, query, execute, batch, subscriptions and wait), with fixed meta-tools (`control_describe`, `control_query`, `control_execute`, `control_batch`, `control_subscribe`, `control_wait`) and the same policy/audit envelope for tools, slash commands and voice. It does not depend on OpenSky.",
      why: "Control is a harness surface in its own right, not a bridge to an OS automation plugin.",
      action: "Click the workspace main region to focus the shell.",
      detect: { type: "click", selector: "[data-testid=root-shell-main]" },
      knobs: ["dcp-1 /control/v1", "control meta-tools", "policy + audit", "OpenSky-independent"],
      plugin: "control",
      waitMs: 400,
    }),
    guideStep({
      id: "control-slash-open",
      route: "/workspace",
      chapter: "ch15-control",
      target: "[data-testid=chat-composer-input]",
      title: "Control — open the slash menu",
      content:
        "Type `/` in the composer to open the command menu. Built-in commands and the control plugin's slash projections share the same palette, filtered by the active control policy.",
      why: "Slash commands are the fastest keyboard path to a control surface operation.",
      action: 'Type "/" into the composer.',
      detect: { type: "input", selector: "[data-testid=chat-composer-input]", minLength: 1 },
      value: "/",
      knobs: ["slash menu", "policy-filtered visibility", "shared palette"],
      plugin: "control",
      waitMs: 600,
    }),
    guideStep({
      id: "control-slash-control",
      route: "/workspace",
      chapter: "ch15-control",
      target: "[data-testid=chat-slash-command-control]",
      title: "Control — `/control <surface> <op> [json]`",
      content:
        "The `/control` projection runs any policy-allowed surface operation directly: `/control session session.focus {\"session\":\"s-...\"}`. The surface and op are validated before execution and the compact result is appended to the conversation.",
      why: "One command reaches every registered surface without DOM clicks or navigation.",
      action: "Click /control in the slash menu.",
      detect: { type: "click", selector: "[data-command='control']" },
      knobs: ["surface + op", "optional JSON args", "compact result", "policy check at execution"],
      plugin: "control",
      waitMs: 900,
    }),
    guideStep({
      id: "control-slash-costs",
      route: "/workspace",
      chapter: "ch15-control",
      target: "[data-testid=chat-slash-command-costs]",
      title: "Control — `/costs` for project X",
      content:
        "The curated `/costs` command resolves a project label to its id and returns the compact usage summary (total, currency, date range, groups). Ask `show me the costs for project X`: the model calls `control_describe`/`control_query` for `usage.cost.summary` instead of opening the Usage page.",
      why: "The board's first journey: costs for project X in one read-only control call.",
      action: "Click /costs in the slash menu.",
      detect: { type: "click", selector: "[data-command='costs']" },
      knobs: ["project label → id", "compact totals", "default range", "risk: read"],
      plugin: "control",
      waitMs: 900,
    }),
    guideStep({
      id: "control-slash-pending",
      route: "/workspace",
      chapter: "ch15-control",
      target: "[data-testid=chat-slash-command-pending]",
      title: "Control — `/pending` questions",
      content:
        "The curated `/pending` command lists pending inbox items (questions and approvals) compactly with their ref, kind and session. Approvals are never answered through control: a human resolves them in the approval surface; ordinary questions may be answered only under user auth.",
      why: "The board's second journey: see pending questions without scanning the Inbox.",
      action: "Click /pending in the slash menu.",
      detect: { type: "click", selector: "[data-command='pending']" },
      knobs: ["inbox.list query", "question vs approval", "human-only approval answer", "risk: read"],
      plugin: "control",
      waitMs: 900,
    }),
    guideStep({
      id: "control-slash-new",
      route: "/workspace",
      chapter: "ch15-control",
      target: "[data-testid=chat-slash-command-new]",
      title: "Control — `/new` in workspace Y",
      content:
        "The curated `/new [workspace]` command maps to `session.create`: `/new workspace-y` resolves the workspace, creates the session through the existing session API (idempotent against retries), and `/new` with no argument uses the active workspace. Ask `open a new session in workspace Y` and the model follows the same path.",
      why: "The board's third journey: create a session in a named workspace without the UI flow.",
      action: "Click /new in the slash menu.",
      detect: { type: "click", selector: "[data-command='new']" },
      knobs: ["workspace Y resolution", "session.create", "idempotency", "active workspace fallback"],
      plugin: "control",
      waitMs: 900,
    }),
    guideStep({
      id: "control-slash-setting",
      route: "/workspace",
      chapter: "ch15-control",
      target: "[data-testid=chat-slash-command-setting]",
      title: "Control — `/setting` safe setting Z",
      content:
        "The curated `/setting <key> <value>` command goes through `settings.describe` and `settings.set`: only registered, typed, control-writable descriptors are accepted. Approval, security, auth, credentials, policy and tenant/RLS settings are never writable through control even when the caller is an admin.",
      why: "The board's fourth journey: change a safe setting Z while protected settings stay closed.",
      action: "Click /setting in the slash menu.",
      detect: { type: "click", selector: "[data-command='setting']" },
      knobs: ["typed descriptor", "allowed values", "protected settings denied", "revision CAS"],
      plugin: "control",
      waitMs: 900,
    }),
    guideStep({
      id: "control-natural-language",
      route: "/workspace",
      chapter: "ch15-control",
      target: "[data-testid=chat-composer-input]",
      title: "Control — natural language uses the fixed meta-tools",
      content:
        "A natural-language request is answered by the model through the fixed control meta-tools (`control_describe` → `control_query`/`control_execute`/`control_batch`) — never by guessing raw HTTP routes. Write a request to see the composer keep a normal draft until the model turn starts.",
      why: "The model avoids DOM clicks and route guessing by using the same policy-checked tools as slash commands.",
      action: 'Type "show me the costs for project Atlas" into the composer.',
      detect: { type: "input", selector: "[data-testid=chat-composer-input]", minLength: 1 },
      value: "show me the costs for project Atlas",
      knobs: ["fixed meta-tools", "describe before execute", "no DOM navigation", "tool channel policy"],
      plugin: "control",
      waitMs: 500,
    }),
    guideStep({
      id: "control-policy-allow-deny",
      route: "/settings",
      chapter: "ch15-control",
      target: "[data-testid=settings-screen]",
      title: "Control — allow/deny policy and protected settings",
      content:
        "The default policy allows `tier:read` and safe `tier:app` operations (the four journeys work out of the box) and denies `creator.*` approve/apply/rollback, `workflow.publish`, `os.*`, `desktop.input.*`, admin and security settings by default. Policy is evaluated server-side on describe, commands, voice and meta-tools, and again at execution; sensitive values are redacted from audit records.",
      why: "Control never bypasses the existing authorization, approval, or protected-setting rules.",
      action: "Click the settings main panel to review the posture.",
      detect: { type: "click", selector: "[data-testid=settings-screen]" },
      knobs: ["default allow read + safe app", "creator/workflow.publish/os/admin default-deny", "deny wins", "policyRev"],
      plugin: "control",
      waitMs: 400,
    }),
    guideStep({
      id: "control-ui-targets",
      route: "/workspace",
      chapter: "ch15-control",
      target: "[data-testid=root-shell]",
      title: "Control — automatic plugin surfaces and UI targets",
      content:
        "When the control plugin is enabled, plugin contribution registrations become control surfaces automatically and discovery enumerates UI targets through the `ui` surface: `ui.targets` (also a query) returns panels, routes/pages, forms with field descriptors/schema, and actions/buttons from the live Angular side-panel registry, Router, registered form/action targets and rendered controls. No separate catalogue endpoint is needed; the manifest lists `ui.targets`, `ui.form.fill`, `ui.form.submit` and `ui.action.trigger` under the same policy and audit envelope.",
      why: "Every plugin and the harness itself become controllable without hand-writing a descriptor per screen.",
      action: "Click the shell frame to focus the guide host.",
      detect: { type: "click", selector: "[data-testid=root-shell]" },
      knobs: ["automatic plugin contributions", "ui.targets", "panels/routes/forms/actions", "field schemas", "same manifest"],
      plugin: "control",
      waitMs: 400,
    }),
    guideStep({
      id: "control-form-action",
      route: "/settings",
      chapter: "ch15-control",
      target: "[data-testid=settings-screen]",
      title: "Control — fill/submit forms and trigger actions",
      content:
        "`ui.form.fill` writes values into the real form controls/state, `ui.form.submit` validates and submits through the component/service path returning compact validation errors, and `ui.action.trigger` invokes a registered action or clicks the registered button. Both use the existing user-authorization, control policy and approval pipeline; when no UI is attached they fail cleanly with `CAPABILITY_UNAVAILABLE` `{ reason: \"UI_NOT_ATTACHED\" }` and no side effects.",
      why: "The control plugin can drive every user-manipulable form and action with the same authorization as the UI.",
      action: "Click the settings screen to inspect a registered form target.",
      detect: { type: "click", selector: "[data-testid=settings-screen]" },
      knobs: ["ui.form.fill", "ui.form.submit", "ui.action.trigger", "validation errors", "policy + approval", "UI_NOT_ATTACHED"],
      plugin: "control",
      waitMs: 400,
    }),
    guideStep({
      id: "control-voice-to-composer",
      route: "/workspace",
      chapter: "ch15-control",
      target: "[data-testid=workspace-composer]",
      title: "Control — voice resolver wiring",
      content:
        "After each transcription the voice plugin calls `POST /control/v1/voice/resolve`. When the phrase resolves to a policy-allowed control op (for example `show me the costs for project X`, `open a new session in workspace Y` or `change setting Z to V`), the resolved op executes deterministically on the `voice` channel through `/control/v1/execute` under the same policy and approval gates — no model turn. When it does not resolve, dictation keeps its normal behavior: text is inserted at the composer caret and never auto-sends arbitrary text. Approvals are surfaced clearly and never synthesized, and refusals are shown to the user.",
      why: "Voice control is deterministic when a phrase matches the narrow voice allowlist, and remains safe dictation otherwise.",
      action: "Click the composer to place the caret for dictation.",
      detect: { type: "click", selector: "[data-testid=workspace-composer]" },
      knobs: ["voice/resolve called on transcript", "deterministic execute, no model turn", "voice-channel allowlist", "approval/refusal UX", "unresolved stays dictation"],
      plugin: "control",
      waitMs: 400,
    }),
    guideStep({
      id: "control-storyboard-adapter",
      route: "/workspace",
      chapter: "ch15-control",
      target: "[data-testid=root-shell]",
      title: "Control — storyboard adapter over the real engine",
      content:
        "The `storyboard` control surface is backed by the real `@decaf-ts/for-angular/storyboard` engine and service: `storyboard.list/get/start/patch/nav/complete/abort/end/state` and `step.shown`/`step.completed`/`run.finished` events are scoped per control session. Runs carry monotonic revisions with CAS `patch`, serialized scenarios carry `schemaVersion`, and steps can use control actions `{type: \"control\", surface, op, target, args}` with semantic `targetRef`/`whitelistRefs`; selector and screenshot paths are explicit `fallback: true`.",
      why: "The guide itself, and agents driving a UI storyboard, use the same control contract instead of a bespoke player.",
      action: "Click the shell frame to focus the guide host.",
      detect: { type: "click", selector: "[data-testid=root-shell]" },
      knobs: ["real storyboard engine/service", "rev + CAS patch", "schemaVersion", "control actions", "fallback: true"],
      plugin: "control",
      waitMs: 400,
    }),
    guideStep({
      id: "control-desktop-boundary",
      route: "/settings",
      chapter: "ch15-control",
      target: "[data-testid=main-panel]",
      title: "Control — desktop/OS control is opt-in and local-only",
      content:
        "The harness control plugin ships no desktop or OS surface. Desktop/OS control exists only when the separate OpenSky plugin is installed, the deployment is local (never hosted/CI/container), the `os`/`desktop` ops are explicitly allowlisted, and a live desktop session is present; otherwise those calls fail closed with `LOCAL_DEPLOYMENT_REQUIRED` or `DESKTOP_SESSION_REQUIRED`.",
      why: "OS actuation is a dependent extension with its own local-deployment and opt-in gate, not part of the harness baseline.",
      action: "Click the settings main panel.",
      detect: { type: "click", selector: "[data-testid=main-panel]" },
      knobs: ["OpenSky plugin required", "local deployment only", "explicit allowlist", "fail closed"],
      plugin: "control",
      waitMs: 400,
    }),
    guideStep({
      id: "plugin-live-runners",
      route: "/runners",
      chapter: "ch14-plugin-live",
      target: "[data-testid=runner-native]",
      title: "Runners — registry, health and assignment",
      content:
        "The runners plugin contributes the runner registry: native, opencode, claude-code and codex runners, each with its capabilities, order and assignment metadata.",
      why: "Every agent turn is assigned to one of these runner contributions.",
      action: "Click the native runner card.",
      detect: { type: "click", selector: "[data-testid=runner-native]" },
      knobs: ["runner registry", "capabilities", "order", "assignment"],
      plugin: "runners",
      waitMs: 500,
      final: true,
    }),
  ],
};

/** Flattened list of guide steps for tooling and the recorder. */
export const GUIDE_STEPS: GuideStep[] = GUIDE_SCENARIO.steps as GuideStep[];

/** Step count grouped by chapter. */
export function countsByChapter(): Record<string, number> {
  return GUIDE_STEPS.reduce<Record<string, number>>((acc, entry) => {
    const chapter = entry.data.chapter;
    acc[chapter] = (acc[chapter] ?? 0) + 1;
    return acc;
  }, {});
}

/** Human-readable chapter titles, in guide order. */
export const CHAPTER_TITLES: Record<string, string> = {
  "ch0-boot": "Boot, navigation and the command palette",
  "ch1-conversation": "A live conversation",
  "ch2-plugins": "Plugin story: README catalogue, enable, use",
  "ch3-graph": "The task graph and the run graph",
  "ch4-studio": "Studio: create and publish an agent",
  "ch5-hierarchy": "The agent hierarchy: create, edit and run it",
  "ch6-agentic": "A live agentic delegation",
  "ch7-creator": "Creator mode: change the running app and roll it back",
  "ch8-workflows": "Workflows: run, stream, cancel and inspect history",
  "ch9-scoping": "Workspaces, projects, scopes and effective bindings",
  "ch10-board": "Board routing: agent, workflow and task chat",
  "ch11-slash": "Plugin slash commands and disabled-plugin absence",
  "ch12-features": "Providers, runners, usage, evals, integrations, settings, terminal, inbox, audit, with-ai",
  "ch13-with-ai": "with-ai: unlock, decrypt and lock the private skill catalogue",
  "ch14-plugin-live": "Plugin contribution surfaces and residual flows, live",
  "ch15-control": "The first-grade control plugin: slash commands, meta-tools, policy, journeys, voice and storyboard",
};

/** Ordered chapter ids. */
export const CHAPTER_ORDER = Object.keys(CHAPTER_TITLES);
