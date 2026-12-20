import assert from "node:assert/strict";
import test from "node:test";
import { rateTask, sortTasks, type RatedTask } from "../src/priority.ts";

const today = "2026-12-08";
const task: RatedTask = {
  id: "original", due_date: null, created_at: new Date("2026-11-01T00:00:00Z"),
  important: true, urgent: true, effort_minutes: 30, exertion: 3,
};

test("adds deadline, urgency, importance and short task weights at each boundary", () => {
  const dueDates = [null, "2026-12-07", today, "2026-12-09", "2026-12-10", "2026-12-15", "2026-12-16"];
  assert.deepEqual(dueDates.map(due_date => rateTask({ ...task, due_date }, today).score),
    [55, 105, 95, 85, 70, 70, 55]);
  assert.deepEqual(rateTask({ ...task, due_date: today }, "2026-12-09").reasons,
    ["Wichtig", "Dringend", "Überfällig", "In höchstens 30 Minuten erledigbar"]);
});

test("returns zero score and accurate reasons for low-priority and undated tasks", () => {
  const low = { ...task, important: false, urgent: false, effort_minutes: 45 };
  assert.deepEqual(rateTask({ ...low, due_date: "2026-12-20" }, today),
    { score: 0, reasons: [], points: 9, category: "31–60 Min." });
  assert.deepEqual(rateTask({ ...low, due_date: null }, today).reasons, ["Keine Fälligkeit"]);
});

test("handles year rollover and leap-year due dates", () => {
  const plain = { ...task, important: false, urgent: false, effort_minutes: 60 };
  assert.equal(rateTask({ ...plain, due_date: "2027-01-01" }, "2026-12-31").score, 30);
  assert.equal(rateTask({ ...plain, due_date: "2026-12-31" }, "2027-01-01").score, 50);
  assert.equal(rateTask({ ...plain, due_date: "2028-02-29" }, "2028-02-28").score, 30);
});

test("derives points and effort categories at boundaries", () => {
  assert.deepEqual([1, 15, 16, 30, 31, 60, 61].map(effort_minutes => {
    const { points, category } = rateTask({ ...task, effort_minutes }, today);
    return [points, category];
  }), [
    [3, "Bis 30 Min."], [3, "Bis 30 Min."], [6, "Bis 30 Min."], [6, "Bis 30 Min."],
    [9, "31–60 Min."], [12, "31–60 Min."], [15, "Über 60 Min."],
  ]);
});

test("sorts by score, then dated first, creation time, and ID without mutating input", () => {
  const far = "2027-01-01";
  const later = { ...task, due_date: far, created_at: new Date("2026-11-02T00:00:00Z"), id: "later" };
  const tasks = [task, later, { ...task, id: "b", due_date: far },
    { ...task, id: "a", due_date: far }, { ...task, id: "top", due_date: today }];
  const order = tasks.map(item => item.id);
  assert.deepEqual(sortTasks(tasks, today).map(item => item.id), ["top", "a", "b", "later", "original"]);
  assert.deepEqual(tasks.map(item => item.id), order);
});