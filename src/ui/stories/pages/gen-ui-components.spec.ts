/**
 * @module stories/pages/gen-ui-components.spec
 * @description The "Gen UI components" session draws every component type, and typing a tag answers live.
 */
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
// The guard comes from the built `shared` entry: the Angular compiler refuses its source.
import { processGenuiSpec, resolveFence } from '@decaf-ts/harness-genui/shared';
import { DcfHarnessGenUiBlockComponent, provideGenui } from '@decaf-ts/harness-genui/ui';
import { TranslateModule } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPONENT_SCHEMAS } from '../../../../plugins/gen-ui/src/shared/genui/runtime/schema';
import type { GenuiSpec } from '../../../../plugins/gen-ui/src/shared/genui/spec';
import type { HarnessSessionEvent } from '../../harness/workspaces/workspace-api';
import { SESSIONS } from './sessions';
import { genUiComponents } from './sessions/gen-ui-components';
import { WorkspaceMockServer } from './workspace-mock-server';

const BASE = 'http://mock.test';
/** The English texts the Gen UI components show in place of what they could not draw. */
const ERROR_TEXT =
  /(Image|Media|Map) unavailable|could not be rendered|Chart failed to render|No chart data|Empty diagram|No (events|tasks) scheduled|visual reported an error/;

const rawOf = (answer: string): string => answer.split('```decaf-ui\n')[1]!.split('\n```')[0]!;
const specOf = (answer: string): GenuiSpec => JSON.parse(rawOf(answer)) as GenuiSpec;

/** Every node of a tree, at any depth, with the asked type. */
function nodesOf(value: unknown, type: string): unknown[] {
  if (Array.isArray(value)) return value.flatMap((entry) => nodesOf(entry, type));
  if (typeof value !== 'object' || value === null) return [];
  const own = (value as { type?: unknown }).type === type ? [value] : [];
  return [...own, ...Object.values(value).flatMap((entry) => nodesOf(entry, type))];
}

const cases = genUiComponents.turns.map((turn) => [turn.ask, turn.answer] as const);

describe('Gen UI components session', () => {
  beforeEach(() => {
    // The gantt chart observes its size and jsdom has no ResizeObserver.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      }
    );
  });

  // Destroy the fixture first: a deferred chart drawn after the stub leaves throws.
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('asks for every component type once, in alphabetical order', () => {
    expect(genUiComponents.turns.map((turn) => turn.ask)).toEqual(Object.keys(COMPONENT_SCHEMAS).sort());
    expect(genUiComponents.turns.every((turn) => turn.words.length === 0)).toBe(true);
  });

  it.each(cases)('%s passes the server guard and the client resolution unchanged', (type, answer) => {
    const spec = specOf(answer);
    const asked = nodesOf(spec.items, type);
    expect(asked.length).toBeGreaterThan(0);

    const server = processGenuiSpec(spec);
    expect({ errors: server.errors, warnings: server.warnings }).toEqual({ errors: [], warnings: [] });
    expect(nodesOf(server.spec?.items, type)).toEqual(asked);

    const client = resolveFence(rawOf(answer), { settled: true });
    expect(client.processed?.errors).toEqual([]);
    expect(nodesOf(client.spec?.items, type)).toEqual(asked);
  });

  // jsdom has no layout, canvas, WebGL or script loading: `mermaid`, `scene3d`, `map`, `chart`,
  // `echart` and the media players only prove here that their node mounts without the block fallback.
  it.each(cases)('%s draws in the block without its error state', async (type, answer) => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideGenui()],
    });
    const fixture = TestBed.createComponent(DcfHarnessGenUiBlockComponent);
    fixture.componentRef.setInput('spec', resolveFence(rawOf(answer), { settled: true }).spec);
    fixture.componentRef.setInput('persist', false);
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector(`[data-genui-type="${type}"]`)).not.toBeNull();
    expect(host.querySelector('[data-testid="genui-fallback"]')).toBeNull();
    expect(host.textContent).not.toMatch(ERROR_TEXT);
    fixture.destroy();
  });
});

describe('live answers by tag', () => {
  let server: WorkspaceMockServer | null = null;

  afterEach(() => {
    server?.stop();
    server = null;
    vi.useRealTimers();
  });

  /** Sends one message and returns the text of the assistant answer. */
  async function ask(content: string): Promise<string> {
    vi.useFakeTimers();
    server ??= new WorkspaceMockServer(BASE, SESSIONS, [], (async () => new Response('', { status: 404 })) as typeof fetch);
    const sent = await server.fetch(`${BASE}/sessions/empty/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    expect(sent.ok).toBe(true);
    await vi.runAllTimersAsync();
    const response = await server.fetch(`${BASE}/sessions/empty/events`);
    const events = (await response.json()) as HarnessSessionEvent[];
    const last = events.filter((event) => event.type === 'assistant/message').at(-1)!;
    const message = last.payload!['message'] as { content: Array<{ text: string }> };
    return message.content[0]!.text;
  }

  const answerOf = (tag: string): string => genUiComponents.turns.find((turn) => turn.ask === tag)!.answer;

  it.each(['text', 'textarea', 'row', 'arrow', 'chart', 'echart'])('answers %s with its own component', async (tag) => {
    expect(await ask(tag)).toBe(answerOf(tag));
  });

  it('matches a tag as a whole token, trimmed and case ignored, the longest first', async () => {
    expect(await ask('  TextArea ')).toBe(answerOf('textarea'));
    expect(await ask('show me the file-tree please')).toBe(answerOf('file-tree'));
    expect(await ask('an image-group or an image')).toBe(answerOf('image-group'));
  });

  it('keeps the answer of a message that matches the words of another session', async () => {
    const turn = SESSIONS.find((session) => session.id === 'map-and-diagrams')!.turns[0]!;
    expect(await ask('where is the depot on the map')).toBe(turn.answer);
  });
});
