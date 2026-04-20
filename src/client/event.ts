import type { EventConfig, JoinRequest, JoinResponse, PublicEventView } from '../shared/types.js';
import {
  apiFetch,
  getJoined,
  h,
} from './common.js';

const app = document.getElementById('app') as HTMLElement;
const eventId = window.location.pathname.split('/').pop() ?? '';

// If this browser already joined this event, jump to the participant page.
(() => {
  const existing = getJoined().find((e) => e.eventId === eventId);
  if (existing) {
    window.location.replace(`/p/${existing.participantToken}`);
  }
})();

async function load(): Promise<PublicEventView> {
  return apiFetch<PublicEventView>(`/api/e/${encodeURIComponent(eventId)}`, eventId);
}

function renderEventHeader(event: EventConfig): HTMLElement {
  const left = h('div', {}, [h('h1', {}, event.name)]);
  if (event.description) {
    left.append(h('div', { class: 'sub event-description' }, event.description));
  }
  return h('header', { class: 'page' }, [left]);
}

function renderNameForm(view: PublicEventView) {
  const existingNames = new Set(view.participants.map((p) => p.name.toLowerCase()));

  const nameInput = h('input', { type: 'text', required: true, placeholder: 'Your name', maxlength: 100 }) as HTMLInputElement;
  const submit = h('button', { type: 'submit', class: 'btn' }, 'Continue →') as HTMLButtonElement;
  const errorBox = h('div', { class: 'error', style: 'display:none;' }) as HTMLDivElement;

  const form = h('form', { class: 'card' }, [
    h('h2', { style: 'margin-top:0;' }, "What's your name?"),
    h('p', { class: 'sub', style: 'color: var(--muted); margin-top: -6px;' },
      'Enter the name others will see next to your availability.'),
    h('label', {}, [
      h('span', { class: 'lbl' }, 'Name'),
      nameInput,
    ]),
    errorBox,
    h('div', { style: 'display:flex; gap:10px; margin-top: 8px;' }, [submit]),
  ]) as HTMLFormElement;

  nameInput.focus();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.style.display = 'none';
    const name = nameInput.value.trim();
    if (!name) { showError('Name is required.'); return; }

    if (existingNames.has(name.toLowerCase())) {
      if (!window.confirm(
        `Someone named "${name}" has already joined this event. Continue anyway (you'll have a separate entry)?`,
      )) return;
    }

    submit.disabled = true;
    try {
      const body: JoinRequest = { name };
      const data = await apiFetch<JoinResponse>(`/api/e/${encodeURIComponent(eventId)}/join`, eventId, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      // (password is already cached under eventId — participant page will reuse it on load)
      window.location.replace(`/p/${data.participantToken}`);
    } catch (err) {
      submit.disabled = false;
      showError(err instanceof Error ? err.message : 'Failed to join.');
    }
  });

  function showError(msg: string) {
    errorBox.textContent = msg;
    errorBox.style.display = 'block';
  }

  app.append(
    renderEventHeader(view.event),
    form,
    h('p', { class: 'sub', style: 'color: var(--muted); text-align: center; font-size: 12px; margin-top: 8px;' },
      `${view.participants.length} ${view.participants.length === 1 ? 'person has' : 'people have'} joined so far.`),
  );
}

async function main() {
  let view: PublicEventView;
  try {
    view = await load();
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 404) {
      app.append(h('section', { class: 'card deleted-card' }, [
        h('h2', {}, 'Event no longer exists'),
        h('p', { class: 'sub', style: 'color: var(--muted);' },
          'The organizer has deleted this event, or the link is invalid.'),
        h('p', { style: 'margin-bottom: 0;' }, [h('a', { class: 'btn', href: '/' }, '← My events')]),
      ]));
    } else {
      app.append(h('div', { class: 'error' }, err instanceof Error ? err.message : 'Failed to load.'));
    }
    return;
  }
  renderNameForm(view);
}

main();
