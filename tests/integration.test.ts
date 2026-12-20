import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import { Pool } from "pg";
import { chromium } from "playwright-core";
import { base, databaseUrl, mailLink, register, requireLocalFixtures, sampleTask, session } from "./http.mjs";

const password = "Local acceptance password 1";

async function setupHousehold(prefix: string) {
  const key = randomUUID();
  const email = `${prefix}-${key}@example.test`;
  const client = session();
  await register(client, email, password, `Admin ${prefix}`);
  const created = await client.request("/households", { name: `Abnahme ${key}` });
  assert.equal(created.status, 303, created.html);
  const list = created.location!;
  const household = list.replace(/\/tasks$/, "");
  return { key, email, client, list, household, householdId: household.split("/").at(-1)! };
}

test("two accounts complete the full MVP task lifecycle across rooms and viewports", async () => {
  requireLocalFixtures();
  const { key, client: alice, list, household } = await setupHousehold("mvp");
  const bobEmail = `bob-${key}@example.test`;
  const bob = session();
  await register(bob, bobEmail, password, "Bob");

  assert.equal((await alice.request(`${household}/invitations`, { email: bobEmail })).status, 303);
  const invite = new URL(await mailLink(bobEmail, "/invitations/")).pathname;
  assert.equal((await bob.request(invite, {})).status, 303);

  assert.equal((await alice.request(list, sampleTask)).status, 303);
  const listing = await bob.request(list);
  assert.equal(listing.status, 200);
  assert.match(listing.html, /Bad putzen/);
  assert.match(listing.html, /Überfällig/);
  const task = listing.html.match(/href="(\/tasks\/[a-f0-9-]+)"/)?.[1];
  assert.ok(task);

  assert.match((await bob.request(`${list}?room=other`)).html, /Bad putzen/);
  assert.doesNotMatch((await bob.request(`${list}?room=bathroom`)).html, /Bad putzen/);
  assert.match((await bob.request(`${list}/new?room=bathroom`)).html, /value="bathroom"\s+selected/);
  assert.equal((await alice.request(`${task}/edit`, { ...sampleTask, room: "bathroom" })).status, 303);
  assert.match((await bob.request(`${list}?room=bathroom`)).html, /Bad putzen/);

  assert.equal((await bob.request(`${task}/claim`, {})).status, 303);
  assert.match((await bob.request("/me/tasks")).html, /Bad putzen/);
  assert.doesNotMatch((await bob.request(`${list}?assignee=*`)).html, /Bad putzen/);

  assert.equal((await bob.request(`${task}/complete`, {})).status, 303);
  assert.doesNotMatch((await bob.request(list)).html, /Bad putzen/);
  assert.match((await bob.request(`${list}?status=DONE`)).html, /Bad putzen/);

  const reopen = await bob.request(`${task}/reopen`, { list: "household", room: "bathroom", status: "DONE" });
  assert.equal(reopen.status, 303);
  assert.equal(reopen.location, `${list}?status=DONE&room=bathroom`);

  if (process.env.BROWSER_EXECUTABLE) {
    const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE });
    try {
      for (const width of [390, 1280]) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        await page.goto(new URL("/login", base).href);
        await page.getByLabel("E-Mail").fill(bobEmail);
        await page.getByLabel("Passwort").fill(password);
        await Promise.all([page.waitForURL(`**${list}`), page.getByRole("button", { name: "Anmelden" }).click()]);
        const cards = page.getByRole("navigation", { name: "Räume" });
        assert.equal(await cards.getByRole("link").count(), 4);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        await cards.getByRole("link", { name: /^Bad/ }).click();
        await page.waitForURL(`**${list}?room=bathroom`);
        assert.equal(await cards.getByRole("link", { name: /^Bad/ }).getAttribute("aria-current"), "true");
        await page.close();
      }
    } finally { await browser.close(); }
  }
});

test("enforces household isolation, admin permissions and CSRF protection", async () => {
  requireLocalFixtures();
  const { key, client: alice, list, household } = await setupHousehold("authz");
  const bobEmail = `bob-authz-${key}@example.test`;
  const outsiderEmail = `outsider-${key}@example.test`;
  const bob = session(), outsider = session();
  await register(bob, bobEmail, password, "Bob");
  await register(outsider, outsiderEmail, password, "Drittes Konto");

  assert.equal((await alice.request(`${household}/invitations`, { email: bobEmail })).status, 303);
  const invite = new URL(await mailLink(bobEmail, "/invitations/")).pathname;
  assert.equal((await bob.request(invite, {})).status, 303);
  assert.equal((await alice.request(list, sampleTask)).status, 303);
  const task = (await alice.request(list)).html.match(/href="(\/tasks\/[a-f0-9-]+)"/)?.[1];
  assert.ok(task);

  assert.equal((await outsider.request(list)).status, 404);
  assert.equal((await outsider.request(list, sampleTask)).status, 404);
  assert.equal((await outsider.request(task)).status, 404);
  assert.equal((await outsider.request(`${task}/complete`, {})).status, 404);

  assert.equal((await bob.request(`${task}/delete`, {})).status, 403);
  assert.equal((await bob.request(`${household}/edit`, { name: "Unberechtigt" })).status, 403);
  assert.equal((await bob.request(`${household}/delete`, {})).status, 403);
  assert.equal((await bob.request(`${household}/invitations`, { email: outsiderEmail })).status, 403);

  assert.equal((await fetch(new URL("/households", base), {
    method: "POST", body: new URLSearchParams({ name: "Ohne Formularschlüssel" }),
  })).status, 403);
});

test("handles invitation limits, concurrent claims, admin succession and soft-delete retention", async t => {
  requireLocalFixtures();
  const db = new Pool({ connectionString: databaseUrl });
  t.after(() => db.end());

  const { key, email: aliceEmail, client: alice, list, household, householdId } = await setupHousehold("edge");
  const bobEmail = `bob-edge-${key}@example.test`;
  const thirdEmail = `third-edge-${key}@example.test`;
  const bob = session(), third = session();
  await register(bob, bobEmail, password, "Bob");
  await register(third, thirdEmail, password, "Drittes Konto");

  assert.equal((await alice.request(`${household}/invitations`, { email: thirdEmail })).status, 303);
  const expired = new URL(await mailLink(thirdEmail, "/invitations/")).pathname;
  await db.query("UPDATE invitations SET expires_at = now() - interval '1 day' WHERE token_hash = $1",
    [createHash("sha256").update(expired.split("/")[2]).digest("hex")]);
  assert.equal((await third.request(expired)).status, 410);
  assert.equal((await third.request(expired, {})).status, 410);

  assert.equal((await alice.request(`${household}/invitations`, { email: bobEmail })).status, 303);
  const invite = new URL(await mailLink(bobEmail, "/invitations/")).pathname;
  assert.equal((await third.request(invite, {})).status, 403);
  assert.equal((await bob.request(invite, {})).status, 303);
  assert.equal((await bob.request(invite, {})).status, 410);
  assert.equal((await bob.request("/households", { name: "Zweiter Haushalt" })).status, 409);

  assert.equal((await alice.request(list, sampleTask)).status, 303);
  const task = (await bob.request(list)).html.match(/href="(\/tasks\/[a-f0-9-]+)"/)?.[1];
  assert.ok(task);
  assert.deepEqual((await Promise.all([alice, bob].map(client => client.request(`${task}/claim`, {}))))
    .map(result => result.status).sort(), [303, 409]);

  const { rows: [aliceAccount] } = await db.query('SELECT id FROM "user" WHERE email = $1', [aliceEmail]);
  assert.equal((await bob.request(`${task}/assignee`, { assignee: aliceAccount.id })).status, 303);
  assert.equal((await alice.request(`${household}/leave`, {})).status, 303);
  assert.equal((await alice.request(list)).status, 404);
  assert.match((await bob.request(`${list}?assignee=*`)).html, /Bad putzen/);
  assert.equal((await bob.request(`${household}/edit`, { name: "Abnahme bestanden" })).status, 303);

  assert.equal((await bob.request(`${task}/delete`, {})).status, 303);
  assert.equal((await bob.request(task)).status, 404);
  const taskId = task.split("/").at(-1);
  assert.ok((await db.query("SELECT deleted_at FROM tasks WHERE id = $1", [taskId])).rows[0].deleted_at);
  assert.equal((await bob.request(`${household}/leave`, {})).status, 303);
  assert.ok((await db.query("SELECT deleted_at FROM households WHERE id = $1", [householdId])).rows[0].deleted_at);
});

test("validates task fields server-side and completes single-use password reset", async () => {
  requireLocalFixtures();
  const { email, client, list } = await setupHousehold("reset");

  assert.equal((await client.request(list, { ...sampleTask, title: "   " })).status, 400);
  assert.equal((await client.request(list, { ...sampleTask, effort_minutes: "0" })).status, 400);
  assert.equal((await client.request(list, { ...sampleTask, exertion: "6" })).status, 400);
  assert.equal((await client.request(list, { ...sampleTask, due_date: "2026-02-31" })).status, 400);
  assert.equal((await client.request(list, { ...sampleTask, room: "invalid" })).status, 400);

  assert.equal((await client.request("/password-reset", { email })).status, 303);
  const reset = await mailLink(email, "/api/auth/reset-password/");
  const callback = await client.request(reset);
  assert.equal(callback.status, 302);
  const confirmation = new URL(callback.location!, base);
  assert.equal((await client.request(confirmation.href)).status, 200);
  const token = confirmation.searchParams.get("token");
  assert.ok(token);

  const newPassword = "Local acceptance password 2";
  assert.equal((await client.request("/password-reset/confirm", { token, password: "short" })).status, 400);
  assert.equal((await client.request("/password-reset/confirm", { token, password: newPassword })).status, 303);
  assert.ok((await client.request("/password-reset/confirm", { token, password })).status >= 400);

  assert.equal((await client.request("/login", { email, password: newPassword })).status, 303);
  assert.equal((await client.request("/me/tasks")).status, 200);
  assert.equal((await client.request("/logout", {})).status, 303);
  assert.equal((await client.request("/me/tasks")).location, "/login");
});