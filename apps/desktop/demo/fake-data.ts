// The demo's fake data: invented people and projects, in English, as the film and the app (in
// English, as the recorder's browser asks) are. Shared by the scripted daemon (`app-entry.ts`) and the stage (`stage.ts`).

/** What the principal types, scene by scene. */
export const SAID = {
  expense: '€23 dinner at Casa Julián',
  notion: 'What is still open in the launch plan in Notion?',
  invoices: 'How much did I invoice in October?',
  computer: 'Finish the draft to Lucy: tell her the demo is ready, then send it.',
  spending: 'How much did I spend on restaurants in November?',
} as const;

/** The answer that comes while the principal is in another app: a notification. */
export const SPENDING =
  'You spent €141.20 on restaurants in November, in 6 expenses. The last one: €23.00 at Casa Julián.';

/** The expense the first message is read as. */
export const EXPENSE = { cents: 2300, merchant: 'Casa Julián', category: 'restaurants' } as const;

/** The call the task with connections asks to make, and what it answers once allowed. */
export const NOTION = {
  tool: 'notion-search',
  server: 'Notion',
  args: { query: 'launch plan' },
  answer: [
    '3 tasks are still open in “Launch plan”:',
    '· Review the demo with Lucy (Thursday)',
    '· Close the budget with Andrew',
    '· Publish the 0.1.0 release note',
  ].join('\n'),
} as const;

/** The draft the task on the computer finishes, in the stage's own mail app. */
export const MAIL = {
  to: 'Lucy Farrow',
  address: 'lucy@example.com',
  subject: 'Thursday demo',
  body: 'Hi Lucy, the demo is ready. Shall we go through it on Thursday at 10:00?',
  /** What the daemon says when the task is over. */
  done: 'Done: the message to Lucy is sent.',
} as const;

/** The controls of the mail app a step names, as the processor would. */
export const TARGETS = { body: 'Message', send: 'Send' } as const;
export type TargetName = keyof typeof TARGETS;

/** The model the principal changes to; the keys of both providers are stored. */
export const MODEL = { next: 'openai/gpt-5.1' } as const;

/** The server the principal adds by hand, its one read-only tool, and what the tool answers. */
export const SERVER = {
  name: 'Invoices',
  command: 'npx',
  args: ['-y', '@example/invoices-mcp'],
  key: 'INVOICES_API_KEY',
  secret: 'demo-not-a-real-key',
  readOnly: ['search_invoices'],
  answer: [
    'You sent 4 invoices in October, €3,180 in all:',
    '· Tidewater Studio: €1,450',
    '· Elm Workshop: €980',
    '· Beacon Books: €750 (2 invoices)',
  ].join('\n'),
} as const;
