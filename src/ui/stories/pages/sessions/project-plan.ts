/**
 * @module stories/pages/sessions/project-plan
 * @description Mock session "Project plan": a rollout Gantt, the workstream table and progress blocks.
 */
import { ui, type MockSession } from '../session-fixture';

/**
 * @description The "Project plan" session: a date roadmap with groups and milestones, owners and completion.
 * @const projectPlan
 * @memberOf module:stories/pages/sessions/project-plan
 */
export const projectPlan: MockSession = {
  id: 'project-plan',
  title: 'Project plan',
  at: '2026-12-21T10:15:00Z',
  turns: [
    {
      ask: 'Lay out the launch plan for the billing portal.',
      words: ['gantt', 'milestone', 'rollout', 'calendar'],
      answer:
        'The rollout runs from January 5 to 15, 2027, with a beta cut on January 14 and general availability on January 15.' +
        ui({
          items: [
            {
              type: 'gantt',
              title: 'Billing portal rollout',
              axis: { start: '2027-01-05', end: '2027-01-15' },
              now: '2027-01-08',
              nowLabel: 'Today',
              rows: [
                {
                  group: 'Discovery',
                  items: [
                    { label: 'Requirements workshop', start: '2027-01-05', end: '2027-01-06', progress: 100, tone: 'success', hint: 'Product and finance' },
                    { label: 'Architecture review', start: '2027-01-07', end: '2027-01-07', progress: 100, tone: 'success' },
                    { label: 'Design freeze', start: '2027-01-08', end: '2027-01-08', milestone: true, tone: 'accent' },
                  ],
                },
                {
                  group: 'Build',
                  items: [
                    { label: 'Invoicing service', start: '2027-01-05', end: '2027-01-11', progress: 65, tone: 'accent' },
                    { label: 'Tax engine', start: '2027-01-07', end: '2027-01-12', progress: 40 },
                    { label: 'Customer portal', start: '2027-01-08', end: '2027-01-14', progress: 20 },
                    { label: 'Beta cut', start: '2027-01-14', end: '2027-01-14', milestone: true, tone: 'warning' },
                  ],
                },
                {
                  group: 'Launch',
                  items: [
                    { label: 'Pilot with twelve accounts', start: '2027-01-13', end: '2027-01-14', progress: 0 },
                    { label: 'General availability', start: '2027-01-15', end: '2027-01-15', milestone: true, tone: 'success' },
                  ],
                },
              ],
            },
          ],
        }),
    },
    {
      ask: 'Who owns each workstream and how healthy is the schedule?',
      words: ['owner', 'workstream', 'percent', 'progress'],
      answer:
        'The plan is 58% complete; the tax engine is the only stream behind.' +
        ui({
          items: [
            {
              type: 'table',
              columns: ['Workstream', 'Owner', 'Start', 'End', 'Status'],
              types: ['text', 'text', 'text', 'text', 'badge'],
              rows: [
                ['Invoicing service', 'Mira Chen', '2027-01-05', '2027-01-11', 'On track'],
                ['Tax engine', 'Jonas Weber', '2027-01-07', '2027-01-12', 'At risk'],
                ['Customer portal', 'Priya Nair', '2027-01-08', '2027-01-14', 'On track'],
                ['Pilot accounts', 'Lucas Silva', '2027-01-13', '2027-01-14', 'Planned'],
              ],
            },
            { type: 'progress', label: 'Plan completion', value: 58, valueLabel: '58%', target: 60 },
            { type: 'progress', label: 'Budget used', value: 41, valueLabel: '41%', variant: 'ring' },
          ],
        }),
    },
  ],
};
