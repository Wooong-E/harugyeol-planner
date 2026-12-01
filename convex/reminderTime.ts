const DAY = 86_400_000;
const KOREA_OFFSET = 9 * 3_600_000;

export type TimedTask = {
  date?: string;
  end?: string;
  time?: string;
  remind?: string;
  repeat?: string;
  done?: string[];
  skip?: string[];
};
export function validDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}
export const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function nextReminder(task: TimedTask, after: number) {
  if (!task.date || !validDay(task.date) || !task.time || !validTime(task.time) || !["0", "5", "15", "30"].includes(task.remind ?? "")) return null;
  const start = Date.parse(task.date + "T00:00:00Z");
  const end = task.end && validDay(task.end) ? Date.parse(task.end + "T00:00:00Z") : start;
  const [hour, minute] = task.time.split(":").map(Number);
  const minuteOffset = (hour * 60 + minute - Number(task.remind)) * 60_000;
  const current = Math.floor((after + KOREA_OFFSET - minuteOffset) / DAY) * DAY;
  const first = new Date(start);
  const skipped = new Set([...(task.done ?? []), ...(task.skip ?? [])]);
  for (let day = Math.max(start, current); day <= Math.max(start, current) + 3000 * DAY; day += DAY) {
    if (day > end && (!task.repeat || task.repeat === "none")) return null;
    const date = new Date(day);
    const key = date.toISOString().slice(0, 10);
    const occurs = day <= end || task.repeat === "daily"
      || (task.repeat === "weekly" && date.getUTCDay() === first.getUTCDay())
      || (task.repeat === "monthly" && date.getUTCDate() === first.getUTCDate())
      || (task.repeat === "yearly" && key.slice(5) === task.date.slice(5));
    const at = day - KOREA_OFFSET + minuteOffset;
    if (occurs && at > after && !skipped.has(key)) return { at, date: key };
  }
  return null;
}