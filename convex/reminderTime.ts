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

export function occursOn(task: TimedTask, key: string) {
  if (!task.date || key < task.date || task.skip?.includes(key)) return false;
  if (key <= (task.end || task.date)) return true;
  const start = new Date(task.date + "T00:00:00Z"), day = new Date(key + "T00:00:00Z");
  return task.repeat === "daily"
    || (task.repeat === "weekly" && day.getUTCDay() === start.getUTCDay())
    || (task.repeat === "monthly" && key.slice(8) === task.date.slice(8))
    || (task.repeat === "yearly" && key.slice(5) === task.date.slice(5));
}

export function nextReminder(task: TimedTask, after: number) {
  if (!task.date || !validDay(task.date) || !task.time || !validTime(task.time) || !["0", "5", "15", "30", "auto"].includes(task.remind ?? "")) return null;
  const start = Date.parse(task.date + "T00:00:00Z");
  const end = task.end && validDay(task.end) ? Date.parse(task.end + "T00:00:00Z") : start;
  const [hour, minute] = task.time.split(":").map(Number);
  const offsets = [60, 5].map(lead => (hour * 60 + minute - lead) * 60_000);
  const current = Math.floor((after + KOREA_OFFSET - offsets[1]) / DAY) * DAY;
  for (let day = Math.max(start, current); day <= Math.max(start, current) + 3000 * DAY; day += DAY) {
    if (day > end && (!task.repeat || task.repeat === "none")) return null;
    const key = new Date(day).toISOString().slice(0, 10);
    if (!occursOn(task, key) || task.done?.includes(key)) continue;
    const at = offsets.map(offset => day - KOREA_OFFSET + offset).find(at => at > after);
    if (at !== undefined) return { at, date: key };
  }
  return null;
}