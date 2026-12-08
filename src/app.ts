import { randomBytes, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import express, { type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { auth, config, db, sendMail } from "./config.ts";
import * as domain from "./domain.ts";
import { rateTask, sortTasks } from "./priority.ts";
import { defaultRoom, findRoom, rooms, type RoomId } from "./rooms.ts";

type User = typeof auth.$Infer.Session.user;
const views = fileURLToPath(new URL("../views/", import.meta.url));
const assets = fileURLToPath(new URL("../public/", import.meta.url));
const cookie = config.baseUrl.protocol === "https:" ? "__Host-form-csrf" : "form-csrf";
const text = (value: unknown) => typeof value === "string" ? value : "";
const routeParam = (req: Request, key = "id") => text(req.params[key]);
const dateLabel = (date: string | null) => date ? date.split("-").reverse().join(".") : "Ohne Termin";
const today = () => new Date().toISOString().slice(0, 10);
const emailAddress = (value: unknown) => text(value).trim().toLowerCase();
const emailValid = (email: string) => email.length <= 254 &&
  /^[a-z0-9][a-z0-9._%+'-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email);

function taskStatus(value: unknown) {
  return value === "ALL" || value === "DONE" ? value : "OPEN";
}

function listLink(path: string, status: string, assignee: string, room?: RoomId) {
  const query = new URLSearchParams();
  if (status !== "OPEN") query.set("status", status);
  if (assignee) query.set("assignee", assignee);
  if (room) query.set("room", room);
  return query.size ? `${path}?${query}` : path;
}

function page(res: Response, view: string, title: string, data: object = {}) {
  res.render("layout", { view, title, dateLabel, rooms, findRoom, ...data });
}

function signedIn(res: Response): User {
  const user = res.locals.user as User | undefined;
  if (!user) throw new domain.Problem(401, "Bitte melde dich zuerst an.");
  return user;
}

function pickNext(value: unknown) {
  const candidate = text(value);
  return /^\/invitations\/[\w-]{43}\/accept$/.test(candidate) ? candidate : "/";
}

function requiredText(value: unknown, label: string, max: number) {
  const input = text(value).trim();
  if (!input || input.length > max) throw new domain.Problem(400, `${label}: 1 bis ${max} Zeichen erforderlich.`);
  return input;
}

function taskForm(body: Record<string, unknown> = {}, fallbackRoom: RoomId = defaultRoom) {
  return {
    title: text(body.title), description: text(body.description), due_date: text(body.due_date),
    effort_minutes: text(body.effort_minutes), exertion: text(body.exertion) || "1",
    urgent: body.urgent === "on", important: body.important === "on",
    room: body.room === undefined ? fallbackRoom : text(body.room),
  };
}

function taskInput(form: ReturnType<typeof taskForm>): domain.TaskInput {
  const title = requiredText(form.title, "Titel", 150);
  const minutes = Number(form.effort_minutes);
  const exertion = Number(form.exertion);
  if (!/^\d+$/.test(form.effort_minutes) || !Number.isInteger(minutes) || minutes < 1 || minutes > 2_147_483_647) {
    throw new domain.Problem(400, "Gib den Aufwand als positive ganze Minutenzahl an.");
  }
  if (!/^[1-5]$/.test(form.exertion)) throw new domain.Problem(400, "Wähle eine Anstrengung von 1 bis 5.");
  if (form.description.length > 2000) throw new domain.Problem(400, "Die Beschreibung darf höchstens 2000 Zeichen lang sein.");
  const due = form.due_date;
  if (due && (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(due) ||
      !Number.isFinite(Date.parse(due)) || new Date(due).toISOString().slice(0, 10) !== due)) {
    throw new domain.Problem(400, "Gib ein gültiges Fälligkeitsdatum an.");
  }
  const room = findRoom(form.room);
  if (!room) throw new domain.Problem(400, "Wähle einen gültigen Raum.");
  return { title, description: form.description.trim(), dueDate: due || null, minutes, exertion, room: room.id,
    urgent: form.urgent, important: form.important };
}

function authPage(res: Response, mode: string, data: object = {}) {
  const titles: Record<string, string> = {
    login: "Anmelden", register: "Konto erstellen", reset: "Passwort vergessen",
    confirm: "Neues Passwort", sent: "E-Mail prüfen",
  };
  page(res, "auth", titles[mode], { mode, next: "/", token: "", email: "", name: "", error: "", resetDone: false, ...data });
}

function forwardCookies(response: globalThis.Response, res: Response) {
  for (const value of response.headers.getSetCookie()) res.append("Set-Cookie", value);
}

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("views", views);
  app.set("view engine", "ejs");
  app.use((_req, res, next) => {
    res.set({ "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" });
    next();
  });
  app.use("/assets", express.static(assets));
  app.get("/healthz", async (_req, res) => {
    try { await db.query("SELECT 1 FROM tasks LIMIT 1"); }
    catch { res.status(503).send("not ready"); return; }
    res.send("ok");
  });
  // Better Auth needs the raw request stream for its password reset callback.
  app.get("/api/auth/reset-password/:token", toNodeHandler(auth));
  app.use(express.urlencoded({ extended: false, limit: "16kb", parameterLimit: 24 }));
  app.use(cookieParser(config.secret));
  app.use(async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    let token = text(req.signedCookies[cookie]);
    if (req.method === "POST") {
      const submitted = text(req.body?._csrf);
      if (!token || !/^[\w-]{43}$/.test(submitted) || submitted.length !== token.length ||
          !timingSafeEqual(Buffer.from(token), Buffer.from(submitted))) {
        throw new domain.Problem(403, "Das Formular ist abgelaufen. Lade die Seite neu.");
      }
    }
    if (!token) {
      token = randomBytes(32).toString("base64url");
      res.cookie(cookie, token, { signed: true, httpOnly: true, sameSite: "lax", path: "/",
        secure: config.baseUrl.protocol === "https:" });
    }
    res.locals.csrf = token;
    res.locals.user = (await auth.api.getSession({ headers: fromNodeHeaders(req.headers) }))?.user;
    next();
  });

  app.get("/", async (_req, res) => {
    const user = res.locals.user as User | undefined;
    if (user) {
      const home = await domain.membership(user.id);
      if (home) { res.redirect(`/households/${home.id}/tasks`); return; }
    }
    page(res, "home", "Haushaltsplan");
  });

  for (const mode of ["login", "register"] as const) {
    app.get(`/${mode}`, (req, res) => authPage(res, mode, {
      next: pickNext(req.query.next), resetDone: mode === "login" && req.query.reset === "1",
    }));
    app.post(`/${mode}`, async (req, res) => {
      const next = pickNext(req.body.next);
      const email = emailAddress(req.body.email);
      const password = text(req.body.password);
      const name = text(req.body.name).trim();
      const valid = emailValid(email) && password.length >= 8 && password.length <= 128 &&
        (mode === "login" || (name.length >= 1 && name.length <= 100));
      if (!valid) {
        res.status(400);
        authPage(res, mode, { next, email, name, error: "Prüfe deine Eingaben. Das Passwort braucht 8 bis 128 Zeichen." });
        return;
      }
      const headers = fromNodeHeaders(req.headers);
      const response = mode === "register"
        ? await auth.api.signUpEmail({ headers, body: { email, password, name }, asResponse: true })
        : await auth.api.signInEmail({ headers, body: { email, password }, asResponse: true });
      if (!response.ok) {
        res.status(response.status);
        authPage(res, mode, { next, email, name, error: mode === "register"
          ? "Das Konto konnte nicht erstellt werden." : "Anmeldung fehlgeschlagen." });
        return;
      }
      forwardCookies(response, res);
      res.redirect(303, next);
    });
  }
  app.post("/logout", async (req, res) => {
    forwardCookies(await auth.api.signOut({ headers: fromNodeHeaders(req.headers), asResponse: true }), res);
    res.redirect(303, "/");
  });
  app.get("/password-reset", (_req, res) => authPage(res, "reset"));
  app.post("/password-reset", async (req, res) => {
    const email = emailAddress(req.body.email);
    if (!emailValid(email)) {
      res.status(400);
      authPage(res, "reset", { email, error: "Gib eine gültige E-Mail-Adresse ein." });
      return;
    }
    await auth.api.requestPasswordReset({ headers: fromNodeHeaders(req.headers), body: {
      email, redirectTo: new URL("/password-reset/confirm", config.baseUrl).href,
    } });
    res.redirect(303, "/password-reset/sent");
  });
  app.get("/password-reset/sent", (_req, res) => authPage(res, "sent"));
  app.get("/password-reset/confirm", (req, res) => {
    const token = text(req.query.token);
    authPage(res, "confirm", { token, error: token && !req.query.error ? "" : "Der Link ist ungültig oder abgelaufen." });
  });
  app.post("/password-reset/confirm", async (req, res) => {
    const token = text(req.body.token);
    const newPassword = text(req.body.password);
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400);
      authPage(res, "confirm", { token, error: "Das Passwort braucht 8 bis 128 Zeichen." });
      return;
    }
    const response = await auth.api.resetPassword({
      headers: fromNodeHeaders(req.headers), body: { token, newPassword }, asResponse: true,
    });
    if (!response.ok) {
      res.status(response.status);
      authPage(res, "confirm", { error: "Der Link ist ungültig oder abgelaufen." });
      return;
    }
    res.redirect(303, "/login?reset=1");
  });

  app.post("/households", async (req, res) => {
    const id = await domain.createHousehold(signedIn(res).id, requiredText(req.body.name, "Haushaltsname", 100));
    res.redirect(303, `/households/${id}/tasks`);
  });
  app.get("/households/:id", async (req, res) => {
    const house = await domain.requireMembership(routeParam(req), signedIn(res).id);
    page(res, "household", house.name, { house, members: await domain.members(house.id),
      invited: req.query.invited === "1" });
  });
  for (const action of ["edit", "delete", "leave"] as const) {
    app.post(`/households/:id/${action}`, async (req, res) => {
      const id = routeParam(req);
      const user = signedIn(res);
      const name = action === "edit" ? requiredText(req.body.name, "Haushaltsname", 100) : "";
      await domain.changeHousehold(user.id, id, action, name);
      res.redirect(303, action === "edit" ? `/households/${id}` : "/");
    });
  }
  app.post("/households/:id/invitations", async (req, res) => {
    const user = signedIn(res);
    const id = routeParam(req);
    const email = emailAddress(req.body.email);
    if (!emailValid(email)) throw new domain.Problem(400, "Gib eine gültige E-Mail-Adresse ein.");
    const { token, household } = await domain.createInvitation(user.id, id, email);
    const link = new URL(`/invitations/${token}/accept`, config.baseUrl);
    try {
      await sendMail(email, "Einladung zu einem Haushalt", `Einladung zu „${household}“.\n${link.href}\nDer Link ist sieben Tage gültig.`);
    } catch {
      await domain.discardInvitation(token);
      throw new domain.Problem(503, "Die Einladung konnte nicht gesendet werden. Versuche es erneut.");
    }
    res.redirect(303, `/households/${id}?invited=1`);
  });
  app.get("/invitations/:token/accept", async (req, res) => {
    const token = routeParam(req, "token");
    const invite = await domain.invitation(token);
    const user = res.locals.user as User | undefined;
    const canAccept = user?.email.toLowerCase() === invite.email;
    page(res, "invite", `Einladung zu ${invite.name}`, { token, canAccept });
  });
  app.post("/invitations/:token/accept", async (req, res) => {
    const user = signedIn(res);
    const id = await domain.acceptInvitation(user.id, user.email, routeParam(req, "token"));
    res.redirect(303, `/households/${id}/tasks`);
  });

  async function renderList(req: Request, res: Response, personal: boolean) {
    const user = signedIn(res);
    const house = personal ? await domain.membership(user.id) :
      await domain.requireMembership(routeParam(req), user.id);
    if (!house) { res.redirect("/"); return; }
    const status = taskStatus(req.query.status);
    const people = personal ? [] : await domain.members(house.id);
    const selected = text(req.query.assignee);
    const assignee = selected === "*" || people.some(person => person.id === selected) ? selected : "";
    const room = findRoom(req.query.room);
    const all = await domain.listTasks(house.id, "ALL", personal ? user.id : assignee, user.id);
    const openCounts = new Map(rooms.map(item => [item.id, 0]));
    for (const task of all) {
      if (task.status === "OPEN") openCounts.set(task.room, (openCounts.get(task.room) ?? 0) + 1);
    }
    const tasks = sortTasks(all.filter(task =>
      (status === "ALL" || task.status === status) && (!room || task.room === room.id)), today());
    const listPath = personal ? "/me/tasks" : `/households/${house.id}/tasks`;
    const roomLink = (roomId?: RoomId) => listLink(listPath, status, assignee, roomId);
    page(res, "tasks", personal ? "Meine Aufgaben" : "Unsere Räume", {
      house, tasks, people, status, assignee, personal, room, openCounts, listPath, roomLink,
    });
  }
  app.get("/households/:id/tasks", (req, res) => renderList(req, res, false));
  app.get("/me/tasks", (req, res) => renderList(req, res, true));

  app.get("/households/:id/tasks/new", async (req, res) => {
    const house = await domain.requireMembership(routeParam(req), signedIn(res).id);
    const room = findRoom(req.query.room)?.id;
    const path = `/households/${house.id}/tasks`;
    page(res, "task-form", "Neue Aufgabe", { action: path,
      form: taskForm({}, room), error: "", back: listLink(path, "OPEN", "", room) });
  });
  app.post("/households/:id/tasks", async (req, res) => {
    const user = signedIn(res);
    const house = await domain.requireMembership(routeParam(req), user.id);
    const path = `/households/${house.id}/tasks`;
    const form = taskForm(req.body);
    const back = listLink(path, "OPEN", "", findRoom(form.room)?.id);
    try { await domain.createTask(user.id, house.id, taskInput(form)); }
    catch (error) {
      if (!(error instanceof domain.Problem) || error.status !== 400) throw error;
      res.status(400);
      page(res, "task-form", "Neue Aufgabe", { action: path, back, form, error: error.message });
      return;
    }
    res.redirect(303, back);
  });
  app.get("/tasks/:id", async (req, res) => {
    const user = signedIn(res);
    const task = await domain.getTask(routeParam(req), user.id);
    const house = await domain.requireMembership(task.household_id, user.id);
    page(res, "task", task.title, { task: { ...task, ...rateTask(task, today()) },
      people: await domain.members(house.id), canDelete: task.created_by === user.id || house.role === "ADMIN" });
  });
  app.get("/tasks/:id/edit", async (req, res) => {
    const task = await domain.getTask(routeParam(req), signedIn(res).id);
    page(res, "task-form", "Aufgabe bearbeiten", { action: `/tasks/${task.id}/edit`,
      form: task, error: "", back: `/tasks/${task.id}` });
  });
  app.post("/tasks/:id/edit", async (req, res) => {
    const user = signedIn(res);
    const task = await domain.getTask(routeParam(req), user.id);
    const back = `/tasks/${task.id}`;
    const form = taskForm(req.body, task.room);
    try { await domain.changeTask(user.id, task.id, { action: "edit", input: taskInput(form) }); }
    catch (error) {
      if (!(error instanceof domain.Problem) || error.status !== 400) throw error;
      res.status(400);
      page(res, "task-form", "Aufgabe bearbeiten", { action: `${back}/edit`, back, form, error: error.message });
      return;
    }
    res.redirect(303, back);
  });
  for (const action of ["delete", "claim", "assignee", "complete", "reopen"] as const) {
    app.post(`/tasks/:id/${action}`, async (req, res) => {
      const id = routeParam(req);
      const user = signedIn(res);
      const house = await domain.changeTask(user.id, id, action === "assignee"
        ? { action, assignee: text(req.body.assignee) || null } : { action });
      if (req.body.list === "personal" || req.body.list === "household") {
        const path = req.body.list === "personal" ? "/me/tasks" : `/households/${house}/tasks`;
        res.redirect(303, listLink(path, taskStatus(req.body.status), text(req.body.assignee), findRoom(req.body.room)?.id));
        return;
      }
      res.redirect(303, action === "delete" ? `/households/${house}/tasks` : `/tasks/${id}`);
    });
  }
  app.use(() => { throw domain.missing(); });
  const errors: express.ErrorRequestHandler = (error, req, res, next) => {
    if (res.headersSent) { next(error); return; }
    const status = error instanceof domain.Problem ? error.status : error.status === 413 ? 413 : 500;
    if (status === 401 && req.method === "GET") { res.redirect("/login"); return; }
    if (status === 500) console.error(error instanceof Error ? error.message : "Unexpected application error");
    const message = error instanceof domain.Problem ? error.message : status === 413
      ? "Die Eingabe ist zu groß." : "Beim Laden ist ein Fehler aufgetreten.";
    res.status(status);
    page(res, "error", status === 404 ? "Seite nicht gefunden" : "Anfrage fehlgeschlagen", { message });
  };
  app.use(errors);
  return app;
}
