import type { CreateEventRequest, CreateEventResponse } from '../shared/types.js';
import { upsertCreated } from './common.js';

const form = document.getElementById('create-form') as HTMLFormElement;
const nameInput = document.getElementById('name') as HTMLInputElement;
const descriptionInput = document.getElementById('description') as HTMLTextAreaElement;
const calendarEl = document.getElementById('calendar') as HTMLDivElement;
const summaryEl = document.getElementById('cal-summary') as HTMLDivElement;
const timeVotingInput = document.getElementById('time-voting') as HTMLInputElement;
const timeFields = document.getElementById('time-fields') as HTMLDivElement;
const startInput = document.getElementById('start-time') as HTMLInputElement;
const endInput = document.getElementById('end-time') as HTMLInputElement;
const slotSelect = document.getElementById('slot-minutes') as HTMLSelectElement;
const timeErrorBox = document.getElementById('time-error') as HTMLDivElement;
const tzSelect = document.getElementById('timezone') as HTMLSelectElement;

timeVotingInput.addEventListener('change', () => {
  timeFields.hidden = !timeVotingInput.checked;
  validateTimes();
});

function parseTimeInput(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function validateTimes(): string | null {
  if (!timeVotingInput.checked) {
    timeErrorBox.style.display = 'none';
    return null;
  }
  const start = parseTimeInput(startInput.value);
  const end = parseTimeInput(endInput.value);
  const slot = Number(slotSelect.value);
  let err: string | null = null;
  if (start == null || end == null) err = 'Enter valid earliest and latest times.';
  else if (end <= start) err = 'Latest time must be later than earliest time.';
  else if ((end - start) % slot !== 0) err = `Time range must be a whole number of ${slot}-minute blocks.`;

  if (err) {
    timeErrorBox.textContent = err;
    timeErrorBox.style.display = 'block';
  } else {
    timeErrorBox.style.display = 'none';
  }
  return err;
}

startInput.addEventListener('change', validateTimes);
endInput.addEventListener('change', validateTimes);
slotSelect.addEventListener('change', validateTimes);
const passwordInput = document.getElementById('password') as HTMLInputElement;
const errorBox = document.getElementById('error') as HTMLDivElement;
const submitBtn = document.getElementById('submit') as HTMLButtonElement;

// ---- timezone list ----
const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones: string[] = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf
  ? (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone')
  : [detected, 'UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Europe/London'];
for (const z of zones) {
  const opt = document.createElement('option');
  opt.value = z;
  opt.textContent = z;
  if (z === detected) opt.selected = true;
  tzSelect.append(opt);
}

// ---- calendar state ----
const today = new Date();
const dates = new Set<string>();
let viewYear = today.getFullYear();
let viewMonth = today.getMonth();

function toIso(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function todayIso(): string {
  return toIso(today.getFullYear(), today.getMonth(), today.getDate());
}
function addMonths(y: number, m: number, delta: number): { y: number; m: number } {
  const total = y * 12 + m + delta;
  return { y: Math.floor(total / 12), m: ((total % 12) + 12) % 12 };
}

interface DragState {
  active: boolean;
  target: boolean;     // painting TO this state (true = selecting)
  startIso: string;
  painted: Set<string>; // cells modified this drag (skip duplicates as pointer re-enters)
  moved: boolean;       // true if pointer moved to a different cell after pointerdown
}
const drag: DragState = { active: false, target: true, startIso: '', painted: new Set(), moved: false };

function renderCalendar() {
  calendarEl.innerHTML = '';

  const cal = document.createElement('div');
  cal.className = 'calendar';

  // Nav row
  const nav = document.createElement('div');
  nav.className = 'cal-nav';
  const prev = document.createElement('button');
  prev.type = 'button';
  prev.setAttribute('aria-label', 'Previous month');
  prev.textContent = '‹';
  prev.addEventListener('click', () => { ({ y: viewYear, m: viewMonth } = addMonths(viewYear, viewMonth, -1)); renderCalendar(); });

  const label = document.createElement('div');
  label.textContent = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const next = document.createElement('button');
  next.type = 'button';
  next.setAttribute('aria-label', 'Next month');
  next.textContent = '›';
  next.addEventListener('click', () => { ({ y: viewYear, m: viewMonth } = addMonths(viewYear, viewMonth, 1)); renderCalendar(); });
  nav.append(prev, label, next);
  cal.append(nav);

  // Grid
  const grid = document.createElement('div');
  grid.className = 'cal-grid';

  const dowNames = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  for (const n of dowNames) {
    const el = document.createElement('div');
    el.className = 'cal-dow';
    el.textContent = n;
    grid.append(el);
  }

  const firstDow = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
  const prev1 = addMonths(viewYear, viewMonth, -1);
  const next1 = addMonths(viewYear, viewMonth, 1);

  // leading days from previous month
  for (let i = firstDow - 1; i >= 0; i--) {
    const day = prevMonthDays - i;
    grid.append(makeDayCell(toIso(prev1.y, prev1.m, day), day, true));
  }
  // current month
  const todayStr = todayIso();
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = toIso(viewYear, viewMonth, d);
    const cell = makeDayCell(iso, d, false);
    if (iso === todayStr) cell.classList.add('today');
    grid.append(cell);
  }
  // trailing from next month to fill rows of 7
  const soFar = firstDow + daysInMonth;
  const fill = (7 - (soFar % 7)) % 7;
  for (let d = 1; d <= fill; d++) {
    grid.append(makeDayCell(toIso(next1.y, next1.m, d), d, true));
  }

  // Drag handling — listen on the grid for start, but on window for move/up
  // so the drag keeps working if the pointer leaves the grid.
  grid.addEventListener('pointerdown', onPointerDown);

  cal.append(grid);

  const actions = document.createElement('div');
  actions.className = 'cal-actions';
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'secondary';
  clearBtn.textContent = 'Clear';
  clearBtn.addEventListener('click', () => { dates.clear(); renderCalendar(); });
  const jumpBtn = document.createElement('button');
  jumpBtn.type = 'button';
  jumpBtn.className = 'secondary';
  jumpBtn.textContent = 'Today';
  jumpBtn.addEventListener('click', () => { viewYear = today.getFullYear(); viewMonth = today.getMonth(); renderCalendar(); });
  actions.append(jumpBtn, clearBtn);
  cal.append(actions);

  calendarEl.append(cal);
  updateSummary();
}

function makeDayCell(iso: string, dayNum: number, otherMonth: boolean): HTMLElement {
  const el = document.createElement('button');
  el.type = 'button';
  const past = iso < todayIso();
  el.className = 'cal-day' + (otherMonth ? ' other-month' : '') + (past ? ' past' : '');
  if (past) el.disabled = true;
  el.textContent = String(dayNum);
  el.dataset.iso = iso;
  if (dates.has(iso)) el.classList.add('selected');
  return el;
}

function cellIso(target: EventTarget | null): string | null {
  const el = (target as HTMLElement | null)?.closest('.cal-day') as HTMLElement | null;
  if (!el || el.classList.contains('past')) return null;
  return el.dataset.iso ?? null;
}

function paintCell(iso: string) {
  if (drag.painted.has(iso)) return;
  drag.painted.add(iso);
  if (drag.target) dates.add(iso);
  else dates.delete(iso);
  const el = calendarEl.querySelector(`.cal-day[data-iso="${iso}"]`) as HTMLElement | null;
  if (el) el.classList.toggle('selected', dates.has(iso));
  updateSummary();
}

function onPointerDown(e: PointerEvent) {
  const iso = cellIso(e.target);
  if (!iso) return;
  drag.active = true;
  drag.startIso = iso;
  drag.target = !dates.has(iso);
  drag.painted = new Set();
  drag.moved = false;
  // Don't paint yet — let the click handler do the start cell so a single
  // click is handled purely through the click event (avoids pointer-capture quirks).
}

function onPointerMove(e: PointerEvent) {
  if (!drag.active) return;
  const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('.cal-day') as HTMLElement | null;
  const iso = el?.dataset.iso;
  if (!iso) return;
  if (iso !== drag.startIso) drag.moved = true;
  // Once the pointer has moved to a new cell, we're in a drag; paint as we go,
  // including the start cell (which the click handler would otherwise handle).
  if (drag.moved) {
    if (!drag.painted.has(drag.startIso)) paintCell(drag.startIso);
    paintCell(iso);
  }
}

function onPointerUp() {
  drag.active = false;
}

function onCalendarClick(e: MouseEvent) {
  const iso = cellIso(e.target);
  if (!iso) return;
  const on = !dates.has(iso);
  if (on) dates.add(iso); else dates.delete(iso);
  const el = calendarEl.querySelector(`.cal-day[data-iso="${iso}"]`) as HTMLElement | null;
  if (el) el.classList.toggle('selected', dates.has(iso));
  updateSummary();
}

// Register window-level drag handlers once, not per render.
window.addEventListener('pointermove', onPointerMove);
window.addEventListener('pointerup', onPointerUp);
// Delegate clicks from the calendar container so we don't need per-cell listeners.
// Capture-phase listener so we can suppress the tail-of-drag click *before* it
// reaches the prev/next/today/clear buttons — otherwise releasing a drag near
// one of them would trigger their handlers and change the month.
document.getElementById('calendar')!.addEventListener('click', (e) => {
  if (drag.moved) {
    e.stopPropagation();
    e.preventDefault();
    drag.moved = false;
    return;
  }
  const el = (e.target as HTMLElement).closest('.cal-day');
  if (el) onCalendarClick(e);
}, true);

function updateSummary() {
  const sorted = [...dates].sort();
  if (sorted.length === 0) {
    summaryEl.textContent = 'No dates selected yet.';
    return;
  }
  const label = sorted.length === 1 ? '1 date' : `${sorted.length} dates`;
  const preview = sorted.slice(0, 5).map(formatIsoShort).join(', ');
  const more = sorted.length > 5 ? `, +${sorted.length - 5} more` : '';
  summaryEl.textContent = `${label}: ${preview}${more}`;
}

function formatIsoShort(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

renderCalendar();

// ---- form submit ----
function parseTime(s: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}
function showError(msg: string) { errorBox.textContent = msg; errorBox.style.display = 'block'; }
function clearError() { errorBox.textContent = ''; errorBox.style.display = 'none'; }

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearError();

  const name = nameInput.value.trim();
  if (!name) return showError('Event name is required.');
  if (dates.size === 0) return showError('Select at least one possible date.');

  const timeVoting = timeVotingInput.checked;
  let startMinutes: number | undefined, endMinutes: number | undefined, slotMinutes: number | undefined;
  if (timeVoting) {
    const timeErr = validateTimes();
    if (timeErr) return showError(timeErr);
    startMinutes = parseTime(startInput.value);
    endMinutes = parseTime(endInput.value);
    slotMinutes = Number(slotSelect.value);
  }

  const body: CreateEventRequest = {
    name,
    description: descriptionInput.value.trim() || undefined,
    dates: [...dates].sort(),
    timeVoting,
    startMinutes,
    endMinutes,
    slotMinutes,
    timezone: tzSelect.value,
    password: passwordInput.value || undefined,
  };

  submitBtn.disabled = true;
  try {
    const res = await fetch('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Request failed: ${res.status}`);
    }
    const data = (await res.json()) as CreateEventResponse;
    upsertCreated({
      adminToken: data.adminToken,
      eventId: data.eventId,
      name: body.name,
      dates: body.dates,
      timeVoting,
      createdAt: Date.now(),
      lastSeen: Date.now(),
    });
    window.location.href = `/a/${data.adminToken}`;
  } catch (err) {
    showError(err instanceof Error ? err.message : String(err));
    submitBtn.disabled = false;
  }
});
