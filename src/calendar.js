export function dateKey(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}
export const parseDate = (key) => new Date(key + "T12:00:00");
export function addDays(key, days) {
  const date = parseDate(key);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}
export function monthGrid(key) {
  const first = key.slice(0, 7) + "-01";
  const start = addDays(first, -parseDate(first).getDay());
  const followingMonth = parseDate(first);
  followingMonth.setMonth(followingMonth.getMonth() + 1, 0);
  const last = followingMonth.getDate();
  const rows = Math.ceil((parseDate(first).getDay() + last) / 7);
  return Array.from({ length: rows * 7 }, (_, index) => addDays(start, index));
}
export function occurs(task, key) {
  if (!task.date || key < task.date || task.skip?.includes(key)) return false;
  if (key <= (task.end || task.date)) return true;
  if (task.repeat === "daily") return true;
  const start = parseDate(task.date);
  const day = parseDate(key);
  if (task.repeat === "weekly") return start.getDay() === day.getDay();
  if (task.repeat === "monthly") return start.getDate() === day.getDate();
  if (task.repeat === "yearly") return task.date.slice(5) === key.slice(5);
  return false;
}
export function titleMatcher(query) {
  const clean = value => value.normalize("NFC").toLowerCase().replace(/\s+/g, "");
  const needle = clean(query);
  const initials = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
  const useInitials = /^[ㄱ-ㅎ]+$/.test(needle);
  return title => {
    if (!needle) return true;
    const text = clean(title);
    return text.includes(needle) || (useInitials && text.replace(/[가-힣]/g,
      c => initials[Math.floor((c.charCodeAt(0) - 0xac00) / 588)]).includes(needle));
  };
}
export function extractTime(title) {
  const match = title.match(/(?:오전|오후)\s*\d{1,2}시(?:\s*\d+분|\s*반(?=(?:에|부터|까지|쯤)?(?:$|[\s\p{P}])))?|(?:(?:오전|오후)\s*)?\b\d{1,2}:\d{2}\b/u);
  if (!match) return "";
  const [hour, minute = match[0].endsWith("반") ? 30 : 0] = match[0].match(/\d+/g).map(Number);
  const meridiem = /오[전후]/.test(match[0]);
  if (minute > 59 || (meridiem ? hour < 1 || hour > 12 : hour > 23)) return "";
  const normalized = meridiem ? hour % 12 + (match[0].includes("오후") ? 12 : 0) : hour;
  return [normalized, minute].map((part) => String(part).padStart(2, "0")).join(":");
}
