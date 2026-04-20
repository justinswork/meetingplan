import Database from 'better-sqlite3';
import { mkdirSync } from 'fs';
import path from 'path';

const DATA_DIR = process.env.MEETINGPLAN_DATA_DIR
  ? path.resolve(process.env.MEETINGPLAN_DATA_DIR)
  : path.resolve('data');

mkdirSync(DATA_DIR, { recursive: true });

export const db = new Database(path.join(DATA_DIR, 'meetingplan.db'));

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    admin_token TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    dates_json TEXT NOT NULL,
    start_minutes INTEGER NOT NULL,
    end_minutes INTEGER NOT NULL,
    slot_minutes INTEGER NOT NULL,
    timezone TEXT NOT NULL,
    password_hash TEXT,
    created_at INTEGER NOT NULL,
    host_participant_token TEXT,
    time_voting INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS participants (
    token TEXT PRIMARY KEY,
    event_id TEXT NOT NULL,
    name TEXT NOT NULL,
    slots_json TEXT NOT NULL DEFAULT '[]',
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_participants_event ON participants(event_id);
`);

// Migrations for pre-existing tables.
const eventCols = db.prepare("PRAGMA table_info(events)").all() as Array<{ name: string }>;
const colNames = new Set(eventCols.map((c) => c.name));
if (!colNames.has('host_participant_token')) {
  db.exec("ALTER TABLE events ADD COLUMN host_participant_token TEXT");
}
if (!colNames.has('time_voting')) {
  db.exec("ALTER TABLE events ADD COLUMN time_voting INTEGER NOT NULL DEFAULT 0");
}
if (!colNames.has('description')) {
  db.exec("ALTER TABLE events ADD COLUMN description TEXT NOT NULL DEFAULT ''");
}
