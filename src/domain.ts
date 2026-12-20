import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { db } from "./config.ts";
import type { RatedTask } from "./priority.ts";
import { Problem } from "./problem.ts";
import { rooms, type RoomId } from "./rooms.ts";
import type { TaskInput } from "./validation.ts";

export { Problem, type TaskInput };

interface Membership {
  id: string;
  name: string;
  role: "ADMIN" | "MEMBER";
}

export interface Task extends RatedTask {
  household_id: string;
  created_by: string;
  assignee_id: string | null;
  assignee_name: string | null;
  description: string;
  room: RoomId;
  title: string;
  status: "OPEN" | "DONE";
}

type Connection = typeof db | PoolClient;
const taskColumns = `t.id, t.household_id, t.created_by, t.assignee_id, u.name AS assignee_name,
  t.title, t.description, t.room, t.due_date::text, t.effort_minutes, t.exertion,
  t.urgent, t.important, t.status, t.created_at`;

export async function membership(userId: string, connection: Connection = db) {
  const { rows } = await connection.query<Membership>(`
    SELECT h.id, h.name, m.role FROM memberships m JOIN households h ON h.id = m.household_id
    WHERE m.user_id = $1 AND h.deleted_at IS NULL`, [userId]);
  return rows[0];
}

export async function requireMembership(householdId: string, userId: string, connection: Connection = db) {
  if (!isUuid(householdId)) throw missing();
  const result = await membership(userId, connection);
  if (result?.id !== householdId) throw missing();
  return result;
}

export function missing() { return new Problem(404, "Diese Seite wurde nicht gefunden."); }
export function forbidden() { return new Problem(403, "Dafür fehlt dir die Berechtigung."); }
function conflict(message: string) { return new Problem(409, message); }
export function isUuid(id: string) { return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id); }
function digest(token: string) { return createHash("sha256").update(token).digest("hex"); }

async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function lockHousehold(client: PoolClient, id: string) {
  if (!isUuid(id)) throw missing();
  const result = await client.query("SELECT id FROM households WHERE id = $1 AND deleted_at IS NULL FOR UPDATE", [id]);
  if (!result.rowCount) throw missing();
}

async function requireNoHousehold(client: PoolClient, userId: string) {
  await client.query('SELECT id FROM "user" WHERE id = $1 FOR UPDATE', [userId]);
  if (await membership(userId, client)) throw conflict("Du bist bereits Mitglied eines Haushalts.");
}

export function createHousehold(userId: string, name: string) {
  return transaction(async client => {
    await requireNoHousehold(client, userId);
    const { rows: [household] } = await client.query<{ id: string }>(
      "INSERT INTO households (name) VALUES ($1) RETURNING id", [name],
    );
    await client.query("INSERT INTO memberships (user_id, household_id, role) VALUES ($1, $2, 'ADMIN')",
      [userId, household.id]);
    return household.id;
  });
}

export function changeHousehold(userId: string, id: string, action: "edit" | "delete" | "leave", name: string) {
  return transaction(async client => {
    await lockHousehold(client, id);
    const member = await requireMembership(id, userId, client);
    if (action !== "leave" && member.role !== "ADMIN") throw forbidden();
    if (action === "edit") {
      await client.query("UPDATE households SET name = $2 WHERE id = $1", [id, name]);
      return;
    }
    if (action === "delete") {
      await client.query("UPDATE households SET deleted_at = now() WHERE id = $1", [id]);
      await client.query("DELETE FROM memberships WHERE household_id = $1", [id]);
      return;
    }
    await client.query(`UPDATE tasks SET assignee_id = NULL
      WHERE household_id = $1 AND assignee_id = $2 AND status = 'OPEN' AND deleted_at IS NULL`, [id, userId]);
    await client.query("DELETE FROM memberships WHERE household_id = $1 AND user_id = $2", [id, userId]);
    const { rows: [successor] } = await client.query<{ user_id: string; role: string }>(`
      SELECT user_id, role FROM memberships WHERE household_id = $1
      ORDER BY (role = 'ADMIN') DESC, joined_at, user_id LIMIT 1`, [id]);
    if (!successor) await client.query("UPDATE households SET deleted_at = now() WHERE id = $1", [id]);
    else if (successor.role !== "ADMIN") {
      await client.query("UPDATE memberships SET role = 'ADMIN' WHERE user_id = $1 AND household_id = $2",
        [successor.user_id, id]);
    }
  });
}

export async function members(id: string) {
  const { rows } = await db.query<{ id: string; name: string; role: string }>(`
    SELECT u.id, u.name, m.role FROM memberships m JOIN "user" u ON u.id = m.user_id
    WHERE m.household_id = $1 ORDER BY u.name, u.id`, [id]);
  return rows;
}

export function createInvitation(userId: string, id: string, email: string) {
  return transaction(async client => {
    await lockHousehold(client, id);
    const household = await requireMembership(id, userId, client);
    if (household.role !== "ADMIN") throw forbidden();
    const token = randomBytes(32).toString("base64url");
    await client.query(`INSERT INTO invitations (token_hash, household_id, email, expires_at)
      VALUES ($1, $2, $3, now() + interval '7 days')`, [digest(token), id, email]);
    return { token, household: household.name };
  });
}

export async function discardInvitation(token: string) {
  await db.query("DELETE FROM invitations WHERE token_hash = $1 AND accepted_at IS NULL", [digest(token)]);
}

type Invitation = { household_id: string; email: string; name: string };
export async function invitation(token: string, connection: Connection = db) {
  if (!/^[\w-]{43}$/.test(token)) throw missing();
  const { rows } = await connection.query<Invitation>(`
    SELECT i.household_id, i.email, h.name FROM invitations i JOIN households h ON h.id = i.household_id
    WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.expires_at > now() AND h.deleted_at IS NULL`,
    [digest(token)]);
  if (!rows[0]) throw new Problem(410, "Die Einladung ist ungültig, abgelaufen oder bereits angenommen.");
  return rows[0];
}

export async function acceptInvitation(userId: string, email: string, token: string) {
  const preliminary = await invitation(token);
  return transaction(async client => {
    await lockHousehold(client, preliminary.household_id);
    const invite = await invitation(token, client);
    if (invite.email !== email.toLowerCase()) throw forbidden();
    await requireNoHousehold(client, userId);
    await client.query("INSERT INTO memberships (user_id, household_id, role) VALUES ($1, $2, 'MEMBER')",
      [userId, invite.household_id]);
    await client.query("UPDATE invitations SET accepted_at = now() WHERE token_hash = $1", [digest(token)]);
    return invite.household_id;
  });
}

export function createTask(userId: string, id: string, input: TaskInput) {
  return transaction(async client => {
    await lockHousehold(client, id);
    await requireMembership(id, userId, client);
    await client.query(`INSERT INTO tasks
      (household_id, created_by, title, description, due_date, effort_minutes, exertion, urgent, important, room)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [id, userId, ...taskValues(input)]);
  });
}

function taskValues(input: TaskInput) {
  return [input.title, input.description, input.dueDate, input.minutes, input.exertion, input.urgent, input.important, input.room];
}

export async function listTasks(householdId: string, status: string, assignee: string, userId: string) {
  const result = await db.query<Task>(`
    SELECT ${taskColumns} FROM tasks t LEFT JOIN "user" u ON u.id = t.assignee_id
    JOIN memberships m ON m.household_id = t.household_id AND m.user_id = $4
    JOIN households h ON h.id = t.household_id AND h.deleted_at IS NULL
    WHERE t.household_id = $1 AND t.deleted_at IS NULL
      AND ($2 = 'ALL' OR t.status = $2)
      AND ($3 = '' OR ($3 = '*' AND t.assignee_id IS NULL) OR t.assignee_id = $3)`,
    [householdId, status, assignee, userId]);
  return result.rows;
}

export async function openRoomCounts(householdId: string, assignee: string, userId: string) {
  const { rows } = await db.query<{ room: RoomId; count: number }>(`
    SELECT t.room, COUNT(*)::integer AS count FROM tasks t
    JOIN memberships m ON m.household_id = t.household_id AND m.user_id = $3
    JOIN households h ON h.id = t.household_id AND h.deleted_at IS NULL
    WHERE t.household_id = $1 AND t.deleted_at IS NULL AND t.status = 'OPEN'
      AND ($2 = '' OR ($2 = '*' AND t.assignee_id IS NULL) OR t.assignee_id = $2)
    GROUP BY t.room`,
    [householdId, assignee, userId]);
  const counts = new Map<RoomId, number>(rooms.map(item => [item.id, 0]));
  for (const row of rows) counts.set(row.room, row.count);
  return counts;
}

export async function getTask(id: string, userId: string, connection: Connection = db) {
  if (!isUuid(id)) throw missing();
  const { rows: [task] } = await connection.query<Task>(`
    SELECT ${taskColumns} FROM tasks t LEFT JOIN "user" u ON u.id = t.assignee_id
    JOIN memberships m ON m.household_id = t.household_id AND m.user_id = $2
    JOIN households h ON h.id = t.household_id AND h.deleted_at IS NULL
    WHERE t.id = $1 AND t.deleted_at IS NULL`, [id, userId]);
  if (!task) throw missing();
  return task;
}

type TaskChange = { action: "edit"; input: TaskInput } |
  { action: "assignee"; assignee: string | null } |
  { action: "delete" | "claim" | "complete" | "reopen" };

export async function changeTask(userId: string, id: string, change: TaskChange) {
  const preliminary = await getTask(id, userId);
  return transaction(async client => {
    await lockHousehold(client, preliminary.household_id);
    const task = await getTask(id, userId, client);
    const member = await requireMembership(task.household_id, userId, client);
    switch (change.action) {
      case "edit":
        await client.query(`UPDATE tasks SET title=$2,description=$3,due_date=$4,effort_minutes=$5,
          exertion=$6,urgent=$7,important=$8,room=$9 WHERE id=$1`, [id, ...taskValues(change.input)]);
        break;
      case "delete":
        if (task.created_by !== userId && member.role !== "ADMIN") throw forbidden();
        await client.query("UPDATE tasks SET deleted_at = now() WHERE id = $1", [id]);
        break;
      case "claim": {
        const result = await client.query(`UPDATE tasks SET assignee_id = $2
          WHERE id = $1 AND status = 'OPEN' AND assignee_id IS NULL`, [id, userId]);
        if (!result.rowCount) throw conflict("Diese Aufgabe kann nicht mehr übernommen werden.");
        break;
      }
      case "assignee":
        if (task.status !== "OPEN") throw conflict("Nur offene Aufgaben können zugewiesen werden.");
        if (change.assignee) await requireMembership(task.household_id, change.assignee, client);
        await client.query("UPDATE tasks SET assignee_id = $2 WHERE id = $1", [id, change.assignee]);
        break;
      case "complete":
        if (task.status !== "OPEN") throw conflict("Diese Aufgabe ist bereits erledigt.");
        await client.query("UPDATE tasks SET status = 'DONE', completed_at = now() WHERE id = $1", [id]);
        break;
      case "reopen":
        if (task.status !== "DONE") throw conflict("Diese Aufgabe ist bereits offen.");
        await client.query(`UPDATE tasks SET status = 'OPEN', completed_at = NULL,
          assignee_id = CASE WHEN EXISTS (
            SELECT 1 FROM memberships WHERE user_id = tasks.assignee_id AND household_id = tasks.household_id
          ) THEN assignee_id ELSE NULL END WHERE id = $1`, [id]);
        break;
    }
    return task.household_id;
  });
}