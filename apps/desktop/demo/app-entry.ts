// The chat window of the demo: the real `App` (`src/App.tsx`), with the shell's commands and the
// daemon's local channel scripted. Nothing here reaches a real daemon, account or Keychain.
import '../src/locale.ts';
import {
  type ChatButton,
  type ChatButtonPress,
  type ChatComputer,
  type ChatConnectionGrant,
  type ChatExpenses,
  type ChatReply,
  type ChatRequest,
  type ChatText,
  type ComputerAction,
  type ProgressPhase,
  strings as said,
  WEB_SEARCH_CONNECTION,
} from '@anomander/protocol';
import { emit } from '@tauri-apps/api/event';
import { mockIPC } from '@tauri-apps/api/mocks';
import {
  type ConnectionInput,
  type ConnectionsView,
  type DaemonStatus,
  type LocalChannel,
  type SetupInput,
  SNAPSHOT_EVENT,
  type Snapshot,
  type SubscriptionsView,
} from '../src/shell.ts';
import {
  EXPENSE,
  EXPENSES,
  MAIL,
  MODEL,
  NOTION,
  SERVER,
  SPENDING,
  TARGETS,
  type TargetName,
  WEB,
} from './fake-data.ts';
import './stage-hooks.ts';

const stage = window.parent === window ? undefined : window.parent.demoStage;

const CHANNEL: LocalChannel = { url: 'ws://127.0.0.1:4312', token: 'demo-token-not-a-secret' };
const RUNNING: DaemonStatus = { state: 'running', reason: null, lastError: null };
const STARTING: DaemonStatus = { state: 'starting', reason: null, lastError: null };

// ---------- The shell ----------

let snapshot: Snapshot = {
  daemon: RUNNING,
  channel: CHANNEL,
  setup: {
    hasTelegramBotToken: false,
    principalChatId: null,
    model: MODEL.id,
    visionModel: MODEL.id,
    providerKeys: [MODEL.key],
    timeZone: 'Europe/Madrid',
    currency: EXPENSES.currency,
  },
};

const publish = (next: Partial<Snapshot>, afterMs = 0): void => {
  setTimeout(() => {
    snapshot = { ...snapshot, ...next };
    void emit(SNAPSHOT_EVENT, snapshot);
  }, afterMs);
};

/** The daemon starts again to read `mcp.json`, as the shell does after a change. */
const restart = (): void => {
  publish({ daemon: STARTING, channel: null });
  publish({ daemon: RUNNING, channel: CHANNEL }, 900);
};

let connections: ConnectionsView = { servers: [], invalid: null };

// Listed by the Subscriptions screen; the film signs in to none.
const subscriptions: SubscriptionsView = {
  accounts: [
    { providerId: 'openai', connected: false, login: true },
    { providerId: 'kimi-coding', connected: false, login: true },
  ],
};

const saveConnection = ({ original: _original, values, ...server }: ConnectionInput) => {
  connections = {
    servers: [
      ...connections.servers,
      {
        ...server,
        oauth: false,
        values: values.map(({ name, value }) => ({ name, stored: value !== undefined })),
      },
    ],
    invalid: null,
  };
  return connections;
};

const fromBase64 = (data: string): ArrayBuffer =>
  Uint8Array.from(atob(data), (character) => character.charCodeAt(0)).buffer;

/** Without a stage around it, a plain JPEG stands for the screen. */
const plainCapture = async (): Promise<ArrayBuffer> => {
  const canvas = new OffscreenCanvas(640, 360);
  const context = canvas.getContext('2d');
  if (context !== null) {
    context.fillStyle = '#b9a58c';
    context.fillRect(0, 0, 640, 360);
  }
  return (await canvas.convertToBlob({ type: 'image/jpeg' })).arrayBuffer();
};

mockIPC(
  (command, payload) => {
    switch (command) {
      case 'get_snapshot':
        return snapshot;
      case 'get_connections':
        return connections;
      case 'save_setup': {
        // Only what the demo changes: the models. The daemon starts again to read them.
        const { setup } = payload as { setup: SetupInput };
        return new Promise((resolve) =>
          setTimeout(() => {
            snapshot = {
              ...snapshot,
              setup: {
                ...snapshot.setup,
                model: setup.model === '' ? null : setup.model,
                visionModel: setup.visionModel === '' ? null : setup.visionModel,
              },
            };
            restart();
            resolve(snapshot);
          }, 500),
        );
      }
      case 'save_connection': {
        const { server } = payload as { server: ConnectionInput };
        return new Promise((resolve) =>
          setTimeout(() => {
            // A server that runs on this Mac is read at once; a remote one after its OAuth.
            if (server.kind === 'process') restart();
            resolve(saveConnection(server));
          }, 350),
        );
      }
      case 'connect_oauth': {
        // The principal takes a moment in the browser.
        const { name } = payload as { name: string };
        return new Promise((resolve) =>
          setTimeout(() => {
            connections = {
              servers: connections.servers.map((known) =>
                known.name === name ? { ...known, oauth: true } : known,
              ),
              invalid: null,
            };
            restart();
            resolve({ outcome: 'connected' });
          }, 2400),
        );
      }
      case 'set_notifications':
        return snapshot;
      case 'get_subscriptions':
        return subscriptions;
      case 'capture_screen': {
        const { keepHidden } = payload as { keepHidden: boolean };
        return stage === undefined ? plainCapture() : stage.capture(keepHidden).then(fromBase64);
      }
      case 'perform_action': {
        const { action } = payload as { action: ComputerAction };
        return stage === undefined ? plainCapture() : stage.perform(action).then(fromBase64);
      }
      case 'reveal':
        stage?.reveal();
        return undefined;
      case 'set_thinking':
        stage?.working('thinking', (payload as { thinking: boolean }).thinking);
        return undefined;
      case 'set_task_running':
        stage?.working('task', (payload as { running: boolean }).running);
        return undefined;
      case 'notify_reply':
        stage?.notify((payload as { text: string }).text);
        return undefined;
      default:
        throw `unknown command: ${command}`;
    }
  },
  { shouldMockEvents: true },
);

// ---------- The scripted daemon ----------

interface Answer {
  /** How long the daemon takes. */
  afterMs: number;
  text: string;
  buttons?: ChatButton[];
  route?: NonNullable<ChatReply['route']>;
  offer?: 'web_search';
  /** DK-19: what the window says the turn is doing while the answer is owed. */
  progress?: ProgressPhase;
  computer?: ComputerAction;
  confirm?: boolean;
}

const pointOf = (target: TargetName): { x: number; y: number } =>
  stage?.pointOf(target) ?? { x: 500, y: 500 };

const click = (target: TargetName): ComputerAction => ({
  kind: 'click',
  ...pointOf(target),
  double: false,
  target: TARGETS[target],
});

/** DK-10: one step of the task at a time; only the click on a send control is a step of care. */
const stepAfter = (done: number): Answer => {
  if (done === 0) {
    const computer = click('body');
    return {
      afterMs: 1000,
      text: said.computerClick(TARGETS.body, false),
      computer,
      confirm: false,
    };
  }
  if (done === 1) {
    return {
      afterMs: 900,
      text: said.computerType(MAIL.body),
      computer: { kind: 'type', text: MAIL.body },
      confirm: false,
    };
  }
  if (done === 2) {
    const computer = click('send');
    return {
      afterMs: 1200,
      text: said.computerClick(TARGETS.send, false),
      computer,
      confirm: true,
    };
  }
  return { afterMs: 1200, text: MAIL.done };
};

/** DK-24: the tools allowed with "Always allow", as the Connections screen lists them. */
const grants: ChatConnectionGrant[] = [];

const hasWebSearch = (): boolean =>
  connections.servers.some((server) => server.name === WEB_SEARCH_CONNECTION.name);

const answerTo = (request: ChatText | ChatButtonPress | ChatComputer): Answer => {
  if (request.type === 'computer') return stepAfter(request.done.length);
  if (request.type === 'button') {
    // DK-24 AC1: "Always allow" makes the call and grants that tool of that server.
    if (request.data.endsWith(':always')) {
      grants.push({
        id: grants.length + 1,
        server: NOTION.server,
        tool: NOTION.tool,
        at: new Date().toISOString(),
      });
    }
    return { afterMs: 1300, text: NOTION.answer };
  }
  const text = request.text.toLowerCase();
  if (text.includes('notion')) {
    // DK-11 AC3, DK-24: a call to a tool nobody allowed waits, with the three buttons; the
    // question that offers "Always allow" says what it covers (DK-24 AC2), as the daemon's does.
    const call = said.connectionCall(
      NOTION.tool,
      NOTION.server,
      NOTION.summary,
      JSON.stringify(NOTION.args, null, 2),
    );
    return {
      afterMs: 1200,
      text: `${call}\n\n${said.connectionAllowAlwaysCovers(NOTION.tool, NOTION.server)}`,
      buttons: [
        { label: said.connectionAllow(), data: 'connection:demo:allow' },
        { label: said.connectionAllowAlways(), data: 'connection:demo:always' },
        { label: said.connectionRefuse(), data: 'connection:demo:refuse' },
      ],
    };
  }
  if (text.includes('online')) {
    // DK-11 AC13: without the web search the reply offers it; with it, a search runs unasked.
    return hasWebSearch()
      ? { afterMs: 1900, text: WEB.answer, progress: 'web_search' }
      : { afterMs: 1400, text: said.webSearchMissing(), offer: 'web_search' };
  }
  if (text.includes('invoice')) {
    // DK-11: the tool is in the server's read-only list, so the call is made without asking.
    return { afterMs: 1900, text: SERVER.answer, progress: 'connection' };
  }
  if (text.includes('spend')) {
    // Long enough for the principal to go back to another app before it comes.
    return { afterMs: 2600, text: SPENDING };
  }
  if (text.includes('draft')) {
    // DK-13: the daemon announces the way and the window starts it.
    return {
      afterMs: 1300,
      text: said.routedComputer(),
      route: { to: 'computer', task: request.text },
    };
  }
  return {
    afterMs: 1400,
    text: said.registered(EXPENSE.cents, EXPENSE.merchant, EXPENSE.category),
  };
};

/** DK-17: the month the Expenses screen asks for; only the film's month has expenses. */
const expensesOf = (month: string): Omit<ChatExpenses, 'inReplyTo'> => {
  const rows = month === EXPENSES.month ? EXPENSES.rows : [];
  const total = rows.reduce((sum, row) => sum + row.cents, 0);
  return {
    type: 'expenses',
    month,
    expenses: rows.map(({ cents, ...row }, index) => ({
      ...row,
      id: index + 1,
      totalCents: cents,
      currency: EXPENSES.currency,
    })),
    totals: [{ cents: total, currency: EXPENSES.currency }],
    pending: { count: 0, totals: [] },
  };
};

/** What the screens ask on connections of their own: read from the script, at once. */
const readFor = (request: ChatRequest): Record<string, unknown> | undefined => {
  switch (request.type) {
    case 'history':
      return { type: 'history', messages: [] };
    case 'expenses':
      return expensesOf(request.month ?? EXPENSES.month);
    case 'connection_grants':
      return { type: 'connection_grants', grants };
    case 'ai_usage':
      return { type: 'ai_usage', calls: 12, limit: 200 };
    case 'memories':
      return { type: 'memories', memories: [] };
    case 'actions':
      return { type: 'actions', actions: [] };
    case 'probe_model':
      return { type: 'probe', outcome: 'ok' };
    default:
      return undefined;
  }
};

let replies = 0;

/** The part of `WebSocket` the chat client uses, answered by the script above. */
class ScriptedSocket {
  readyState = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor() {
    setTimeout(() => {
      if (this.readyState !== 0) return;
      this.readyState = 1;
      this.onopen?.({} as Event);
    }, 150);
  }

  private answer(event: Record<string, unknown>, afterMs: number): void {
    setTimeout(() => {
      if (this.readyState !== 1) return;
      this.onmessage?.({ data: JSON.stringify(event) } as MessageEvent);
    }, afterMs);
  }

  send(data: string): void {
    const request = JSON.parse(data) as ChatRequest;
    const read = readFor(request);
    if (read !== undefined) {
      // The model's test is a real call: it takes a moment.
      this.answer({ ...read, inReplyTo: request.id }, request.type === 'probe_model' ? 1100 : 120);
      return;
    }
    if (request.type !== 'text' && request.type !== 'button' && request.type !== 'computer') {
      // Nothing else is asked in the film; the window is told so.
      this.answer({ type: 'rejected', inReplyTo: request.id }, 120);
      return;
    }
    const { afterMs, progress, ...answer } = answerTo(request);
    // DK-19: what the turn is doing, said while the answer is owed.
    if (progress !== undefined) {
      this.answer({ type: 'progress', of: request.id, phase: progress }, 350);
    }
    replies += 1;
    const event: ChatReply = {
      type: 'reply',
      inReplyTo: request.id,
      channelRef: `desktop:demo-${replies}`,
      buttons: [],
      sentAt: new Date().toISOString(),
      ...answer,
    };
    this.answer({ ...event }, afterMs);
  }

  close(): void {
    this.readyState = 3;
  }
}

// Only the local channel is scripted; anything else keeps the platform's socket.
window.WebSocket = new Proxy(window.WebSocket, {
  construct: (target, [url, protocols]: [string | URL, string | string[] | undefined]) =>
    String(url) === CHANNEL.url ? new ScriptedSocket() : new target(url, protocols),
});

// The caret blinks on the real clock, which a frame-by-frame recording cannot follow.
const film = document.createElement('style');
film.textContent = 'textarea, input { caret-color: transparent; }';
document.head.append(film);

await import('../src/main.tsx');
