/**
 * @module stories/pages/sessions/waiting-for-permission
 * @description Mock session "Waiting for permission": an open turn with two pending approvals and a question.
 */
import type { MockSession } from '../session-fixture';

/**
 * @description The "Waiting for permission" session: Allow, Deny and an answer settle the open turn.
 * @const waitingForPermission
 * @memberOf module:stories/pages/sessions/waiting-for-permission
 */
export const waitingForPermission: MockSession = {
  id: 'waiting-for-permission',
  title: 'Waiting for permission',
  at: '2026-12-21T13:40:00Z',
  relativeToNow: true,
  turns: [
    {
      ask: 'Prepare staging for the first real invoice run.',
      words: ['permission', 'migrate', 'staging', 'deploy'],
      answer:
        'Staging is ready: the migration ran, the configuration edit was denied, and the cutover time you chose is recorded. The first invoice run continues with the next step.',
      approvals: [
        {
          toolName: 'shell',
          toolDescription: 'Run the database migration against staging',
          reason: 'This command changes the staging database.',
          arguments: { command: 'npm run db:migrate -- --env staging' },
          allow: 'Migration 20261224_add_invoices applied to staging.\n3 tables created, 1 index rebuilt.',
          deny: 'The migration was not run.',
        },
        {
          toolName: 'fs_write',
          toolDescription: 'Update the staging configuration',
          reason: 'This edit rewrites the staging configuration file.',
          arguments: { path: 'config/staging.json', content: '{"invoiceBatch":"23:00"}' },
          allow: 'Updated config/staging.json',
          deny: 'The user denied the edit.',
        },
      ],
      question: {
        questions: [
          {
            header: 'Cutover',
            question: 'When should the first invoice run start?',
            options: [
              { label: 'Immediately', description: 'Start the run as soon as the shift begins' },
              { label: 'Tonight at 23:00', description: 'Run after the batch window closes' },
              { label: 'Tomorrow at 06:00', description: 'Run before the support team arrives' },
            ],
          },
        ],
      },
    },
  ],
};
