import type { ChatButton, ChatStoredMessage } from '@anomander/protocol';
import type Database from 'better-sqlite3';
import { eraseInBackups, hasTable } from './backup.ts';

// DK-16 (docs/desktop-prd.md): the conversation with the principal, from either door, kept in the
// local database (`conversation`, migration `0009`), so the app shows it again and the text
// interpreter picks up its recent turns after a restart (R-16 AC3). No image is kept, nor a text
// pasted for a login (R-17 AC7). It is erased on "Borrar conversación", on a confirmed forget and
// after 90 days; a replaced memory erases the turns that hold its words (R-23 AC3). Nothing here logs a message's words.

/** S7: the retention job erases the messages older than this. */
export const CONVERSATION_RETENTION_DAYS = 90;

/** One message as it is stored; the database gives it its id. */
export type ConversationMessage = Omit<ChatStoredMessage, 'id'>;

interface Row {
  id: number;
  sender: ChatStoredMessage['from'];
  door: ChatStoredMessage['door'];
  text: string;
  buttons_json: string | null;
  channel_ref: string | null;
  sent_at: string;
}

const fromRow = (row: Row): ChatStoredMessage => ({
  id: row.id,
  from: row.sender,
  door: row.door,
  text: row.text,
  buttons: row.buttons_json === null ? [] : (JSON.parse(row.buttons_json) as ChatButton[]),
  channelRef: row.channel_ref,
  at: row.sent_at,
});

const COLUMNS = 'id, sender, door, text, buttons_json, channel_ref, sent_at';

/**
 * Stores `messages` in order, in one transaction, so a principal's message is always followed by
 * the reply it got. Returns their ids.
 */
export const recordMessages = (
  db: Database.Database,
  messages: readonly ConversationMessage[],
): number[] => {
  const insert = db.prepare(
    `INSERT INTO conversation (sender, door, text, buttons_json, channel_ref, sent_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  return db.transaction(() =>
    messages.map(
      (message) =>
        insert.run(
          message.from,
          message.door,
          message.text,
          message.buttons.length === 0 ? null : JSON.stringify(message.buttons),
          message.channelRef,
          message.at,
        ).lastInsertRowid as number,
    ),
  )();
};

/** A reply was delivered as `channelRef`: a press on one of its buttons still resolves (DK-16). */
export const deliveredAs = (db: Database.Database, id: number, channelRef: string): void => {
  db.prepare('UPDATE conversation SET channel_ref = ? WHERE id = ?').run(channelRef, id);
};

/** S4: the latest `limit` messages, oldest first. */
export const storedConversation = (db: Database.Database, limit: number): ChatStoredMessage[] =>
  db
    .prepare<[number], Row>(`SELECT ${COLUMNS} FROM conversation ORDER BY id DESC LIMIT ?`)
    .all(limit)
    .reverse()
    .map(fromRow);

/** S3: the messages sent at `since` or later, oldest first. */
export const conversationSince = (db: Database.Database, since: string): ChatStoredMessage[] =>
  db
    .prepare<[string], Row>(`SELECT ${COLUMNS} FROM conversation WHERE sent_at >= ? ORDER BY id`)
    .all(since)
    .map(fromRow);

/** B81: per database, how many times its conversation was erased, whole or in part. */
const erasures = new WeakMap<Database.Database, number>();
const erasedOnce = (db: Database.Database): void => {
  erasures.set(db, (erasures.get(db) ?? 0) + 1);
};

/**
 * B81 (DK-16 AC5): how many times the conversation of `db` was erased since the daemon started:
 * every `forgetConversation`, even of an empty one, and every `forgetTurnsHolding` that took a
 * turn. A turn stored after its own turn ended, once its
 * reply was delivered, compares it with the count when its turn ran: an erase in between is a
 * wish to keep nothing said before it, so the turn is not stored. It lives only in this process;
 * an erase that rolls back still counts, which only ever keeps less.
 */
export const conversationErasures = (db: Database.Database): number => erasures.get(db) ?? 0;

/**
 * S5, S6: erases every message. Then the WAL is checkpointed and truncated, as a forgotten
 * memory's is (R-23 AC7): with `secure_delete` on, the freed pages hold zeros. Then (R-23 AC7,
 * audit of 2026-12-01) every backup copy beside the database that has a stored conversation gets
 * the same erase; it throws `BackupsNotErasedError`, once the database is erased, when a copy
 * could not be. Returns how many were erased from the database.
 */
export const forgetConversation = (db: Database.Database): number => {
  erasedOnce(db);
  const changes = eraseConversation(db);
  eraseInBackups(db, {
    needs: (copy) =>
      hasTable(copy, 'conversation') &&
      copy.prepare('SELECT 1 FROM conversation LIMIT 1').get() !== undefined,
    erase: eraseConversation,
  });
  return changes;
};

const eraseConversation = (db: Database.Database): number => {
  const { changes } = db.prepare('DELETE FROM conversation').run();
  if (changes > 0) db.pragma('wal_checkpoint(TRUNCATE)');
  return changes;
};

/**
 * R-23 AC3: erases each turn with a message that `holds` (one that said a replaced memory):
 * the message and the one paired with it, the principal's message and the reply it got
 * (`recordMessages` stores them one after the other), so no reply is left without what asked
 * it. Runs in the caller's transaction; the caller checkpoints the WAL after it, as
 * `forgetConversation` does. Returns how many messages were erased.
 */
export const forgetTurnsHolding = (
  db: Database.Database,
  holds: (message: Pick<ChatStoredMessage, 'from' | 'text'>) => boolean,
): number => {
  const rows = db
    .prepare<[], Pick<Row, 'id' | 'sender' | 'text'>>(
      'SELECT id, sender, text FROM conversation ORDER BY id',
    )
    .all();
  const erased = new Set<number>();
  rows.forEach((row, index) => {
    if (!holds({ from: row.sender, text: row.text })) return;
    erased.add(row.id);
    const paired = row.sender === 'principal' ? rows[index + 1] : rows[index - 1];
    if (
      paired !== undefined &&
      paired.sender !== row.sender &&
      Math.abs(paired.id - row.id) === 1
    ) {
      erased.add(paired.id);
    }
  });
  const erase = db.prepare('DELETE FROM conversation WHERE id = ?');
  // B81: only an erase that took a turn counts; one that matched nothing leaves all as it was.
  if (erased.size > 0) erasedOnce(db);
  for (const id of erased) erase.run(id);
  return erased.size;
};

/** S7: the retention job erases the messages sent before `before`, as `forgetConversation` does. */
export const forgetConversationBefore = (db: Database.Database, before: string): number => {
  const { changes } = db.prepare('DELETE FROM conversation WHERE sent_at < ?').run(before);
  if (changes > 0) db.pragma('wal_checkpoint(TRUNCATE)');
  return changes;
};
