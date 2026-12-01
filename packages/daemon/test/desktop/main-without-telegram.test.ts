import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { exitCodes, LOCAL_CHANNEL_PROTOCOL } from '@anomander/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acquireDaemonLock } from '../../src/store/daemon-lock.ts';

// T13: `main.ts` as the desktop app starts it, without a Telegram bot. The local channel is the
// only front door; without it too, the daemon refuses to start and says what it needs.
const MAIN = resolve(import.meta.dirname, '../../src/main.ts');
const TOKEN = 'main-without-telegram-token-0123456789abcdef';
// Windows has no SIGTERM: there the daemon is started as the app starts it, with its secrets on
// stdin, and stopped as the app stops it, by closing stdin.
const AS_THE_APP = process.platform === 'win32';
// What Windows itself needs in a child's environment, as the app passes it
// (`apps/desktop/src-tauri/src/daemon/launch.rs`): without `SystemRoot` Node cannot open a socket.
const SYSTEM = [
  'SystemRoot',
  'SystemDrive',
  'windir',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'PATHEXT',
  'ComSpec',
];
const systemEnv = (): Record<string, string> =>
  Object.fromEntries(
    SYSTEM.flatMap((name) => {
      const value = process.env[name];
      return value === undefined ? [] : [[name, value]];
    }),
  );

let scratch: string;
let daemon: ChildProcess | undefined;

const freePort = (): Promise<number> =>
  new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() =>
        typeof address === 'object' && address !== null
          ? resolvePort(address.port)
          : reject(new Error('no port')),
      );
    });
  });

/**
 * Starts `main.ts` with `env` and the data paths in the scratch folder; collects its output.
 * `handed` goes as the app hands secrets over: one JSON line on stdin, which stays open.
 */
const run = (env: Record<string, string>, handed?: Record<string, string>) => {
  const child = spawn(process.execPath, [MAIN], {
    cwd: scratch,
    env: {
      ...systemEnv(),
      PATH: process.env.PATH ?? '',
      HOME: scratch,
      ANOMANDER_DB_PATH: join(scratch, 'anomander.db'),
      ANOMANDER_INBOX_DIR: join(scratch, 'inbox'),
      ANOMANDER_AUTH_PATH: join(scratch, 'auth.json'),
      ...env,
    },
    stdio: [handed ? 'pipe' : 'ignore', 'pipe', 'pipe'],
  });
  daemon = child;
  if (handed) child.stdin?.write(`${JSON.stringify(handed)}\n`);
  let output = '';
  child.stdout?.on('data', (chunk) => {
    output += chunk;
  });
  child.stderr?.on('data', (chunk) => {
    output += chunk;
  });
  const exited = new Promise<number | null>((resolveExit) => child.once('exit', resolveExit));
  const printed = (text: string) =>
    new Promise<void>((resolvePrinted, reject) => {
      const check = () => {
        if (output.includes(text)) resolvePrinted();
      };
      child.stdout?.on('data', check);
      child.stderr?.on('data', check);
      exited.then(() => reject(new Error(`exited before printing ${text}:\n${output}`)));
      check();
    });
  return { exited, printed, output: () => output };
};

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'anomander-main-'));
});

afterEach(() => {
  daemon?.kill('SIGKILL');
  daemon = undefined;
  rmSync(scratch, { recursive: true, force: true });
});

describe('main.ts without Telegram', () => {
  it('starts with the local channel alone and answers the app', async () => {
    const port = await freePort();
    const started = AS_THE_APP
      ? run(
          {
            ANOMANDER_LOCAL_PORT: String(port),
            ANOMANDER_SECRETS_ON_STDIN: '1',
            ANOMANDER_STOP_WITH_PARENT: '1',
          },
          { ANOMANDER_LOCAL_TOKEN: TOKEN },
        )
      : run({ ANOMANDER_LOCAL_TOKEN: TOKEN, ANOMANDER_LOCAL_PORT: String(port) });
    await started.printed(`anomander local channel listening on 127.0.0.1:${port}`);

    // No model is set: the app's chat gets the setup guide (R-28).
    const socket = new WebSocket(`ws://127.0.0.1:${port}`, [LOCAL_CHANNEL_PROTOCOL, TOKEN]);
    const answer = new Promise<{ text: string }>((resolveAnswer) =>
      socket.addEventListener('message', (event) => resolveAnswer(JSON.parse(String(event.data)))),
    );
    socket.addEventListener('open', () =>
      socket.send(JSON.stringify({ type: 'text', id: 'm1', text: 'hola' })),
    );
    // DK-23 AC5: in the app's own words, about its window.
    expect((await answer).text).toContain('Configuración');
    socket.close();

    if (AS_THE_APP) daemon?.stdin?.end();
    else daemon?.kill('SIGTERM');
    expect(await started.exited).toBe(0);
    expect(started.output()).not.toContain('Telegram');
    // R-28: with no model set at all, only the setup guide runs: no store is opened.
    expect(started.output()).not.toContain('anomander store ready');
    expect(existsSync(join(scratch, 'anomander.db'))).toBe(false);
  }, 20_000);

  it('DK-23 AC6: with a saved model pi-ai no longer lists, opens the store and tells the app the model is gone', async () => {
    const port = await freePort();
    const gone = 'openai/no-such-model-anymore';
    const models = { ANOMANDER_MODEL: gone, ANOMANDER_VISION_MODEL: gone };
    const started = AS_THE_APP
      ? run(
          {
            ...models,
            ANOMANDER_LOCAL_PORT: String(port),
            ANOMANDER_SECRETS_ON_STDIN: '1',
            ANOMANDER_STOP_WITH_PARENT: '1',
          },
          { ANOMANDER_LOCAL_TOKEN: TOKEN },
        )
      : run({ ...models, ANOMANDER_LOCAL_TOKEN: TOKEN, ANOMANDER_LOCAL_PORT: String(port) });
    await started.printed(`anomander local channel listening on 127.0.0.1:${port}`);
    expect(started.output()).toMatch(/anomander store ready \(\d+ migrations applied\)/);
    // The line the shell reads (`apps/desktop/src-tauri/src/daemon/output.rs`), before it listens.
    expect(started.output()).toContain(`anomander models unavailable: ${gone}\n`);
    expect(started.output().indexOf('anomander models unavailable')).toBeLessThan(
      started.output().indexOf('anomander local channel listening'),
    );
    expect(existsSync(join(scratch, 'anomander.db'))).toBe(true);

    const socket = new WebSocket(`ws://127.0.0.1:${port}`, [LOCAL_CHANNEL_PROTOCOL, TOKEN]);
    const events: { type: string; text?: string; models?: string[] }[] = [];
    socket.addEventListener('message', (event) => events.push(JSON.parse(String(event.data))));
    socket.addEventListener('open', () =>
      socket.send(JSON.stringify({ type: 'text', id: 'm1', text: 'hola' })),
    );
    await vi.waitFor(() => expect(events.map((event) => event.type)).toContain('reply'), {
      timeout: 10_000,
    });
    expect(events).toContainEqual({ type: 'models_unavailable', inReplyTo: null, models: [gone] });
    expect(events.find((event) => event.type === 'reply')?.text).toContain(
      `- Otro modelo: ${gone} ya no está disponible o no existe. Elige otro en Configuración.`,
    );
    socket.close();

    if (AS_THE_APP) daemon?.stdin?.end();
    else daemon?.kill('SIGTERM');
    expect(await started.exited).toBe(0);
    expect(started.output()).toContain(
      `setup incomplete: ANOMANDER_MODEL names a model pi-ai does not know: ${gone}`,
    );
  }, 20_000);

  it('refuses to start without any front door, naming both', async () => {
    const started = run({});
    expect(await started.exited).toBe(exitCodes.failed);
    expect(started.output()).toContain(
      "missing configuration: no front door. Set TELEGRAM_BOT_TOKEN (the token @BotFather gives when you create the bot) and ANOMANDER_PRINCIPAL_CHAT_ID (your Telegram user ID, which @userinfobot tells you) for Telegram, or ANOMANDER_LOCAL_TOKEN for the desktop app's chat",
    );
  }, 20_000);

  it('B80: says why the store did not open, without its path', async () => {
    // A file where the data folder should be: the store cannot be opened under it.
    writeFileSync(join(scratch, 'not-a-folder'), '');
    const started = run({
      ANOMANDER_LOCAL_TOKEN: TOKEN,
      ANOMANDER_LOCAL_PORT: String(await freePort()),
      ANOMANDER_DB_PATH: join(scratch, 'not-a-folder', 'anomander.db'),
    });
    expect(await started.exited).toBe(exitCodes.failed);
    // The system's code and its words (`EEXIST: file already exists` here), not where.
    expect(started.output()).toMatch(
      /anomander daemon failed: could not open the store: E[A-Z]+: \w/,
    );
    expect(started.output()).not.toContain(scratch);
    expect(started.output()).not.toContain('not-a-folder');
  }, 20_000);

  it('B84: says another daemon holds the store, without its path', async () => {
    const dbPath = join(scratch, 'held-by-another', 'anomander.db');
    const lock = acquireDaemonLock(dbPath);
    try {
      const started = run({
        ANOMANDER_LOCAL_TOKEN: TOKEN,
        ANOMANDER_LOCAL_PORT: String(await freePort()),
        ANOMANDER_DB_PATH: dbPath,
      });
      expect(await started.exited).toBe(exitCodes.alreadyRunning);
      expect(started.output()).toContain(
        'anomander daemon failed: another ANOMANDER daemon is already running on the same database',
      );
      expect(started.output()).not.toContain(scratch);
      expect(started.output()).not.toContain('held-by-another');
    } finally {
      lock.release();
    }
  }, 20_000);
});
