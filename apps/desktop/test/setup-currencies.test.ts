import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { WITHOUT_CENTS } from '@anomander/protocol';
import { describe, expect, it } from 'vitest';

// B74 (DK-25 AC6): the shell refuses a currency without two decimals by a list of its own
// (`WITHOUT_CENTS` in `src-tauri/src/setup.rs`), since Rust has no `Intl`. The window and the
// daemon decide it with `hasCents`, from `WITHOUT_CENTS` in the protocol; the two lists must be
// equal, or the shell stores a currency the daemon refuses to start with, or refuses one the
// window offers. The protocol's list is fixed because ICU versions disagree (`PKR`).
const setup = readFileSync(resolve(import.meta.dirname, '../src-tauri/src/setup.rs'), 'utf8');

/** The codes of `WITHOUT_CENTS`, as the Rust source writes them. */
const withoutCents = (): string[] => {
  const list = /const WITHOUT_CENTS: &\[&str\] = &\[([^\]]*)\];/.exec(setup)?.[1];
  if (list === undefined) throw new Error('setup.rs no longer has WITHOUT_CENTS');
  return [...list.matchAll(/"([A-Z]{3})"/g)].map(([, code]) => code as string);
};

describe("the shell's currencies without cents", () => {
  it("are exactly the protocol's, the list the window and the daemon refuse by", () => {
    expect(withoutCents()).toEqual([...WITHOUT_CENTS]);
  });

  it("hold every currency this runtime's Intl writes without two decimals", () => {
    const decimals = (code: string) =>
      new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
        .maximumFractionDigits;
    const without = Intl.supportedValuesOf('currency').filter((code) => decimals(code) !== 2);
    expect(without.filter((code) => !WITHOUT_CENTS.has(code))).toEqual([]);
  });
});
