import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Runner note: these component classes use Angular signal inputs, which the
// plain ts-jest transform in the harness config cannot JIT-compile for a real
// TestBed render (no jest-preset-angular / ngtsc transform). The behavioural
// logic lives in the pure `skill-row.model` and `reference-tokens` modules
// (covered directly elsewhere in this folder); here we pin the *real* templates
// and component wiring so renderer drift is caught deterministically.
const FIXTURE_ROOT = resolve(process.cwd(), "tests/fixtures");
const HARNESS_ROOT = process.cwd();

function readRepo(relative: string): string {
  return readFileSync(resolve(FIXTURE_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

function readHarness(relative: string): string {
  return readFileSync(resolve(HARNESS_ROOT, relative), "utf8").replace(/\s+/g, " ");
}

const AGENT = "for-angular/agent/components";

describe("chat-message template contract", () => {
  const html = readRepo(`${AGENT}/chat-message/chat-message.component.html`);

  it("renders a streaming reasoning part through ngx-decaf-chat-reasoning", () => {
    expect(html).toContain('@case ("reasoning")');
    expect(html).toContain(
      '<ngx-decaf-chat-reasoning [title]="reasoning.title ?? null" [content]="reasoning.content" [streaming]="reasoning.streaming ?? false" [open]="reasoning.open ?? false" [inline]="true" />',
    );
  });

  it("renders partial text and exposes the streaming state", () => {
    expect(html).toContain('@case ("text")');
    expect(html).toContain('[class.chat-message__text--streaming]="text.streaming"');
    expect(html).toContain("{{ text.text }}");
  });

  it("routes user text with references through ngx-decaf-chat-reference-text", () => {
    expect(html).toContain("@if (hasReferences(text.text))");
    expect(html).toContain(
      '<ngx-decaf-chat-reference-text [text]="text.text" />',
    );
  });

  it("renders generic tool status and data-status with an error alert", () => {
    expect(html).toContain('[attr.data-status]="tool.status"');
    expect(html).toContain('("agent.chat.tool.status." + tool.status)');
    expect(html).toContain(
      '<p class="chat-message__tool-error" role="alert">{{ tool.error }}</p>',
    );
  });

  it("routes a skill tool part to ngx-decaf-chat-skill-row before the generic card", () => {
    expect(html).toContain("@if (isSkill(tool))");
    expect(html).toContain(
      '<ngx-decaf-chat-skill-row [name]="tool.name" [status]="tool.status" [toolInput]="tool.input" [toolOutput]="tool.output" [error]="tool.error ?? null" />',
    );
    const skillIndex = html.indexOf("<ngx-decaf-chat-skill-row");
    const genericToolIndex = html.indexOf('class="chat-message__part chat-message__part--tool"');
    expect(skillIndex).toBeGreaterThan(-1);
    expect(genericToolIndex).toBeGreaterThan(-1);
    expect(skillIndex).toBeLessThan(genericToolIndex);
  });

  it("renders a valid tool presentation through ngx-decaf-genui-block", () => {
    expect(html).toContain('@if (presentationSpec(tool); as spec)');
    expect(html).toContain(
      '<ngx-decaf-genui-block [spec]="spec" [context]="genuiContext(part)" />',
    );
  });

  it("only renders reference chips for user-role text", () => {
    const source = readRepo(`${AGENT}/chat-message/chat-message.component.ts`);
    expect(source).toContain(
      "hasReferences(text: string): boolean { return this.role() === \"user\" && hasReferenceTokens(text);",
    );
    expect(source).toContain("isSkill(tool: AgentChatToolPart): boolean { return tool.name === \"skill\";");
  });
});

describe("chat-skill-row template contract", () => {
  const html = readRepo(`${AGENT}/chat-skill-row/chat-skill-row.component.html`);
  const source = readRepo(`${AGENT}/chat-skill-row/chat-skill-row.component.ts`);

  it("uses a native button disclosure wired with aria-expanded and aria-controls", () => {
    expect(html).toContain('<button type="button" class="chat-skill-row__trigger"');
    expect(html).toContain(
      '[attr.aria-expanded]="view().expandable ? expanded() : null"',
    );
    expect(html).toContain(
      '[attr.aria-controls]="view().expandable ? contentId : null"',
    );
    expect(html).toContain('(click)="onTrigger()"');
  });

  it("renders the instructions region with role=region, an aria-label and the trigger's id", () => {
    expect(html).toContain("@if (expanded() && view().expandable)");
    expect(html).toContain(
      '<div class="chat-skill-row__instructions" [id]="contentId" role="region"',
    );
    expect(html).toContain("[attr.aria-label]=\"'agent.chat.skill.instructions' | translateFallback: 'Skill instructions'\"");
  });

  it("shows a first-line error with role=alert and the lifecycle state", () => {
    expect(html).toContain('<p class="chat-skill-row__error" role="alert">{{ view().errorSummary }}</p>');
    expect(html).toContain('[attr.data-state]="view().state"');
  });

  it("does not expose a disclosure when there are no instructions", () => {
    // The trigger guard refuses to toggle a non-expandable row and the region
    // is only rendered when expandable, so there is no disclosure/aria-controls.
    expect(source).toContain("onTrigger(): void { if (!this.view().expandable) return;");
    expect(source).toContain("readonly expanded = linkedSignal(() => this.open());");
    expect(source).toContain("readonly contentId = `agent-chat-skill-row-${++skillRowSequence}`;");
  });
});

describe("chat-reference-text template contract", () => {
  const html = readRepo(`${AGENT}/chat-reference-text/chat-reference-text.component.html`);

  it("renders each text run verbatim", () => {
    expect(html).toContain('@if (token.kind === "text")');
    expect(html).toContain('<span class="chat-reference-text__run">{{ token.value }}</span>');
  });

  it("labels chips with data-reference-kind, title and aria-label from the raw token", () => {
    expect(html).toContain('class="chat-reference-text__chip"');
    expect(html).toContain('[attr.data-reference-kind]="asReference(token).reference"');
    expect(html).toContain('[attr.title]="asReference(token).raw"');
    expect(html).toContain('[attr.aria-label]="asReference(token).raw"');
    expect(html).toContain("{{ asReference(token).label }}");
  });
});

describe("harness skills-bar template contract", () => {
  const html = readHarness("src/frontend/src/app/pages/chat/skills-bar/skills-bar.component.html");
  const source = readHarness("src/frontend/src/app/pages/chat/skills-bar/skills-bar.component.ts");

  it("uses a native toggle button with aria-expanded/aria-controls", () => {
    expect(html).toContain('#skillsToggle type="button" class="harness-skills-bar__toggle"');
    expect(html).toContain('[attr.aria-expanded]="open()"');
    expect(html).toContain('[attr.aria-controls]="panelId"');
    expect(html).toContain('(click)="toggle()"');
  });

  it("renders the panel as a labelled list of native skill buttons", () => {
    expect(html).toContain('<ul class="harness-skills-bar__panel" [id]="panelId" role="list"');
    expect(html).toContain('<button type="button" class="harness-skills-bar__skill" [attr.data-skill]="skill.name" (click)="choose(skill)" >');
  });

  it("closes on Escape and restores focus to the toggle", () => {
    expect(html).toContain('(keydown)="onKeydown($event)"');
    expect(source).toContain('if (event.key === "Escape" && this.open()) { event.preventDefault(); this.close();');
    expect(source).toContain('viewChild<ElementRef<HTMLButtonElement>>("skillsToggle")');
    expect(source).toContain("this.toggleButton()?.nativeElement.focus();");
  });
});

describe("harness chat page skills surface", () => {
  const html = readHarness("src/frontend/src/app/pages/chat/chat.page.html");
  const source = readHarness("src/frontend/src/app/pages/chat/chat.page.ts");

  it("mounts the skills bar above the composer with the loaded skills and select handler", () => {
    expect(html).toContain('<ngx-harness-chat-skills-bar [skills]="skills()" (select)="insertSkill($event)"');
  });

  it("loads GET /skills into the skills signal and appends /name to the draft", () => {
    expect(source).toContain("const skills = await this.api.skills();");
    expect(source).toContain("this.skills.set(");
    expect(source).toContain("chat.onDraftInput(`${draft}${separator}/${name} `);");
  });
});
