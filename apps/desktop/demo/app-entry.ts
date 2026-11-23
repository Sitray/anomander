// The chat window of the demo: the real `App` (`src/App.tsx`), with the shell's commands and the
// daemon's local channel scripted. Nothing here reaches a real daemon, account or Keychain.
import '../src/locale.ts';
import {
  type ChatButton,
  type ChatEvent,
  type ChatReply,
  type ChatRequest,
  type ComputerAction,
  strings as said,
} from '@anomander/protocol';
import { emit } from '@tauri-apps/api/event';
import { mockIPC } from '@tauri-apps/api/mocks';
import { labelOf } from '../src/login/accounts.ts';
import {
  type ConnectionInput,
  type ConnectionsView,
  type DaemonStatus,
  LOGIN_EVENT,
  type LocalChannel,
  type LoginStep,
  type SetupInput,
  SNAPSHOT_EVENT,
  type Snapshot,
  type SubscriptionsView,
} from '../src/shell.ts';
import { strings } from '../src/strings.ts';
import {
  EXPENSE,
  MAIL,
  NOTION,
  SERVER,
  SPENDING,
  TARGETS,
  type TargetName,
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
    // The app's own example of a model, as its setup screen writes it.
    model: strings.setup.modelExample,
    visionModel: strings.setup.modelExample,
    providerKeys: ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY'],
  },
};

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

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

let subscriptions: SubscriptionsView = {
  accounts: [
    { providerId: 'openai', connected: false, login: true },
    { providerId: 'kimi-coding', connected: false, login: true },
  ],
};

const markConnected = (providerId: string, connected: boolean): SubscriptionsView => {
  subscriptions = {
    accounts: subscriptions.accounts.map((account) =>
      account.providerId === providerId ? { ...account, connected } : account,
    ),
  };
  return subscriptions;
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
          }, 3200),
        );
      }
      case 'get_subscriptions':
        return subscriptions;
      case 'connect_subscription': {
        // The shell opens the browser on the sign-in page and waits for it to come back.
        const { providerId } = payload as { providerId: string };
        const opened: LoginStep = { kind: 'opened' };
        return new Promise((resolve) =>
          setTimeout(() => {
            void emit(LOGIN_EVENT, opened);
            const signedIn = stage === undefined ? wait(2500) : stage.signIn(labelOf(providerId));
            void signedIn.then(() => {
              markConnected(providerId, true);
              restart();
              resolve({ outcome: 'connected' });
            });
          }, 700),
        );
      }
      case 'answer_login':
        return undefined;
      case 'disconnect_subscription':
        return markConnected((payload as { providerId: string }).providerId, false);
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
  route?: ChatReply['route'];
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
      afterMs: 1300,
      text: said.computerClick(TARGETS.body, false),
      computer,
      confirm: false,
    };
  }
  if (done === 1) {
    return {
      afterMs: 1100,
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

const answerTo = (request: ChatRequest): Answer => {
  if (request.type === 'computer') return stepAfter(request.done.length);
  if (request.type === 'button') return { afterMs: 1700, text: NOTION.answer };
  const text = request.type === 'text' ? request.text.toLowerCase() : '';
  if (text.includes('notion')) {
    // DK-11: a call to a tool nobody marked read-only waits for "Permitir".
    return {
      afterMs: 1500,
      text: said.connectionCall(NOTION.tool, NOTION.server, JSON.stringify(NOTION.args, null, 2)),
      buttons: [
        { label: said.connectionAllow(), data: 'connection:demo:allow' },
        { label: said.connectionRefuse(), data: 'connection:demo:refuse' },
      ],
    };
  }
  if (text.includes('invoice')) {
    // DK-11: the tool is in the server's read-only list, so the call is made without asking.
    return { afterMs: 1900, text: SERVER.answer };
  }
  if (text.includes('spend')) {
    // Long enough for the principal to go back to another app before it comes.
    return { afterMs: 3200, text: SPENDING };
  }
  if (request.type === 'text' && text.includes('draft')) {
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

  send(data: string): void {
    const request = JSON.parse(data) as ChatRequest;
    const { afterMs, ...answer } = answerTo(request);
    setTimeout(() => {
      if (this.readyState !== 1) return;
      replies += 1;
      const event = {
        type: 'reply',
        inReplyTo: request.id,
        channelRef: `desktop:demo-${replies}`,
        buttons: [],
        sentAt: '2026-11-24T09:41:00.000Z',
        ...answer,
      } as ChatEvent;
      this.onmessage?.({ data: JSON.stringify(event) } as MessageEvent);
    }, afterMs);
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
