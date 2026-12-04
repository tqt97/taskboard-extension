import { Task } from "./types";

export function nextSnoozeAt(tasks: Task[], now: number): number {
  return tasks.reduce((next, task) => {
    if (task.status === "done" || task.archivedAt || !task.snoozedUntil)
      return next;
    const snoozedUntil = new Date(task.snoozedUntil).getTime();
    return Number.isFinite(snoozedUntil) && snoozedUntil > now
      ? Math.min(next, snoozedUntil)
      : next;
  }, Infinity);
}
