import {
  chmodSync,
  closeSync,
  existsSync,
  fchmodSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import Database from 'better-sqlite3';

// How many backups taken before migrations stay beside the database; older ones are deleted.
export const KEPT_BACKUPS = 3;
// How many daily copies (B5) stay beside it, apart from the ones taken before migrations.
export const KEPT_DAILY_BACKUPS = 7;

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `20261120T153000Z`: the UTC second, sortable as text.
export const stamp = (at: Date): string => `${at.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;

/**
 * Writes a copy of `db` beside its file, as `<file>.backup-v<version>-<yyyymmddThhmmssZ>`, with
 * mode 600 (§16), then deletes all but the `keep` newest files with that name pattern. Returns
 * the backup's path. Throws, leaving no partial copy, when the copy cannot be written. B54: the
 * copy is written as `<name>.partial` and renamed once complete, so a daemon killed meanwhile
 * leaves no file with a backup's name; the next copy deletes what it left.
 */
export const backupDatabase = (
  db: Database.Database,
  fromVersion: number,
  now: Date,
  keep: number = KEPT_BACKUPS,
): string => writeBackup(db, `v${fromVersion}`, 'v\\d+', now, keep);

/**
 * B5: the daily copy, `<file>.backup-daily-<yyyymmddThhmmssZ>`, written as `backupDatabase` writes
 * its own; only daily copies are pruned to the `keep` newest. Throws as `backupDatabase` does.
 */
export const backupDatabaseDaily = (
  db: Database.Database,
  now: Date,
  keep: number = KEPT_DAILY_BACKUPS,
): string => writeBackup(db, 'daily', 'daily', now, keep);

/**
 * Whether a daily copy of `db` stamped on the UTC day of `now` is already beside it. A copy
 * stamped after `now`, by a clock that was once ahead, does not count (B52): it would otherwise
 * stand for a real day that never got its copy.
 */
export const hasDailyBackupOn = (db: Database.Database, now: Date): boolean => {
  const at = stamp(now);
  const day = at.slice(0, 8);
  const pattern = namePattern(basename(db.name), 'daily');
  return readdirSync(dirname(db.name)).some((name) => {
    const stamped = pattern.exec(name)?.[1];
    return stamped?.startsWith(day) && stamped <= at;
  });
};

// `<file>.backup-<label>-<stamp>[-n]`, where `label` matches the regular expression `labels`.
const namePattern = (file: string, labels: string): RegExp =>
  new RegExp(`^${escapeRegExp(file)}\\.backup-(?:${labels})-(\\d{8}T\\d{6}Z)(?:-(\\d+))?$`);

// Every kind of copy: taken before migrations (`v<n>`) and daily.
const ANY_BACKUP = 'v\\d+|daily';

/**
 * R-23 AC7: one or more backup copies kept what an erase took from the
 * database. The database itself was erased; each copy that failed was left exactly as it was. The
 * message names how many copies failed and their error codes, never a path, which may name the
 * principal.
 */
export class BackupsNotErasedError extends Error {
  // Plain fields: Node strips types for the scripts and refuses parameter properties.
  /** How many copies were left as they were. */
  readonly failed: number;
  /** How many copies there were; `null` when the folder could not be listed. */
  readonly copies: number | null;
  /** How many copies were erased but could not be vacuumed or set to mode 600 afterwards. */
  readonly unfinished: number;

  constructor(
    failed: number,
    copies: number | null,
    reasons: readonly string[],
    unfinished: readonly string[] = [],
  ) {
    const parts = [
      ...(failed > 0
        ? [
            `not to ${failed} of ${copies} backup copies (${reasons.join(', ')}); ` +
              'they were left as they were',
          ]
        : []),
      ...(unfinished.length > 0
        ? [
            `${unfinished.length} of ${copies} backup copies, erased, could not be vacuumed or ` +
              `set to mode 600 afterwards (${unfinished.join(', ')}); their freed pages may still ` +
              'hold what was erased',
          ]
        : []),
    ];
    super(
      copies === null
        ? 'the erase was applied to the database but its backup copies could not be listed ' +
            `(${reasons.join(', ')}); none was erased`
        : `the erase was applied to the database but ${parts.join('; and ')}`,
    );
    this.name = 'BackupsNotErasedError';
    this.failed = failed;
    this.copies = copies;
    this.unfinished = unfinished.length;
  }
}

/**
 * R-23 AC7: applies `erase`, the same erase the database just had, to every
 * backup copy beside it, daily and taken before migrations, so what a forget erases survives in no
 * copy while the copies stay recovery points. Each copy is first opened read-only and asked
 * `needs`: a copy with nothing to erase is never written, nor its mode changed. Otherwise `erase`
 * gets it open with the pragmas the database runs with (`secure_delete` among them); both must
 * touch only the tables the copy has, as a copy taken before a migration may lack some
 * (`hasTable`). The erased copy is then vacuumed, so its freed pages are gone, and set to mode 600.
 * A leftover `.partial` (B54), never a backup but maybe holding the text, is deleted first. A copy
 * that cannot be opened or erased is left as it was, never deleted or truncated; the others are
 * still erased, and then `BackupsNotErasedError` is thrown. Synchronous from start to end, as every
 * copy is written, so no backup of this process is taken meanwhile; the daemon lock keeps any other
 * daemon away. An in-memory database has no copies.
 */
export const eraseInBackups = (db: Database.Database, copyErase: CopyErase): void => {
  if (db.memory) return;
  const folder = dirname(db.name);
  const pattern = namePattern(basename(db.name), ANY_BACKUP);
  // A raw file-system error names the folder, which may name the principal: only its code.
  let reasons: string[];
  let copies: string[];
  try {
    // A leftover `.partial` that cannot be deleted may hold the text: it counts as not erased.
    reasons = removePartials(folder, pattern);
    copies = readdirSync(folder).filter((name) => pattern.test(name));
  } catch (error) {
    throw new BackupsNotErasedError(1, null, [errorCode(error)]);
  }
  const total = copies.length + reasons.length;
  const unfinished: string[] = [];
  for (const name of copies) {
    try {
      eraseInCopy(join(folder, name), copyErase);
    } catch (error) {
      if (error instanceof ErasedUnfinished) unfinished.push(errorCode(error.cause));
      else reasons.push(errorCode(error));
    }
  }
  if (reasons.length > 0 || unfinished.length > 0) {
    throw new BackupsNotErasedError(reasons.length, total, reasons, unfinished);
  }
};

/** How `eraseInBackups` erases one copy. */
export interface CopyErase {
  /** Whether the copy, open read-only, holds anything to erase. */
  needs: (copy: Database.Database) => boolean;
  /** The erase, on the copy open for writing. */
  erase: (copy: Database.Database) => void;
}

/** Whether the database, maybe a copy taken by an older schema, has the table `name`. */
export const hasTable = (db: Database.Database, name: string): boolean =>
  db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !==
  undefined;

// The copy is opened as `openDatabase` runs the database, keeping its own journal mode.
const openCopy = (file: string, readonly: boolean): Database.Database => {
  const copy = new Database(file, { fileMustExist: true, readonly });
  try {
    copy.pragma('foreign_keys = ON');
    copy.pragma('recursive_triggers = ON');
    copy.pragma('secure_delete = ON');
    return copy;
  } catch (error) {
    copy.close();
    throw error;
  }
};

const eraseInCopy = (file: string, { needs, erase }: CopyErase): void => {
  // `null` when the read-only look failed: a copy left with a hot journal by a daemon stopped
  // while erasing it can only be rolled back by a writer, so the writer decides.
  let needed: boolean | null;
  let unvacuumed = false;
  try {
    const reading = openCopy(file, true);
    try {
      needed = needs(reading);
      unvacuumed = reading.pragma('freelist_count', { simple: true }) !== 0;
    } finally {
      reading.close();
    }
  } catch {
    needed = null;
  }
  if (needed === false) {
    // An erase whose VACUUM or mode 600 failed (`ErasedUnfinished`) is finished by the next one,
    // the retry its error invites, though nothing is left there to erase.
    if (unvacuumed) finish(file, true);
    else if (!isPrivate(file)) finish(file, false);
    return;
  }
  const copy = openCopy(file, false);
  try {
    if (needed !== true && !needs(copy)) return;
    erase(copy);
  } finally {
    copy.close();
  }
  // Committed: a failure from here on leaves the copy erased, not as it was.
  finish(file, true);
};

/** Vacuums the copy when asked, then sets its mode to 600; a failure is `ErasedUnfinished`. */
const finish = (file: string, vacuum: boolean): void => {
  try {
    if (vacuum) {
      const copy = openCopy(file, false);
      try {
        copy.exec('VACUUM');
      } finally {
        copy.close();
      }
    }
    chmodSync(file, 0o600);
  } catch (error) {
    throw new ErasedUnfinished(error);
  }
};

/** Whether only the owner can read the copy; always so on Windows, where modes do not apply. */
const isPrivate = (file: string): boolean =>
  process.platform === 'win32' || (statSync(file).mode & 0o077) === 0;

// A copy whose erase committed but whose VACUUM or mode 600 then failed, with that failure.
class ErasedUnfinished extends Error {
  constructor(cause: unknown) {
    super('erased, but not vacuumed or set to mode 600', { cause });
  }
}

// SQLite's or the file system's code (`SQLITE_NOTADB`, `EACCES`), else the error's name.
const errorCode = (error: unknown): string => {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string') return code;
  return error instanceof Error ? error.name : 'unknown';
};

const writeBackup = (
  db: Database.Database,
  label: string,
  labels: string,
  now: Date,
  keep: number,
): string => {
  const folder = dirname(db.name);
  const file = basename(db.name);
  const pattern = namePattern(file, labels);
  removePartials(folder, pattern);
  const base = `${file}.backup-${label}-${stamp(now)}`;
  // A second start within the same second gets `-1`, `-2`, … rather than failing, and so does a
  // name whose leftover `.partial` could not be deleted.
  let target = join(folder, base);
  const taken = (name: string) => existsSync(name) || existsSync(`${name}${PARTIAL}`);
  for (let n = 1; taken(target); n += 1) target = join(folder, `${base}-${n}`);
  const partial = `${target}${PARTIAL}`;
  // Created empty with mode 600 first, so the copy is never readable by others.
  const handle = openSync(partial, 'wx', 0o600);
  try {
    fchmodSync(handle, 0o600);
  } finally {
    closeSync(handle);
  }
  try {
    db.prepare('VACUUM INTO ?').run(partial);
    renameSync(partial, target);
  } catch (error) {
    for (const suffix of LEFT_BESIDE) rmSync(`${partial}${suffix}`, { force: true });
    throw error;
  }
  prune(folder, pattern, keep, basename(target), stamp(now));
  return target;
};

// B54: what a copy is written as until it is complete; never a backup's name (`namePattern`).
const PARTIAL = '.partial';

// What SQLite leaves beside a `.partial` that `VACUUM INTO` was writing: its rollback journal.
const LEFT_BESIDE = ['', '-journal'];

// The `.partial` files, and their journals, a daemon killed while copying left, of these copies of
// this database only. A failure to delete one does not stop the copy: it never counts as a backup.
// Returns the error codes of those it could not delete.
const removePartials = (folder: string, pattern: RegExp): string[] => {
  const leftover = (name: string) =>
    LEFT_BESIDE.some((suffix) => {
      const end = `${PARTIAL}${suffix}`;
      return name.endsWith(end) && pattern.test(name.slice(0, -end.length));
    });
  const failures: string[] = [];
  for (const name of readdirSync(folder)) {
    if (!leftover(name)) continue;
    try {
      rmSync(join(folder, name), { force: true });
    } catch (error) {
      // Left for the next copy to delete.
      failures.push(errorCode(error));
    }
  }
  return failures;
};

// Only files named exactly as backups of this database are ever deleted, never `written`, the one
// just made, and never more than the usual number: all but the `keep - 1` newest of the others.
// B52: copies stamped after `now` go first, oldest-stamped first: either a clock that was once ahead
// stamped them, and sorted by stamp they would outlive every real copy, or the clock is now behind
// and they are the real history, which then loses one copy per run, as it would anyway. A failure
// to delete an old backup does not stop the start.
const prune = (
  folder: string,
  pattern: RegExp,
  keep: number,
  written: string,
  now: string,
): void => {
  const found = readdirSync(folder)
    .map((name) => ({ name, match: pattern.exec(name) }))
    .filter((entry) => entry.match !== null && entry.name !== written)
    .map(({ name, match }) => {
      const at = match?.[1] ?? '';
      return { name, at, ahead: at > now, n: Number(match?.[2] ?? 0) };
    })
    .sort((a, b) =>
      a.ahead !== b.ahead ? (a.ahead ? -1 : 1) : a.at === b.at ? a.n - b.n : a.at < b.at ? -1 : 1,
    );
  for (const { name } of found.slice(0, Math.max(0, found.length - (keep - 1)))) {
    try {
      rmSync(join(folder, name), { force: true });
    } catch {
      // Left for the next start to delete.
    }
  }
};
