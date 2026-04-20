import type { EventConfig, ParticipantSummary, ParticipantView } from '../shared/types.js';
import {
  apiFetch,
  buildDateGroupView,
  buildDatePicker,
  buildGrid,
  h,
  heatColor,
  modelFromConfig,
  rangeLabel,
  removeJoined,
  slotLabel,
  upsertJoined,
} from './common.js';

const app = document.getElementById('app') as HTMLElement;
const participantToken = window.location.pathname.split('/').pop() ?? '';

async function load(): Promise<ParticipantView> {
  return apiFetch<ParticipantView>(`/api/p/${encodeURIComponent(participantToken)}`, null);
}

function minuteLabel(m: number): string {
  const h = Math.floor(m / 60);
  const mm = m % 60;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = ((h + 11) % 12) + 1;
  return mm === 0 ? `${h12} ${suffix}` : `${h12}:${String(mm).padStart(2, '0')} ${suffix}`;
}

function renderHeader(event: EventConfig): HTMLElement {
  const left = h('div', {}, [h('h1', {}, event.name)]);
  if (event.description) {
    left.append(h('div', { class: 'sub event-description' }, event.description));
  }
  return h('header', { class: 'page' }, [left]);
}

interface PaintState {
  active: boolean;
  target: boolean;          // paint TO this state
  startSlot: number;
  startDate: number;
  startTime: number;
  snapshot: Set<number>;    // selection before the paint started
}

const DEFAULT_HOVER = 'Hover a cell to preview its time range.';

function buildMyGrid(
  event: EventConfig,
  mySlots: Set<number>,
  onChange: () => void,
  hoverLabel: HTMLElement,
): HTMLElement {
  const model = modelFromConfig(event);
  const { el: grid, cells } = buildGrid(model);

  // Initial paint.
  for (const s of mySlots) cells[s]?.classList.add('available');

  const state: PaintState = {
    active: false,
    target: true,
    startSlot: -1,
    startDate: 0,
    startTime: 0,
    snapshot: new Set(),
  };

  function slotToCoord(slot: number): { d: number; t: number } {
    return { d: Math.floor(slot / model.slotsPerDay), t: slot % model.slotsPerDay };
  }

  function labelForRect(startSlot: number, currentSlot: number): string {
    const a = slotToCoord(startSlot), b = slotToCoord(currentSlot);
    const dMin = Math.min(a.d, b.d), dMax = Math.max(a.d, b.d);
    const tMin = Math.min(a.t, b.t), tMax = Math.max(a.t, b.t);
    return rangeLabel(dMin, dMax, tMin, tMax, model);
  }

  function applyRect(currentSlot: number) {
    const a = slotToCoord(state.startSlot);
    const b = slotToCoord(currentSlot);
    const dMin = Math.min(a.d, b.d), dMax = Math.max(a.d, b.d);
    const tMin = Math.min(a.t, b.t), tMax = Math.max(a.t, b.t);

    // Restore to snapshot, then paint the rect.
    for (let i = 0; i < cells.length; i++) {
      const on = state.snapshot.has(i);
      const { d, t } = slotToCoord(i);
      const inRect = d >= dMin && d <= dMax && t >= tMin && t <= tMax;
      const finalOn = inRect ? state.target : on;
      if (finalOn) mySlots.add(i); else mySlots.delete(i);
      cells[i].classList.toggle('available', finalOn);
    }
  }

  grid.addEventListener('pointerdown', (e) => {
    const cell = (e.target as HTMLElement).closest('.cell') as HTMLElement | null;
    if (!cell) return;
    const slot = Number(cell.dataset.slot);
    if (Number.isNaN(slot)) return;
    e.preventDefault();
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    state.active = true;
    state.startSlot = slot;
    state.target = !mySlots.has(slot);
    state.snapshot = new Set(mySlots);
    applyRect(slot);
    hoverLabel.textContent = labelForRect(slot, slot);
  });

  grid.addEventListener('pointermove', (e) => {
    const cell = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('.cell') as HTMLElement | null;
    if (!cell) return;
    const slot = Number(cell.dataset.slot);
    if (Number.isNaN(slot)) return;
    if (state.active) {
      applyRect(slot);
      hoverLabel.textContent = labelForRect(state.startSlot, slot);
    } else {
      hoverLabel.textContent = slotLabel(slot, model);
    }
  });

  grid.addEventListener('pointerleave', () => {
    if (!state.active) hoverLabel.textContent = DEFAULT_HOVER;
  });

  function endDrag() {
    if (!state.active) return;
    state.active = false;
    onChange();
    // Leave the label showing the just-painted range so the user can confirm it.
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  return grid;
}

function buildGroupGrid(event: EventConfig, everyone: ParticipantSummary[]): HTMLElement {
  const model = modelFromConfig(event);
  const { el: grid, cells } = buildGrid(model, { readonly: true });

  const counts = new Int32Array(model.totalSlots);
  const peoplePerSlot: string[][] = Array.from({ length: model.totalSlots }, () => []);
  for (const p of everyone) {
    for (const s of p.slots) {
      if (s >= 0 && s < model.totalSlots) {
        counts[s] += 1;
        peoplePerSlot[s].push(p.name);
      }
    }
  }

  const respondents = everyone.filter((p) => p.slots.length > 0).length;
  for (let s = 0; s < cells.length; s++) {
    cells[s].style.background = heatColor(counts[s], Math.max(respondents, 1));
  }

  const tooltip = h('div', { class: 'tooltip' }) as HTMLElement;
  tooltip.style.display = 'none';
  document.body.append(tooltip);

  function showTip(ev: PointerEvent, slot: number) {
    const names = peoplePerSlot[slot];
    tooltip.innerHTML = '';
    tooltip.append(
      h('div', {}, slotLabel(slot, model)),
      h('div', {}, `${names.length} / ${everyone.length} available`),
    );
    if (names.length > 0) tooltip.append(h('div', { class: 'names' }, names.join(', ')));
    tooltip.style.display = 'block';
    const pad = 12;
    tooltip.style.left = Math.min(ev.clientX + pad, window.innerWidth - tooltip.offsetWidth - pad) + 'px';
    tooltip.style.top = Math.min(ev.clientY + pad, window.innerHeight - tooltip.offsetHeight - pad) + 'px';
  }
  function hideTip() { tooltip.style.display = 'none'; }

  grid.addEventListener('pointermove', (e) => {
    const t = (e.target as HTMLElement).closest('.cell') as HTMLElement | null;
    if (!t) return hideTip();
    const slot = Number(t.dataset.slot);
    if (Number.isNaN(slot)) return;
    showTip(e, slot);
  });
  grid.addEventListener('pointerleave', hideTip);

  return grid;
}

function renderDeleted(): HTMLElement {
  return h('section', { class: 'card deleted-card' }, [
    h('h2', {}, 'Event no longer exists'),
    h('p', { class: 'sub', style: 'color: var(--muted);' },
      'The organizer has deleted this event, or the link is invalid.'),
    h('p', { style: 'margin-bottom: 0;' }, [h('a', { class: 'btn', href: '/' }, '← My events')]),
  ]);
}

async function main() {
  let view: ParticipantView;
  try {
    view = await load();
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 404) {
      removeJoined(participantToken);
      app.append(renderDeleted());
    } else {
      app.append(h('div', { class: 'error' }, err instanceof Error ? err.message : 'Failed to load.'));
    }
    return;
  }

  upsertJoined({
    participantToken,
    eventId: view.event.id,
    eventName: view.event.name,
    myName: view.me.name,
    dates: view.event.dates,
    timeVoting: view.event.timeVoting,
    addedAt: Date.now(),
    lastSeen: Date.now(),
  });

  app.append(renderHeader(view.event));

  const mySlots = new Set<number>(view.me.slots);
  const status = h('span', { class: 'sub', style: 'color: var(--muted); margin-left: 10px;' }, 'Saved.');
  const signedInAs = h('span', { class: 'signed-in-as' }, [
    document.createTextNode('Signed in as '),
    h('strong', {}, view.me.name),
    document.createTextNode(' · changes save automatically.'),
  ]);

  // Cached "others" so rerenderGroup can reflect local changes instantly,
  // without waiting for a poll.
  let others: ParticipantSummary[] = view.others;
  let groupContainer: HTMLElement;

  function rerenderGroup() {
    const everyone: ParticipantSummary[] = [
      { name: view.me.name, slots: [...mySlots], updatedAt: Date.now() },
      ...others,
    ];
    if (view.event.timeVoting) {
      const wrap = groupContainer.querySelector('.grid-wrap');
      if (wrap) {
        wrap.innerHTML = '';
        wrap.append(buildGroupGrid(view.event, everyone));
      }
    } else {
      const newView = buildDateGroupView(view.event.dates, everyone);
      const old = groupContainer.querySelector('.date-group');
      if (old) old.replaceWith(newView);
    }
  }

  if (view.event.timeVoting) {
    const hoverLabel = h('div', { class: 'hover-label' }, DEFAULT_HOVER);
    const myGrid = buildMyGrid(view.event, mySlots, saveChanges, hoverLabel);

    const grids = h('section', { class: 'card grids' }, [
      h('div', {}, [
        h('h2', {}, ['Your availability ', status]),
        signedInAs,
        hoverLabel,
        h('div', { class: 'grid-wrap' }, [myGrid]),
        h('p', { class: 'sub', style: 'color: var(--muted);' }, 'Click and drag to paint when you are free.'),
      ]),
      (() => {
        groupContainer = h('div', {}, [
          h('h2', {}, 'Group availability'),
          h('div', { class: 'grid-wrap' }, [buildGroupGrid(view.event, [view.me, ...view.others])]),
        ]);
        return groupContainer;
      })(),
    ]);
    app.append(grids);
  } else {
    const mySelected = new Set<string>(view.event.dates.filter((_, i) => mySlots.has(i)));
    function syncMySlots() {
      mySlots.clear();
      view.event.dates.forEach((iso, i) => { if (mySelected.has(iso)) mySlots.add(i); });
    }
    const myCard = h('section', { class: 'card' }, [
      h('h2', {}, ['Which days can you make it? ', status]),
      signedInAs,
      buildDatePicker(view.event.dates, mySelected, () => { syncMySlots(); saveChanges(); }),
    ]);
    groupContainer = h('section', { class: 'card' }, [
      h('h2', {}, 'Group availability'),
      buildDateGroupView(view.event.dates, [view.me, ...view.others]),
    ]);
    app.append(myCard);
    app.append(groupContainer);
  }

  let saveTimer: number | undefined;
  let saving = false;
  let pendingAfterSave = false;

  async function doSave() {
    if (saving) { pendingAfterSave = true; return; }
    saving = true;
    status.textContent = 'Saving…';
    try {
      await apiFetch(`/api/p/${encodeURIComponent(participantToken)}`, null, {
        method: 'PUT',
        body: JSON.stringify({ slots: [...mySlots].sort((a, b) => a - b) }),
      });
      status.textContent = 'Saved.';
    } catch (err) {
      status.textContent = 'Save failed — ' + (err instanceof Error ? err.message : 'unknown');
    } finally {
      saving = false;
      if (pendingAfterSave) {
        pendingAfterSave = false;
        doSave();
      }
    }
  }

  function saveChanges() {
    status.textContent = 'Saving…';
    rerenderGroup();   // reflect my change in the group view right away
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(doSave, 300);
  }

  // Periodically refresh OTHER participants' availability.
  setInterval(async () => {
    try {
      const fresh = await apiFetch<ParticipantView>(
        `/api/p/${encodeURIComponent(participantToken)}`,
        null,
      );
      others = fresh.others;
      rerenderGroup();
    } catch {
      // ignore transient errors
    }
  }, 8000);
}

main();
