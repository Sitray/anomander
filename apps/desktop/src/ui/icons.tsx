// The window's icons: one 16-unit grid, one 1.5 stroke, round joins. All decorative; the control
// that holds one carries the name.
import type { ReactNode } from 'react';

const Icon = ({ children }: { children: ReactNode }) => (
  <svg
    className="icon"
    viewBox="0 0 16 16"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {children}
  </svg>
);

export const ArrowUpIcon = () => (
  <Icon>
    <path d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25" />
  </Icon>
);

export const PaperclipIcon = () => (
  <Icon>
    <path d="M13.25 7.5 8.1 12.65a3.1 3.1 0 0 1-4.4-4.4l5.5-5.5a2.07 2.07 0 0 1 2.93 2.93L6.7 11.1a1.04 1.04 0 0 1-1.47-1.47L10 4.9" />
  </Icon>
);

export const SlidersIcon = () => (
  <Icon>
    <path d="M2.5 4.75h5M11.5 4.75h2M2.5 11.25h2M8.5 11.25h5" />
    <circle cx="9.5" cy="4.75" r="1.75" />
    <circle cx="6.5" cy="11.25" r="1.75" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Icon>
);

export const ChatIcon = () => (
  <Icon>
    <path d="M2.75 4.5A1.75 1.75 0 0 1 4.5 2.75h7a1.75 1.75 0 0 1 1.75 1.75v5a1.75 1.75 0 0 1-1.75 1.75H7.2L4.25 13.5v-2.3A1.75 1.75 0 0 1 2.75 9.5z" />
  </Icon>
);

export const AlertIcon = () => (
  <Icon>
    <circle cx="8" cy="8" r="5.75" />
    <path d="M8 5v3.5M8 10.9v.1" />
  </Icon>
);

export const PlugIcon = () => (
  <Icon>
    <path d="M6 2.25v3M10 2.25v3M4.25 5.25h7.5v2.5a3.75 3.75 0 0 1-7.5 0zM8 11.5v2.25" />
  </Icon>
);

/** DK-15: a key, for the subscriptions. */
export const KeyIcon = () => (
  <Icon>
    <circle cx="5.25" cy="10.75" r="2.75" />
    <path d="M7.2 8.8 13 3M10.5 5.5l1.75 1.75M12.25 3.75 13.75 5.25" />
  </Icon>
);

/** DK-18: a bookmark, for what ANOMANDER keeps about the principal. */
export const MemoryIcon = () => (
  <Icon>
    <path d="M4.5 2.25h7a.75.75 0 0 1 .75.75v10.75L8 11l-4.25 2.75V3a.75.75 0 0 1 .75-.75z" />
  </Icon>
);

/** DK-17: a receipt, for the expenses. */
export const ReceiptIcon = () => (
  <Icon>
    <path d="M3.75 2.25h8.5v11.5l-2.125-1.25L8 13.75l-2.125-1.25-2.125 1.25zM6 5.5h4M6 8.25h4" />
  </Icon>
);

export const ChevronLeftIcon = () => (
  <Icon>
    <path d="M10 3.5 5.5 8l4.5 4.5" />
  </Icon>
);

export const ChevronRightIcon = () => (
  <Icon>
    <path d="m6 3.5 4.5 4.5L6 12.5" />
  </Icon>
);

export const FileIcon = () => (
  <Icon>
    <path d="M9 2.25H5A1.25 1.25 0 0 0 3.75 3.5v9A1.25 1.25 0 0 0 5 13.75h6a1.25 1.25 0 0 0 1.25-1.25v-7zM9 2.25V5.5h3.25" />
  </Icon>
);

/** DK-21: copies a message. */
export const CopyIcon = () => (
  <Icon>
    <rect x="5.25" y="5.25" width="8" height="8" rx="1.25" />
    <path d="M10.75 5.25V4A1.25 1.25 0 0 0 9.5 2.75H4A1.25 1.25 0 0 0 2.75 4v5.5A1.25 1.25 0 0 0 4 10.75h1.25" />
  </Icon>
);

/** DK-21: a message was copied. */
export const CheckIcon = () => (
  <Icon>
    <path d="M3.25 8.5 6.5 11.75l6.25-7.5" />
  </Icon>
);

/**
 * The app icon's two links, as a status light and as the empty chat's mark: the large link is the
 * daemon, the small one is lit while it runs. The classes keep the names the styles know them by:
 * `mark-ring` is stroked, `mark-dot` is filled, and it opens where the large link passes over it.
 */
export const Mark = ({ size = 16 }: { size?: number }) => (
  <svg
    className="mark"
    viewBox="0 0 16 16"
    width={size}
    height={size}
    aria-hidden="true"
    focusable="false"
  >
    <circle className="mark-ring" cx="6.85" cy="6.85" r="4.9" fill="none" strokeWidth="2" />
    <path
      className="mark-dot"
      d="M7.47 13.14A4.1 4.1 0 1 0 6.84 10.33A3.48 3.48 0 0 0 9.03 9.56A2.3 2.3 0 1 1 9.39 12.64A6.32 6.32 0 0 1 7.47 13.14Z"
    />
  </svg>
);
