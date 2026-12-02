#!/usr/bin/env node
// Records the staged product demo (`stage.html`) into an MP4.
//
//   node apps/desktop/demo/record.mjs --out <folder> [--fps 60] [--name anomander-demo.mp4]
//   node apps/desktop/demo/record.mjs --out <folder> --shots 2,9.5,31   (PNG stills only, no MP4)
//   ... --channel chrome                (the Google Chrome of this machine, headless)
//
// Beside the MP4 it writes `<name>.scenes.json`: when each scene starts, for `cut.mjs`.
//
// It needs `ffmpeg` on the PATH and Playwright with its Chromium. Playwright is not a dependency
// of this repository: install it anywhere (`npm i --prefix <tools> playwright && npx --prefix
// <tools> playwright install chromium`) and pass `--tools <tools>`, or set `DEMO_TOOLS`.
//
// How: it starts Vite on the demo (`vite.config.ts`), photographs the stage's screen in the four
// states of its mail app (the captures the mocked shell hands to the app), then plays the film
// with the page's clock in its hands. `setTimeout`, `requestAnimationFrame`, `performance.now`
// and every CSS animation advance exactly one frame per screenshot, so the video is as smooth
// at 60 fps as the page is, however long a screenshot takes. No daemon, no Tauri, no account.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const desktop = path.resolve(here, '..');
const PORT = 1431;
const STAGE = `http://localhost:${PORT}/demo/stage.html`;
const FRAME = { width: 1920, height: 1080 };

const option = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? fallback : process.argv[at + 1];
};

const out = path.resolve(option('out', path.join(here, 'out')));
const fps = Number(option('fps', '60'));
const name = option('name', 'anomander-demo.mp4');
const tools = option('tools', process.env.DEMO_TOOLS);
/** `chrome` records with the Google Chrome of this machine instead of Playwright's Chromium. */
const channel = option('channel', process.env.DEMO_CHANNEL);
const shots = option('shots', '')
  .split(',')
  .filter((time) => time !== '')
  .map(Number);

const loadPlaywright = async () => {
  try {
    return await import('playwright');
  } catch {
    if (tools === undefined) {
      throw new Error('Playwright is not installed here: pass --tools <folder> (see the header).');
    }
    return createRequire(path.join(path.resolve(tools), 'package.json'))('playwright');
  }
};

/**
 * Runs in every frame before any script of the page: the page's clock stands still until
 * `__clock.advance` moves it. Timers fire in order, each followed by a real task so promises and
 * React's own scheduler run in between, as they would between two real timers.
 */
const clockShim = () => {
  if (window.__clock !== undefined) return;
  let now = 0;
  let ids = 0;
  const timers = new Map();
  const frames = new Map();
  const channel = new MessageChannel();
  const waiting = [];
  channel.port1.onmessage = () => waiting.shift()?.();
  /** A real task later: everything queued by what just ran has run. */
  const task = () =>
    new Promise((resolve) => {
      waiting.push(resolve);
      channel.port2.postMessage(0);
    });

  const schedule =
    (every) =>
    (callback, ms = 0, ...args) => {
      ids += 1;
      const delay = Math.max(every ? 1 : 0, Number(ms) || 0);
      timers.set(ids, { at: now + delay, callback, args, every: every ? delay : null });
      return ids;
    };
  window.setTimeout = schedule(false);
  window.setInterval = schedule(true);
  window.clearTimeout = window.clearInterval = (id) => void timers.delete(id);
  window.requestAnimationFrame = (callback) => {
    ids += 1;
    frames.set(ids, callback);
    return ids;
  };
  window.cancelAnimationFrame = (id) => void frames.delete(id);
  performance.now = () => now;
  // 9:41 on the stage's menu bar, in the zone the recording runs in. `new Date()` follows the
  // page's clock too, so the times under the messages are the film's, not the recording's.
  const epoch = Date.UTC(2026, 10, 24, 8, 41, 0);
  const RealDate = Date;
  window.Date = class extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(epoch + now);
      else super(...args);
    }
    static now() {
      return epoch + now;
    }
  };

  const run = (callback, ...args) => {
    try {
      if (typeof callback === 'function') callback(...args);
    } catch (error) {
      console.error(error);
    }
  };

  /** When each CSS transition or animation was first seen, on the page's clock. */
  const started = new WeakMap();

  window.__clock = {
    async advance(ms) {
      const target = now + ms;
      for (;;) {
        let next = null;
        for (const [id, timer] of timers) {
          if (timer.at <= target && (next === null || timer.at < next.timer.at)) {
            next = { id, timer };
          }
        }
        if (next === null) break;
        now = Math.max(now, next.timer.at);
        if (next.timer.every === null) timers.delete(next.id);
        else next.timer.at += next.timer.every;
        run(next.timer.callback, ...next.timer.args);
        await task();
      }
      now = target;
      const due = [...frames.values()];
      frames.clear();
      for (const callback of due) run(callback, now);
      await task();
    },
    /** Holds every animation at the page's time, so none of them runs on the real clock. */
    animations() {
      for (const animation of document.getAnimations()) {
        if (animation.playState === 'finished') continue;
        let since = started.get(animation);
        if (since === undefined) {
          since = now;
          started.set(animation, since);
        }
        const time = now - since;
        const end = animation.effect?.getComputedTiming().endTime ?? Number.POSITIVE_INFINITY;
        try {
          if (time >= Number(end)) animation.finish();
          else {
            animation.pause();
            animation.currentTime = time;
          }
        } catch {
          // An animation that went away between the two lines.
        }
      }
    },
    task,
  };
};

/** Moves every frame's clock on by `ms`, then says where the film is. Runs in the page. */
const tick = async (ms) => {
  const views = [window, ...Array.from(window.frames)];
  for (const view of views) await view.__clock?.advance(ms);
  // Once more around: what one frame's timers started in another (a reply, a capture) settles.
  for (const view of views) await view.__clock?.task();
  for (const view of views) view.__clock?.animations();
  return {
    ready: window.__demoReady === true,
    done: window.__demoDone === true,
    scene: window.__demoScene ?? '',
    // A stretch played faster than life: the clock moves on that much more a frame.
    speed: window.__demoSpeed ?? 1,
  };
};

const startVite = async () => {
  const vite = spawn(
    path.join(desktop, 'node_modules', '.bin', 'vite'),
    ['--config', 'demo/vite.config.ts'],
    { cwd: desktop, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let log = '';
  vite.stdout.on('data', (data) => {
    log += data;
  });
  vite.stderr.on('data', (data) => {
    log += data;
  });
  for (let tries = 0; tries < 120; tries += 1) {
    if (vite.exitCode !== null) throw new Error(`Vite stopped:\n${log}`);
    try {
      if ((await fetch(STAGE)).ok) return vite;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  vite.kill();
  throw new Error(`Vite did not answer on port ${PORT}:\n${log}`);
};

const startFfmpeg = (file) => {
  const ffmpeg = spawn(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-c:v',
      'png',
      '-i',
      'pipe:0',
      '-an',
      '-vf',
      'scale=1920:1080:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '15',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-color_range',
      'tv',
      '-movflags',
      '+faststart',
      file,
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const closed = new Promise((resolve, reject) => {
    ffmpeg.on('error', reject);
    ffmpeg.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`)),
    );
  });
  const write = (frame) =>
    new Promise((resolve, reject) => {
      ffmpeg.stdin.write(frame, (error) => (error ? reject(error) : resolve()));
    });
  const end = () => {
    ffmpeg.stdin.end();
    return closed;
  };
  return { write, end };
};

const main = async () => {
  await mkdir(out, { recursive: true });
  const { chromium } = await loadPlaywright();
  const vite = await startVite();
  const problems = [];
  let browser;
  try {
    browser = await chromium.launch({
      args: ['--force-color-profile=srgb'],
      ...(channel === undefined ? {} : { channel }),
    });
    const settings = {
      viewport: FRAME,
      deviceScaleFactor: 1,
      colorScheme: 'light',
      locale: 'en-US',
      timezoneId: 'Europe/Madrid',
      reducedMotion: 'no-preference',
    };

    // The screen as the app's captures show it, one per state of the mail app.
    const plain = await browser.newContext(settings);
    const stills = [];
    for (let state = 0; state < 4; state += 1) {
      const page = await plain.newPage();
      await page.goto(`${STAGE}?still=${state}`);
      await page.waitForFunction(() => window.__demoReady === true, undefined, { timeout: 60_000 });
      await page.waitForTimeout(400);
      stills.push((await page.screenshot({ type: 'jpeg', quality: 86 })).toString('base64'));
      await page.close();
    }
    await plain.close();

    const context = await browser.newContext(settings);
    await context.addInitScript(clockShim);
    await context.addInitScript((captures) => {
      if (window.top === window) window.__DEMO_STILLS = captures;
    }, stills);
    const page = await context.newPage();
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    page.on('pageerror', (error) => problems.push(String(error)));
    await page.goto(STAGE);
    const session = await context.newCDPSession(page);
    const shoot = async () =>
      Buffer.from(
        (
          await session.send('Page.captureScreenshot', {
            format: 'png',
            optimizeForSpeed: true,
            // The whole frame, even where the browser's own window is smaller than it.
            captureBeyondViewport: true,
            clip: { x: 0, y: 0, ...FRAME, scale: 1 },
          })
        ).data,
        'base64',
      );

    const frameMs = 1000 / fps;
    // The film starts when both windows are up; until then the clock runs unseen.
    for (let loading = 0; ; loading += 1) {
      if ((await page.evaluate(tick, frameMs)).ready) break;
      if (loading > 20_000) throw new Error(`the stage never got ready: ${problems.join('\n')}`);
    }

    const video = shots.length === 0 ? startFfmpeg(path.join(out, name)) : null;
    const pending = [...shots].sort((a, b) => a - b);
    const began = Date.now();
    let frames = 0;
    let scene = '';
    /** When each scene starts, in seconds of film. */
    const scenes = [];
    let speed = 1;
    for (;;) {
      const state = await page.evaluate(tick, frameMs * speed);
      speed = state.speed;
      const time = frames / fps;
      if (state.scene !== scene) {
        scene = state.scene;
        scenes.push({ scene, start: Number(time.toFixed(3)) });
        console.log(`${time.toFixed(2).padStart(7)} s  ${scene}`);
      }
      if (video !== null) await video.write(await shoot());
      else if (pending.length > 0 && time >= pending[0]) {
        const at = pending.shift();
        await writeFile(
          path.join(out, `shot-${at.toFixed(1).padStart(5, '0')}.png`),
          await shoot(),
        );
      }
      frames += 1;
      if (state.done || (video === null && pending.length === 0)) break;
      if (frames > fps * 200) throw new Error('the film did not end in 200 seconds');
    }
    await video?.end();
    if (video !== null) {
      const seconds = Number((frames / fps).toFixed(3));
      await writeFile(
        path.join(out, name.replace(/\.mp4$/, '.scenes.json')),
        `${JSON.stringify({ fps, seconds, scenes }, null, 2)}\n`,
      );
    }
    const took = ((Date.now() - began) / 1000).toFixed(0);
    console.log(`${frames} frames, ${(frames / fps).toFixed(2)} s of film, recorded in ${took} s`);
    if (video !== null) console.log(path.join(out, name));
  } finally {
    await browser?.close();
    vite.kill();
  }
  if (problems.length > 0) {
    console.error(`The page reported ${problems.length} problem(s):\n${problems.join('\n')}`);
    process.exitCode = 1;
  }
};

await main();
