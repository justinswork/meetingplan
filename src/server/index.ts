import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './db.js';
import type {
  AdminView,
  CreateEventRequest,
  CreateEventResponse,
  EventConfig,
  ParticipantSummary,
  ParticipantView,
  ParticipantWithToken,
} from '../shared/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '0.0.0.0';

const app = express();
app.use(express.json({ limit: '1mb' }));

// ---------- helpers ----------

function token(bytes = 12): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

function shortId(): string {
  return crypto.randomBytes(5).toString('base64url');
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

function makePasswordRecord(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${hashPassword(password, salt)}`;
}

function verifyPassword(password: string, record: string): boolean {
  const [salt, hash] = record.split(':');
  if (!salt || !hash) return false;
  const computed = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(computed, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

interface EventRow {
  id: string;
  admin_token: string;
  name: string;
  description: string;
  dates_json: string;
  start_minutes: number;
  end_minutes: number;
  slot_minutes: number;
  timezone: string;
  password_hash: string | null;
  created_at: number;
  host_participant_token: string | null;
  time_voting: number;
}

interface ParticipantRow {
  token: string;
  event_id: string;
  name: string;
  slots_json: string;
  updated_at: number;
}

function rowToConfig(row: EventRow): EventConfig {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    dates: JSON.parse(row.dates_json),
    timeVoting: !!row.time_voting,
    startMinutes: row.start_minutes,
    endMinutes: row.end_minutes,
    slotMinutes: row.slot_minutes,
    timezone: row.timezone,
    hasPassword: row.password_hash != null,
    createdAt: row.created_at,
  };
}

function rowToParticipant(row: ParticipantRow): ParticipantSummary {
  return {
    name: row.name,
    slots: JSON.parse(row.slots_json),
    updatedAt: row.updated_at,
  };
}

function checkPassword(row: EventRow, req: Request): boolean {
  if (!row.password_hash) return true;
  const provided = req.header('x-event-password') ?? '';
  return verifyPassword(provided, row.password_hash);
}

// ---------- validation ----------

function validateCreateRequest(body: unknown): CreateEventRequest | string {
  if (!body || typeof body !== 'object') return 'Body must be an object';
  const b = body as Record<string, unknown>;
  const name = typeof b.name === 'string' ? b.name.trim() : '';
  if (!name) return 'name is required';
  if (name.length > 200) return 'name is too long';

  let description = '';
  if (b.description != null) {
    if (typeof b.description !== 'string') return 'description must be a string';
    description = b.description.trim();
    if (description.length > 2000) return 'description is too long';
  }

  if (!Array.isArray(b.dates) || b.dates.length === 0) return 'dates must be a non-empty array';
  const dates: string[] = [];
  for (const d of b.dates) {
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      return `invalid date: ${String(d)}`;
    }
    dates.push(d);
  }
  if (dates.length > 60) return 'too many dates (max 60)';

  const timeVoting = b.timeVoting === true;
  let startMinutes: number, endMinutes: number, slotMinutes: number;
  if (timeVoting) {
    startMinutes = Number(b.startMinutes);
    endMinutes = Number(b.endMinutes);
    if (!Number.isInteger(startMinutes) || startMinutes < 0 || startMinutes >= 24 * 60) return 'invalid startMinutes';
    if (!Number.isInteger(endMinutes) || endMinutes <= startMinutes || endMinutes > 24 * 60) return 'invalid endMinutes';
    slotMinutes = b.slotMinutes == null ? 30 : Number(b.slotMinutes);
    if (!Number.isInteger(slotMinutes) || slotMinutes < 5 || slotMinutes > 120) return 'invalid slotMinutes';
    if ((endMinutes - startMinutes) % slotMinutes !== 0) return 'time range must be a multiple of slotMinutes';
  } else {
    // Date-only: one slot per date.
    startMinutes = 0;
    endMinutes = 1440;
    slotMinutes = 1440;
  }

  const timezone = typeof b.timezone === 'string' ? b.timezone : '';
  if (!timezone) return 'timezone is required';

  let password: string | undefined;
  if (b.password != null) {
    if (typeof b.password !== 'string') return 'password must be a string';
    const p = b.password.trim();
    if (p.length > 0) {
      if (p.length > 100) return 'password is too long';
      password = p;
    }
  }

  return { name, description, dates, timeVoting, startMinutes, endMinutes, slotMinutes, timezone, password };
}

// ---------- routes ----------

app.post('/api/events', (req: Request, res: Response) => {
  const parsed = validateCreateRequest(req.body);
  if (typeof parsed === 'string') {
    res.status(400).json({ error: parsed });
    return;
  }

  const eventId = shortId();
  const adminToken = token(16);
  const now = Date.now();
  const passwordHash = parsed.password ? makePasswordRecord(parsed.password) : null;

  db.prepare(
    `INSERT INTO events (id, admin_token, name, description, dates_json, start_minutes, end_minutes, slot_minutes, timezone, password_hash, created_at, host_participant_token, time_voting)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
  ).run(
    eventId,
    adminToken,
    parsed.name,
    parsed.description ?? '',
    JSON.stringify(parsed.dates),
    parsed.startMinutes,
    parsed.endMinutes,
    parsed.slotMinutes,
    parsed.timezone,
    passwordHash,
    now,
    parsed.timeVoting ? 1 : 0,
  );

  const response: CreateEventResponse = { eventId, adminToken };
  res.status(201).json(response);
});

// Public event view: anyone with the event ID can read it (subject to password).
app.get('/api/e/:eventId', (req: Request, res: Response) => {
  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.eventId) as EventRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'not found' });
    return;
  }
  if (!checkPassword(row, req)) {
    res.status(401).json({ error: 'password required', passwordRequired: true, eventId: row.id });
    return;
  }
  const participants = (
    db.prepare('SELECT * FROM participants WHERE event_id = ? ORDER BY rowid').all(row.id) as ParticipantRow[]
  ).map(rowToParticipant);
  res.json({ event: rowToConfig(row), participants });
});

app.post('/api/e/:eventId/join', (req: Request, res: Response) => {
  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.eventId) as EventRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'not found' });
    return;
  }
  if (!checkPassword(row, req)) {
    res.status(401).json({ error: 'password required', passwordRequired: true, eventId: row.id });
    return;
  }
  const name = typeof (req.body as { name?: unknown })?.name === 'string'
    ? (req.body as { name: string }).name.trim()
    : '';
  if (!name) { res.status(400).json({ error: 'name is required' }); return; }
  if (name.length > 100) { res.status(400).json({ error: 'name too long' }); return; }

  // Hard-cap participants per event to avoid runaway spam.
  const count = (db.prepare('SELECT COUNT(*) AS c FROM participants WHERE event_id = ?').get(row.id) as { c: number }).c;
  if (count >= 500) { res.status(400).json({ error: 'event is full' }); return; }

  const pTok = token(12);
  db.prepare(`INSERT INTO participants (token, event_id, name, slots_json, updated_at) VALUES (?, ?, ?, '[]', ?)`)
    .run(pTok, row.id, name, Date.now());
  res.status(201).json({ participantToken: pTok });
});

app.delete('/api/admin/:adminToken', (req: Request, res: Response) => {
  const row = db.prepare('SELECT * FROM events WHERE admin_token = ?').get(req.params.adminToken) as EventRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'not found' });
    return;
  }
  // No password check: possession of the admin token is sufficient authorization to delete.
  db.prepare('DELETE FROM events WHERE id = ?').run(row.id);
  res.status(204).end();
});

app.get('/api/admin/:adminToken', (req: Request, res: Response) => {
  const row = db.prepare('SELECT * FROM events WHERE admin_token = ?').get(req.params.adminToken) as EventRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'not found' });
    return;
  }
  // No password check: possession of the admin token is sufficient authorization.
  const participantRows = db
    .prepare('SELECT * FROM participants WHERE event_id = ? ORDER BY rowid')
    .all(row.id) as ParticipantRow[];
  const participants: ParticipantWithToken[] = participantRows.map((p) => ({
    ...rowToParticipant(p),
    token: p.token,
  }));
  const view: AdminView = {
    event: rowToConfig(row),
    participants,
  };
  res.json(view);
});

app.get('/api/p/:participantToken', (req: Request, res: Response) => {
  const p = db.prepare('SELECT * FROM participants WHERE token = ?').get(req.params.participantToken) as
    | ParticipantRow
    | undefined;
  if (!p) {
    res.status(404).json({ error: 'not found' });
    return;
  }
  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(p.event_id) as EventRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'not found' });
    return;
  }
  if (!checkPassword(row, req)) {
    res.status(401).json({ error: 'password required', passwordRequired: true, eventId: row.id });
    return;
  }
  const others = (
    db.prepare('SELECT * FROM participants WHERE event_id = ? AND token != ? ORDER BY rowid').all(row.id, p.token) as ParticipantRow[]
  ).map(rowToParticipant);
  const me = { ...rowToParticipant(p), token: p.token };
  const view: ParticipantView = { event: rowToConfig(row), me, others };
  res.json(view);
});

app.put('/api/p/:participantToken', (req: Request, res: Response) => {
  const p = db.prepare('SELECT * FROM participants WHERE token = ?').get(req.params.participantToken) as
    | ParticipantRow
    | undefined;
  if (!p) {
    res.status(404).json({ error: 'not found' });
    return;
  }
  const row = db.prepare('SELECT * FROM events WHERE id = ?').get(p.event_id) as EventRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'not found' });
    return;
  }
  if (!checkPassword(row, req)) {
    res.status(401).json({ error: 'password required', passwordRequired: true, eventId: row.id });
    return;
  }

  const body = req.body as { slots?: unknown };
  if (!Array.isArray(body.slots)) {
    res.status(400).json({ error: 'slots must be an array of integers' });
    return;
  }
  const slotsPerDay = Math.floor((row.end_minutes - row.start_minutes) / row.slot_minutes);
  const total = (JSON.parse(row.dates_json) as string[]).length * slotsPerDay;
  const cleaned = Array.from(
    new Set(
      body.slots.filter((s): s is number => Number.isInteger(s) && (s as number) >= 0 && (s as number) < total),
    ),
  ).sort((a, b) => a - b);

  db.prepare('UPDATE participants SET slots_json = ?, updated_at = ? WHERE token = ?').run(
    JSON.stringify(cleaned),
    Date.now(),
    p.token,
  );

  res.status(204).end();
});

// ---------- static + HTML routes ----------

app.use(express.static(PUBLIC_DIR, { index: false }));

app.get('/', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});
app.get('/new', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'new.html'));
});
app.get('/a/:adminToken', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});
app.get('/p/:participantToken', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'participant.html'));
});
app.get('/e/:eventId', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'event.html'));
});

// Error handler (prevents stack traces leaking).
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'internal error' });
});

app.listen(PORT, HOST, () => {
  if (HOST === '0.0.0.0' || HOST === '::') {
    console.log(`meetingplan listening on port ${PORT}`);
    console.log(`  local:   http://localhost:${PORT}`);
    for (const addr of lanAddresses()) {
      console.log(`  network: http://${addr}:${PORT}`);
    }
  } else {
    console.log(`meetingplan listening on http://${HOST}:${PORT}`);
  }
});

function lanAddresses(): string[] {
  const out: string[] = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] ?? []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
    }
  }
  return out;
}
