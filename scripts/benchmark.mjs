import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { databaseUrl, register, requireLocalFixtures, sampleTask, session } from "../tests/http.mjs";

requireLocalFixtures();
const db = new Pool({ connectionString: databaseUrl });
const userCount = 10;
const rounds = 10;
const key = randomUUID();
const timings = new Map([
  ["Liste", []], ["Aufgabe speichern", []], ["Login", []],
  ["Reset anfordern", []], ["Einladung", []],
]);
const password = "Local performance fixture password 1";

async function timed(label, call, expected) {
  const start = performance.now();
  const result = await call();
  timings.get(label).push(performance.now() - start);
  assert.equal(result.status, expected, result.html);
}

function percentile(samples, fraction) {
  return samples[Math.ceil(samples.length * fraction) - 1];
}

function summary(label, samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return { Route: label, Requests: sorted.length,
    "p50 (ms)": percentile(sorted, .50).toFixed(1), "p99 (ms)": percentile(sorted, .99).toFixed(1),
    "Unter 100 ms": `${(100 * sorted.filter(ms => ms < 100).length / sorted.length).toFixed(2)}%` };
}

try {
  const clients = [];
  for (let index = 0; index < userCount; index++) {
    const client = session();
    const email = `benchmark-${key}-${index}@example.test`;
    await register(client, email, password);
    const created = await client.request("/households", { name: `Benchmark ${key} ${index}` });
    assert.equal(created.status, 303, created.html);
    const list = created.location;
    const house = list.split("/")[2];
    const { rows } = await db.query(
      `INSERT INTO tasks (household_id, created_by, title, due_date, effort_minutes, exertion, urgent, important)
       SELECT $1, u.id, 'Aufgabe ' || n, current_date + (n % 15 - 5), (n % 95) + 10, (n % 5) + 1,
         n % 3 = 0, n % 2 = 0 FROM "user" u CROSS JOIN generate_series(1,100) AS n WHERE u.email = $2
       RETURNING id`, [house, email]);
    assert.equal(rows.length, 100);
    clients.push({ client, email, list, house, task: rows[0].id, index });
  }
  await Promise.all(clients.map(({ client, list }) => client.request(list)));
  await Promise.all(clients.map(async ({ client, email, list, house, task, index }) => {
    for (let round = 0; round < rounds; round++) {
      for (let i = 0; i < 16; i++) await timed("Liste", () => client.request(list), 200);
      await timed("Aufgabe speichern", () => client.request(`/tasks/${task}/edit`, sampleTask), 303);
      await client.request("/logout", {});
      await client.request("/login");
      await timed("Login", () => client.request("/login", { email, password }), 303);
      await timed("Reset anfordern", () => client.request("/password-reset", { email }), 303);
      await timed("Einladung", () => client.request(`/households/${house}/invitations`,
        { email: `invite-${key}-${index}-${round}@example.test` }), 303);
    }
  }));
  const total = [...timings.values()].flat();
  console.table([...timings].map(([label, samples]) => summary(label, samples)).concat(summary("Gesamt", total)));
  const passed = total.filter(ms => ms < 100).length / total.length >= .99;
  console.log(`NFA-05 unter diesen lokalen Testbedingungen: ${passed ? "erfüllt" : "nicht erfüllt"}.`);
} finally {
  // Keep the isolated fixture rows for inspecting the measured data.
  await db.end();
}
