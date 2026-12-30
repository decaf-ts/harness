/**
 * @module stories/pages/sessions/long-conversation
 * @description Mock session "Long conversation": forty turns about the Atlas field-service platform.
 */
import { ui, type MockSession, type MockTurn } from '../session-fixture';

interface LongEntry {
  ask: string;
  words: string[];
  intro: string;
  bullets?: string[];
  table?: { columns: string[]; rows: string[][] };
  code?: { lang: string; lines: string[] };
  chart?: { preset: 'bar' | 'line' | 'area' | 'pie'; title: string; labels: string[]; values: number[] };
}

const WEEKS = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6'];

const ENTRIES: readonly LongEntry[] = [
  {
    ask: 'What should the first slice of the Atlas field-service platform cover?',
    words: ['atlas', 'technician'],
    intro: 'Start with the technician workday, because every other module feeds it.',
    bullets: [
      'See the visits of the day with address, time window and contact.',
      'Start, pause and finish a visit with one tap.',
      'Capture notes and photos before leaving the site.',
      'Sync the day back to dispatch once signal returns.',
    ],
  },
  {
    ask: 'How should the scheduler pick the next visit?',
    words: ['scheduler', 'visit'],
    intro: 'Order the open visits by urgency first, then by the shortest drive from the current position.',
    bullets: [
      'Urgent visits always come before normal ones.',
      'Within the same priority, pick the shortest drive.',
      'Never schedule a visit that would overrun the shift.',
    ],
  },
  {
    ask: 'What happens when a technician loses signal in a basement?',
    words: ['basement', 'sync'],
    intro: 'The app keeps working offline and replays every change when the network returns.',
    code: {
      lang: 'ts',
      lines: [
        'type PendingChange = { id: string; visitId: string; at: number; body: VisitUpdate };',
        '',
        'async function flush(store: PendingChange[], send: (change: PendingChange) => Promise<void>) {',
        '  for (const change of store) await send(change);',
        '}',
      ],
    },
  },
  {
    ask: 'How do we balance assignments across the crew?',
    words: ['assignment', 'capacity'],
    intro: 'Count open minutes per technician and give the next visit to the one with the most room.',
    table: {
      columns: ['Technician', 'Open visits', 'Free minutes', 'Next assignment'],
      rows: [
        ['Marta', '3', '95', 'Visit 218'],
        ['Rui', '2', '140', 'Visit 219'],
        ['Ines', '4', '60', 'On hold'],
      ],
    },
  },
  {
    ask: 'Can you chart the forecast against capacity for the next six weeks?',
    words: ['forecast', 'utilisation'],
    intro: 'Forecast demand rises in weeks four and five while capacity stays flat.' +
      ui({
        items: [
          {
            type: 'echart',
            preset: 'line',
            title: 'Forecast against capacity (visits)',
            height: 240,
            series: [
              { label: 'Forecast', data: WEEKS.map((label, i) => ({ label, value: [312, 328, 341, 372, 389, 355][i] })) },
              { label: 'Capacity', data: WEEKS.map((label, i) => ({ label, value: [340, 340, 340, 340, 340, 340][i] })) },
            ],
          },
        ],
      }),
  },
  {
    ask: 'What does the mobile checklist need before a van leaves?',
    words: ['checklist', 'mobile'],
    intro: 'The morning checklist covers the van, the tools and the parts for the day.',
    bullets: [
      'Tyre pressure and fuel level.',
      'Torque wrench and spare batteries.',
      'Parts matched to the visits of the day.',
      'Mileage start reading.',
    ],
  },
  {
    ask: 'How do we read geolocation without draining the battery?',
    words: ['geolocation', 'battery'],
    intro: 'Sample the position every sixty seconds while a visit is open and stop tracking when the shift ends.',
    bullets: [
      'Use low-accuracy fixes for route hints.',
      'Switch to high accuracy only while the technician is on site.',
      'Drop the watcher as soon as the last visit closes.',
    ],
  },
  {
    ask: 'Two visits overlap on the same technician. What should happen?',
    words: ['conflict', 'overlap'],
    intro: 'The scheduler flags the overlap and asks the dispatcher to move one of the two visits.',
    bullets: [
      'Keep both visits visible on the board.',
      'Highlight the conflicting time window.',
      'Move the later visit with one drag once a slot is chosen.',
    ],
  },
  {
    ask: 'How are queued updates replayed after a reconnect?',
    words: ['queues', 'retries'],
    intro: 'Queued updates leave the device in order, one at a time, with a short backoff between retries.',
    code: {
      lang: 'ts',
      lines: [
        'for (const entry of queue) {',
        '  const ok = await sendWithRetry(entry, { attempts: 3, backoffMs: 400 });',
        '  if (!ok) break;',
        '  queue.shift();',
        '}',
      ],
    },
  },
  {
    ask: 'How do we store visit times across timezones?',
    words: ['timezone', 'utc'],
    intro: 'Store every instant in UTC and render it in the technician timezone when the screen loads.',
    bullets: [
      'Dispatch plans in the branch timezone.',
      'Technicians see the time of their current zone.',
      'Reports convert to the timezone of the report owner.',
    ],
  },
  {
    ask: 'Show the weekly throughput in a chart.',
    words: ['throughput', 'median'],
    intro: 'Weekly throughput trends upward after the onboarding on week three.' +
      ui({
        items: [
          {
            type: 'echart',
            preset: 'bar',
            title: 'Completed visits per week',
            height: 240,
            data: WEEKS.map((label, i) => ({ label, value: [286, 301, 318, 336, 351, 368][i] })),
          },
        ],
      }),
  },
  {
    ask: 'Do we need to capture photos of a completed job?',
    words: ['photos', 'signature'],
    intro: 'Capture up to three photos and one signature for any visit that installs equipment.',
    bullets: [
      'Compress photos before upload so the queue stays small.',
      'Ask for the signature after the equipment is installed.',
      'Store both with the visit id and the completion time.',
    ],
  },
  {
    ask: 'How do notifications reach the dispatcher without noise?',
    words: ['notifications', 'digest'],
    intro: 'Send urgent events immediately and fold the rest into one digest every thirty minutes.',
    bullets: [
      'Immediate: rejected visits, late starts and blocked moves.',
      'Digest: completed visits, new photos and clock changes.',
      'Quiet overnight unless a visit is stuck on site.',
    ],
  },
  {
    ask: 'Which roles should see the client panel?',
    words: ['roles', 'scopes'],
    intro: 'Two roles touch the client panel: dispatcher and branch manager; technicians never see it.',
    table: {
      columns: ['Role', 'See client', 'Edit client', 'Export list'],
      rows: [
        ['Dispatcher', 'Yes', 'Yes', 'No'],
        ['Branch manager', 'Yes', 'Yes', 'Yes'],
        ['Technician', 'No', 'No', 'No'],
      ],
    },
  },
  {
    ask: 'What belongs in the audit trail for a closed visit?',
    words: ['audit', 'trail'],
    intro: 'Every closed visit carries who changed it, when, and which device sent the change.',
    bullets: [
      'Start, pause, resume and completion instants.',
      'The technician and dispatcher who edited the visit.',
      'Every photo and signature added, with its checksum.',
    ],
  },
  {
    ask: 'Can dispatchers export the day board as CSV?',
    words: ['export', 'csv'],
    intro: 'Yes. The export writes one row per visit with the columns the dispatcher sees on the board.',
    code: {
      lang: 'ts',
      lines: [
        'const header = ["visit", "technician", "start", "end", "status"].join(",");',
        'const rows = visits.map((v) => [v.id, v.technician, v.start, v.end, v.status].join(","));',
        'return [header, ...rows].join("\\n");',
      ],
    },
  },
  {
    ask: 'How do we validate an imported client list?',
    words: ['import', 'validation'],
    intro: 'Validate every row before writing anything and reject the whole file when a required column is missing.',
    bullets: [
      'Required columns: name, address and contact phone.',
      'Reject rows with an invalid phone number.',
      'Report row numbers so the dispatcher can fix the sheet.',
    ],
  },
  {
    ask: 'How should webhook callbacks stay idempotent?',
    words: ['callbacks', 'idempotency'],
    intro: 'Store the callback key for each event and ignore a repeat with the same key.',
    code: {
      lang: 'ts',
      lines: [
        'const key = request.headers.get("x-event-id");',
        'if (await seen.contains(key)) return ok();',
        'await seen.add(key);',
        'await apply(request.body);',
      ],
    },
  },
  {
    ask: 'What is the p95 latency of the sync endpoint?',
    words: ['latency', 'p95'],
    intro: 'The sync endpoint stays under 240 ms at p95 during the working day.' +
      ui({
        items: [
          {
            type: 'echart',
            preset: 'line',
            title: 'Sync latency p95 (ms)',
            height: 240,
            data: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00'].map((label, i) => ({
              label,
              value: [148, 196, 224, 238, 219, 172][i],
            })),
          },
        ],
      }),
  },
  {
    ask: 'How should the sync queue handle duplicate uploads?',
    words: ['duplicates', 'uploads'],
    intro: 'Each upload carries a stable id so the server can drop a duplicate before it reaches the database.',
    bullets: [
      'Generate the id when the technician saves the visit, not when the upload starts.',
      'A repeated id answers success without writing again.',
      'Keep the last answer for a day so late retries can read it.',
    ],
  },
  {
    ask: 'What should the visit detail drawer show?',
    words: ['drawer', 'summary'],
    intro: 'The drawer opens with a short summary, then the full history of the visit.',
    bullets: [
      'Client, address and time window at the top.',
      'The technician and the current status.',
      'History of starts, pauses and edits.',
      'Photos and signature at the bottom.',
    ],
  },
  {
    ask: 'How do we test the offline sync path?',
    words: ['simulator', 'fixtures'],
    intro: 'Run the app against a network simulator that drops the connection for a fixed number of requests.',
    code: {
      lang: 'ts',
      lines: [
        'const simulator = createNetworkSimulator({ failures: 2, offlineMs: 4000 });',
        'const result = await runVisitOffline(simulator);',
        'expect(result.uploaded).toBe(true);',
      ],
    },
  },
  {
    ask: 'What monitoring does the dispatch console need?',
    words: ['monitoring', 'alerts'],
    intro: 'Watch three signals: queue depth per device, sync errors and rejected callbacks.',
    bullets: [
      'Alert when a device queue stays above fifty changes for ten minutes.',
      'Alert when sync errors pass one percent of requests.',
      'Alert when a callback fails twice with the same key.',
    ],
  },
  {
    ask: 'How should a reassigned visit notify the technician?',
    words: ['reassigned', 'push'],
    intro: 'Send a push to the old and the new technician, and mark the visit as moved in the day list.',
    bullets: [
      'The old technician keeps the visit read-only until acknowledged.',
      'The new technician sees the visit with the move note.',
      'The dispatcher sees when both sides answered.',
    ],
  },
  {
    ask: 'Give me the code that merges two concurrent edits.',
    words: ['merging', 'revision'],
    intro: 'Merge field by field using the revision number, and keep the newer value when both sides changed the same field.',
    code: {
      lang: 'ts',
      lines: [
        'function merge(local: VisitEdit, remote: VisitEdit): VisitEdit {',
        '  if (local.revision === remote.revision) return local;',
        '  return { ...remote, notes: local.at > remote.at ? local.notes : remote.notes };',
        '}',
      ],
    },
  },
  {
    ask: 'What is the rollover plan for the first pilot week?',
    words: ['pilot', 'rollover'],
    intro: 'Start with one branch and two crews, and widen only when the queue stays empty at the end of the day.',
    bullets: [
      'Day one: office staff only, no live visits.',
      'Day two: one crew on live visits.',
      'Day four: both crews if no visit was lost.',
    ],
  },
  {
    ask: 'Chart completed visits against booked visits for the first pilot month.',
    words: ['completed', 'booked'],
    intro: 'Completed visits track booked visits closely from the second week.' +
      ui({
        items: [
          {
            type: 'echart',
            preset: 'bar',
            title: 'Booked and completed visits',
            height: 240,
            series: [
              { label: 'Booked', data: WEEKS.map((label, i) => ({ label, value: [120, 148, 166, 178, 184, 191][i] })) },
              { label: 'Completed', data: WEEKS.map((label, i) => ({ label, value: [104, 139, 158, 174, 180, 188][i] })) },
            ],
          },
        ],
      }),
  },
  {
    ask: 'How do we cap the battery cost of background tracking?',
    words: ['background', 'tracking'],
    intro: 'Drop the accuracy when the technician is stationary and turn tracking off between shifts.',
    bullets: [
      'Switch to a coarse fix after three minutes without movement.',
      'Stop the watcher when the last visit closes.',
      'Warn the technician when the app ran in the background for over an hour.',
    ],
  },
  {
    ask: 'What should happen if the gateway rejects an update?',
    words: ['rejected', 'backoff'],
    intro: 'Keep the change in the queue, double the wait before the next attempt and show it as failed after the third try.',
    bullets: [
      'First retry after two seconds.',
      'Second retry after four seconds.',
      'Third retry after eight seconds, then mark the change for review.',
    ],
  },
  {
    ask: 'How do we version the field protocol?',
    words: ['protocol', 'versioning'],
    intro: 'Version the payload with a single header and keep the old reader able to ignore new fields.',
    code: {
      lang: 'ts',
      lines: [
        'interface VisitUpdateV2 { id: string; status: VisitStatus; notes?: string; photos?: string[] }',
        'const readUpdate = (raw: unknown) => parseVisitUpdate(raw, { version: 2 });',
      ],
    },
  },
  {
    ask: 'Can we simplify the role model for contractors?',
    words: ['contractors', 'limited'],
    intro: 'Give contractors a limited role that only sees assigned visits and their own photos.',
    bullets: [
      'No access to other technicians of the branch.',
      'No export and no client edit.',
      'Visits disappear from the list at the end of the contract.',
    ],
  },
  {
    ask: 'What does a stalled upload show on the mobile card?',
    words: ['stalled', 'banner'],
    intro: 'A stalled upload shows a banner with a retry button and the age of the last attempt.',
    bullets: [
      'The banner stays until the upload succeeds.',
      'The retry button restarts the queue immediately.',
      'The visit cannot be closed while the banner is visible.',
    ],
  },
  {
    ask: 'How should the dispatcher approve overtime?',
    words: ['overtime', 'threshold'],
    intro: 'Overtime needs approval once a technician passes the daily threshold, and the app asks before the visit is saved.',
    bullets: [
      'Threshold: thirty minutes past the end of the shift.',
      'Approve once or reject with a reason.',
      'Overtime hours appear in the weekly report.',
    ],
  },
  {
    ask: 'What is the order for importing existing spreadsheets?',
    words: ['spreadsheets', 'columns'],
    intro: 'Import clients first, then addresses, then open visits, so every visit finds its client.',
    bullets: [
      'Map the spreadsheet columns before writing anything.',
      'Report rows with an unknown client id.',
      'Keep the import file for seven days for review.',
    ],
  },
  {
    ask: 'Chart how the offline queue drains after a reconnect.',
    words: ['reconnect', 'draining'],
    intro: 'After a reconnect the queue drains within eight seconds for a normal day.' +
      ui({
        items: [
          {
            type: 'echart',
            preset: 'line',
            title: 'Pending changes after reconnect',
            height: 240,
            data: [0, 2, 4, 6, 8, 10].map((label, i) => ({ label: `${label}s`, value: [46, 31, 19, 10, 4, 0][i] })),
          },
        ],
      }),
  },
  {
    ask: 'How do we document the sync protocol for new developers?',
    words: ['handbook', 'walkthrough'],
    intro: 'Write one handbook page per flow and a short walkthrough video for the offline path.',
    bullets: [
      'Handbook: payloads, retries and the merge rule.',
      'Walkthrough: a visit closed in a basement and synced later.',
      'Update both whenever a payload field changes.',
    ],
  },
  {
    ask: 'Give a short example of the visit payload.',
    words: ['payload', 'serialisation'],
    intro: 'A visit payload carries the id, status, instants and notes, and nothing else.',
    code: {
      lang: 'json',
      lines: [
        '{',
        '  "id": "visit-218",',
        '  "status": "completed",',
        '  "completedAt": "2027-02-11T16:42:00Z",',
        '  "notes": "Replaced the flow sensor."',
        '}',
      ],
    },
  },
  {
    ask: 'What is left before we can hand the pilot to support?',
    words: ['handover', 'support'],
    intro: 'Three things remain: runbooks, alert routing and a rehearsal of the rollback.',
    bullets: [
      'Runbook for a stuck mobile queue.',
      'Route sync alerts to the on-call phone.',
      'Rehearse the rollback with one branch.',
    ],
  },
  {
    ask: 'List the technical risks in a table.',
    words: ['risks', 'mitigation'],
    intro: 'Four risks matter for the pilot, each with a mitigation already planned.',
    table: {
      columns: ['Risk', 'Impact', 'Mitigation'],
      rows: [
        ['Queue grows offline', 'Late syncs', 'Compress photos and cap queue size'],
        ['Overlapping visits', 'Late arrivals', 'Conflict flag before saving'],
        ['Gateway rejects', 'Lost updates', 'Retry with backoff and manual review'],
        ['Battery drain', 'Dead devices mid-shift', 'Coarse tracking when stationary'],
      ],
    },
  },
  {
    ask: 'Where do we start tomorrow morning?',
    words: ['tomorrow', 'priorities'],
    intro: 'Tomorrow starts with the offline queue test, then the merge rule, then the audit trail review.',
    bullets: [
      'Morning: run the offline sync simulator against staging.',
      'Afternoon: review the merge rule with the dispatcher team.',
      'End of day: confirm the audit trail format with support.',
    ],
  },
];

/**
 * @description Build the forty turns of the long conversation from their entries.
 * @summary Turns with a chart keep their prose plain (the fence renders text beside it as a span);
 * the others render Markdown, so they mix lists, tables and code blocks.
 * @param {readonly LongEntry[]} [entries=ENTRIES] - the turn entries to expand.
 * @return {MockTurn[]} the turns in session order.
 * @function buildLongTurns
 * @memberOf module:stories/pages/sessions/long-conversation
 */
export function buildLongTurns(entries: readonly LongEntry[] = ENTRIES): MockTurn[] {
  return entries.map((entry) => {
    if (entry.chart) {
      const chart = entry.chart;
      return {
        ask: entry.ask,
        words: entry.words,
        answer:
          entry.intro +
          ui({
            items: [
              {
                type: 'echart',
                preset: chart.preset,
                title: chart.title,
                height: 240,
                data: chart.labels.map((label, index) => ({ label, value: chart.values[index] ?? 0 })),
              },
            ],
          }),
      };
    }
    const lines: string[] = [entry.intro];
    if (entry.bullets?.length) lines.push('', ...entry.bullets.map((bullet) => `- ${bullet}`));
    if (entry.table) {
      const table = entry.table;
      lines.push(
        '',
        `| ${table.columns.join(' | ')} |`,
        `| ${table.columns.map(() => '---').join(' | ')} |`,
        ...table.rows.map((row) => `| ${row.join(' | ')} |`)
      );
    }
    if (entry.code) lines.push('', `\`\`\`${entry.code.lang}`, ...entry.code.lines, '```');
    return { ask: entry.ask, words: entry.words, answer: lines.join('\n') };
  });
}

/**
 * @description The "Long conversation" session: forty turns to exercise scrolling and the message index.
 * @const longConversation
 * @memberOf module:stories/pages/sessions/long-conversation
 */
export const longConversation: MockSession = {
  id: 'long-conversation',
  title: 'Long conversation',
  at: '2026-12-22T08:00:00Z',
  turns: buildLongTurns(),
};
