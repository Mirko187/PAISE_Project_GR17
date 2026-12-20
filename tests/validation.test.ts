import assert from "node:assert/strict";
import test from "node:test";
import { Problem } from "../src/problem.ts";
import {
  dateLabel, emailAddress, emailValid, listLink, pickNext,
  requiredText, taskForm, taskInput, taskStatus,
} from "../src/validation.ts";

test("accepts valid task input and trims whitespace", () => {
  const form = taskForm({
    title: "  Küche wischen  ", description: "  Mit Allzweckreiniger  ", due_date: " 2028-02-29 ",
    effort_minutes: " 30 ", exertion: " 4 ", urgent: "on", important: "on", room: "kitchen",
  });
  assert.deepEqual(taskInput(form), {
    title: "Küche wischen", description: "Mit Allzweckreiniger", dueDate: "2028-02-29",
    minutes: 30, exertion: 4, urgent: true, important: true, room: "kitchen",
  });
});

test("rejects invalid task inputs with 400", () => {
  const valid = taskForm({ title: "Bad putzen", effort_minutes: "20", exertion: "2", room: "bathroom" });
  const invalid = [
    { ...valid, title: "   " }, { ...valid, title: "x".repeat(151) }, { ...valid, description: "x".repeat(2001) },
    { ...valid, effort_minutes: "0" }, { ...valid, effort_minutes: "-5" }, { ...valid, effort_minutes: "12.5" },
    { ...valid, effort_minutes: "2147483648" }, { ...valid, exertion: "0" }, { ...valid, exertion: "6" },
    { ...valid, due_date: "2026-02-29" }, { ...valid, due_date: "2026-02-31" },
    { ...valid, due_date: "08.12.2026" }, { ...valid, room: "garage" },
  ];
  for (const candidate of invalid) {
    assert.throws(() => taskInput(candidate), error => error instanceof Problem && error.status === 400);
  }
});

test("validates emails and rejects open redirects", () => {
  assert.equal(emailAddress("  Alice@Example.TEST "), "alice@example.test");
  assert.equal(emailValid("alice+wg@example.test"), true);
  for (const bad of ["not-an-email", "@example.test", "a@localhost", `${"a".repeat(245)}@example.com`]) {
    assert.equal(emailValid(bad), false);
  }
  const invite = `/invitations/${"a".repeat(43)}/accept`;
  assert.equal(pickNext(invite), invite);
  for (const bad of ["https://evil.example", `//evil.example${invite}`, "/invitations/short/accept", undefined]) {
    assert.equal(pickNext(bad), "/");
  }
});

test("formats dates, status defaults, required text and filter links", () => {
  assert.equal(dateLabel("2026-12-08"), "08.12.2026");
  assert.equal(dateLabel(null), "Ohne Termin");
  assert.equal(taskStatus("DONE"), "DONE");
  assert.equal(taskStatus("ALL"), "ALL");
  assert.equal(taskStatus("OTHER"), "OPEN");
  assert.equal(requiredText(" WG 17 ", "Haushalt", 100), "WG 17");
  assert.equal(listLink("/households/1/tasks", "OPEN", ""), "/households/1/tasks");
  assert.equal(listLink("/households/1/tasks", "DONE", "*", "kitchen"), "/households/1/tasks?status=DONE&assignee=*&room=kitchen");
});