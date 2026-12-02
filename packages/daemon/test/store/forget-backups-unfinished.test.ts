import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackupsNotErasedError, backupDatabaseDaily } from '../../src/store/backup.ts';
import { applyMigrations, openDatabase } from '../../src/store/database.ts';
import { forgetMemories, saveMemory } from '../../src/store/memory.ts';

// R-23 AC7: a copy whose erase was committed but whose mode could not be set afterwards is not
// reported as left as it was. Setting the mode is made to fail here, as nothing else can make it
// fail on demand once the erase committed.
let failChmod = false;
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return {
    ...fs,
    chmodSync: (...args: Parameters<typeof fs.chmodSync>) => {
      if (failChmod) throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' });
      return fs.chmodSync(...args);
    },
  };
});

const AT = '2026-11-24T10:00:00.000Z';
const SECRET = 'zorblaxquuxmarker';

let scratch: string;
let db: Database.Database;

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'anomander-forget-unfinished-'));
  db = openDatabase(join(scratch, 'anomander.db'));
  applyMigrations(db);
});

afterEach(() => {
  failChmod = false;
  db.close();
  rmSync(scratch, { recursive: true, force: true });
});

describe('a copy erased whose mode cannot be set afterwards', () => {
  it('is reported as erased but unfinished, never as left as it was, and without a path', () => {
    const id = saveMemory(db, {
      text: `Su clave es ${SECRET}`,
      quote: `mi clave ${SECRET}`,
      said: true,
      confidence: 0.9,
      message: `mi clave ${SECRET}`,
      source: 'telegram:2',
      replaces: null,
      receivedAt: AT,
      now: AT,
    });
    const copy = backupDatabaseDaily(db, new Date('2026-11-23T03:00:00Z'));
    failChmod = true;

    let failure: unknown;
    try {
      forgetMemories(db, [id]);
    } catch (error) {
      failure = error;
    }

    expect(failure).toBeInstanceOf(BackupsNotErasedError);
    const message = (failure as Error).message;
    expect(message).toContain(
      '1 of 1 backup copies, erased, could not be vacuumed or set to mode 600',
    );
    expect(message).not.toContain('left as they were');
    expect(message).not.toContain(scratch);
    expect(readFileSync(copy).includes(SECRET)).toBe(false);
  });

  it.skipIf(process.platform === 'win32')(
    'is finished by the next erase, which the error invites, though nothing is left to erase',
    () => {
      const id = saveMemory(db, {
        text: `Su clave es ${SECRET}`,
        quote: `mi clave ${SECRET}`,
        said: true,
        confidence: 0.9,
        message: `mi clave ${SECRET}`,
        source: 'telegram:2',
        replaces: null,
        receivedAt: AT,
        now: AT,
      });
      const copy = backupDatabaseDaily(db, new Date('2026-11-23T03:00:00Z'));
      chmodSync(copy, 0o644);
      failChmod = true;
      expect(() => forgetMemories(db, [id])).toThrow(BackupsNotErasedError);
      expect(statSync(copy).mode & 0o777).toBe(0o644);
      failChmod = false;

      // A "Sí" pressed again: nothing is current anywhere, yet the copy is finished.
      expect(forgetMemories(db, [id])).toEqual([]);

      expect(statSync(copy).mode & 0o777).toBe(0o600);
    },
  );
});
