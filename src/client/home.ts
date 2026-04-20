import {
  apiFetch,
  formatDateHeader,
  getCreated,
  getJoined,
  h,
  removeCreated,
  removeJoined,
  removeJoinedByEventId,
  type MyCreated,
  type MyJoined,
} from './common.js';

const app = document.getElementById('app') as HTMLElement;

function formatDateList(dates: string[]): string {
  if (dates.length === 0) return '';
  if (dates.length <= 3) {
    return dates.map((d) => {
      const { date, dow } = formatDateHeader(d);
      return `${dow} ${date}`;
    }).join(', ');
  }
  const first = formatDateHeader(dates[0]);
  const last = formatDateHeader(dates[dates.length - 1]);
  return `${first.date} – ${last.date} (${dates.length} dates)`;
}

function relative(t: number): string {
  const diff = Date.now() - t;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)}h ago`;
  return new Date(t).toLocaleDateString();
}

function renderEventRow(opts: {
  title: string;
  sub: string;
  href: string;
  lastSeen: number;
  action?: HTMLElement;
}): HTMLElement {
  const link = h('a', { class: 'event-row', href: opts.href }, [
    h('div', { class: 'event-row-main' }, [
      h('div', { class: 'event-row-title' }, opts.title),
      h('div', { class: 'event-row-sub' }, opts.sub),
    ]),
    h('div', { class: 'event-row-meta' }, `last opened ${relative(opts.lastSeen)}`),
  ]);
  const children: HTMLElement[] = [link];
  if (opts.action) children.push(opts.action);
  return h('div', { class: 'event-row-wrap' }, children);
}

function render() {
  app.innerHTML = '';

  const created = getCreated().sort((a, b) => b.lastSeen - a.lastSeen);
  const joined = getJoined().sort((a, b) => b.lastSeen - a.lastSeen);
  // If an event is in both lists (host is also a participant), show only in "created".
  const createdEventIds = new Set(created.map((e) => e.eventId));
  const joinedFiltered = joined.filter((e) => !createdEventIds.has(e.eventId));

  app.append(
    h('header', { class: 'page' }, [
      h('div', {}, [
        h('h1', {}, 'meetingplan'),
        h('div', { class: 'sub' }, 'Your events'),
      ]),
      h('a', { class: 'btn', href: '/new' }, '+ New event'),
    ]),
  );

  if (created.length === 0 && joinedFiltered.length === 0) {
    app.append(
      h('div', { class: 'card', style: 'text-align: center; padding: 40px 20px;' }, [
        h('p', { style: 'color: var(--muted); margin-top: 0;' }, "You haven't created or joined any events yet."),
        h('p', { style: 'margin-bottom: 0;' }, [h('a', { class: 'btn', href: '/new' }, 'Create your first event →')]),
      ]),
    );
    return;
  }

  if (created.length > 0) {
    const list = h('div', { class: 'event-list' });
    for (const e of created) list.append(renderCreatedRow(e));
    app.append(h('section', { class: 'card' }, [h('h2', {}, 'Events you created'), list]));
  }
  if (joinedFiltered.length > 0) {
    const list = h('div', { class: 'event-list' });
    for (const e of joinedFiltered) list.append(renderJoinedRow(e));
    app.append(h('section', { class: 'card' }, [h('h2', {}, "Events you've joined"), list]));
  }

  app.append(
    h('p', { class: 'sub', style: 'color: var(--muted); font-size: 12px; text-align: center; margin-top: 20px;' },
      'This list lives in your browser only. Clearing site data or switching browsers will reset it.'),
  );
}

function renderCreatedRow(e: MyCreated): HTMLElement {
  const dates = formatDateList(e.dates);
  const time = e.timeVoting ? ' · with times' : '';
  const deleteBtn = h('button', {
    type: 'button',
    class: 'event-row-delete',
    title: 'Delete this event',
    'aria-label': `Delete ${e.name}`,
  }, '🗑');
  deleteBtn.addEventListener('click', async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (!window.confirm(`Delete "${e.name}"?\n\nThis cannot be undone. All participant links will stop working and availability responses will be erased.`)) return;
    deleteBtn.disabled = true;
    try {
      await apiFetch(`/api/admin/${encodeURIComponent(e.adminToken)}`, null, { method: 'DELETE' });
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status !== 404) {
        deleteBtn.disabled = false;
        window.alert('Delete failed: ' + (err instanceof Error ? err.message : 'unknown'));
        return;
      }
      // 404 means it was already gone — fall through to clean up local entry.
    }
    removeCreated(e.adminToken);
    removeJoinedByEventId(e.eventId);
    render();
  });
  return renderEventRow({
    title: e.name,
    sub: `${dates}${time}`,
    href: `/a/${e.adminToken}`,
    lastSeen: e.lastSeen,
    action: deleteBtn,
  });
}
function renderJoinedRow(e: MyJoined): HTMLElement {
  const dates = formatDateList(e.dates);
  const time = e.timeVoting ? ' · with times' : '';
  return renderEventRow({
    title: e.eventName,
    sub: `as ${e.myName} · ${dates}${time}`,
    href: `/p/${e.participantToken}`,
    lastSeen: e.lastSeen,
  });
}

render();
