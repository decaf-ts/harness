import { isSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AngularEngineKeys, DcfButtonComponent, DcfCardComponent, DcfIconComponent, NgxMediaService } from '@decaf-ts/for-angular';

import type { AgentChatToolCallState } from '../../../shared/types';
import { DcfHarnessChatSkillRowComponent } from '../skill-row/skill-row.component';
import { chatLine } from '../../theme/line';
import { DcfHarnessChatToolComponent } from './tool.component';
import { chatToolTheme } from './theme';
import { HARNESS_CHAT_AGENTS } from '../../tokens/agent-mentions.tokens';

let translate: TranslateService;
let darkMode: ReturnType<typeof signal<boolean>>;

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessChatToolComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatToolComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfHarnessChatToolComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function text(fixture: ComponentFixture<DcfHarnessChatToolComponent>, selector: string): string {
  return element(fixture).querySelector(selector)?.textContent?.trim() ?? '';
}

function trigger(fixture: ComponentFixture<DcfHarnessChatToolComponent>): HTMLButtonElement {
  return element(fixture).querySelector('[data-slot="trigger"]') as HTMLButtonElement;
}

function iconNames(fixture: ComponentFixture<DcfHarnessChatToolComponent>): string[] {
  return fixture.debugElement.queryAll(By.directive(DcfIconComponent)).map((debug) => debug.componentInstance.name());
}

describe('DcfHarnessChatToolComponent', () => {
  beforeEach(() => {
    darkMode = signal(false);
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatToolComponent, TranslateModule.forRoot()],
      providers: [
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: darkMode,
            toggleClass: (ref: { nativeElement: HTMLElement }, name: string, on: boolean) =>
              ref.nativeElement.classList.toggle(name, on),
          },
        },
      ],
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation(
      'en',
      {
        component: {
          agent: {
            chat_tool: {
              input: 'Input',
              output: 'Output',
              show_details: 'Show details',
              hide_details: 'Hide details',
              state: {
                'input-streaming': 'Preparing input…',
                'input-available': 'Input ready',
                'output-available': 'Completed',
                'output-error': 'Failed',
                'output-denied': 'Denied',
              },
            },
          },
        },
      },
      true
    );
    translate.use('en');
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders the title as the heading and the tool name beneath it', () => {
    const fixture = mount({ name: 'queryOrders', title: 'Order lookup' });

    expect(text(fixture, '[data-slot="name"]')).toBe('Order lookup');
    expect(text(fixture, '[data-slot="tool-name"]')).toBe('queryOrders');
  });

  it('falls back to the name when no title is provided', () => {
    const fixture = mount({ name: 'queryOrders' });

    expect(text(fixture, '[data-slot="name"]')).toBe('queryOrders');
    expect(element(fixture).querySelector('[data-slot="tool-name"]')).toBeNull();
  });

  it('renders every state label and tone', () => {
    const cases: Array<[AgentChatToolCallState, string, string]> = [
      ['input-streaming', 'pending', 'Preparing input…'],
      ['input-available', 'pending', 'Input ready'],
      ['output-available', 'success', 'Completed'],
      ['output-error', 'error', 'Failed'],
      ['output-denied', 'denied', 'Denied'],
    ];
    const fixture = mount();

    for (const [state, tone, label] of cases) {
      fixture.componentRef.setInput('state', state);
      fixture.detectChanges();

      const root = element(fixture).querySelector('[data-slot="root"]') as HTMLElement;
      expect(root.getAttribute('data-state')).toBe(state);
      expect(root.getAttribute('data-tone')).toBe(tone);
      expect(text(fixture, '[data-slot="status"]')).toContain(label);
    }
  });

  it('resolves the state label through AgentTranslateFallbackPipe', () => {
    translate.setTranslation(
      'en',
      { component: { agent: { chat_tool: { state: { 'output-available': 'Concluído' } } } } },
      true
    );
    const fixture = mount({ state: 'output-available' });

    expect(text(fixture, '[data-slot="status"]')).toContain('Concluído');
  });

  it('marks the status busy only while the input is streaming', () => {
    const fixture = mount({ state: 'input-streaming' });
    const streamingStatus = element(fixture).querySelector('[data-slot="status"]') as HTMLElement;
    expect(streamingStatus.getAttribute('data-busy')).toBe('true');
    expect(iconNames(fixture)[1]).toBe('loader');

    fixture.componentRef.setInput('state', 'output-available');
    fixture.detectChanges();

    expect(streamingStatus.getAttribute('data-busy')).toBeNull();
    expect(iconNames(fixture)[1]).toBe('check');
  });

  it('hides the trigger and content when there is nothing to expand', () => {
    const fixture = mount({ name: 'queryOrders' });

    expect(trigger(fixture)).toBeNull();
    expect(element(fixture).querySelector('[data-slot="content"]')).toBeNull();
    expect(element(fixture).querySelector('[data-slot="error"]')).toBeNull();
  });

  it('renders the error alert even while collapsed', () => {
    const fixture = mount({ state: 'output-error', error: 'backend timeout' });

    const error = element(fixture).querySelector('[data-slot="error"]') as HTMLElement;
    expect(error).not.toBeNull();
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent?.trim()).toBe('backend timeout');
    expect(element(fixture).querySelector('[data-slot="content"]')).toBeNull();
  });

  it('wires aria-expanded and aria-controls to the content panel', () => {
    const fixture = mount({ toolInput: { status: 'delayed' } });
    const button = trigger(fixture);

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-controls')).toBe(fixture.componentInstance.contentId());
    expect(text(fixture, '[data-slot="trigger-label"]')).toBe('Show details');

    button.click();
    fixture.detectChanges();

    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(text(fixture, '[data-slot="trigger-label"]')).toBe('Hide details');
    expect(element(fixture).querySelector('[data-slot="content"]')?.getAttribute('id')).toBe(
      fixture.componentInstance.contentId()
    );
  });

  it('renders input and output JSON panes when both values exist', () => {
    const fixture = mount({
      toolInput: { status: 'delayed', limit: 3 },
      toolOutput: { count: 3 },
      open: true,
    });

    const input = element(fixture).querySelector('[data-pane="input"]') as HTMLElement;
    const output = element(fixture).querySelector('[data-pane="output"]') as HTMLElement;
    expect(input.textContent).toContain('"status": "delayed"');
    expect(input.textContent).toContain('"limit": 3');
    expect(output.textContent).toContain('"count": 3');
  });

  it('omits a pane whose value is undefined', () => {
    const fixture = mount({ toolInput: { status: 'delayed' }, open: true });

    expect(element(fixture).querySelector('[data-pane="input"]')).not.toBeNull();
    expect(element(fixture).querySelector('[data-pane="output"]')).toBeNull();
    expect(text(fixture, '[data-slot="pane-title"]')).toBe('Input');
  });

  it('emits toggle exactly once per trigger click with the new value', () => {
    const fixture = mount({ toolOutput: { count: 1 } });
    const toggles: boolean[] = [];
    fixture.componentInstance.toggle.subscribe((value) => toggles.push(value));
    const button = trigger(fixture);

    button.click();
    fixture.detectChanges();
    expect(toggles).toEqual([true]);
    expect(element(fixture).querySelector('[data-slot="content"]')).not.toBeNull();

    button.click();
    fixture.detectChanges();
    expect(toggles).toEqual([true, false]);
    expect(element(fixture).querySelector('[data-slot="content"]')).toBeNull();
  });

  it('keeps the open input in sync with the expanded signal', () => {
    const fixture = mount({ toolInput: { a: 1 } });

    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    expect(element(fixture).querySelector('[data-slot="content"]')).not.toBeNull();

    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    expect(element(fixture).querySelector('[data-slot="content"]')).toBeNull();
  });

  it('exposes the upstream inputs and outputs and the IDecafComponent members as signals', () => {
    const c = mount().componentInstance;
    for (const name of [
      'name',
      'title',
      'state',
      'toolInput',
      'toolOutput',
      'error',
      'open',
      'className',
      'uid',
      'locale',
      'refreshing',
      'enableDarkMode',
    ])
      expect(isSignal(c[name as keyof typeof c])).toBe(true);
    expect(typeof c.toggle.subscribe).toBe('function');
  });

  it('joins the theme root classes with the caller className in elementClass', () => {
    const c = mount({ className: 'caller-class' }).componentInstance;
    expect(c.elementClass()).toContain(chatToolTheme.root);
    expect(c.elementClass()).toContain('caller-class');
  });

  it('renders every theme slot and every union key with its fallback', () => {
    const f = mount({ toolInput: { a: 1 }, toolOutput: { b: 2 }, error: 'failed', open: true });
    const root = element(f).querySelector('section')!;
    for (const state of Object.keys(chatToolTheme.state) as AgentChatToolCallState[]) {
      f.componentRef.setInput('state', state);
      f.detectChanges();
      expect(root.className).toContain(chatToolTheme.state[state]);
      expect(root.querySelector('[data-slot="status"]')?.getAttribute('data-tone')).toBe(
        state === 'output-available'
          ? 'success'
          : state === 'output-error'
            ? 'error'
            : state === 'output-denied'
              ? 'denied'
              : 'pending'
      );
    }
    const rendered = mount({
      name: 'lookup',
      title: 'Lookup',
      toolInput: { a: 1 },
      toolOutput: { b: 2 },
      error: 'failed',
      open: true,
    });
    for (const [key, slot] of [
      ['header', 'header'],
      ['icon', 'icon'],
      ['heading', 'heading'],
      ['name', 'name'],
      ['toolName', 'tool-name'],
      ['status', 'status'],
      ['trigger', 'trigger'],
      ['error', 'error'],
      ['content', 'content'],
      ['pane', 'pane'],
      ['paneTitle', 'pane-title'],
      ['json', 'json'],
    ] as const) {
      const nodes = Array.from(
        (rendered.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)
      );
      expect(nodes.length, key).toBeGreaterThan(0);
      for (const node of nodes) {
        for (const token of chatToolTheme[key].split(/\s+/).filter(Boolean)) {
          expect(node.classList.contains(token), `${key} missing ${token}`).toBe(true);
        }
      }
    }
  });

  it('keeps one state class over its base slot in computed style with core.css loaded', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(join(process.cwd(), '../../node_modules/@decaf-ts/for-angular/assets/core.css'), 'utf8');
    document.head.append(style);
    const root = element(mount({ state: 'output-error' })).querySelector('section')!;
    expect(getComputedStyle(root).borderTopColor).not.toBe('');
    const borderColors = [
      ...chatToolTheme.state['output-error'].matchAll(/(?:^|\s)(border-\[var\(--dcf-harness-color-[a-z-]+\)\])/g),
    ].map(([item]) => item.trim());
    expect(borderColors).toHaveLength(1);
    expect(chatToolTheme.tone['output-available']).toContain('text-[var(--dcf-harness-color-text-success)]');
    expect(chatToolTheme.tone['output-denied']).toContain('text-[var(--dcf-harness-color-warning)]');
    expect(chatToolTheme.trigger).toContain('focus-visible:outline-[var(--dcf-harness-alias-border-focus)]');
    style.remove();
  });

  it('receives the dark palette class and ignores it when enableDarkMode is false', () => {
    const f = mount();
    darkMode.set(true);
    f.detectChanges();
    expect(f.nativeElement.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
    f.componentRef.setInput('enableDarkMode', false);
    f.detectChanges();
    expect(f.nativeElement.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('renders library components for every control and state', () => {
    const f = mount({ toolInput: { status: 'delayed' } });
    expect(f.debugElement.query(By.directive(DcfButtonComponent))).not.toBeNull();
    expect(f.debugElement.query(By.directive(DcfIconComponent))).not.toBeNull();
  });

  it('exposes accessible names and states from translated keys and lets inputs override them', () => {
    const f = mount({ name: 'lookup', toolInput: { a: 1 } });
    expect(trigger(f).getAttribute('aria-label')).toBe('Show details');
    expect(trigger(f).getAttribute('aria-expanded')).toBe('false');
    f.componentRef.setInput('title', 'Caller title');
    f.detectChanges();
    expect(text(f, '[data-slot="name"]')).toBe('Caller title');
  });

  it('shows a visible focus outline and a 24 by 24 target on every interactive element', () => {
    const button = trigger(mount({ toolInput: { a: 1 } }));
    expect(button.className).toContain('focus-visible:outline-2');
    expect(button.className).toContain('min-h-11');
    expect(readFileSync(join(process.cwd(), '../../node_modules/@decaf-ts/for-angular/assets/core.css'), 'utf8')).toContain('.focus-visible\\:outline-2');
  });

  const KINDS: Array<[string, Record<string, unknown>]> = [
    ['shell', { command: 'npm test' }],
    ['fs_edit', { path: 'a.ts', old_string: 'a', new_string: 'b\nc' }],
    ['fs_read', { path: 'a.ts' }],
    ['grep', { pattern: 'needle' }],
    ['lookup', { id: 'x1' }],
  ];

  function row(name: string, toolInput: unknown, inputs: Record<string, unknown> = {}) {
    return mount({ variant: 'row', name, toolInput, state: 'output-available', ...inputs });
  }

  /** Simulates the browser's native button activation for Enter and Space in jsdom. */
  function press(fixture: ComponentFixture<unknown>, button: HTMLButtonElement, key: 'Enter' | ' '): void {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    if (button.dispatchEvent(event)) button.click();
    fixture.detectChanges();
  }

  it('C18 the closed tool row is the shared line, for every kind', () => {
    for (const [name, toolInput] of [...KINDS, ['subagent_spawn', { label: 'scout', prompt: 'look' }]] as typeof KINDS) {
      const button = trigger(row(name, toolInput));
      for (const token of chatLine.split(' ')) expect(button.classList.contains(token), `${name} ${token}`).toBe(true);
      const slots = Array.from(button.querySelectorAll('[data-slot]'))
        .map((node) => node.getAttribute('data-slot'))
        .filter((slot) => ['icon', 'label', 'target', 'chevron'].includes(slot!));
      expect(slots, name).toEqual(['icon', 'label', 'target', 'chevron']);
    }
    const edit = trigger(row('fs_edit', KINDS[1][1]));
    expect(edit.querySelector('[data-slot="counts"]')?.textContent?.replace(/\s/g, '')).toBe('+2-1');
    const running = trigger(row('shell', { command: 'x' }, { state: 'input-available' }));
    expect(running.querySelector('[data-slot="running"]')?.textContent).toContain('harness.workspace.tools.running');
    const failed = trigger(row('shell', { command: 'x' }, { state: 'output-error' }));
    expect(failed.querySelector('[data-slot="failed"]')?.textContent).toContain('harness.workspace.tools.status.failed');
  });

  it('C67 takes the name of the called agent from the result of the tool', () => {
    const fixture = row(
      'subagent_spawn',
      { agent: 'reviewer', prompt: 'Check the diff' },
      {
        toolOutput:
          'child session: s-1\nprovider: spawn; depth: 1; label: Code Reviewer\nfinish: stop; steps=1; cancelled=false\n\nDone',
      }
    );
    const button = trigger(fixture);
    expect(button.querySelector('[data-slot="label"]')?.textContent?.trim()).toBe('Code Reviewer');
    expect(button.querySelector('[data-slot="target"]')?.textContent?.trim()).toBe('Check the diff');
    expect(button.getAttribute('aria-label')).toContain('Code Reviewer');
  });

  it('C67 names the called agent from its argument while it runs', async () => {
    const source = TestBed.inject(HARNESS_CHAT_AGENTS);
    const dispose = source.bind(async () => [{ callName: 'reviewer', name: 'Code Reviewer' }]);
    await source.load();
    try {
      const fixture = row(
        'subagent_spawn',
        { agent: 'reviewer', prompt: 'Check the diff' },
        { state: 'input-available', toolOutput: undefined }
      );
      const button = trigger(fixture);
      expect(button.querySelector('[data-slot="label"]')?.textContent?.trim()).toBe('Code Reviewer');
      expect(button.querySelector('[data-slot="target"]')?.textContent?.trim()).toBe('Check the diff');
      expect(button.getAttribute('aria-label')).toContain('Code Reviewer');
      expect(button.getAttribute('aria-label')).not.toContain('subagent_spawn');
    } finally {
      dispose();
    }
  });

  it('C48 a talk names the agent and what was asked', async () => {
    const source = TestBed.inject(HARNESS_CHAT_AGENTS);
    const dispose = source.bind(async () => [{ callName: 'reviewer', name: 'Code Reviewer' }]);
    await source.load();
    try {
      const talk = row('task_talk', { agent: 'reviewer', message: 'Is the schema ready?' }, {
        toolOutput: JSON.stringify({ asked: 'Code Reviewer', taskId: 't-1', note: 'The answer arrives by itself.' }),
      });
      const button = trigger(talk);
      expect(button.querySelector('[data-slot="label"]')?.textContent?.trim()).toBe('Code Reviewer');
      expect(button.querySelector('[data-slot="target"]')?.textContent?.trim()).toBe('Is the schema ready?');
      expect(button.querySelector('[data-slot="status"]')?.textContent).toContain('harness.workspace.tools.status.asked');
      expect(button.getAttribute('aria-label')).toContain('Code Reviewer');
      const code = row('task_code', { title: 'Change the parser', description: 'Fix it' }, {
        toolOutput: JSON.stringify({ asked: 'Code Reviewer', agent: 'reviewer', taskId: 't-2', note: 'It is a card now.' }),
      });
      const codeButton = trigger(code);
      expect(codeButton.querySelector('[data-slot="label"]')?.textContent?.trim()).toBe('Code Reviewer');
      expect(codeButton.querySelector('[data-slot="target"]')?.textContent?.trim()).toBe('Change the parser');
      expect(codeButton.querySelector('[data-slot="status"]')?.textContent).toContain('harness.workspace.tools.status.asked');
    } finally {
      dispose();
    }
  });

  it('opens the conversation only of an agent that was asked', () => {
    const opened: string[] = [];
    const asked: Array<[string, Record<string, unknown>, unknown, string]> = [
      ['task_talk', { agent: 'reviewer', message: 'Check' }, JSON.stringify({ asked: 'Code Reviewer', taskId: 't-talk' }), 't-talk'],
      ['task_code', { title: 'Change', description: 'Fix it' }, JSON.stringify({ asked: 'Code Reviewer', agent: 'reviewer', taskId: 't-code' }), 't-code'],
      ['subagent_spawn', { agent: 'reviewer', prompt: 'Check' }, JSON.stringify({ asked: 'Code Reviewer', taskId: 't-spawn' }), 't-spawn'],
    ];
    for (const [name, toolInput, toolOutput, taskId] of asked) {
      opened.length = 0;
      const fixture = row(name, toolInput, { toolOutput, open: true, canOpenTalk: true });
      fixture.componentInstance.openTalk.subscribe((id) => opened.push(id));
      const button = element(fixture).querySelector('[data-testid="chat-tool-open-talk"] button') as HTMLButtonElement | null;
      expect(button, name).not.toBeNull();
      button!.click();
      expect(opened, name).toEqual([taskId]);
      expect(button!.closest('[data-slot="content"]')?.querySelector('.justify-end'), name).not.toBeNull();
    }
    const none = row('subagent_spawn', { agent: 'reviewer', prompt: 'Check' }, {
      toolOutput: 'child session: s-1\nprovider: spawn; depth: 1; label: Code Reviewer',
      open: true,
      canOpenTalk: true,
    });
    expect(element(none).querySelector('[data-testid="chat-tool-open-talk"]')).toBeNull();
    const refused = row('task_talk', { agent: 'reviewer', message: 'Check' }, {
      toolOutput: JSON.stringify({ taskId: 't-refused' }),
      state: 'output-error',
      error: 'There is nobody you may ask.',
      open: true,
      canOpenTalk: true,
    });
    expect(element(refused).querySelector('[data-testid="chat-tool-open-talk"]')).toBeNull();
    const noHost = row('task_talk', { agent: 'reviewer', message: 'Check' }, {
      toolOutput: JSON.stringify({ asked: 'Code Reviewer', taskId: 't-talk' }),
      open: true,
    });
    expect(element(noHost).querySelector('[data-testid="chat-tool-open-talk"]')).toBeNull();
  });

  it('a refused talk shows the reason', () => {
    const fixture = row('task_talk', { agent: 'reviewer', message: 'Check the diff' }, {
      state: 'output-error',
      error: 'There is nobody you may ask.',
      open: true,
    });
    const button = trigger(fixture);
    expect(button.querySelector('[data-slot="status"]')?.textContent).toContain('harness.workspace.tools.status.failed');
    expect(element(fixture).querySelector('[data-slot="error"]')?.textContent).toContain('There is nobody you may ask.');
  });

  it('draws no template whitespace in the title of the opened tool card', () => {
    const fixture = row('fs_read', { path: 'a.ts' }, { toolOutput: 'x', open: true });
    const title = element(fixture).querySelector('[data-slot="title"]')!;
    expect(title.className).not.toContain('whitespace-pre');
  });

  it('C19 the opened tool row is a library card with a bounded text block, for every kind', () => {
    for (const [name, toolInput] of KINDS) {
      const fixture = row(name, toolInput, { toolOutput: 'the output', open: true });
      const cards = fixture.debugElement.queryAll(By.directive(DcfCardComponent));
      expect(cards, name).toHaveLength(1);
      const card = cards[0].nativeElement as HTMLElement;
      const title = card.querySelector('[data-slot="command"], [data-slot="path"], [data-slot="title"]');
      expect(title?.textContent?.trim(), name).toBeTruthy();
      const blocks = Array.from(card.querySelectorAll('pre, [data-slot="diff"]'));
      expect(blocks.length, name).toBeGreaterThan(0);
      for (const block of blocks) {
        for (const token of ['max-h-52', 'overflow-auto', 'font-mono']) {
          expect(block.classList.contains(token), `${name} ${token}`).toBe(true);
        }
      }
      for (const block of blocks) {
        expect(block.getAttribute('role'), name).toBe('group');
        expect(block.getAttribute('aria-label'), name).toContain('harness.workspace.tools.');
      }
      if (name === 'shell') expect(card.textContent).toMatch(/npm test[\s\S]*the output/);
      else if (name === 'fs_edit') expect(card.textContent).toMatch(/a\.ts[\s\S]*\+2[\s\S]*-1[\s\S]*- a[\s\S]*\+ b/);
      else {
        expect(card.querySelector('[data-slot="arguments"]')?.textContent, name).toContain(Object.values(toolInput)[0] as string);
        expect(card.querySelector('[data-slot="result"]')?.textContent, name).toBe('the output');
      }
    }
  });

  it('C22 rows open with Enter and Space and name their card', () => {
    const skill = TestBed.createComponent(DcfHarnessChatSkillRowComponent);
    skill.componentRef.setInput('status', 'succeeded');
    skill.componentRef.setInput('toolOutput', 'body');
    skill.detectChanges();
    const rows: Array<[ComponentFixture<unknown>, string]> = [
      [row('lookup', { a: 1 }), '[data-slot="trigger"]'],
      [row('shell', { command: 'x' }), '[data-slot="trigger"]'],
      [skill, '[data-action="trigger"] button'],
    ];
    const ids: string[] = [];
    for (const [fixture, selector] of rows) {
      const host = fixture.nativeElement as HTMLElement;
      document.body.append(host);
      const button = host.querySelector(selector) as HTMLButtonElement;
      for (const [key, open] of [['Enter', true], [' ', false], [' ', true]] as const) {
        press(fixture, button, key);
        fixture.detectChanges();
        expect(button.getAttribute('aria-expanded')).toBe(String(open));
        const card = document.getElementById(button.getAttribute('aria-controls')!);
        expect(!!card).toBe(open);
        if (open) expect(card!.tagName).toBe('NGX-DECAF-CARD');
      }
      ids.push(button.getAttribute('aria-controls')!);
      host.remove();
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('C23 a failed call shows its status and its error', () => {
    for (const [name, toolInput] of [KINDS[0], KINDS[1], KINDS[4]]) {
      const fixture = row(name, toolInput, { state: 'output-error', error: 'it broke', open: true });
      expect(trigger(fixture).querySelector('[data-slot="failed"]'), name).not.toBeNull();
      const card = element(fixture).querySelector('ngx-decaf-card')!;
      const error = card.querySelector('[data-slot="error"]')!;
      expect(error.textContent, name).toBe('it broke');
      expect(error.classList.contains('text-[var(--dcf-harness-color-text-danger)]'), name).toBe(true);
      expect(card.textContent!.match(/it broke/g), name).toHaveLength(1);
    }
  });
});

describe('the plan in the card of the todo tools', () => {
  const todos = [
    { content: 'Read the code', status: 'completed' },
    { content: 'Write the test', status: 'in_progress' },
  ];
  const result = JSON.stringify({ todos }, null, 2);
  const row = (inputs: Record<string, unknown>) => {
    TestBed.configureTestingModule({ imports: [DcfHarnessChatToolComponent, TranslateModule.forRoot()] });
    return mount({ variant: 'row', name: 'todo_write', state: 'output-available', open: true, ...inputs });
  };
  const plan = (fixture: ComponentFixture<DcfHarnessChatToolComponent>) => element(fixture).querySelector('[data-testid="chat-plan-table"]');

  afterEach(() => TestBed.resetTestingModule());

  it.each([
    ['todo_write', { todos }],
    ['todo_write', JSON.stringify({ todos })],
    ['todo_read', {}],
  ])('draws the table in place of the JSON: %s', (name, toolInput) => {
    const fixture = row({ name, toolInput, toolOutput: result });
    expect(plan(fixture)).not.toBeNull();
    const rows = [...element(fixture).querySelectorAll('tbody tr')];
    expect(rows.map((entry) => entry.getAttribute('data-status'))).toEqual(['completed', 'in_progress']);
    expect(rows[0].textContent).toContain('Read the code');
    expect(element(fixture).querySelector('[data-slot="arguments"], [data-slot="result"]')).toBeNull();
  });

  it.each<[string, Record<string, unknown>]>([
    ['arguments still arriving', { state: 'input-streaming', toolInput: '{"todos":[{"content":"Rea', toolOutput: undefined }],
    ['a call that has not ended', { state: 'input-available', toolInput: { todos }, toolOutput: undefined }],
    ['a failed call', { state: 'output-error', toolInput: { todos }, toolOutput: undefined, error: 'todos[0].status must be one of pending' }],
    ['a list with an unknown state', { toolInput: { todos: [{ content: 'x', status: 'later' }] }, toolOutput: 'not json' }],
  ])('keeps the JSON for %s', (_name, inputs) => {
    const fixture = row(inputs);
    expect(plan(fixture)).toBeNull();
    expect(element(fixture).querySelector('[data-slot="arguments"]')).not.toBeNull();
  });

  it('leaves the closed row and the other tools as they were', () => {
    const closed = row({ open: false, toolInput: { todos }, toolOutput: result });
    expect(plan(closed)).toBeNull();
    expect(text(closed, '[data-slot="label"]')).toBe('todo_write');
    expect(element(closed).querySelector('[data-slot="root"]')?.getAttribute('data-kind')).toBe('generic');
    expect(plan(mount({ variant: 'row', name: 'custom', state: 'output-available', open: true, toolInput: { todos }, toolOutput: result }))).toBeNull();
  });
});
