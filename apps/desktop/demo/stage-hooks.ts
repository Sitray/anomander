// What the app's mocked shell asks of the stage around it: the stage plays the Mac.
import type { ComputerAction } from '@anomander/protocol';
import type { TargetName } from './fake-data.ts';

export interface StageHooks {
  /** `capture_screen`: the screen as it is now, as a base64 JPEG; the app goes away first. */
  capture(keepHidden: boolean): Promise<string>;
  /** `perform_action`: performs `action` on the stage's Mac and answers with the screen after it. */
  perform(action: ComputerAction): Promise<string>;
  /** `reveal`: the app comes back. */
  reveal(): void;
  /** `set_thinking` and `set_task_running`: the two signals the menu bar and the notch follow. */
  working(signal: 'thinking' | 'task', on: boolean): void;
  /** `notify_reply`: the answer as a notification, unless the chat is in front. */
  notify(text: string): void;
  /** Where a control of the mail app is on the screen, from 0 to 1000 across it. */
  pointOf(target: TargetName): { x: number; y: number };
  /** `connect_subscription`: the browser opens on the account's sign-in page; resolves once signed in. */
  signIn(account: string): Promise<void>;
}

declare global {
  interface Window {
    demoStage?: StageHooks;
  }
}
