import { validDay, validTime } from "./reminderTime";

const text = (value: unknown, size: number) => typeof value === "string" && value.length <= size;
const oneOf = (value: unknown, choices: string[]) => typeof value === "string" && choices.includes(value);
const emptyOr = (value: unknown, validate: (input: string) => boolean) => value === "" || (typeof value === "string" && validate(value));
const fields: Record<string, Record<string, (value: unknown) => boolean>> = {
  task: {
    title: value => text(value, 160) && !!(value as string).trim(),
    date: value => emptyOr(value, validDay),
    end: value => emptyOr(value, validDay),
    time: value => emptyOr(value, validTime),
    repeat: value => oneOf(value, ["none", "daily", "weekly", "monthly", "yearly"]),
    remind: value => oneOf(value, ["", "0", "5", "15", "30"]),
    category: value => text(value, 80),
    note: value => text(value, 4000),
  },
  category: {
    name: value => text(value, 40) && !!(value as string).trim(),
    color: value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value),
  },
  journal: {
    date: value => typeof value === "string" && validDay(value),
    text: value => text(value, 8000),
    photo: value => value === "" || (text(value, 400_040) && /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(value as string)),
  },
  settings: { theme: value => oneOf(value, ["rose", "forest", "indigo", "night"]) },
};
export function validatePatch(kind: string, patch: unknown) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch))
    throw new Error("수정 내용이 올바르지 않습니다.");
  const rules = fields[kind];
  for (const [key, value] of Object.entries(patch)) {
    if (!Object.hasOwn(rules, key) || !rules[key](value)) throw new Error("입력값이 올바르지 않습니다.");
  }
}
export function validateRecord(kind: string, key: string, data: Record<string, any>) {
  if (kind === "task" && (!fields.task.title(data.title)
    || (data.end && (!data.date || data.end < data.date || (data.end !== data.date && data.repeat !== "none")))
    || (!data.date && (data.end || data.remind || (data.repeat && data.repeat !== "none")))
    || (data.remind && !data.time))) throw new Error("일정의 필수 입력값을 확인해 주세요.");
  if (kind === "category" && (!fields.category.name(data.name) || !fields.category.color(data.color)))
    throw new Error("카테고리의 필수 입력값을 확인해 주세요.");
  if (kind === "journal" && (!fields.journal.date(data.date) || key !== "journal:" + data.date || (!data.text && !data.photo)))
    throw new Error("일기의 필수 입력값을 확인해 주세요.");
  if (kind === "settings" && (key !== "appearance" || !fields.settings.theme(data.theme)))
    throw new Error("설정값을 확인해 주세요.");
}