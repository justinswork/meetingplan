import type { EventConfig } from '../shared/types.js';

export const PW_KEY_PREFIX = 'mp:pw:';

export function getStoredPassword(eventId: string): string {
  return sessionStorage.getItem(PW_KEY_PREFIX + eventId) ?? '';
}
export function setStoredPassword(eventId: string, pw: string) {
  sessionStorage.setItem(PW_KEY_PREFIX + eventId, pw);
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number | boolean | null | undefined>,
  children?: (Node | string)[] | string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = String(v);
      else if (k === 'html') el.innerHTML = String(v);
      else if (k.startsWith('data-')) el.setAttribute(k, String(v));
      else if (k in el) (el as any)[k] = v;
      else el.setAttribute(k, String(v));
    }
  }
  if (children) {
    if (typeof children === 'string') el.textContent = children;
    else for (const c of children) el.append(c);
  }
  return el;
}

export function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = ((h + 11) % 12) + 1;
  if (m === 0) return `${h12} ${suffix}`;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatDateHeader(dateStr: string): { date: string; dow: string } {
  // YYYY-MM-DD. Parse as local date (no timezone shift).
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const date = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const dow = dt.toLocaleDateString(undefined, { weekday: 'short' });
  return { date, dow };
}

export interface GridModel {
  dates: string[];
  startMinutes: number;
  endMinutes: number;
  slotMinutes: number;
  slotsPerDay: number;
  totalSlots: number;
}

export function modelFromConfig(cfg: EventConfig): GridModel {
  const slotsPerDay = Math.floor((cfg.endMinutes - cfg.startMinutes) / cfg.slotMinutes);
  return {
    dates: cfg.dates,
    startMinutes: cfg.startMinutes,
    endMinutes: cfg.endMinutes,
    slotMinutes: cfg.slotMinutes,
    slotsPerDay,
    totalSlots: cfg.dates.length * slotsPerDay,
  };
}

export interface GridCell {
  slot: number;
  dateIndex: number;
  timeIndex: number;
}

/**
 * Build a grid element.
 * - header row: one blank + one column per date
 * - body rows: one row-head (time) + one cell per date
 * Returns the element plus a lookup for each slot's cell.
 */
export interface BuiltGrid {
  el: HTMLElement;
  cells: HTMLElement[];                // cells[slot] = element
}

export function buildGrid(model: GridModel, opts: { readonly?: boolean } = {}): BuiltGrid {
  const { dates, slotsPerDay, startMinutes, slotMinutes } = model;
  const grid = document.createElement('div');
  grid.className = 'grid' + (opts.readonly ? ' readonly' : '');
  grid.style.gridTemplateColumns = `auto repeat(${dates.length}, var(--cell-w))`;

  // Corner (top-left)
  grid.append(h('div', { class: 'col-head' }));
  // Date headers
  for (const d of dates) {
    const { date, dow } = formatDateHeader(d);
    grid.append(
      h('div', { class: 'col-head' }, [h('div', {}, date), h('div', { class: 'dow' }, dow)]),
    );
  }

  const cells: HTMLElement[] = new Array(dates.length * slotsPerDay);

  for (let t = 0; t < slotsPerDay; t++) {
    const minutes = startMinutes + t * slotMinutes;
    const isHour = minutes % 60 === 0;
    const nextIsHour = (minutes + slotMinutes) % 60 === 0;
    // Row header: show time label only on hour boundaries.
    const label = isHour ? formatTime(minutes) : '';
    grid.append(h('div', { class: 'row-head' + (isHour ? '' : ' quarter') }, label));

    for (let di = 0; di < dates.length; di++) {
      const slot = di * slotsPerDay + t;
      const cell = h('div', {
        class:
          'cell' +
          (isHour ? ' border-top' : '') +
          (nextIsHour ? ' border-bottom' : ''),
        'data-slot': slot,
      });
      cells[slot] = cell;
      grid.append(cell);
    }
  }

  return { el: grid, cells };
}

export function slotLabel(slot: number, model: GridModel): string {
  const { dates, slotsPerDay, startMinutes, slotMinutes } = model;
  const di = Math.floor(slot / slotsPerDay);
  const t = slot % slotsPerDay;
  const minutes = startMinutes + t * slotMinutes;
  const endMin = minutes + slotMinutes;
  const { date, dow } = formatDateHeader(dates[di]);
  return `${dow}, ${date} · ${formatTime(minutes)} – ${formatTime(endMin)}`;
}

/** Label for a rectangular range in the availability grid (inclusive indices). */
export function rangeLabel(
  dMin: number, dMax: number, tMin: number, tMax: number, model: GridModel,
): string {
  const { dates, startMinutes, slotMinutes } = model;
  const startMin = startMinutes + tMin * slotMinutes;
  const endMin = startMinutes + (tMax + 1) * slotMinutes;
  const timeStr = `${formatTime(startMin)} – ${formatTime(endMin)}`;
  const a = formatDateHeader(dates[dMin]);
  if (dMin === dMax) return `${a.dow}, ${a.date} · ${timeStr}`;
  const b = formatDateHeader(dates[dMax]);
  return `${a.dow}, ${a.date} – ${b.dow}, ${b.date} · ${timeStr}`;
}

export function heatColor(count: number, total: number): string {
  if (total === 0 || count === 0) return 'var(--surface)';
  const frac = count / total;
  const lightness = 92 - frac * 52; // 92% -> 40%
  return `hsl(140, 60%, ${lightness}%)`;
}

export function buildDatePicker(
  dates: string[],
  selected: Set<string>,
  onChange: () => void,
): HTMLElement {
  const el = h('div', { class: 'date-picker' });
  for (const iso of dates) {
    const { date, dow } = formatDateHeader(iso);
    const row = h('button', {
      type: 'button',
      class: 'date-row' + (selected.has(iso) ? ' selected' : ''),
      'data-iso': iso,
    }, [
      h('span', { class: 'dow' }, dow),
      h('span', { class: 'date' }, date),
      h('span', { class: 'mark' }),
    ]);
    row.addEventListener('click', () => {
      if (selected.has(iso)) selected.delete(iso);
      else selected.add(iso);
      row.classList.toggle('selected', selected.has(iso));
      onChange();
    });
    el.append(row);
  }
  return el;
}

export function buildDateGroupView(
  dates: string[],
  everyone: { name: string; slots: number[] }[],
): HTMLElement {
  const el = h('div', { class: 'date-group' });
  const respondents = everyone.filter((p) => p.slots.length > 0).length;
  const scale = Math.max(respondents, 1);
  for (let i = 0; i < dates.length; i++) {
    const iso = dates[i];
    const { date, dow } = formatDateHeader(iso);
    const names = everyone.filter((p) => p.slots.includes(i)).map((p) => p.name);
    const count = names.length;
    const pct = Math.round((count / scale) * 100);
    const row = h('div', { class: 'row' }, [
      h('div', { class: 'label' }, [h('span', { class: 'dow' }, dow), document.createTextNode(date)]),
      h('div', { class: 'bar' }, [
        h('div', { class: 'fill', style: `width: ${pct}%; background: ${heatColor(count, scale)};` }),
      ]),
      h('div', { class: 'count' }, `${count} / ${everyone.length}`),
    ]);
    row.title = names.length ? `Available: ${names.join(', ')}` : 'No one yet';
    el.append(row);
  }
  return el;
}

/**
 * Fetch wrapper that handles event-password authentication.
 *
 * Passwords are cached in sessionStorage keyed by the event's ID (not by any
 * token), so all pages for the same event share the cached password in the
 * same tab. When a 401 is received, the server response includes the event's
 * ID so we can look up or prompt for the right password and retry.
 *
 * `eventIdHint` is an optional event ID the caller knows up front (e.g. from
 * the URL on `/e/:eventId`). Pass `null` for token-based URLs where the event
 * ID isn't known yet — the server will return it on 401 and we'll handle it.
 */
export async function apiFetch<T = unknown>(
  url: string,
  eventIdHint: string | null,
  init: RequestInit = {},
): Promise<T> {
  const makeReq = async (eventId: string | null): Promise<Response> => {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (eventId) {
      const pw = getStoredPassword(eventId);
      if (pw) headers.set('X-Event-Password', pw);
    }
    return fetch(url, { ...init, headers });
  };

  let res = await makeReq(eventIdHint);

  if (res.status === 401) {
    const body = await res.clone().json().catch(() => ({} as { eventId?: string }));
    const eventId = (body as { eventId?: string }).eventId ?? eventIdHint;
    if (eventId) {
      // If the first attempt used a different key than eventId and we already
      // have a password stored under eventId, retry with that first.
      if (eventId !== eventIdHint && getStoredPassword(eventId)) {
        res = await makeReq(eventId);
      }
      let attempts = 0;
      while (res.status === 401 && attempts < 5) {
        const pw = window.prompt(
          attempts === 0
            ? 'This event is password-protected. Enter password:'
            : 'Wrong password. Try again:',
        );
        if (pw == null) break;
        setStoredPassword(eventId, pw);
        res = await makeReq(eventId);
        attempts++;
      }
    }
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(body.error || `Request failed: ${res.status}`);
    (err as Error & { status?: number; passwordRequired?: boolean }).status = res.status;
    if (res.status === 401) (err as Error & { passwordRequired?: boolean }).passwordRequired = true;
    throw err;
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// ---- Per-browser "my events" tracking ----

export interface MyCreated {
  adminToken: string;
  eventId: string;
  name: string;
  dates: string[];
  timeVoting: boolean;
  createdAt: number;
  lastSeen: number;
}
export interface MyJoined {
  participantToken: string;
  eventId: string;
  eventName: string;
  myName: string;
  dates: string[];
  timeVoting: boolean;
  addedAt: number;
  lastSeen: number;
}

const CREATED_KEY = 'mp:created';
const JOINED_KEY = 'mp:joined';

function readList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getCreated(): MyCreated[] { return readList<MyCreated>(CREATED_KEY); }
export function getJoined(): MyJoined[] { return readList<MyJoined>(JOINED_KEY); }

export function upsertCreated(entry: MyCreated) {
  const list = getCreated();
  const idx = list.findIndex((e) => e.adminToken === entry.adminToken);
  if (idx >= 0) list[idx] = { ...entry, createdAt: list[idx].createdAt };
  else list.push(entry);
  localStorage.setItem(CREATED_KEY, JSON.stringify(list));
}
export function upsertJoined(entry: MyJoined) {
  const list = getJoined();
  const idx = list.findIndex((e) => e.participantToken === entry.participantToken);
  if (idx >= 0) list[idx] = { ...entry, addedAt: list[idx].addedAt };
  else list.push(entry);
  localStorage.setItem(JOINED_KEY, JSON.stringify(list));
}

export function removeCreated(adminToken: string) {
  localStorage.setItem(CREATED_KEY, JSON.stringify(getCreated().filter((e) => e.adminToken !== adminToken)));
}
export function removeJoined(participantToken: string) {
  localStorage.setItem(JOINED_KEY, JSON.stringify(getJoined().filter((e) => e.participantToken !== participantToken)));
}
export function removeJoinedByEventId(eventId: string) {
  localStorage.setItem(JOINED_KEY, JSON.stringify(getJoined().filter((e) => e.eventId !== eventId)));
}
