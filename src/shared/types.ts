// Types shared between server and client.

export interface EventConfig {
  id: string;
  name: string;
  description: string;   // may be empty
  dates: string[];       // YYYY-MM-DD, in order
  timeVoting: boolean;   // if false, participants only pick dates; time fields unused
  startMinutes: number;  // minutes past midnight
  endMinutes: number;    // minutes past midnight (exclusive)
  slotMinutes: number;   // size of each slot
  timezone: string;      // IANA tz name (display only)
  hasPassword: boolean;
  createdAt: number;
}

export interface ParticipantSummary {
  name: string;
  slots: number[];       // indexes of available slots
  updatedAt: number;
}

export interface ParticipantWithToken extends ParticipantSummary {
  token: string;
}

export interface AdminView {
  event: EventConfig;
  participants: ParticipantWithToken[];
}

export interface ParticipantView {
  event: EventConfig;
  me: ParticipantSummary & { token: string };
  others: ParticipantSummary[];
}

export interface CreateEventRequest {
  name: string;
  description?: string;
  dates: string[];
  timeVoting?: boolean;   // default false: participants pick dates only
  startMinutes?: number;  // required when timeVoting is true
  endMinutes?: number;    // required when timeVoting is true
  slotMinutes?: number;
  timezone: string;
  password?: string;
}

export interface PublicEventView {
  event: EventConfig;
  participants: ParticipantSummary[];
}
export interface JoinRequest { name: string; }
export interface JoinResponse { participantToken: string; }

export interface CreateEventResponse {
  eventId: string;
  adminToken: string;
}

export function slotsPerDay(cfg: Pick<EventConfig, 'startMinutes' | 'endMinutes' | 'slotMinutes'>): number {
  return Math.floor((cfg.endMinutes - cfg.startMinutes) / cfg.slotMinutes);
}

export function totalSlots(cfg: Pick<EventConfig, 'dates' | 'startMinutes' | 'endMinutes' | 'slotMinutes'>): number {
  return cfg.dates.length * slotsPerDay(cfg);
}
