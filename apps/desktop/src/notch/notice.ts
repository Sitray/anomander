// The notice from the notch: a black pill that drops out of the notch when ANOMANDER's work ends,
// says so, and retracts into it. While the work goes on only the menu bar icon shows it. The shell
// owns the window and tells this page what to show (`src-tauri/src/notch.rs`); the page owns the
// motion (`notch.css`). One element, no React.

import { perLocale } from '@anomander/protocol';

/** `Say` of `notch.rs`. */
export type Say = 'nothing' | 'done';

/**
 * `State` of `notch.rs`: `bar` is the menu bar's height the pill covers, 0 when it hangs under it;
 * `floating` is a screen with no notch or menu bar to hang from (Windows), where the pill floats
 * just below the top edge, rounded all round.
 */
export interface NoticeState {
  say: Say;
  bar: number;
  floating: boolean;
}

/**
 * The notice's words, in the window's language (`../locale.ts`). The mark says who; the label
 * says what. "ANOMANDER ha terminado" is wider than the pill, so the mark stands for the name.
 */
export const noticeText = perLocale<Record<'brand' | Exclude<Say, 'nothing'> | 'open', string>>({
  es: {
    brand: 'ANOMANDER',
    done: 'Ha terminado',
    open: 'Abrir el chat de ANOMANDER',
  },
  en: {
    brand: 'ANOMANDER',
    done: 'Finished',
    open: 'Open the ANOMANDER chat',
  },
});

export interface Notice {
  show(state: NoticeState): void;
}

// The two interlaced links of the logo (`src-tauri/icons/icon.svg`), in one colour.
const MARK = `<svg class="mark" viewBox="0 0 16 16" width="14" height="14" role="img" aria-label="${noticeText.brand}" focusable="false">
  <path fill="currentColor" d="M12.75 6.78A5.9 5.9 0 1 0 12.13 9.48A1.88 1.88 0 0 0 9.85 9.34A3.9 3.9 0 1 1 10.72 6.38A4.52 4.52 0 0 1 12.75 6.78Z" />
  <path fill="currentColor" d="M7.47 13.14A4.1 4.1 0 1 0 6.84 10.33A3.48 3.48 0 0 0 9.03 9.56A2.3 2.3 0 1 1 9.39 12.64A6.32 6.32 0 0 1 7.47 13.14Z" />
</svg>`;

/**
 * Mounts the pill in `root`, retracted. `onOpen` runs when the principal clicks it: the window
 * takes no focus, so a click is the only input it ever gets.
 */
export function mountNotice(root: HTMLElement, onOpen: () => void): Notice {
  root.innerHTML = `<button class="pill" type="button" data-up="false" data-floating="false" aria-label="${noticeText.open}" style="--bar: 0px">
  <span class="pill-body">
    ${MARK}
    <span class="label" role="status" aria-live="polite"></span>
  </span>
</button>`;
  const pill = root.querySelector<HTMLButtonElement>('.pill');
  const label = root.querySelector<HTMLSpanElement>('.label');
  if (pill === null || label === null) throw new Error('the notice did not mount');
  pill.addEventListener('click', onOpen);

  return {
    show({ say, bar, floating }) {
      pill.style.setProperty('--bar', `${bar}px`);
      pill.dataset.floating = String(floating);
      if (say === 'nothing') {
        // The words stay while the pill retracts: it leaves saying what it said.
        pill.dataset.up = 'false';
        return;
      }
      label.textContent = noticeText[say];
      if (pill.dataset.up !== 'true') {
        // Painted once as a narrow drop at the notch, then up: so it grows, not jumps.
        pill.dataset.up = 'start';
        void pill.offsetWidth;
        pill.dataset.up = 'true';
      }
    },
  };
}
