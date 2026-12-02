import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BackupsNotErasedError,
  backupDatabase,
  backupDatabaseDaily,
} from '../../src/store/backup.ts';
import {
  forgetConversation,
  recordMessages,
  storedConversation,
} from '../../src/store/conversation.ts';
import { applyMigrations, MIGRATIONS_DIR, openDatabase } from '../../src/store/database.ts';
import {
  forgetMemories,
  forgetMemoryAndItsTurns,
  listMemories,
  saveMemory,
} from '../../src/store/memory.ts';

// R-23 AC7: forgetting a memory and erasing the conversation apply the same
// erasure to every backup copy beside the database, daily and pre-migration, so "erased for real"
// holds there too and the copies stay usable recovery points.

const AT = '2026-11-24T10:00:00.000Z';
const SECRET = 'zorblaxquuxmarker';

let scratch: string;
let path: string;
let db: Database.Database;

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'anomander-forget-backups-'));
  path = join(scratch, 'anomander.db');
  db = openDatabase(path);
  applyMigrations(db);
});

afterEach(() => {
  db.close();
  rmSync(scratch, { recursive: true, force: true });
});

const remember = (on: Database.Database, text: string, quote: string, source: string): number =>
  saveMemory(on, {
    text,
    quote,
    said: true,
    confidence: 0.9,
    message: quote,
    source,
    replaces: null,
    receivedAt: AT,
    now: AT,
  });

/** A principal's message and the reply it got. */
const turn = (on: Database.Database, said: string, replied: string): void => {
  recordMessages(on, [
    { from: 'principal', door: 'app', text: said, buttons: [], channelRef: null, at: AT },
    { from: 'anomander', door: 'app', text: replied, buttons: [], channelRef: null, at: AT },
  ]);
};

/** A daily copy and a pre-migration copy of the database as it is now. */
const backUp = (): string[] => [
  backupDatabaseDaily(db, new Date('2026-11-23T03:00:00Z')),
  backupDatabase(db, 9, new Date('2026-11-22T03:00:00Z')),
];

/** Reads a backup copy, read-only, and closes it. */
const inCopy = <T>(file: string, read: (copy: Database.Database) => T): T => {
  const copy = new Database(file, { readonly: true, fileMustExist: true });
  try {
    return read(copy);
  } finally {
    copy.close();
  }
};

const memoriesIn = (file: string) => inCopy(file, (copy) => listMemories(copy));
const textsIn = (file: string) =>
  inCopy(file, (copy) => storedConversation(copy, 500).map(({ text }) => text));
const statusIn = (file: string, id: number) =>
  inCopy(
    file,
    (copy) =>
      copy
        .prepare<[number], { status: string }>('SELECT status FROM assertions WHERE id = ?')
        .get(id)?.status,
  );
const searchedIn = (file: string, term: string) =>
  inCopy(file, (copy) =>
    copy
      .prepare<[string], { rowid: number }>(
        'SELECT rowid FROM memory_search WHERE memory_search MATCH ?',
      )
      .all(term),
  );
const holdsSecret = (file: string): boolean =>
  [file, `${file}-journal`, `${file}-wal`].some(
    (name) => existsSync(name) && readFileSync(name).includes(SECRET),
  );
const modeOf = (file: string): number => statSync(file).mode & 0o777;
// File modes are POSIX: Windows has none to check.
const POSIX = process.platform !== 'win32';
const expectMode = (file: string, mode: number): void => {
  if (POSIX) expect(modeOf(file)).toBe(mode);
};
// Root reads a file of mode 000 anyway, and Windows has no such mode.
const noModeZero = process.getuid?.() === 0 || !POSIX;
const categoriesIn = (file: string) =>
  inCopy(file, (copy) => copy.prepare('SELECT * FROM categories ORDER BY id').all());

describe('forgetting a memory erases it in every backup copy', () => {
  it('a confirmed forget erases its text in the daily and the pre-migration copies', () => {
    const kept = remember(db, 'Es vegetariano', 'soy vegetariano', 'telegram:1');
    const forgotten = remember(db, `Su clave es ${SECRET}`, `mi clave ${SECRET}`, 'telegram:2');
    const copies = backUp();
    const categories = categoriesIn(copies[0] ?? '');
    for (const copy of copies) expect(holdsSecret(copy)).toBe(true);

    expect(forgetMemories(db, [forgotten])).toEqual([forgotten]);

    for (const copy of copies) {
      expect(memoriesIn(copy)).toEqual([{ id: kept, text: 'Es vegetariano', mode: 'declared' }]);
      expect(statusIn(copy, forgotten)).toBe('expired');
      expect(searchedIn(copy, SECRET)).toEqual([]);
      expect(holdsSecret(copy)).toBe(false);
      expect(categoriesIn(copy)).toEqual(categories);
      expectMode(copy, 0o600);
    }
  });

  it('"Olvidar" in Memoria erases it and only the turns that say it in every copy', () => {
    const forgotten = remember(db, `Su clave es ${SECRET}`, `mi clave es ${SECRET}`, 'telegram:2');
    turn(db, `mi clave es ${SECRET}`, 'Lo recordaré.');
    turn(db, '¿cuánto gasté ayer?', '12 €');
    const copies = backUp();

    expect(forgetMemoryAndItsTurns(db, forgotten)).toBe(true);

    for (const copy of copies) {
      expect(memoriesIn(copy)).toEqual([]);
      expect(statusIn(copy, forgotten)).toBe('expired');
      expect(textsIn(copy)).toEqual(['¿cuánto gasté ayer?', '12 €']);
      expect(holdsSecret(copy)).toBe(false);
      expectMode(copy, 0o600);
    }
  });

  it('"Olvidar" erases the turns that say it from a copy taken before the memory was saved', () => {
    turn(db, `mi clave es ${SECRET}`, 'Anotado.');
    turn(db, '¿cuánto gasté ayer?', '12 €');
    const [daily] = backUp() as [string, string];
    const forgotten = remember(db, `Su clave es ${SECRET}`, `mi clave es ${SECRET}`, 'telegram:2');
    expect(memoriesIn(daily)).toEqual([]);
    expect(holdsSecret(daily)).toBe(true);

    expect(forgetMemoryAndItsTurns(db, forgotten)).toBe(true);

    expect(textsIn(daily)).toEqual(['¿cuánto gasté ayer?', '12 €']);
    expect(holdsSecret(daily)).toBe(false);
  });

  it('leaves a copy alone whose memory of that id is another one (a restored older database)', () => {
    const other = join(scratch, 'other.db');
    const restored = openDatabase(other);
    applyMigrations(restored);
    const theirs = remember(restored, 'Le gusta el té', 'me gusta el té', 'telegram:99');
    restored.close();
    const ours = remember(db, `Su clave es ${SECRET}`, `mi clave ${SECRET}`, 'telegram:2');
    expect(ours).toBe(theirs);
    const copy = `${path}.backup-daily-20261123T030000Z`;
    copyFileSync(other, copy);
    chmodSync(copy, 0o600);

    forgetMemories(db, [ours]);

    expect(memoriesIn(copy)).toEqual([{ id: theirs, text: 'Le gusta el té', mode: 'declared' }]);
  });

  it('deletes a leftover .partial copy, which may hold the text', () => {
    const forgotten = remember(db, `Su clave es ${SECRET}`, `mi clave ${SECRET}`, 'telegram:2');
    const partial = `${path}.backup-daily-20261123T030000Z.partial`;
    db.prepare('VACUUM INTO ?').run(partial);

    forgetMemories(db, [forgotten]);

    expect(existsSync(partial)).toBe(false);
  });
});

describe('erasing the conversation erases it in every backup copy', () => {
  it('empties the conversation of each copy and keeps its memories', () => {
    const kept = remember(db, 'Es vegetariano', 'soy vegetariano', 'telegram:1');
    turn(db, `mi clave es ${SECRET}`, 'Anotado.');
    const copies = backUp();

    forgetConversation(db);

    for (const copy of copies) {
      expect(textsIn(copy)).toEqual([]);
      expect(memoriesIn(copy)).toEqual([{ id: kept, text: 'Es vegetariano', mode: 'declared' }]);
      expect(holdsSecret(copy)).toBe(false);
      expectMode(copy, 0o600);
    }
  });
});

describe('a backup copy taken by an older schema', () => {
  /** A database migrated up to `last` only, then to the end, so a pre-migration copy of it stays. */
  const upgradedFrom = (last: string, before?: (old: Database.Database) => void): string => {
    db.close();
    rmSync(path);
    const older = join(scratch, 'older-migrations');
    mkdirSync(older);
    for (const file of readdirSync(MIGRATIONS_DIR).filter((name) => name <= last)) {
      copyFileSync(join(MIGRATIONS_DIR, file), join(older, file));
    }
    db = openDatabase(path);
    applyMigrations(db, older);
    before?.(db);
    applyMigrations(db, MIGRATIONS_DIR, { now: () => new Date('2026-11-20T03:00:00Z') });
    const copy = readdirSync(scratch).find((name) => name.includes('.backup-v'));
    if (copy === undefined) throw new Error('no pre-migration copy was taken');
    return join(scratch, copy);
  };

  it('without memories or a conversation is left as it was by every erase', () => {
    const copy = upgradedFrom('0003_ai_budget.sql');
    const bytes = readFileSync(copy);
    const forgotten = remember(db, `Su clave es ${SECRET}`, `mi clave ${SECRET}`, 'telegram:2');
    turn(db, `mi clave ${SECRET}`, 'Anotado.');

    expect(forgetMemoryAndItsTurns(db, forgotten)).toBe(true);
    expect(forgetMemories(db, [forgotten])).toEqual([]);
    expect(forgetConversation(db)).toBe(0);

    expect(readFileSync(copy).equals(bytes)).toBe(true);
    expect(inCopy(copy, (old) => old.pragma('integrity_check', { simple: true }))).toBe('ok');
  });

  it('with memories but no conversation gets the memory erased', () => {
    let forgotten = 0;
    const copy = upgradedFrom('0008_action_history.sql', (old) => {
      forgotten = remember(old, `Su clave es ${SECRET}`, `mi clave ${SECRET}`, 'telegram:2');
    });
    expect(holdsSecret(copy)).toBe(true);

    expect(forgetMemoryAndItsTurns(db, forgotten)).toBe(true);

    expect(memoriesIn(copy)).toEqual([]);
    expect(statusIn(copy, forgotten)).toBe('expired');
    expect(holdsSecret(copy)).toBe(false);
    expectMode(copy, 0o600);
  });
});

describe('a backup copy that cannot be erased', () => {
  it.skipIf(noModeZero)(
    'fails the erase without naming the file, keeps the copy, and is erased on a retry',
    () => {
      const forgotten = remember(db, `Su clave es ${SECRET}`, `mi clave ${SECRET}`, 'telegram:2');
      const [daily, premigration] = backUp() as [string, string];
      chmodSync(daily, 0o000);

      let failure: unknown;
      try {
        forgetMemories(db, [forgotten]);
      } catch (error) {
        failure = error;
      }

      expect(failure).toBeInstanceOf(Error);
      const message = (failure as Error).message;
      expect(message).toContain('1 of 2 backup copies');
      expect(message).not.toContain(scratch);
      // The live database and the other copy are erased; the failed copy is kept as it was.
      expect(listMemories(db)).toEqual([]);
      expect(holdsSecret(premigration)).toBe(false);
      chmodSync(daily, 0o600);
      expect(holdsSecret(daily)).toBe(true);

      // B55: a "Sí" pressed again forgets nothing live but reaches the copy.
      expect(forgetMemories(db, [forgotten])).toEqual([]);
      expect(holdsSecret(daily)).toBe(false);
      expect(memoriesIn(daily)).toEqual([]);
    },
  );

  it('fails erasing the conversation when a copy is not a database, which is left untouched', () => {
    turn(db, `mi clave es ${SECRET}`, 'Anotado.');
    const [daily] = backUp() as [string, string];
    const broken = `${path}.backup-daily-20261121T030000Z`;
    writeFileSync(broken, 'not a database', { mode: 0o600 });

    expect(() => forgetConversation(db)).toThrow(/1 of 3 backup copies/);

    expect(readFileSync(broken, 'utf8')).toBe('not a database');
    expect(textsIn(daily)).toEqual([]);
    expect(storedConversation(db, 10)).toEqual([]);
  });
});

describe('copies that are damaged, unreadable or left alone', () => {
  it.skipIf(noModeZero)(
    'a truncated copy, one of mode 000 and a folder under a backup name stay as they were',
    () => {
      const forgotten = remember(db, `Su clave es ${SECRET}`, `mi clave ${SECRET}`, 'telegram:2');
      for (let i = 0; i < 200; i += 1) turn(db, `mensaje ${i} ${SECRET} ${'x'.repeat(200)}`, 'Ok.');
      const good = backupDatabaseDaily(db, new Date('2026-11-23T03:00:00Z'));
      const full = readFileSync(good);
      const truncated = `${path}.backup-daily-20261122T030000Z`;
      writeFileSync(truncated, full.subarray(0, Math.floor(full.length / 3)), { mode: 0o600 });
      const unreadable = `${path}.backup-daily-20261121T030000Z`;
      writeFileSync(unreadable, full, { mode: 0o600 });
      chmodSync(unreadable, 0o000);
      const folder = `${path}.backup-v8-20261120T030000Z`;
      mkdirSync(folder);
      const cut = readFileSync(truncated);

      let failure: unknown;
      try {
        forgetMemories(db, [forgotten]);
      } catch (error) {
        failure = error;
      }
      expect(() => forgetConversation(db)).toThrow(/backup copies/);

      expect((failure as Error).message).not.toContain(scratch);
      expect(readFileSync(truncated).equals(cut)).toBe(true);
      expectMode(unreadable, 0o000);
      chmodSync(unreadable, 0o600);
      expect(readFileSync(unreadable).equals(full)).toBe(true);
      expect(statSync(folder).isDirectory()).toBe(true);
      expect(holdsSecret(good)).toBe(false);
      expect(holdsSecret(path)).toBe(false);
    },
  );

  it('a read-only copy with nothing to erase is neither written nor made writable', () => {
    const [daily] = backUp() as [string, string];
    chmodSync(daily, 0o400);
    const bytes = readFileSync(daily);

    expect(forgetConversation(db)).toBe(0);

    expectMode(daily, 0o400);
    expect(readFileSync(daily).equals(bytes)).toBe(true);
    chmodSync(daily, 0o600);
  });
});

describe('a copy left mid-write and failures around the copies', () => {
  it('a copy with a hot journal, left by a daemon stopped mid-write, is recovered and erased', () => {
    turn(db, `mi clave es ${SECRET}`, 'Anotado.');
    for (let i = 0; i < 200; i += 1) turn(db, `mensaje ${i} ${'x'.repeat(400)}`, 'Ok.');
    const [daily] = backUp() as [string, string];
    const crashed = `${path}.backup-daily-20261120T030000Z`;
    // A write transaction whose pages spilled into the file, copied with its journal before it
    // ended, as a daemon killed while erasing a copy leaves it.
    const writing = new Database(daily);
    writing.pragma('cache_size = 1');
    writing.exec('BEGIN IMMEDIATE');
    writing.exec("UPDATE conversation SET text = text || ' cambiado'");
    copyFileSync(daily, crashed);
    copyFileSync(`${daily}-journal`, `${crashed}-journal`);
    writing.exec('ROLLBACK');
    writing.close();

    forgetConversation(db);

    expect(existsSync(`${crashed}-journal`)).toBe(false);
    expect(textsIn(crashed)).toEqual([]);
    expect(holdsSecret(crashed)).toBe(false);
    expect(inCopy(crashed, (copy) => copy.pragma('integrity_check', { simple: true }))).toBe('ok');
  });

  it('a .partial that cannot be deleted fails the erase without a path, and the copies are erased', () => {
    turn(db, `mi clave es ${SECRET}`, 'Anotado.');
    const [daily, premigration] = backUp() as [string, string];
    const partial = `${path}.backup-daily-20261123T040000Z.partial`;
    mkdirSync(partial);
    writeFileSync(join(partial, 'inside'), 'x');

    let failure: unknown;
    try {
      forgetConversation(db);
    } catch (error) {
      failure = error;
    }

    expect(failure).toBeInstanceOf(BackupsNotErasedError);
    expect((failure as Error).message).not.toContain(scratch);
    expect(textsIn(daily)).toEqual([]);
    expect(textsIn(premigration)).toEqual([]);
    expect(storedConversation(db, 10)).toEqual([]);
  });

  // A folder of mode 300 is listable by root, and Windows has no such mode.
  it.skipIf(noModeZero)('a folder that cannot be listed fails the erase without a path', () => {
    turn(db, `mi clave es ${SECRET}`, 'Anotado.');
    backUp();
    chmodSync(scratch, 0o300);

    let failure: unknown;
    try {
      forgetConversation(db);
    } catch (error) {
      failure = error;
    } finally {
      chmodSync(scratch, 0o700);
    }

    expect(failure).toBeInstanceOf(BackupsNotErasedError);
    expect((failure as Error).message).not.toContain(scratch);
    expect(storedConversation(db, 10)).toEqual([]);
  });

  it('"Olvidar" in Memoria fails after erasing the memory and its turns from the database', () => {
    const forgotten = remember(db, `Su clave es ${SECRET}`, `mi clave es ${SECRET}`, 'telegram:2');
    turn(db, `mi clave es ${SECRET}`, 'Lo recordaré.');
    turn(db, '¿cuánto gasté ayer?', '12 €');
    writeFileSync(`${path}.backup-daily-20261121T030000Z`, 'not a database');

    expect(() => forgetMemoryAndItsTurns(db, forgotten)).toThrow(BackupsNotErasedError);

    expect(listMemories(db)).toEqual([]);
    expect(storedConversation(db, 10).map(({ text }) => text)).toEqual([
      '¿cuánto gasté ayer?',
      '12 €',
    ]);
    expect(holdsSecret(path)).toBe(false);
  });
});
