export interface RatedTask {
  id: string;
  due_date: string | null;
  created_at: Date;
  effort_minutes: number;
  exertion: number;
  urgent: boolean;
  important: boolean;
}

export function rateTask(task: RatedTask, today: string) {
  const reasons: string[] = [];
  let score = 0;
  function add(points: number, reason: string) {
    score += points;
    reasons.push(reason);
  }
  if (task.important) add(30, "Wichtig");
  if (task.urgent) add(20, "Dringend");
  if (task.due_date) {
    const days = (Date.parse(task.due_date) - Date.parse(today)) / 86_400_000;
    if (days < 0) add(50, "Überfällig");
    else if (days === 0) add(40, "Heute fällig");
    else if (days === 1) add(30, "Morgen fällig");
    else if (days <= 7) add(15, "Innerhalb von sieben Tagen fällig");
  } else {
    reasons.push("Keine Fälligkeit");
  }
  if (task.effort_minutes <= 30) add(5, "In höchstens 30 Minuten erledigbar");
  return {
    score,
    reasons,
    points: Math.ceil(task.effort_minutes / 15) * task.exertion,
    category: task.effort_minutes <= 30 ? "Bis 30 Min." :
      task.effort_minutes <= 60 ? "31–60 Min." : "Über 60 Min.",
  };
}

export function sortTasks<T extends RatedTask>(tasks: T[], today: string) {
  return tasks.map(task => ({ ...task, ...rateTask(task, today) })).sort((a, b) =>
    b.score - a.score ||
    (a.due_date ?? "9999-99-99").localeCompare(b.due_date ?? "9999-99-99") ||
    a.created_at.getTime() - b.created_at.getTime() ||
    a.id.localeCompare(b.id)
  );
}
