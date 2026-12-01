// R-2 AC5 and AC6: the amounts written literally in a message, in the forms `23`, `23,40`,
// `23.40`, `23€`, `23 €` and `€23`, and grouped in thousands (`GROUPED_AMOUNT`). The euro sign is not a digit, so it never changes what a
// number reads as. A number glued to more digits after its decimals (`23.405`) is not an amount.
const LITERAL_AMOUNT = /(?<!\d)(?<!\d[.,])(\d+)(?:[.,](\d{1,2}))?(?!\d|[.,]\d)/g;

// An amount grouped in thousands, as the app writes totals (`1.234,56 €`) and people type them:
// `1.200`, `1,200`, `1 200` (also with a no-break space) and `1.200.000`, the same mark between
// every group of three, then optionally the other mark (`.` or `,`) and one or two decimals.
const GROUPED_AMOUNT =
  /(?<![\d.,])(\d{1,3})([.,\u0020\u00a0\u202f])(\d{3}(?:\2\d{3})*)(?:([.,])(\d{1,2}))?(?!\d|[.,]\d)/gu;

/** `whole` units and the written `decimals` (one or two digits, or none) in cents. */
const toCents = (whole: string, decimals = ''): number =>
  Number(whole) * 100 + (decimals === '' ? 0 : Number(decimals.padEnd(2, '0')));

/** Every amount written literally in `text`, normalized to integer cents, in reading order. */
export const literalAmountsInCents = (text: string): number[] => {
  const found: { at: number; cents: number }[] = [];
  for (const match of text.matchAll(LITERAL_AMOUNT)) {
    found.push({ at: match.index, cents: toCents(match[1] ?? '', match[2]) });
  }
  for (const match of text.matchAll(GROUPED_AMOUNT)) {
    const [, head = '', group = '', rest = '', mark, decimals] = match;
    // The decimals follow the other mark: `1.200,50` and `1,200.50`, never `1,200,50`.
    if (mark !== undefined && mark === group) continue;
    const whole = head + rest.replaceAll(group, '');
    found.push({ at: match.index, cents: toCents(whole, decimals) });
  }
  return found
    .filter(({ cents }) => Number.isSafeInteger(cents))
    .sort((a, b) => a.at - b.at)
    .map(({ cents }) => cents);
};

/** R-2 AC6: code accepts a processor's amount only if the principal wrote it. */
export const isLiteralAmount = (text: string, cents: number): boolean =>
  Number.isSafeInteger(cents) && literalAmountsInCents(text).includes(cents);
