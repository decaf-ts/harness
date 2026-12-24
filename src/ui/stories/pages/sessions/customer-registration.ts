/**
 * @module stories/pages/sessions/customer-registration
 * @description Mock session "Customer registration": a Gen UI form with validation and the confirmation answer.
 */
import { ui, type MockSession } from '../session-fixture';

/**
 * @description The "Customer registration" session: a registration form answered through the real action route.
 * @const customerRegistration
 * @memberOf module:stories/pages/sessions/customer-registration
 */
export const customerRegistration: MockSession = {
  id: 'customer-registration',
  title: 'Customer registration',
  at: '2026-12-21T11:20:00Z',
  turns: [
    {
      ask: 'Build a customer registration form.',
      words: ['signup', 'onboarding', 'registration', 'form'],
      answer:
        'Fill in the customer details below. The submit button unlocks once every required field is answered.' +
        ui({
          items: [
            {
              type: 'grid',
              cols: 2,
              items: [
                { type: 'input', id: 'full_name', label: 'Full name', placeholder: 'Ada Lovelace' },
                { type: 'input', id: 'email', label: 'Work email', inputType: 'email', placeholder: 'ada@example.com' },
              ],
            },
            { type: 'segmented-control', id: 'plan', label: 'Plan', options: ['Starter', 'Growth', 'Enterprise'] },
            { type: 'date-picker', id: 'start_date', label: 'Start date', min: '2027-01-01', max: '2027-12-31' },
            { type: 'checkbox', label: 'Email updates', group: 'channels' },
            { type: 'checkbox', label: 'Usage reports', group: 'channels' },
            { type: 'textarea', id: 'notes', label: 'Notes', placeholder: 'Anything we should know?', rows: 2 },
            {
              type: 'input',
              id: 'tax_id',
              label: 'Tax ID',
              placeholder: 'EU-123456789',
              when: { field: 'plan', op: 'eq', value: 'Enterprise' },
            },
            {
              type: 'submit',
              label: 'Register customer',
              action: 'register_customer',
              groups: ['full_name', 'email', 'plan', 'start_date', 'channels'],
            },
          ],
        }),
    },
    {
      ask: 'What does the API return once the registration is submitted?',
      words: ['register_customer', 'cust-1042', 'acct_7f3a91', 'welcome'],
      answer:
        'The registration is confirmed: customer CUST-1042 was created on the Growth plan with account ID acct_7f3a91, starting 2027-03-01. A welcome email was queued for the address you typed.',
    },
  ],
};
