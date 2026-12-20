import { Problem } from "./problem.ts";
import { defaultRoom, findRoom, type RoomId } from "./rooms.ts";

export interface TaskInput {
  title: string;
  description: string;
  dueDate: string | null;
  minutes: number;
  exertion: number;
  urgent: boolean;
  important: boolean;
  room: RoomId;
}

export const text = (value: unknown) => typeof value === "string" ? value : "";
export const dateLabel = (date: string | null) => date ? date.split("-").reverse().join(".") : "Ohne Termin";
export const emailAddress = (value: unknown) => text(value).trim().toLowerCase();
export const emailValid = (email: string) => email.length <= 254 &&
  /^[a-z0-9][a-z0-9._%+'-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email);

export function taskStatus(value: unknown) {
  return value === "ALL" || value === "DONE" ? value : "OPEN";
}

export function listLink(path: string, status: string, assignee: string, room?: RoomId) {
  const query = new URLSearchParams();
  if (status !== "OPEN") query.set("status", status);
  if (assignee) query.set("assignee", assignee);
  if (room) query.set("room", room);
  return query.size ? `${path}?${query}` : path;
}

export function pickNext(value: unknown) {
  const candidate = text(value);
  return /^\/invitations\/[\w-]{43}\/accept$/.test(candidate) ? candidate : "/";
}

export function requiredText(value: unknown, label: string, max: number) {
  const input = text(value).trim();
  if (!input || input.length > max) throw new Problem(400, `${label}: 1 bis${max} Zeichen erforderlich.`);
  return input;
}

export function taskForm(body: Record<string, unknown> = {}, fallbackRoom: RoomId = defaultRoom) {
  return {
    title: text(body.title), description: text(body.description), due_date: text(body.due_date).trim(),
    effort_minutes: text(body.effort_minutes).trim(), exertion: text(body.exertion).trim() || "1",
    urgent: body.urgent === "on", important: body.important === "on",
    room: body.room === undefined ? fallbackRoom : text(body.room),
  };
}

export function taskInput(form: ReturnType<typeof taskForm>): TaskInput {
  const title = requiredText(form.title, "Titel", 150);
  const minutesRaw = form.effort_minutes.trim();
  const exertionRaw = form.exertion.trim();
  const minutes = Number(minutesRaw);
  const exertion = Number(exertionRaw);
  if (!/^\d+$/.test(minutesRaw) || !Number.isInteger(minutes) || minutes < 1 || minutes > 2_147_483_647) {
    throw new Problem(400, "Gib den Aufwand als positive ganze Minutenzahl an.");
  }
  if (!/^[1-5]$/.test(exertionRaw)) throw new Problem(400, "Wähle eine Anstrengung von 1 bis 5.");
  if (form.description.length > 2000) throw new Problem(400, "Die Beschreibung darf höchstens 2000 Zeichen lang sein.");
  const due = form.due_date.trim();
  if (due && (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(due) ||
      !Number.isFinite(Date.parse(due)) || new Date(due).toISOString().slice(0, 10) !== due)) {
    throw new Problem(400, "Gib ein gültiges Fälligkeitsdatum an.");
  }
  const room = findRoom(form.room);
  if (!room) throw new Problem(400, "Wähle einen gültigen Raum.");
  return { title, description: form.description.trim(), dueDate: due || null, minutes, exertion, room: room.id,
    urgent: form.urgent, important: form.important };
}