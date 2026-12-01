import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LOCAL_CHANNEL_PROTOCOL } from '@anomander/protocol';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { type Anomander, startAnomander } from '../../src/app.ts';
import { createAiBudget } from '../../src/budget/ai-budget.ts';
import { loadConfig } from '../../src/config.ts';
import { createReceiptExpenseCycle } from '../../src/expenses/receipt-expense.ts';
import { verbatimReplies } from '../../src/processor/reply-phraser.ts';
import { findWaitingReceipt } from '../../src/retention/queued-receipts.ts';
import type { SetupGap } from '../../src/setup/setup-guide.ts';
import { applyMigrations, openDatabase } from '../../src/store/database.ts';
import { createReminder } from '../../src/store/reminders.ts';

// DK-23 AC6 (model gone): the saved model left pi-ai's catalogue, as `openai/o3-mini` did in pi-ai 1.7.
// The daemon still opens the store and runs what needs no model: the migrations, the reminders,
// the read views, the jobs. Every turn answers the guide, which says the model is gone; the app
// is told on every connection, so the window does not say all is well; a probe says
// `model_unknown`; and a receipt queued for the budget waits, with its images, for a model.
const TOKEN = 'model-gone-test-token-0123456789abcdef';
const TZ = 'Europe/Madrid';
const GONE = 'openai/o3-mini';
const GAPS: readonly SetupGap[] = [
  { kind: 'model_unknown', variable: 'ANOMANDER_MODEL', model: GONE },
  { kind: 'model_unknown', variable: 'ANOMANDER_VISION_MODEL', model: GONE },
];
// Friday 30 October 2026, 11:00 in Madrid (UTC+1).
const DUE = new Date('2026-10-30T10:00:05.000Z');
const REMINDER = 'Recordatorio: llamar a mamá.';

let scratch: string;
let dbPath: string;
let inbox: string;
let anomander: Anomander | undefined;
let sockets: WebSocket[];
type Log = (message: string, fields?: Record<string, unknown>) => void;
let logger: { info: Mock<Log>; warn: Mock<Log>; error: Mock<Log> };
let complete: Mock<() => Promise<never>>;

/** Queues one receipt the day before, as the budget queues it: today's budget may read it. */
const queueReceipt = async (): Promise<number> => {
  const db = openDatabase(dbPath);
  applyMigrations(db);
  const at = () => new Date('2026-10-29T12:00:00.000Z');
  await createReceiptExpenseCycle({
    db,
    reader: async () => {
      throw new Error('not read here');
    },
    budget: createAiBudget({ db, limit: 0, timeZone: TZ, now: at }),
    inboxDir: inbox,
    timeZone: TZ,
    now: at,
    processorSource: `processor:${GONE}`,
    phraser: verbatimReplies,
    logger,
  }).onReceipt({
    images: [{ mimeType: 'image/jpeg', load: async () => new Uint8Array([1]) }],
    caption: null,
    channelRef: 'telegram:7',
    receivedAt: at().toISOString(),
  });
  const { id } = db.prepare('SELECT id FROM documents').get() as { id: number };
  db.close();
  return id;
};

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'anomander-model-gone-'));
  dbPath = join(scratch, 'anomander.db');
  inbox = join(scratch, 'inbox');
  sockets = [];
  logger = { info: vi.fn<Log>(), warn: vi.fn<Log>(), error: vi.fn<Log>() };
  complete = vi.fn(async () => {
    throw new Error('the processor must not be called');
  });
});

afterEach(async () => {
  for (const socket of sockets) socket.close();
  await anomander?.stop();
  anomander = undefined;
  rmSync(scratch, { recursive: true, force: true });
});

const start = () => {
  anomander = startAnomander(
    {
      ...loadConfig({
        ANOMANDER_LOCAL_TOKEN: TOKEN,
        ANOMANDER_DB_PATH: dbPath,
        ANOMANDER_INBOX_DIR: inbox,
        ANOMANDER_MODEL: GONE,
        ANOMANDER_VISION_MODEL: GONE,
        TZ,
      }),
      localPort: 0,
    },
    {
      complete,
      model: undefined,
      visionModel: undefined,
      modelGaps: GAPS,
      logger,
      now: () => DUE,
    },
  );
  return anomander;
};

/** A connected app: every event it got, in order. */
const connectApp = async (daemon: Anomander) => {
  const address = await daemon.localChannel;
  if (address === undefined) throw new Error('the local channel did not start');
  const socket = new WebSocket(`ws://${address.host}:${address.port}`, [
    LOCAL_CHANNEL_PROTOCOL,
    TOKEN,
  ]);
  sockets.push(socket);
  const events: Record<string, unknown>[] = [];
  socket.addEventListener('message', (message) => events.push(JSON.parse(String(message.data))));
  await new Promise<void>((resolveOpen, reject) => {
    socket.addEventListener('open', () => resolveOpen());
    socket.addEventListener('close', () => reject(new Error('closed before it opened')));
  });
  return {
    events,
    ask: async (request: Record<string, unknown>) => {
      socket.send(JSON.stringify(request));
      await vi.waitFor(() =>
        expect(events.some((event) => event.inReplyTo === request.id)).toBe(true),
      );
      return events.find((event) => event.inReplyTo === request.id);
    },
  };
};

const query = <T>(sql: string): T[] => {
  const db = new Database(dbPath, { readonly: true });
  try {
    return db.prepare(sql).all() as T[];
  } finally {
    db.close();
  }
};

describe('DK-23 AC6: a saved model pi-ai no longer lists', () => {
  it('opens the store, runs the migrations and the jobs that need no model', async () => {
    const db = openDatabase(dbPath);
    applyMigrations(db);
    createReminder(db, {
      text: 'llamar a mamá',
      dueAt: '2026-10-30T10:00:00.000Z',
      recurrence: null,
      source: 'telegram:1',
      receivedAt: '2026-10-20T08:00:00.000Z',
      now: '2026-10-20T08:00:00.000Z',
    });
    db.close();
    const documentId = await queueReceipt();

    const daemon = start();
    await daemon.started;
    expect(logger.info).toHaveBeenCalledWith(expect.stringMatching(/^anomander store ready \(/));
    // The shell reads this line, so its menu never says ANOMANDER is running as ever.
    expect(logger.info).toHaveBeenCalledWith(`anomander models unavailable: ${GONE}`);

    // The app connects: the reminder that was due goes out, as on any other connection.
    const app = await connectApp(daemon);
    await vi.waitFor(() =>
      expect(app.events).toContainEqual(
        expect.objectContaining({ type: 'notice', text: REMINDER }),
      ),
    );
    expect(query<{ status: string }>('SELECT status FROM reminders')).toEqual([{ status: 'sent' }]);
    // The read views work: "Gastos" opens.
    expect(await app.ask({ type: 'expenses', id: 'e1' })).toMatchObject({ type: 'expenses' });

    // Every job ran and ended: the queued receipt still waits, with its images, for a model.
    await daemon.stop();
    anomander = undefined;
    const reopened = openDatabase(dbPath);
    try {
      expect(findWaitingReceipt(reopened, documentId)).not.toBeNull();
    } finally {
      reopened.close();
    }
    expect(readdirSync(join(inbox, String(documentId)))).not.toHaveLength(0);
    expect(complete).not.toHaveBeenCalled();
  });

  it('tells the app on every connection, answers the guide and never calls the model', async () => {
    const daemon = start();
    await daemon.started;
    const app = await connectApp(daemon);
    await vi.waitFor(() =>
      expect(app.events).toContainEqual({
        type: 'models_unavailable',
        inReplyTo: null,
        models: [GONE],
      }),
    );

    const reply = await app.ask({ type: 'text', id: 'm1', text: 'hola' });
    expect(reply).toMatchObject({
      type: 'reply',
      text: `¡Hola! Me falta:\n- Otro modelo: ${GONE} ya no está disponible o no existe. Elige otro en Configuración.`,
    });
    expect(await app.ask({ type: 'probe_model', id: 'p1' })).toEqual({
      type: 'probe',
      inReplyTo: 'p1',
      outcome: 'model_unknown',
    });
    // The log says why, in English (R-28 AC3).
    await vi.waitFor(() =>
      expect(logger.warn).toHaveBeenCalledWith(
        `setup incomplete: ANOMANDER_MODEL names a model pi-ai does not know: ${GONE}`,
      ),
    );
    expect(complete).not.toHaveBeenCalled();
    expect(existsSync(dbPath)).toBe(true);
  });

  it('with every model known, tells the app nothing about models', async () => {
    anomander = startAnomander(
      {
        ...loadConfig({
          ANOMANDER_LOCAL_TOKEN: TOKEN,
          ANOMANDER_DB_PATH: dbPath,
          ANOMANDER_INBOX_DIR: inbox,
          ANOMANDER_MODEL: 'openai/gpt-4o-mini',
          ANOMANDER_VISION_MODEL: 'openai/gpt-4o-mini',
          TZ,
        }),
        localPort: 0,
      },
      { complete, model: 'openai/gpt-4o-mini', logger, now: () => DUE },
    );
    await anomander.started;
    const app = await connectApp(anomander);
    await app.ask({ type: 'expenses', id: 'e1' });
    expect(app.events.map((event) => event.type)).toEqual(['expenses']);
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('models unavailable');
  });
});
