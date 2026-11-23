// The notch window of the demo: the real page (`src/notch/main.ts`) with the shell mocked. The
// stage tells it what to show with the same event the shell emits (`notch://state`).
import '../src/locale.ts';
import { emit } from '@tauri-apps/api/event';
import { mockIPC } from '@tauri-apps/api/mocks';
import type { NoticeState } from '../src/notch/notice.ts';

mockIPC(
  (command) => {
    if (command === 'reveal') return undefined;
    throw `unknown command: ${command}`;
  },
  { shouldMockEvents: true },
);

await import('../src/notch/main.ts');

declare global {
  interface Window {
    /** What the stage calls in place of `notch.rs`. */
    demoNotch?: (state: NoticeState) => void;
  }
}

window.demoNotch = (state) => void emit('notch://state', state);
