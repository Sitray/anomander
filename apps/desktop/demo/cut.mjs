// A shorter film from a recording of `record.mjs`, made of whole scenes: the captions change with
// the scenes, so a cut at a scene's start never splits one. It reads the `<name>.scenes.json` that
// `record.mjs` writes beside the MP4 and needs ffmpeg.
//
//   node apps/desktop/demo/cut.mjs <film.mp4> [--scenes computer,background,...] [--out <file>]
//
// The default scenes make the short cut for social feeds, in the film's order: the mark, the chat,
// a tool call that asks, the web search, the task on the computer, the notification and the end.

import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const SHORT = [
  'title',
  'chat',
  'notion',
  'web',
  'computer',
  'background',
  'notch',
  'steps',
  'notify',
  'end',
];

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { scenes: { type: 'string' }, out: { type: 'string' } },
});

const film = positionals[0];
if (film === undefined) {
  console.error('Usage: node apps/desktop/demo/cut.mjs <film.mp4> [--scenes a,b] [--out <file>]');
  process.exit(2);
}
const wanted = values.scenes?.split(',').filter((name) => name !== '') ?? SHORT;
const out = values.out ?? film.replace(/\.mp4$/, '-short.mp4');

/** Each wanted scene's start and end in the film, in the film's order. */
const segmentsOf = ({ seconds, scenes }, names) => {
  const known = scenes.map((scene) => scene.scene);
  const missing = names.filter((name) => !known.includes(name));
  if (missing.length > 0) throw new Error(`the film has no scene ${missing.join(', ')}`);
  return scenes
    .map((scene, index) => ({
      scene: scene.scene,
      start: scene.start,
      end: scenes[index + 1]?.start ?? seconds,
    }))
    .filter((segment) => names.includes(segment.scene));
};

const timeline = JSON.parse(await readFile(film.replace(/\.mp4$/, '.scenes.json'), 'utf8'));
const segments = segmentsOf(timeline, wanted);

const trims = segments.map(
  ({ start, end }, index) => `[0:v]trim=start=${start}:end=${end},setpts=PTS-STARTPTS[s${index}]`,
);
const joined = `${segments.map((_, index) => `[s${index}]`).join('')}concat=n=${segments.length}:v=1:a=0[v]`;

const ffmpeg = spawn(
  'ffmpeg',
  [
    '-y',
    '-loglevel',
    'error',
    '-i',
    film,
    '-filter_complex',
    [...trims, joined].join(';'),
    '-map',
    '[v]',
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '17',
    '-pix_fmt',
    'yuv420p',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-movflags',
    '+faststart',
    out,
  ],
  { stdio: 'inherit' },
);
const code = await new Promise((resolve) => ffmpeg.on('close', resolve));
if (code !== 0) throw new Error(`ffmpeg ended with ${code}`);
const length = segments.reduce((sum, { start, end }) => sum + end - start, 0);
console.log(`${segments.length} scenes, ${length.toFixed(1)} s`);
console.log(path.resolve(out));
