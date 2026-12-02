// The stage and its director. The stage plays the Mac around the app: a screen with a menu bar
// and a notch, the app's window (`app.html`, the real `App`), the notch window (`notch.html`, the
// real notice) and a mail app of its own for the task on the computer to act on. The director
// plays the principal: it moves the pointer, types and clicks, scene by scene, and moves the
// camera and the captions. Every wait goes through `setTimeout` and `requestAnimationFrame`, so
// `record.mjs` can drive the clock frame by frame.
//
// `?still=<0-3>` shows only the screen with the mail app in that state: `record.mjs` photographs
// those as the captures the mocked shell hands to the app.
import '../src/locale.ts';
import { type ComputerAction, strings as said } from '@anomander/protocol';
import type { NoticeState } from '../src/notch/notice.ts';
import { strings } from '../src/strings.ts';
import {
  EXPENSES,
  MAIL,
  MODEL,
  NOTION,
  SAID,
  SERVER,
  TARGETS,
  type TargetName,
  WEB,
} from './fake-data.ts';
import type { StageHooks } from './stage-hooks.ts';

declare global {
  interface Window {
    /** The captures of the screen, one per state of the mail app, as base64 JPEGs. */
    __DEMO_STILLS?: string[];
    /** Set once the page can be photographed (`?still`) or the film is over. */
    __demoReady?: boolean;
    __demoDone?: boolean;
    /** The scene on screen, for the recorder's log. */
    __demoScene?: string;
    /** How many times faster than life the film runs now. */
    __demoSpeed?: number;
  }
}

// ---------- Geometry: the screen in points, and the frame in pixels ----------

const stillAsked = new URLSearchParams(location.search).get('still');
// A capture is the screen whole, edge to edge; the film looks at it through an inset view.
if (stillAsked !== null) document.documentElement.classList.add('still');

const SCREEN = { width: 1440, height: 810 };
/** The view the camera looks through, in pixels of the frame. */
const VIEW = stillAsked === null ? { width: 1808, height: 968 } : { width: 1920, height: 1080 };
const BAR = 36;
const TITLE_BAR = 28;
/** The app's window; the principal widens it for the month of expenses. */
const APP = { width: 440, height: 600 };
const WIDE = 680;

const $ = <T extends HTMLElement>(selector: string): T => {
  const found = document.querySelector<T>(selector);
  if (found === null) throw new Error(`the stage has no ${selector}`);
  return found;
};

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const ease = {
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t: number) => 1 - (1 - t) ** 3,
};

/** Calls `draw` with 0 to 1 on every frame for `ms`. */
const tween = (ms: number, draw: (t: number) => void, easing = ease.inOut): Promise<void> =>
  new Promise((resolve) => {
    const start = performance.now();
    const frame = () => {
      const t = Math.min(1, (performance.now() - start) / ms);
      draw(easing(t));
      if (t < 1) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });

const mix = (from: number, to: number, t: number) => from + (to - from) * t;

/** Waits until `read` answers something, looking every 50 ms. */
const until = async <T>(read: () => T | null | undefined | false, what: string): Promise<T> => {
  for (let waited = 0; waited < 30_000; waited += 50) {
    const found = read();
    if (found !== null && found !== undefined && found !== false) return found;
    await wait(50);
  }
  throw new Error(`the demo waited too long for ${what}`);
};

// ---------- The camera ----------

/** The point of the screen `(fx, fy)` sits at `(vx, vy)` of the view, at `zoom` pixels a point. */
interface Shot {
  fx: number;
  fy: number;
  zoom: number;
  vx: number;
  vy: number;
}

/** The screen whole, as a capture shows it. */
const WHOLE: Shot = { fx: 0, fy: 0, zoom: VIEW.width / SCREEN.width, vx: 0, vy: 0 };

const cameraElement = $('#camera');
const wallpaper = $('#wallpaper');
let shot: Shot = WHOLE;

const frameShot = (next: Shot): void => {
  shot = next;
  const x = next.vx - next.fx * next.zoom;
  // Nothing is above the menu bar: the camera never looks past it. The wallpaper goes on
  // around the other three sides.
  const y = Math.min(0, next.vy - next.fy * next.zoom);
  cameraElement.style.transform = `translate(${x}px, ${y}px) scale(${next.zoom})`;
  // The wallpaper is far behind: it grows a fraction of what the screen does.
  wallpaper.style.transform = `scale(${1 + (next.zoom - 1.2) * 0.07})`;
};

const moveCamera = (to: Shot, ms = 1000): Promise<void> => {
  const from = shot;
  return tween(ms, (t) =>
    frameShot({
      fx: mix(from.fx, to.fx, t),
      fy: mix(from.fy, to.fy, t),
      zoom: mix(from.zoom, to.zoom, t),
      vx: mix(from.vx, to.vx, t),
      vy: mix(from.vy, to.vy, t),
    }),
  );
};

// ---------- The app's window ----------

const appWindow = $('#app');
const appFrame = $<HTMLIFrameElement>('#app iframe');
const mail = $('#mail');
let appAt = { x: 500, y: 70 };
/** Whether the chat is on screen: a task on the computer keeps it out of the way. */
let appInFront = false;

const placeApp = (at: { x: number; y: number }, scale = 1, opacity = 1): void => {
  appAt = at;
  appWindow.style.transform = `translate(${at.x}px, ${at.y}px) scale(${scale})`;
  appWindow.style.opacity = String(opacity);
};

const showApp = async (): Promise<void> => {
  if (appInFront) return;
  appInFront = true;
  appWindow.dataset.front = 'true';
  mail.dataset.front = 'false';
  appWindow.style.visibility = 'visible';
  const at = appAt;
  await tween(320, (t) => placeApp(at, mix(0.965, 1, t), t), ease.out);
};

/** The principal drags the window's right edge until it is `width` points wide. */
const resizeApp = async (width: number): Promise<void> => {
  const edge = () => ({ x: appAt.x + APP.width - 2, y: appAt.y + 330 });
  await movePointer(edge());
  cursor.dataset.down = 'true';
  await wait(120);
  const from = APP.width;
  await tween(560, (t) => {
    APP.width = mix(from, width, t);
    appWindow.style.width = `${APP.width}px`;
    appFrame.style.width = `${APP.width}px`;
    placePointer(edge());
  });
  cursor.dataset.down = 'false';
};

/** The principal clicks another window: the chat stays on screen, out of focus. */
const sendAppBack = (): void => {
  appInFront = false;
  appWindow.dataset.front = 'false';
  mail.dataset.front = 'true';
};

const hideApp = async (): Promise<void> => {
  if (!appInFront) return;
  appInFront = false;
  mail.dataset.front = 'true';
  const at = appAt;
  await tween(240, (t) => placeApp(at, mix(1, 0.975, t), 1 - t), ease.out);
  // Out of sight and still laid out: the conversation keeps its place.
  appWindow.style.visibility = 'hidden';
};

const appDocument = (): Document => {
  const found = appFrame.contentDocument;
  if (found === null) throw new Error('the app has no document');
  return found;
};

const inApp = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
  appDocument().querySelector<T>(selector);

const botMessages = (): HTMLElement[] => [
  ...appDocument().querySelectorAll<HTMLElement>('.message.bot'),
];

/** The button named `label` under the last answer, once it can be pressed. */
const lastChoice = (label: string): HTMLButtonElement | undefined =>
  [...(botMessages().at(-1)?.querySelectorAll<HTMLButtonElement>('.choices .button') ?? [])].find(
    (button) => button.textContent?.trim() === label && !button.disabled,
  );

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where an element of the app is on the screen, in points. */
const boxInApp = (element: Element): Box => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: appAt.x + left, y: appAt.y + TITLE_BAR + top, width, height };
};

/** Where an element of the stage's own screen is, in points, whatever the camera does. */
const boxOnScreen = (element: HTMLElement): Box => {
  let x = 0;
  let y = 0;
  for (
    let node: HTMLElement | null = element;
    node !== null && node.id !== 'screen';
    node = node.offsetParent as HTMLElement | null
  ) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }
  return { x, y, width: element.offsetWidth, height: element.offsetHeight };
};

const centreOf = ({ x, y, width, height }: Box) => ({ x: x + width / 2, y: y + height / 2 });

// ---------- The pointer ----------

const cursor = $('#cursor');
let pointer = { x: 868, y: 452 };

const placePointer = (at: { x: number; y: number }): void => {
  pointer = at;
  cursor.style.transform = `translate(${at.x}px, ${at.y}px)`;
};

const movePointer = (to: { x: number; y: number }, ms?: number): Promise<void> => {
  const from = pointer;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const duration = ms ?? Math.min(950, Math.max(420, 260 + distance * 1.15));
  // A slight arc: a hand does not draw a straight line.
  const bend = Math.min(26, distance * 0.07);
  return tween(duration, (t) =>
    placePointer({
      x: mix(from.x, to.x, t),
      y: mix(from.y, to.y, t) - Math.sin(Math.PI * t) * bend,
    }),
  );
};

/** The pointer goes down and up where it is; `act` runs between the two. */
const press = async (act: () => void): Promise<void> => {
  cursor.dataset.down = 'true';
  await wait(110);
  cursor.dataset.ripple = 'false';
  void cursor.offsetWidth;
  cursor.dataset.ripple = 'true';
  act();
  await wait(90);
  cursor.dataset.down = 'false';
};

/** The principal clicks an element of the app. */
const clickInApp = async (element: HTMLElement, pause = 160): Promise<void> => {
  await movePointer(centreOf(boxInApp(element)));
  await wait(pause);
  await press(() => element.click());
};

// ---------- The keyboard ----------

/** A small generator, so every recording types with the same rhythm. */
let seed = 20261124;
const random = (): number => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

const composer = (): Promise<HTMLTextAreaElement> =>
  until(() => {
    const found = inApp<HTMLTextAreaElement>('textarea.composer-input');
    return found !== null && !found.disabled ? found : null;
  }, 'the composer');

type Typed = HTMLInputElement | HTMLTextAreaElement;

/** Sets what a field of the app holds, as a key would: React reads it at the `input` event. */
const setField = (field: Typed, value: string): void => {
  const view = appFrame.contentWindow as (Window & typeof globalThis) | null;
  if (view === null) throw new Error('the app has no window');
  const kind = field.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement : view.HTMLInputElement;
  const setValue = Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set;
  if (setValue === undefined) throw new Error('the field cannot be typed in');
  setValue.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
};

/** The principal types `text` after what the field holds, a key at a time. */
const type = async (field: Typed, text: string, pace = 1): Promise<void> => {
  const before = field.value;
  field.focus();
  for (let length = 1; length <= text.length; length += 1) {
    setField(field, before + text.slice(0, length));
    const typed = text[length - 1] ?? '';
    const pause = typed === ' ' || typed === '\n' ? 60 : /[,.:?]/.test(typed) ? 120 : 32;
    await wait((pause + random() * 40) * pace);
  }
};

/** The principal types `text` in the composer and presses Enter. */
const say = async (text: string): Promise<void> => {
  const input = await composer();
  await type(input, text, 0.6);
  await wait(320);
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
  );
};

/** The field of a form of the app under the label `label`. */
const fieldOf = (label: string): Typed | null => {
  const found = [...appDocument().querySelectorAll('label')].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  return found === undefined ? null : (appDocument().getElementById(found.htmlFor) as Typed | null);
};

/** Scrolls a screen of the app until `element` is `share` of the way down what shows. */
const bring = async (element: HTMLElement, share = 0.36): Promise<void> => {
  const body = element.closest<HTMLElement>('.setup-body');
  if (body === null) return;
  const from = body.scrollTop;
  const frame = body.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  const wanted = from + box.top + box.height / 2 - frame.top - frame.height * share;
  const to = Math.max(0, Math.min(body.scrollHeight - body.clientHeight, wanted));
  if (Math.abs(to - from) < 4) return;
  await tween(Math.min(700, 260 + Math.abs(to - from) * 1.4), (t) => {
    body.scrollTop = mix(from, to, t);
  });
};

/** The principal fills one field of a form: brings it, clicks it, types. */
const fill = async (field: Typed, text: string): Promise<void> => {
  await bring(field);
  await clickInApp(field, 90);
  await type(field, text);
  await wait(160);
};

// ---------- The caption card and the speed badge ----------

const beat = $('#beat');

/** The card of the lower left: a small word over a headline of two lines. */
const tell = async (eyebrow: string, first: string, second: string): Promise<void> => {
  if (beat.dataset.on === 'true') {
    beat.dataset.on = 'false';
    await wait(220);
  }
  $('#beat .eyebrow').textContent = eyebrow;
  $('#beat .first').textContent = first;
  $('#beat .second').textContent = second;
  beat.dataset.on = 'true';
};

const badge = $('#speed');

/**
 * The film's pace: every scene runs this much faster than its waits and tweens say, so the whole
 * film keeps the rhythm of a feed. The badge counts only the fast-forwards on top of it.
 */
const PACE = 1.35;

/** How fast the film runs: `record.mjs` moves the clock on that much a frame, and the badge says so. */
const speed = (times: number): void => {
  window.__demoSpeed = times * PACE;
  if (times !== 1) $('#speed b').textContent = `${times}×`;
  badge.dataset.on = String(times !== 1);
};

// ---------- The mail app, and the task on the computer that acts on it ----------

const stills = window.__DEMO_STILLS ?? [];
let mailState = 0;

const setMail = (state: number): void => {
  mailState = state;
  mail.dataset.state = String(state);
  if (state >= 2) $('#mail-typed').textContent = MAIL.body;
  if (state === 3) {
    $('#mail-drafts').classList.remove('on');
    $('#mail-drafts b').textContent = '';
    $('#mail-sent').classList.add('on');
  }
};

$('#mail-to').textContent = MAIL.to;
$('#mail-subject').textContent = MAIL.subject;
$('#mail-sent-note').textContent = `To ${MAIL.to} · ${MAIL.subject}`;

const targetElement: Record<TargetName, () => HTMLElement> = {
  body: () => $('#mail-text'),
  send: () => $('#mail-send-button'),
};

/** Where the processor "sees" each control: a little off its centre, as a person would aim. */
const aimOf = (target: TargetName): { x: number; y: number } => {
  const box = boxOnScreen(targetElement[target]());
  return target === 'body'
    ? { x: box.x + 150, y: box.y + 34 }
    : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** A plain JPEG, where nothing photographed the screen (the page opened by hand). */
const plainStill = (): string => {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const context = canvas.getContext('2d');
  if (context !== null) {
    context.fillStyle = '#8d6b5a';
    context.fillRect(0, 0, 640, 360);
  }
  return canvas.toDataURL('image/jpeg').split(',')[1] ?? '';
};

const still = (): string => stills[mailState] ?? plainStill();

/** DK-10: the app performs one action; here the stage's Mac shows it. */
const perform = async (action: ComputerAction): Promise<string> => {
  await hideApp();
  await wait(260);
  if (action.kind === 'click') {
    const at = { x: (action.x / 1000) * SCREEN.width, y: (action.y / 1000) * SCREEN.height };
    await movePointer(at, 760);
    await wait(180);
    const sends = action.target === TARGETS.send;
    const button = $('#mail-send-button');
    if (sends) button.dataset.pressed = 'true';
    await press(() => {});
    if (sends) {
      await wait(140);
      button.dataset.pressed = 'false';
      await wait(160);
      setMail(3);
    } else {
      setMail(1);
    }
  } else if (action.kind === 'type') {
    const typed = $('#mail-typed');
    for (let length = 1; length <= action.text.length; length += 1) {
      typed.textContent = action.text.slice(0, length);
      await wait(30);
    }
    setMail(2);
  }
  await wait(520);
  return still();
};

// ---------- The notch and the menu bar: `notch.rs` and `tray.rs`, in short ----------

const tray = $('#tray');
const notchFrame = $<HTMLIFrameElement>('#notch-window');
const signals = { thinking: false, task: false };
let taskSeen = false;
let changes = 0;
/** Called whenever the pill drops, so the director can look at it. */
let onAnnounce: () => void = () => {};

const sayNotch = (say: NoticeState['say']): void => {
  notchFrame.contentWindow?.demoNotch?.({ say, bar: BAR, floating: false });
};

const workOf = (): 'idle' | 'thinking' | 'task' =>
  signals.task ? 'task' : signals.thinking ? 'thinking' : 'idle';

/** `Spell::change` of `notch.rs`: the end is announced after a task, or behind the chat's back. */
const working: StageHooks['working'] = (signal, on) => {
  const before = workOf();
  signals[signal] = on;
  const after = workOf();
  if (after === 'task') taskSeen = true;
  tray.dataset.working = String(after !== 'idle');
  if (before === 'idle' && after !== 'idle') {
    changes += 1;
    sayNotch('nothing');
    return;
  }
  if (before === 'idle' || after !== 'idle') return;
  const announce = taskSeen || !appInFront;
  taskSeen = false;
  if (!announce) return;
  changes += 1;
  const change = changes;
  sayNotch('done');
  onAnnounce();
  // `HOLD` of `notch.rs`.
  setTimeout(() => {
    if (changes === change) sayNotch('nothing');
  }, 2400);
};

// ---------- A notification of an answer: `notify_reply` of `lib.rs` ----------

const banner = $('#banner');
/** Called when a notification shows, so the director can look at it. */
let onNotify: () => void = () => {};

/** The shell notifies an answer only when the chat is not in front; macOS keeps it a few seconds. */
const notify: StageHooks['notify'] = (text) => {
  if (appInFront) return;
  $('#banner-body').textContent = text.split(/\s+/).join(' ');
  banner.dataset.on = 'true';
  onNotify();
  setTimeout(() => {
    banner.dataset.on = 'false';
  }, 6500);
};

window.demoStage = {
  capture: async (keepHidden) => {
    // A beat to read what the daemon announced before the app gets out of the way.
    await wait(800);
    if (keepHidden) await hideApp();
    await wait(380);
    return still();
  },
  perform,
  notify,
  reveal: () => void showApp(),
  working,
  pointOf: (target) => {
    const at = aimOf(target);
    return {
      x: Math.round((at.x / SCREEN.width) * 1000),
      y: Math.round((at.y / SCREEN.height) * 1000),
    };
  },
};

// ---------- The film ----------

const CHAT_AT = { x: 500, y: 70 };
const TASK_AT = { x: 930, y: 60 };

/** The app's window whole, to the right of the caption card. */
const whole = (zoom = 1.5): Shot => ({
  fx: appAt.x + APP.width / 2,
  fy: appAt.y + APP.height / 2,
  zoom,
  vx: 1200,
  vy: VIEW.height / 2,
});

/** A closer look at a part of the app's window, `y` points down from the window's top. */
const closeUp = (y: number, zoom = 2): Shot => ({
  fx: appAt.x + APP.width / 2,
  fy: appAt.y + y,
  zoom,
  // To the right of the middle: the caption card keeps the lower left to itself.
  vx: 1250,
  vy: VIEW.height / 2,
});

/** Both windows of the task on the computer under the menu bar; the card sits under the mail. */
const DESK: Shot = { fx: 727, fy: 0, zoom: 1.2, vx: VIEW.width / 2, vy: 0 };
/** The notch and what drops from it. */
const NOTCH: Shot = { fx: 720, fy: 0, zoom: 3.4, vx: VIEW.width / 2, vy: 0 };
/** The menu bar's icon (`tray.rs`), close: its wave says the work goes on. */
const TRAY = (): Shot => {
  const box = boxOnScreen(tray);
  return { fx: box.x + box.width / 2, fy: 0, zoom: 3, vx: VIEW.width * 0.6, vy: 0 };
};
/** The top of the screen from the notch to the notification in the corner. */
const TOP: Shot = { fx: 1045, fy: 0, zoom: 2.25, vx: VIEW.width / 2, vy: 0 };

const scene = (name: string): void => {
  window.__demoScene = name;
};

/** How far down the app's window an element is. */
const down = (element: Element): number => {
  const box = boxInApp(element);
  return box.y - appAt.y + box.height / 2;
};

/** Waits for the daemon's next answer and gives it back. */
const nextAnswer = async (after: number, what: string): Promise<HTMLElement> => {
  await until(() => botMessages().length > after, what);
  return botMessages().at(-1) as HTMLElement;
};

const backToChat = async (): Promise<void> => {
  await clickInApp(
    await until(() => inApp(`button[aria-label="${strings.status.closeSetup}"]`), 'the way back'),
  );
  await wait(500);
};

const film = async (): Promise<void> => {
  const titleCard = $('#title-card');
  const endCard = $('#end-card');
  speed(1);

  // 1. The mark, on the bare wallpaper.
  scene('title');
  placeApp(CHAT_AT, 0.965, 0);
  // A little lower than the window's middle, so the menu bar stays out of the first shot.
  frameShot({ ...whole(1.4), fy: CHAT_AT.y + 330 });
  placePointer({ x: 640, y: 520 });
  await wait(250);
  titleCard.dataset.in = 'true';
  await wait(2000);
  titleCard.dataset.in = 'false';
  await wait(500);
  titleCard.hidden = true;

  // 2. The chat: an expense, as it comes.
  scene('chat');
  cursor.hidden = false;
  void showApp();
  void tell('Chat', 'Just type it', 'the way you’d say it.');
  await moveCamera(whole(), 1100);
  await say(SAID.expense);
  await nextAnswer(0, 'the expense');
  await moveCamera(closeUp(250), 800);
  await wait(1200);

  // 3. Expenses: the month the expense just went into, and how each one is known.
  scene('expenses');
  void tell('Expenses', 'Your month,', 'at a glance.');
  void moveCamera(whole(), 800);
  await clickInApp(
    await until(() => inApp(`button[aria-label="${strings.status.openExpenses}"]`), 'the expenses'),
  );
  const total = await until(() => inApp('.expenses-table tfoot'), 'the month');
  if (appDocument().querySelectorAll('.expenses-table tbody tr').length !== EXPENSES.rows.length) {
    throw new Error('the month of expenses is not on screen');
  }
  // The table has six columns: the principal gives it room.
  await resizeApp(WIDE);
  void tell('Expenses', 'Each one says', 'how it knows.');
  await moveCamera(whole(), 800);
  await bring(total, 0.8);
  await wait(2000);
  await resizeApp(440);
  void moveCamera(whole(), 700);
  await backToChat();

  // 4. The model: the setup names it and "Test" calls it once.
  scene('model');
  void tell('Model', `${MODEL.name} answers.`, 'Or any model you choose.');
  await clickInApp(
    await until(() => inApp(`button[aria-label="${strings.status.openSetup}"]`), 'the setup'),
  );
  const model = await until(() => fieldOf(strings.setup.model), 'the model');
  if (model.value !== MODEL.id) throw new Error('the setup does not show the model');
  await wait(300);
  await moveCamera(closeUp(down(model) + 40, 1.9), 800);
  await wait(700);
  const probe = await until(() => inApp('.probe-row .button'), 'the test');
  await bring(probe, 0.55);
  void moveCamera(closeUp(down(probe) - 40, 1.9), 600);
  await clickInApp(probe, 200);
  await until(
    () => inApp('.probe-result')?.textContent === strings.setup.probeOutcome.ok,
    'the model to answer',
  );
  await wait(1300);
  void moveCamera(whole(), 800);
  await wait(300);
  await backToChat();
  // The chat names the model under the composer, in every scene.
  if (inApp('.composer-model')?.textContent?.includes(MODEL.id) !== true) {
    throw new Error('the chat does not name the model');
  }

  // 5. Connections: Notion, with one press.
  scene('connections');
  void tell('Connections', 'Connect what you already use.', 'One button each.');
  void moveCamera(whole(), 800);
  await clickInApp(
    await until(
      () => inApp(`button[aria-label="${strings.status.openConnections}"]`),
      'the connections',
    ),
  );
  const connect = await until(
    () => inApp(`button[aria-label="${strings.connections.connectFor('Notion')}"]`),
    'the cards',
  );
  await wait(500);
  await clickInApp(connect, 220);
  await wait(500);
  void tell('Connections', 'You grant access', 'in your own browser.');
  speed(2);
  const connected = await until(() => inApp('.connector-state'), 'the connection');
  speed(1);
  await moveCamera(closeUp(down(connected.closest('.connector') ?? connected) + 40), 800);
  await wait(1100);
  void moveCamera(whole(), 800);
  await wait(300);
  await backToChat();

  // 6. A task with the connection: the call waits for the principal, who allows that tool for good.
  scene('notion');
  void tell('With your permission', 'Every tool call', 'waits for your OK.');
  let answers = botMessages().length;
  await say(SAID.notion);
  await nextAnswer(answers, 'the call');
  await wait(250);
  const always = await until(
    () => lastChoice(said.connectionAllowAlways()),
    'the always-allow button',
  );
  await moveCamera(closeUp(down(always) - 60), 800);
  await wait(1000);
  void tell('Always allow', 'Trust a tool once,', 'and it stops asking.');
  await wait(800);
  answers = botMessages().length;
  await clickInApp(always, 200);
  const found = await nextAnswer(answers, 'the answer');
  await wait(200);
  await moveCamera(closeUp(down(found) - 20), 700);
  await wait(1600);
  if (!found.textContent?.includes(NOTION.answer.slice(0, 12))) {
    throw new Error('the answer of the connection is not on screen');
  }

  // 7. The web search, offered by the chat when a request needs it: one press, and it asks again.
  scene('web');
  void tell('Web search', 'Needs the web?', 'Add search in one click.');
  answers = botMessages().length;
  await say(SAID.web);
  await nextAnswer(answers, 'the offer');
  const addSearch = await until(() => inApp<HTMLButtonElement>('.offer .button'), 'the offer');
  await wait(200);
  await moveCamera(closeUp(down(addSearch) - 70), 700);
  await wait(1200);
  await clickInApp(addSearch, 200);
  speed(2);
  // The daemon starts again with the connection, and the chat asks the same thing by itself.
  const searched = await until(
    () => botMessages().find((message) => message.textContent?.includes(WEB.answer)),
    'the answer from the web',
  );
  speed(1);
  await wait(200);
  await moveCamera(closeUp(down(searched) - 40), 700);
  await wait(1700);

  // 8. Connections again: the tool allowed for good, with its way back (DK-24 AC3), and under
  // "Advanced" a server of one's own, added by hand.
  scene('mcp');
  void tell('Always allow', 'Change your mind?', 'Remove it here.');
  void moveCamera(whole(), 800);
  await clickInApp(
    await until(
      () => inApp(`button[aria-label="${strings.status.openConnections}"]`),
      'the connections',
    ),
  );
  const granted = await until(() => inApp('.server-grants'), 'the tool allowed always');
  if (!granted.textContent?.includes(NOTION.tool)) {
    throw new Error('the tool allowed always is not listed');
  }
  await bring(granted, 0.45);
  await moveCamera(closeUp(down(granted) + 20, 1.9), 800);
  await wait(1300);
  void tell('MCP', 'Bring your own', 'MCP server.');
  const advanced = await until(() => inApp('button.disclosure'), 'Advanced');
  await clickInApp(advanced, 200);
  const add = await until(() => inApp('.advanced-body .button'), 'Add server');
  await bring(add, 0.6);
  await wait(300);
  await clickInApp(add, 200);
  const name = await until(() => fieldOf(strings.connections.name), 'the form');
  await moveCamera(whole(1.6), 600);
  speed(2);
  await fill(name, SERVER.name);
  await fill(
    await until(() => fieldOf(strings.connections.command), 'the command'),
    SERVER.command,
  );
  await fill(
    await until(() => fieldOf(strings.connections.args), 'the arguments'),
    SERVER.args.join('\n'),
  );
  void tell('MCP', 'Its keys stay', 'in your Mac’s keychain.');
  const keyName = await until(() => inApp<HTMLInputElement>('input[id$="-value-name"]'), 'a key');
  await fill(keyName, SERVER.key);
  await fill(
    await until(() => inApp<HTMLInputElement>('input[id$="-value"]'), 'its value'),
    SERVER.secret,
  );
  await clickInApp(await until(() => inApp('.key-add-row .button'), 'Add'), 120);
  await wait(500);
  void tell('Read-only', 'You choose', 'which tools only read.');
  const readOnly = await until(() => fieldOf(strings.connections.readOnly), 'the read-only tools');
  await fill(readOnly, SERVER.readOnly.join('\n'));
  await wait(700);
  speed(1);
  await clickInApp(await until(() => inApp('.setup-actions .button.primary'), 'Save'), 220);
  const listed = await until(
    () =>
      [...appDocument().querySelectorAll<HTMLElement>('.servers .key-name')].find(
        (row) => row.textContent === SERVER.name,
      ),
    'the server in the list',
  );
  await wait(200);
  await bring(listed, 0.5);
  void tell('MCP', 'Your server,', 'ready to use.');
  await moveCamera(closeUp(down(listed)), 800);
  await wait(1700);
  void moveCamera(whole(), 800);
  await wait(300);
  await backToChat();

  // 9. Its tool, used from the chat: one marked read-only does not ask.
  scene('mcp-chat');
  void tell('Read-only', 'Read-only tools', 'just answer.');
  answers = botMessages().length;
  await say(SAID.invoices);
  const invoices = await nextAnswer(answers, 'the invoices');
  await wait(200);
  await moveCamera(closeUp(down(invoices) - 20), 700);
  await wait(2300);
  if (!invoices.textContent?.includes(SERVER.answer.slice(0, 12))) {
    throw new Error('the answer of the read-only tool is not on screen');
  }

  // 10. A task on the computer, asked in plain words: the chat gets out of the way, the menu bar
  // says the work goes on, the step of care waits, the notch says when it is finished and the chat
  // keeps every step.
  scene('computer');
  void tell('Computer control', 'Ask in plain words.', 'It does the work.');
  await hideApp();
  mail.style.opacity = '0';
  mail.hidden = false;
  mail.dataset.front = 'false';
  void tween(700, (t) => {
    mail.style.opacity = String(t);
  });
  await moveCamera(DESK, 1000);
  placeApp(TASK_AT, 0.965, 0);
  await showApp();
  // Close on the chat, so the request reads before it happens.
  const asking = await until(() => inApp('.composer'), 'the composer');
  await moveCamera(closeUp(down(asking) - 130, 2.3), 900);
  await say(SAID.computer);
  void tell('Computer control', 'It uses your Mac', 'for you.');
  void moveCamera(DESK, 1000);
  // The app goes away and the routine steps run; it comes back with the step of care.
  await until(() => !appInFront, 'the app to get out of the way');
  speed(2);
  const desk = boxOnScreen(mail);
  const onMail: Shot = {
    fx: desk.x + desk.width / 2,
    fy: desk.y + desk.height / 2,
    zoom: 1.75,
    vx: 1130,
    vy: VIEW.height / 2 - 30,
  };
  void moveCamera(onMail, 1100);
  await wait(1500);

  // While the chat is away, only the menu bar shows the work (`tray.rs`): its mark becomes a wave.
  scene('background');
  speed(1);
  if (tray.dataset.working !== 'true') throw new Error('the menu bar does not show the work');
  void tell('In the background', 'The menu bar shows', 'it’s working.');
  await moveCamera(TRAY(), 800);
  await wait(1900);
  void tell('Computer control', 'It moves the pointer', 'and types, like you.');
  speed(2);
  void moveCamera(onMail, 800);
  const care = await until(
    () => appInFront && lastChoice(strings.chat.computerAllow),
    'the step of care',
  );
  speed(1);
  await wait(400);
  void tell('Careful steps', 'Before it sends,', 'it asks.');
  await moveCamera(
    {
      fx: appAt.x + APP.width / 2,
      // Low enough for the mail app to end above the caption card.
      fy: Math.max(boxInApp(care).y - 150, 430),
      zoom: 1.9,
      vx: 1250,
      vy: VIEW.height / 2,
    },
    1000,
  );
  await wait(1200);
  await clickInApp(care, 240);
  await wait(250);
  let dropped = false;
  onAnnounce = () => {
    dropped = true;
  };
  await moveCamera(DESK, 900);

  // The notch: "Finished". The camera is there when the pill drops.
  await until(() => mailState === 3, 'the message to be sent');
  await wait(500);
  scene('notch');
  void tell('Done', 'When it’s finished,', 'it tells you.');
  await moveCamera(NOTCH, 950);
  await until(() => dropped, 'the end of the task');
  await wait(1900);

  // The chat kept every step it took: the routine ones, the one it asked, and the end.
  scene('steps');
  void tell('Step by step', 'Every step it took,', 'there in the chat.');
  await until(() => appInFront, 'the chat after the task');
  const last = botMessages().at(-1) as HTMLElement;
  await moveCamera(closeUp(down(last) - 170, 1.6), 1000);
  await wait(2600);

  // 11. Behind the chat's back: the principal asks and goes back to the mail; the answer comes as a
  // notification, and the notch says it is over.
  scene('notify');
  void tell('Notifications', 'Ask, and get on', 'with your work.');
  await moveCamera(DESK, 900);
  answers = botMessages().length;
  await say(SAID.spending);
  await wait(450);
  let notified = false;
  onNotify = () => {
    notified = true;
  };
  await movePointer({ x: 520, y: 300 }, 700);
  await wait(120);
  await press(sendAppBack);
  await moveCamera(TOP, 1100);
  await until(() => notified, 'the notification');
  void tell('Notifications', 'The answer', 'comes to you.');
  await wait(2700);

  // 12. The bare wallpaper again, the mark and one line.
  scene('end');
  beat.dataset.on = 'false';
  cameraElement.dataset.off = 'true';
  await wait(500);
  endCard.hidden = false;
  void endCard.offsetWidth;
  endCard.dataset.in = 'true';
  await wait(3000);
  window.__demoDone = true;
};

// ---------- Start ----------

const loaded = (frame: HTMLIFrameElement): Promise<void> =>
  new Promise((resolve) => {
    if (frame.contentDocument?.readyState === 'complete') resolve();
    else frame.addEventListener('load', () => resolve(), { once: true });
  });

frameShot(WHOLE);
placeApp(CHAT_AT, 1, 0);

if (stillAsked !== null) {
  // Only the screen, as a capture would show it: no chat, no pointer, no film.
  $('#title-card').hidden = true;
  mail.hidden = false;
  mail.dataset.front = 'true';
  setMail(Number(stillAsked));
  await loaded(notchFrame);
  await document.fonts.ready;
  window.__demoReady = true;
} else {
  await Promise.all([loaded(appFrame), loaded(notchFrame)]);
  await until(() => notchFrame.contentWindow?.demoNotch, 'the notch window');
  await composer();
  window.__demoReady = true;
  film().catch((error: unknown) => {
    console.error('the film stopped', error);
    window.__demoDone = true;
  });
}
