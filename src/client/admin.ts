import type { AdminView, EventConfig, ParticipantSummary } from '../shared/types.js';
import {
  apiFetch,
  buildDateGroupView,
  buildGrid,
  h,
  heatColor,
  modelFromConfig,
  removeCreated,
  slotLabel,
  upsertCreated,
} from './common.js';

const app = document.getElementById('app') as HTMLElement;
const adminToken = window.location.pathname.split('/').pop() ?? '';

async function load(): Promise<AdminView> {
  return apiFetch<AdminView>(`/api/admin/${encodeURIComponent(adminToken)}`, null);
}

function renderHeader(event: EventConfig): HTMLElement {
  const rightSide = h('div', {}, [h('h1', {}, event.name)]);
  if (event.description) {
    rightSide.append(h('div', { class: 'sub event-description' }, event.description));
  }
  return h('header', { class: 'page' }, [
    rightSide,
    h('a', { href: '/' }, '← My events'),
  ]);
}

function renderParticipantList(participants: AdminView['participants']): HTMLElement {
  const answered = participants.filter((p) => p.slots.length > 0).length;
  const card = h('section', { class: 'card' }, [
    h('h2', {}, 'Responses'),
    h('p', { class: 'sub', style: 'color: var(--muted); margin-top: -6px;' },
      `${answered} of ${participants.length} ${participants.length === 1 ? 'person has' : 'people have'} filled in availability.`),
  ]);
  const list = h('ul', { class: 'name-list' });
  for (const p of participants) {
    const responded = p.slots.length > 0;
    list.append(
      h('li', { class: responded ? 'responded' : 'pending' }, [
        h('span', {}, p.name),
        h('span', { class: 'status' }, responded ? 'responded' : 'no response yet'),
      ]),
    );
  }
  card.append(list);
  return card;
}

function renderHeatmap(event: EventConfig, participants: ParticipantSummary[]): HTMLElement {
  if (!event.timeVoting) {
    return h('section', { class: 'card' }, [
      h('h2', {}, 'Group availability'),
      buildDateGroupView(event.dates, participants),
    ]);
  }
  const model = modelFromConfig(event);
  const { el: grid, cells } = buildGrid(model, { readonly: true });

  const counts = new Int32Array(model.totalSlots);
  const peoplePerSlot: string[][] = Array.from({ length: model.totalSlots }, () => []);
  for (const p of participants) {
    for (const s of p.slots) {
      if (s >= 0 && s < model.totalSlots) {
        counts[s] += 1;
        peoplePerSlot[s].push(p.name);
      }
    }
  }

  const respondents = participants.filter((p) => p.slots.length > 0).length;
  for (let s = 0; s < cells.length; s++) {
    const cell = cells[s];
    cell.style.background = heatColor(counts[s], respondents);
    if (counts[s] > 0) cell.textContent = ''; // no numbers; tooltip conveys detail
  }

  // Tooltip
  const tooltip = h('div', { class: 'tooltip' }) as HTMLElement;
  tooltip.style.display = 'none';
  document.body.append(tooltip);

  function showTip(ev: PointerEvent, slot: number) {
    const names = peoplePerSlot[slot];
    const missing = participants.filter((p) => !names.includes(p.name)).map((p) => p.name);
    tooltip.innerHTML = '';
    tooltip.append(
      h('div', {}, `${slotLabel(slot, model)}`),
      h('div', {}, `${names.length} / ${participants.length} available`),
    );
    if (names.length > 0) tooltip.append(h('div', { class: 'names' }, names.join(', ')));
    if (missing.length > 0 && missing.length < participants.length)
      tooltip.append(h('div', { class: 'names', style: 'color:#fca5a5;' }, 'Missing: ' + missing.join(', ')));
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

  return h('section', { class: 'card' }, [
    h('h2', {}, 'Group availability'),
    h('div', { class: 'grid-wrap' }, [grid]),
    h('div', { class: 'legend' }, [
      document.createTextNode('Less'),
      (() => {
        const scale = h('div', { class: 'scale' });
        for (let i = 0; i <= 4; i++) {
          const span = document.createElement('span');
          span.style.background = heatColor(i, 4);
          scale.append(span);
        }
        return scale;
      })(),
      document.createTextNode('More'),
      h('span', { style: 'margin-left: 8px;' }, `Hover a cell for details.`),
    ]),
  ]);
}

function renderAll(view: AdminView) {
  upsertCreated({
    adminToken,
    eventId: view.event.id,
    name: view.event.name,
    dates: view.event.dates,
    timeVoting: view.event.timeVoting,
    createdAt: view.event.createdAt,
    lastSeen: Date.now(),
  });
  app.innerHTML = '';
  app.append(renderHeader(view.event));
  app.append(renderPublicLink(view.event.id));
  if (view.participants.length > 0) app.append(renderParticipantList(view.participants));
  app.append(renderHeatmap(view.event, view.participants));
}

function renderPublicLink(eventId: string): HTMLElement {
  const url = window.location.origin + `/e/${eventId}`;
  const input = h('input', { type: 'text', readonly: true, value: url }) as HTMLInputElement;
  input.addEventListener('click', () => input.select());
  const copyBtn = h('button', { type: 'button' }, 'Copy link');
  copyBtn.addEventListener('click', async () => {
    await navigator.clipboard.writeText(url);
    const original = copyBtn.textContent;
    copyBtn.textContent = 'Copied!';
    setTimeout(() => { copyBtn.textContent = original; }, 1200);
  });
  const openBtn = h('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener' }, 'Open');
  return h('section', { class: 'card' }, [
    h('h2', {}, 'Share this link'),
    h('p', { class: 'sub', style: 'color: var(--muted); margin-top: -6px;' },
      'Anyone with the link can enter their name and mark their availability. Paste it into email, chat, or a calendar invite.'),
    h('div', { class: 'public-link' }, [input, copyBtn, openBtn]),
  ]);
}

function renderDeleted(): HTMLElement {
  return h('section', { class: 'card deleted-card' }, [
    h('h2', {}, 'Event no longer exists'),
    h('p', { class: 'sub', style: 'color: var(--muted);' },
      'This event has been deleted, or the link is invalid.'),
    h('p', { style: 'margin-bottom: 0;' }, [h('a', { class: 'btn', href: '/' }, '← My events')]),
  ]);
}

async function main() {
  try {
    renderAll(await load());
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 404) {
      removeCreated(adminToken);
      app.append(renderDeleted());
    } else {
      app.append(h('div', { class: 'error' }, err instanceof Error ? err.message : 'Failed to load event.'));
    }
  }
}

main();

// Re-fetch periodically so the host sees new submissions.
setInterval(async () => {
  try {
    renderAll(await apiFetch<AdminView>(`/api/admin/${encodeURIComponent(adminToken)}`, null));
  } catch {
    // ignore transient errors
  }
}, 8000);
