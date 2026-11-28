// The demo's fake data: invented people and projects, in English, as the film and the app (in
// English, as the recorder's browser asks) are. Shared by the scripted daemon (`app-entry.ts`) and the stage (`stage.ts`).

/** What the principal types, scene by scene. */
export const SAID = {
  expense: '€23 dinner at Casa Julián',
  notion: 'What is still open in the launch plan in Notion?',
  computer: 'Tell Lucy the demo is ready in the open draft, then send it.',
  invoices: 'How much did I invoice in October?',
  web: 'When does Harbour Books open on Saturday? Look it up online.',
  spending: 'How much did I spend on restaurants in November?',
} as const;

/** The answer that comes while the principal is in another app: a notification. */
export const SPENDING =
  'You spent €66.90 on restaurants in November, in 3 expenses. The last one: €23.00 at Casa Julián.';

/** The expense the first message is read as. */
export const EXPENSE = { cents: 2300, merchant: 'Casa Julián', category: 'restaurants' } as const;

/** The month the Expenses screen shows: the expense of the first scene is its last row. */
export const EXPENSES = {
  month: '2026-11',
  currency: 'EUR',
  rows: [
    {
      date: '2026-11-03',
      merchant: 'Metro Pass',
      category: 'transport',
      cents: 4000,
      mode: 'declared',
      categoryMode: 'policy',
      origin: 'text',
      lines: 0,
    },
    {
      date: '2026-11-06',
      merchant: 'Bar Lumen',
      category: 'restaurants',
      cents: 1240,
      mode: 'declared',
      categoryMode: 'inferred',
      origin: 'text',
      lines: 0,
    },
    {
      date: '2026-11-12',
      merchant: 'Mercado Central',
      category: 'groceries',
      cents: 5420,
      mode: 'corroborated',
      categoryMode: 'inferred',
      origin: 'receipt',
      lines: 12,
    },
    {
      date: '2026-11-14',
      merchant: 'La Tasca Verde',
      category: 'restaurants',
      cents: 3150,
      mode: 'confirmed',
      categoryMode: 'declared',
      origin: 'receipt',
      lines: 4,
    },
    {
      date: '2026-11-19',
      merchant: 'Librería Faro',
      category: 'books',
      cents: 1890,
      mode: 'inferred',
      categoryMode: 'inferred',
      origin: 'receipt',
      lines: 2,
    },
    {
      date: '2026-11-24',
      merchant: 'Casa Julián',
      category: 'restaurants',
      cents: 2300,
      mode: 'declared',
      categoryMode: 'inferred',
      origin: 'text',
      lines: 0,
    },
  ],
} as const;

/** What the web search answers, once the principal added it from the chat. */
export const WEB = {
  answer: 'Harbour Books opens on Saturdays from 9:30 to 14:00. It is closed on Sundays.',
} as const;

/** The call the task with connections asks to make, and what it answers once allowed. */
export const NOTION = {
  tool: 'notion-search',
  server: 'Notion',
  args: { query: 'launch plan' },
  /** The arguments in one plain line, as the daemon writes it above the JSON (DK-24 AC4). */
  summary: 'query «launch plan»',
  answer: [
    '3 tasks are still open in “Launch plan”:',
    '· Review the demo with Lucy (Thursday)',
    '· Close the budget with Andrew',
    '· Publish the 0.2.0 release note',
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

/** The model that answers, as the setup writes it, the name people call it, and its stored key. */
export const MODEL = {
  id: 'anthropic/claude-fable-5-2',
  name: 'Claude Fable 5.2',
  key: 'ANTHROPIC_API_KEY',
} as const;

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
