/**
 * @module stories/pages/mock-app.spec
 * @description The mock environment boots the real application against the fake server.
 */
import { ApplicationRef, Component } from '@angular/core';
import { Router } from '@angular/router';
import { bootstrapApplication } from '@angular/platform-browser';
import { NgxMediaService, NgxMenuService } from '@decaf-ts/for-angular';
import { HARNESS_CHAT_ENGINE } from '@decaf-ts/harness-chat/ui/shell';
import { HARNESS_WORKSPACE_API, setActivePlugins } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessPanesService, WorkspaceService } from '@decaf-ts/harness-workspaces/ui/shell';
import { afterEach, describe, expect, it, vi } from 'vitest';
import appEn from '../../../frontend/src/assets/i18n/en.json';
import { MockAppComponent, mockAppProviders } from './mock-app';
import { turnEvents } from './session-fixture';
import { SESSIONS } from './sessions';
import { HARNESS_PLUGINS } from '../../../frontend/src/app/plugins/plugins.generated';
import type { MockRoute } from './mock-server';
import { WorkspaceMockServer } from './workspace-mock-server';

/** The chat engine of the focused pane: slice 3 moved a chat off the root injector. */
const chatEngine = (appRef: ApplicationRef) =>
  appRef.injector.get(DcfHarnessPanesService).focusedInjector().get(HARNESS_CHAT_ENGINE);

/** Mock server whose worktree creation fails with a known reason. */
class FailingWorktreeServer extends WorkspaceMockServer {
  protected override routes(): MockRoute[] {
    return [
      {
        method: 'POST',
        pattern: /^\/workspaces\/([^/]+)\/git\/worktree-add$/,
        handler: () => ({ ok: false, error: { code: 'internal', message: 'disk full' } }),
      },
      ...super.routes(),
    ];
  }
}

@Component({
  selector: 'harness-test-host',
  standalone: true,
  imports: [MockAppComponent],
  template: '<harness-mock-app url="/workspace/ws-ops" />',
})
class HostComponent {}

function stubFetch() {
  const real = globalThis.fetch;
  const stub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/assets/i18n/en.json')) {
      return new Response(JSON.stringify(appEn), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return real(input, init);
  });
  vi.stubGlobal('fetch', stub);
  return stub;
}

function stubViewport(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: /min-width/.test(query),
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

async function mount(Server = WorkspaceMockServer): Promise<{ appRef: ApplicationRef; stub: ReturnType<typeof stubFetch>; host: Element }> {
  stubViewport();
  const stub = stubFetch();
  const host = document.createElement('harness-test-host');
  document.body.appendChild(host);
  const appRef = await bootstrapApplication(HostComponent, { providers: mockAppProviders(SESSIONS, Server) });
  return { appRef, stub, host };
}

async function openSession(appRef: ApplicationRef, sessionId: string, title: string): Promise<void> {
  const workspaces = appRef.injector.get(WorkspaceService);
  let row: Element | null = null;
  let expanded = false;
  // Wait for the page data load to finish too: a click before it completes is overwritten by the
  // initial route selection, which starts a draft session.
  await vi.waitFor(
    () => {
      expect(workspaces.loading()).toBe(false);
      expect(workspaces.activeWorkspaceId()).toBe('ws-ops');
      row = document.querySelector(`[data-testid="sessions-list-session-${sessionId}"]`);
      if (!row && !expanded) {
        // The list folds past five sessions; the overflow button shows the rest.
        const overflow = document.querySelector<HTMLButtonElement>('[data-testid="sessions-list-overflow"] button');
        if (overflow) {
          expanded = true;
          overflow.click();
        }
      }
      expect(row?.textContent).toContain(title);
    },
    { timeout: 15000 }
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  const button = row!.querySelector('button');
  expect(button).not.toBeNull();
  button!.click();
}

async function openSalesReport(appRef: ApplicationRef): Promise<void> {
  await openSession(appRef, 'sales-report', 'Sales report');
}

function clearBrowserState(): void {
  window.location.hash = '';
  localStorage.clear();
}

function textarea(): HTMLTextAreaElement {
  return document.querySelector<HTMLTextAreaElement>('[data-testid="chat-composer-input"] textarea')!;
}

function worktreeCheckbox(): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>('[data-testid="git-worktree-checkbox"] input');
}

async function waitForNewConversation(appRef: ApplicationRef): Promise<WorkspaceService> {
  const workspaces = appRef.injector.get(WorkspaceService);
  await vi.waitFor(
    () => {
      expect(workspaces.loading()).toBe(false);
      expect(workspaces.activeWorkspaceId()).toBe('ws-ops');
      expect(workspaces.draftSessionId()).toBeTruthy();
      expect(document.querySelector('[data-testid="workspace-composer-row"]')).not.toBeNull();
      expect(worktreeCheckbox()).not.toBeNull();
    },
    { timeout: 15000 }
  );
  // Let the initial route navigation settle, as the session helper does.
  await new Promise((resolve) => setTimeout(resolve, 100));
  return workspaces;
}

function sendDraft(text: string): void {
  const input = textarea();
  input.focus();
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
}

async function sessionWorkspaceOf(appRef: ApplicationRef, sessionId: string): Promise<string | undefined> {
  const sessions = await appRef.injector.get(HARNESS_WORKSPACE_API).listSessions();
  return sessions.find((session) => session.sessionId === sessionId)?.workspaceId;
}

describe('mock application', () => {
  let appRef: ApplicationRef | null = null;
  let host: Element | null = null;

  afterEach(() => {
    appRef?.destroy();
    appRef = null;
    host?.remove();
    host = null;
    clearBrowserState();
    setActivePlugins(null);
    // The application allows dark mode for good, on a static that every spec of the worker shares.
    (NgxMediaService as unknown as { darkModeAllowed: boolean }).darkModeAllowed = false;
    vi.unstubAllGlobals();
  });

  it('boots the workspace page and lists the Sales report session', async () => {
    ({ appRef, host } = await mount());
    await openSalesReport(appRef);
  });

  it('opens the Sales report and draws its charts and table', async () => {
    ({ appRef, host } = await mount());
    await openSalesReport(appRef);
    await vi.waitFor(
      () => {
        // jsdom has no canvas, so ApexCharts cannot draw; the Gen UI chart nodes and the table
        // prove the blocks reached the renderer. The apex elements are proven in Storybook.
        expect(document.querySelectorAll('[data-testid="genui-echart"]')).toHaveLength(3);
        expect(document.querySelectorAll('ngx-decaf-harness-gen-ui-chart')).toHaveLength(3);
        expect(document.querySelectorAll('[data-testid="genui-table"]')).toHaveLength(1);
        expect(document.body.textContent).toContain('Net revenue');
        expect(document.body.textContent).toContain('Net revenue by month (thousand $)');
        expect(document.body.textContent).toContain('Wireless headphones');
      },
      { timeout: 15000 }
    );
  });

  it('streams the matching answer for a typed message', async () => {
    ({ appRef, host } = await mount());
    await openSalesReport(appRef);
    await vi.waitFor(() => expect(document.querySelectorAll('[data-testid="genui-echart"]')).toHaveLength(3), {
      timeout: 15000,
    });
    const textarea = document.querySelector<HTMLTextAreaElement>('[data-testid="chat-composer-input"] textarea')!;
    textarea.value = 'show me the trend';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(
      () => {
        expect(document.querySelectorAll('[data-testid="genui-echart"]')).toHaveLength(4);
        expect(document.body.textContent?.split('Online and store revenue (thousand $)')).toHaveLength(3);
        expect(document.querySelector('[data-testid="workspace-chat-error"]')).toBeNull();
      },
      { timeout: 15000 }
    );
  });

  it('starts the Workspace clean when storage holds a collapsed sidebar choice', async () => {
    localStorage.setItem(NgxMenuService.STORAGE_MENU_STATE_KEY, JSON.stringify({ collapsed: true, fixed: false }));
    ({ appRef, host } = await mount());
    await openSalesReport(appRef);
    const menu = appRef.injector.get(NgxMenuService);
    expect(menu.collapsed()).toBe(false);
    expect(menu.fixed()).toBe(true);
  });

  it('keeps the menu open from Settings to the Workspace, each page with its own middle', async () => {
    ({ appRef, host } = await mount());
    const router = appRef.injector.get(Router);
    const menu = appRef.injector.get(NgxMenuService);
    const items = () => [...document.querySelectorAll('.dcf-menu-main-items a')].map((link) => link.getAttribute('href'));
    await waitForNewConversation(appRef);
    await router.navigateByUrl('/settings/general');
    await vi.waitFor(() => expect(items().filter((href) => href?.includes('/settings/')).length).toBeGreaterThan(5));
    await router.navigateByUrl('/home');
    await vi.waitFor(() => expect(items().some((href) => href?.includes('/settings/'))).toBe(false));
    expect(items().some((href) => href?.endsWith('/home'))).toBe(true);
    await router.navigateByUrl('/workspace/ws-ops');
    await vi.waitFor(() => expect(document.querySelector('nav [data-testid="sessions-list"]')).not.toBeNull());
    expect(items()).toEqual([]);
    expect({ collapsed: menu.collapsed(), fixed: menu.fixed() }).toEqual({ collapsed: false, fixed: true });
    expect(document.querySelectorAll('ngx-decaf-imenu [data-testid="shell-menu-footer"]')).toHaveLength(1);
  });

  it('restores the stubbed fetch when the application is destroyed', async () => {
    const mounted = await mount();
    appRef = mounted.appRef;
    host = mounted.host;
    expect(globalThis.fetch).not.toBe(mounted.stub);
    appRef.destroy();
    appRef = null;
    expect(globalThis.fetch).toBe(mounted.stub);
  });

  it('opens the Project plan with its Gantt, task table and progress', async () => {
    // The Gantt observes its size when it draws, some time after it mounts, and jsdom has no ResizeObserver.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      }
    );
    ({ appRef, host } = await mount());
    await openSession(appRef, 'project-plan', 'Project plan');
    await vi.waitFor(
      () => {
        expect(document.querySelectorAll('[data-testid="genui-gantt"]')).toHaveLength(1);
        expect(document.querySelector('[data-testid="genui-gantt"] [data-slot="title"]')?.textContent).toContain(
          'Billing portal rollout'
        );
        expect(document.querySelectorAll('[data-testid="genui-table"]')).toHaveLength(1);
        expect(document.body.textContent).toContain('Invoicing service');
        expect(document.body.textContent).toContain('Plan completion');
        // jsdom has no layout width, so the library Gantt cannot draw its bars here; the title and
        // the task table carry the plan, and the bars are proven in Storybook.
        expect(document.querySelector('[data-testid="genui-gantt"] [data-slot="now"]')?.textContent).toContain(
          'Today: 2027-01-08'
        );
      },
      { timeout: 15000 }
    );
  });

  it('submits the Customer registration form through the action route and shows the answer', async () => {
    ({ appRef, host } = await mount());
    await openSession(appRef, 'customer-registration', 'Customer registration');
    const submitButton = (): HTMLButtonElement =>
      document.querySelector<HTMLButtonElement>('[data-testid="genui-submit-button"] button')!;
    await vi.waitFor(() => expect(submitButton()).not.toBeNull(), { timeout: 15000 });
    expect(submitButton().disabled).toBe(true);

    const typeInto = (input: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const nameInput = document.querySelector<HTMLInputElement>('[data-testid="genui-input"] input[placeholder="Ada Lovelace"]');
    const emailInput = document.querySelector<HTMLInputElement>(
      '[data-testid="genui-input"] input[placeholder="ada@example.com"]'
    );
    expect(nameInput).not.toBeNull();
    expect(emailInput).not.toBeNull();
    typeInto(nameInput!, 'Grace Hopper');
    typeInto(emailInput!, 'grace@example.com');
    const dateInput = document.querySelector<HTMLInputElement>('[data-testid="genui-date"] input');
    expect(dateInput).not.toBeNull();
    typeInto(dateInput!, '2027-03-01');
    const planButton = (label: string): HTMLButtonElement =>
      [...document.querySelectorAll<HTMLButtonElement>('ngx-decaf-button button')].find(
        (button) => button.textContent?.trim() === label
      )!;
    planButton('Growth').click();
    // The conditional tax field shows only for the Enterprise plan and is not required for Growth.
    expect(document.querySelector('[data-testid="genui-input"] input[placeholder="EU-123456789"]')).toBeNull();
    planButton('Enterprise').click();
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid="genui-input"] input[placeholder="EU-123456789"]')).not.toBeNull()
    );
    planButton('Growth').click();
    const checkbox = document.querySelector<HTMLInputElement>('[data-testid="genui-checkbox"] input[type="checkbox"]');
    expect(checkbox).not.toBeNull();
    checkbox!.checked = true;
    checkbox!.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(submitButton().disabled).toBe(false), { timeout: 15000 });
    submitButton().click();
    await vi.waitFor(
      () => {
        expect(document.body.textContent).toContain('customer CUST-1042 was created');
        expect(document.body.textContent).toContain('[genui-action] register_customer');
      },
      { timeout: 15000 }
    );
  });

  it('opens the Bug fix session with its tool rows, diff and final code answer', async () => {
    ({ appRef, host } = await mount());
    await openSession(appRef, 'bug-fix', 'Bug fix');
    await vi.waitFor(() => expect(document.querySelector('button[data-slot="tool-group-trigger"]')).not.toBeNull(), {
      timeout: 15000,
    });
    document.querySelector<HTMLButtonElement>('button[data-slot="tool-group-trigger"]')!.click();
    await vi.waitFor(
      () => {
        expect(document.querySelectorAll('ngx-decaf-harness-chat-tool')).toHaveLength(4);
        expect(document.body.textContent).toContain('src/sales/invoice.ts');
        expect(document.body.textContent).toContain('quantity > 10');
        expect(document.body.textContent).toContain('npm test -- src/sales/invoice.spec.ts');
        const editRow = [...document.querySelectorAll<HTMLElement>('ngx-decaf-harness-chat-tool')].find((row) =>
          row.querySelector('[data-kind="edit"]')
        );
        expect(editRow?.textContent).toContain('src/sales/invoice.ts');
        expect(editRow?.textContent).toContain('-2');
        editRow!.querySelector<HTMLButtonElement>('button[data-slot="trigger"]')!.click();
      },
      { timeout: 15000 }
    );
    await vi.waitFor(
      () => {
        expect(document.querySelector('[data-diff="added"]')?.textContent).toContain('const tax = Math.round(subtotal * taxRate);');
        expect(document.querySelector('[data-diff="removed"]')?.textContent).toContain('if (quantity > 10) return subtotal;');
        expect(document.querySelector('ngx-decaf-harness-chat-code-block [data-slot="code"]')?.textContent).toContain(
          'export function lineTotal'
        );
      },
      { timeout: 15000 }
    );
  });

  it('opens the Waiting for permission session and continues after Allow, Deny and the answer', async () => {
    ({ appRef, host } = await mount());
    await openSession(appRef, 'waiting-for-permission', 'Waiting for permission');
    await vi.waitFor(
      () => {
        expect(document.querySelector('[data-testid="workspace-approval-dock"]')?.textContent).toContain(
          'npm run db:migrate -- --env staging'
        );
        // The open turn starts about two minutes before now, not at the fixed session date.
        const timer = document.querySelector('[data-testid="turn-label"]')?.textContent ?? '';
        const seconds = Number(/Working for (\d+)s/.exec(timer)?.[1] ?? Number.NaN);
        expect(seconds).toBeGreaterThanOrEqual(100);
        expect(seconds).toBeLessThan(300);
      },
      { timeout: 15000 }
    );
    const chooseApproval = (label: string): void => {
      const option = [...document.querySelectorAll<HTMLElement>('[data-terminal-approval-option]')].find((entry) =>
        entry.textContent?.includes(label)
      );
      expect(option).toBeDefined();
      option!.click();
      const confirm = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="workspace-approval-dock"] button')].find(
        (button) => button.textContent?.includes('Confirm')
      );
      expect(confirm).toBeDefined();
      confirm!.click();
    };
    chooseApproval('Allow');
    await vi.waitFor(
      () => expect(document.querySelector('[data-testid="workspace-approval-dock"]')?.textContent).toContain('fs_write'),
      { timeout: 15000 }
    );
    chooseApproval('Deny');
    await vi.waitFor(
      () =>
        expect(document.querySelector('[data-testid="workspace-question-dock"]')?.textContent).toContain(
          'When should the first invoice run start?'
        ),
      { timeout: 15000 }
    );
    const answer = [...document.querySelectorAll<HTMLElement>('[data-terminal-question-option]')].find((entry) =>
      entry.textContent?.includes('Tonight at 23:00')
    );
    expect(answer).toBeDefined();
    answer!.click();
    const submitAnswer = [...document.querySelectorAll<HTMLButtonElement>('[data-testid="workspace-question-dock"] button')].find(
      (button) => button.textContent?.includes('Submit answer')
    );
    expect(submitAnswer).toBeDefined();
    submitAnswer!.click();
    await vi.waitFor(
      () => {
        expect(document.querySelector('[data-testid="workspace-question-dock"]')).toBeNull();
        expect(document.querySelector('[data-testid="workspace-approval-dock"]')).toBeNull();
      },
      { timeout: 15000 }
    );
    // The turn that was open when the session opened goes on by itself: nothing is opened again.
    await vi.waitFor(
      () => {
        expect(document.body.textContent?.split('Staging is ready: the migration ran')).toHaveLength(2);
        expect(chatEngine(appRef!).running()).toBe(false);
      },
      { timeout: 15000 }
    );
    const tools = chatEngine(appRef)
      .transcript()!
      .messages.flatMap((message) => message.parts.filter((part) => part.type.startsWith('tool-')));
    expect(tools.map((tool) => [tool.type, (tool as { state?: string }).state])).toEqual([
      ['tool-shell', 'output-available'],
      ['tool-fs_write', 'output-error'],
      ['tool-ask_user_question', 'output-available'],
    ]);
    expect(document.querySelectorAll('ngx-decaf-harness-chat-tool')).toHaveLength(3);
  });

  it('draws the text already written of a running turn without the fade of new text', async () => {
    const written = 'I read the files and now I run the tests.';
    class RunningTurnServer extends WorkspaceMockServer {
      constructor(...args: ConstructorParameters<typeof WorkspaceMockServer>) {
        super(...args);
        // Up to the message of the first step: the turn goes on.
        const turn = { ask: 'Check it', answer: written };
        for (const event of turnEvents('empty', 0, 'empty:user:0', turn, Date.now()).slice(0, 4)) {
          this.appendEvent('empty', event);
        }
      }
    }
    ({ appRef, host } = await mount(RunningTurnServer));
    let fades = 0;
    const observer = new MutationObserver(() => {
      fades += document.querySelectorAll('[data-slot="fade"]').length;
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    await openSession(appRef, 'empty', 'Empty');
    await vi.waitFor(() => expect(document.body.textContent?.split(written)).toHaveLength(2), { timeout: 15000 });
    expect(chatEngine(appRef).running()).toBe(true);
    observer.disconnect();
    expect(fades).toBe(0);
  });

  it('opens the Map and diagrams session with the map fallback, Mermaid, diagram and SVG', async () => {
    ({ appRef, host } = await mount());
    await openSession(appRef, 'map-and-diagrams', 'Map and diagrams');
    await vi.waitFor(
      () => {
        // The page renders the map without an engine URL, so the offline coordinate map shows.
        expect(document.querySelector('[data-testid="genui-map-note"]')?.textContent).toContain('Offline coordinate map');
        expect(document.querySelectorAll('[data-testid="genui-map-marker"]')).toHaveLength(4);
        // jsdom does not load the Mermaid script tag, so the block stays in its loading state here;
        // the rendered graph is proven in Storybook.
        expect(document.querySelector('ngx-decaf-harness-gen-ui-mermaid')).not.toBeNull();
        const diagram = document.querySelector('ngx-decaf-harness-gen-ui-diagram svg[role="img"]');
        expect(diagram).not.toBeNull();
        expect(diagram?.querySelectorAll('[data-slot="node"]')).toHaveLength(5);
        expect(document.querySelector('ngx-decaf-harness-gen-ui-svg [data-slot="frame"] svg')).not.toBeNull();
        expect(document.body.textContent).toContain('Dispatch windows');
      },
      { timeout: 15000 }
    );
  });

  it('opens the With problems session with the failed tool, error turn, cancelled turn and refused block', async () => {
    ({ appRef, host } = await mount());
    await openSession(appRef, 'with-problems', 'With problems');
    await vi.waitFor(
      () => {
        expect(document.querySelector('[data-testid="workspace-error-turn"]')?.textContent).toContain(
          'The provider closed the connection before the answer completed.'
        );
        expect(document.querySelector('[data-testid="genui-fallback"]')?.textContent).toContain(
          'Unsupported component: sparkline'
        );
        expect(
          [...document.querySelectorAll('ngx-decaf-harness-chat-telemetry')].some((entry) =>
            entry.textContent?.includes('Stopped')
          )
        ).toBe(true);
        expect(document.body.textContent).toContain('The pricing suite fails on the discount rounding check');
      },
      { timeout: 15000 }
    );
    // One failed turn: one card with one Retry, and nothing of it in the turn line but the word.
    expect(document.querySelectorAll('[data-testid="workspace-error-turn"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-testid="workspace-error-retry"]')).toHaveLength(1);
    expect(document.querySelector('ngx-decaf-harness-chat-telemetry [role="alert"]')).toBeNull();
    const failedTool = document.querySelector<HTMLElement>('ngx-decaf-harness-chat-tool');
    expect(failedTool).not.toBeNull();
    failedTool!.querySelector<HTMLButtonElement>('button[data-slot="trigger"]')!.click();
    await vi.waitFor(
      () => {
        expect(failedTool!.textContent).toContain('Failed');
        expect(failedTool!.textContent).toContain('Tests: 1 failed, 1 total');
      },
      { timeout: 15000 }
    );
  });

  it('opens the Long conversation with its forty turns, message index and charts', async () => {
    ({ appRef, host } = await mount());
    await openSession(appRef, 'long-conversation', 'Long conversation');
    await vi.waitFor(
      () => {
        expect(document.querySelectorAll('[data-nav-id]')).toHaveLength(40);
        expect(document.body.textContent).toContain('Tomorrow starts with the offline queue test');
        expect(document.querySelectorAll('[data-testid="genui-echart"]')).toHaveLength(5);
        expect(document.querySelector('ngx-decaf-harness-chat-navigation')).not.toBeNull();
      },
      { timeout: 15000 }
    );
  });

  it('opens the Empty session with the greeting and no message', async () => {
    ({ appRef, host } = await mount());
    await openSession(appRef, 'empty', 'Empty');
    await vi.waitFor(
      () => {
        expect(document.querySelector('ngx-decaf-harness-chat-greeting')).not.toBeNull();
        expect(document.querySelectorAll('[data-nav-id]')).toHaveLength(0);
        expect(document.querySelector('[data-testid="chat-composer-input"] textarea')).not.toBeNull();
      },
      { timeout: 15000 }
    );
  });

  it('centres the greeting and composer of a new conversation, with the workspace, branch and worktree row and no footer', async () => {
    ({ appRef, host } = await mount());
    const workspaces = await waitForNewConversation(appRef);
    const chat = document.querySelector<HTMLElement>('[data-testid="workspace-chat"]')!;
    expect(chat.getAttribute('data-empty')).toBe('true');
    expect(chat.querySelector('ngx-decaf-harness-chat-greeting')?.textContent).toContain('What do you want to work on?');
    const row = document.querySelector<HTMLElement>('[data-testid="workspace-composer-row"]')!;
    const strip = document.querySelector<HTMLElement>('[data-testid="workspace-composer-strip"]')!;
    const card = document.querySelector<HTMLElement>('[data-testid="workspace-composer-card"]')!;
    expect(strip.contains(row)).toBe(true);
    expect(strip.classList.contains('hidden')).toBe(false);
    expect(strip.className).toContain('bg-[var(--dcf-harness-bg-2)]');
    expect(strip.className).toContain('dark:bg-[color-mix(in_oklch,var(--dcf-harness-bg-2)_35%,var(--dcf-harness-bg)_65%)]');
    expect(strip.className).toContain('rounded-[var(--dcf-harness-radius-chat-composer)_var(--dcf-harness-radius-chat-composer)_0_0]');
    expect(strip.className).toContain('pt-[var(--dcf-harness-alias-space-1)]');
    expect(strip.className).toContain('pb-[calc(var(--dcf-harness-radius-chat-composer)+var(--dcf-harness-alias-space-1))]');
    expect(card.contains(row)).toBe(false);
    expect(row.querySelector('[data-testid="workspace-composer-workspace-title"]')?.textContent?.trim()).toBe('Ops Hub');
    expect(row.querySelector('[data-testid="git-branch-trigger"]')?.textContent).toContain('main');
    expect(worktreeCheckbox()!.checked).toBe(false);
    expect(document.querySelector('[data-testid="workspace-footer"]')).toBeNull();
    expect(workspaces.newSessionIsolate()).toBe(false);
  });

  it('moves the composer to the bottom, brings the footer back and removes the row on the first message', async () => {
    ({ appRef, host } = await mount());
    await waitForNewConversation(appRef);
    const input = textarea();
    sendDraft('first message');
    await vi.waitFor(
      () => {
        expect(document.querySelector('[data-testid="workspace-chat"]')?.getAttribute('data-empty')).toBeNull();
        expect(document.querySelector('[data-testid="workspace-footer"]')).not.toBeNull();
        expect(document.querySelector('[data-testid="workspace-composer-row"]')).toBeNull();
        expect(document.querySelector('ngx-decaf-harness-chat-greeting')).toBeNull();
      },
      { timeout: 15000 }
    );
    expect(document.activeElement).toBe(input);
  });

  it('creates the worktree on the first message when the checkbox is on and starts the session in it', async () => {
    ({ appRef, host } = await mount());
    const workspaces = await waitForNewConversation(appRef);
    const checkbox = worktreeCheckbox()!;
    checkbox.click();
    await vi.waitFor(() => expect(workspaces.newSessionIsolate()).toBe(true));
    sendDraft('start in a worktree');
    await vi.waitFor(
      () => {
        expect(workspaces.activeWorkspaceId()).not.toBe('ws-ops');
      },
      { timeout: 15000 }
    );
    const activeId = workspaces.activeWorkspaceId()!;
    const created = workspaces.workspaces().find((workspace) => workspace.workspaceId === activeId);
    expect(created?.path).toContain('/tmp/harness-worktrees/');
    await vi.waitFor(
      async () => {
        const sessionId = workspaces.activeSessionId();
        expect(sessionId).toBeTruthy();
        expect(await sessionWorkspaceOf(appRef!, sessionId!)).toBe(activeId);
      },
      { timeout: 15000 }
    );
  });

  it('keeps the first message in the present workspace when the worktree checkbox is off', async () => {
    ({ appRef, host } = await mount());
    const workspaces = await waitForNewConversation(appRef);
    expect(worktreeCheckbox()!.checked).toBe(false);
    sendDraft('stay here');
    await vi.waitFor(() => expect(workspaces.activeSessionId()).toBeTruthy(), { timeout: 15000 });
    expect(workspaces.activeWorkspaceId()).toBe('ws-ops');
    expect(await sessionWorkspaceOf(appRef, workspaces.activeSessionId()!)).toBe('ws-ops');
  });

  it('shows why the worktree failed, keeps the draft and sends nothing', async () => {
    ({ appRef, host } = await mount(FailingWorktreeServer));
    const workspaces = await waitForNewConversation(appRef);
    worktreeCheckbox()!.click();
    await vi.waitFor(() => expect(workspaces.newSessionIsolate()).toBe(true));
    sendDraft('keep this draft');
    await vi.waitFor(
      () => {
        expect(document.querySelector('[data-testid="workspace-worktree-error"]')?.textContent).toContain('disk full');
      },
      { timeout: 15000 }
    );
    expect(textarea().value).toBe('keep this draft');
    expect(workspaces.activeWorkspaceId()).toBe('ws-ops');
    expect(workspaces.activeSessionId()).toBeNull();
    expect(document.querySelector('[data-role="user"]')).toBeNull();
    expect(chatEngine(appRef).running()).toBe(false);
  });

  it('keeps only the workspace in the new-conversation row while the git plugin is off', async () => {
    ({ appRef, host } = await mount());
    await waitForNewConversation(appRef);
    setActivePlugins(HARNESS_PLUGINS.map(({ id }) => id).filter((id) => id !== 'git'));
    await vi.waitFor(
      () => {
        expect(worktreeCheckbox()).toBeNull();
        expect(document.querySelector('[data-testid="git-branch-trigger"]')).toBeNull();
      },
      { timeout: 15000 }
    );
    const row = document.querySelector<HTMLElement>('[data-testid="workspace-composer-row"]')!;
    expect(row.querySelector('[data-testid="workspace-composer-workspace-title"]')?.textContent?.trim()).toBe('Ops Hub');
    expect(row.querySelector('[data-testid="workspace-footer"]')).toBeNull();
  });

  it('opens a conversation with history without the empty layout', async () => {
    ({ appRef, host } = await mount());
    await waitForNewConversation(appRef);
    await openSalesReport(appRef);
    await vi.waitFor(
      () => {
        expect(document.querySelector('[data-testid="workspace-chat"]')?.getAttribute('data-empty')).toBeNull();
        expect(document.querySelector('ngx-decaf-harness-chat-greeting')).toBeNull();
        expect(document.querySelector('[data-testid="workspace-footer"]')).not.toBeNull();
        expect(document.querySelector('[data-testid="workspace-composer-row"]')).toBeNull();
        expect(document.querySelectorAll('[data-nav-id]').length).toBeGreaterThan(0);
      },
      { timeout: 15000 }
    );
  });
});
