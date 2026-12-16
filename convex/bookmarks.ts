type Mark = { at: number; text: string; resumed?: number };
type Task = { date?: string; end?: string; repeat?: string; done?: string[]; marks?: Mark[]; finishedAt?: number };
export function single(t: Task) {
  return (!t.repeat || t.repeat === "none") && (!t.end || t.end === t.date);
}
export function complete(t: Task) {
  return !!t.done?.includes(t.date || "someday");
}
export function updateProgress(task: Task, action?: { op: "save" | "resume" | "clear"; expected: number; text?: string }, checked = false, now = Date.now()) {
  const marks = task.marks ?? [];
  const last = marks.at(-1);
  if (!action) {
    if (!single(task) || !complete(task)) delete task.finishedAt;
    else if (checked) task.finishedAt ??= now;
    return;
  }
  if ((last?.at ?? 0) !== action.expected) throw new Error("책갈피가 변경됐어요. 다시 열어 주세요.");
  if (action.op === "clear") { delete task.marks; return; }
  if (!single(task) || complete(task)) throw new Error("진행 중인 개인 일정만 가능해요.");
  if (action.op === "resume") {
    if (!last) throw new Error("책갈피가 없어요.");
    last.resumed ??= now;
    return;
  }
  const text = action.text?.trim();
  if (!text || text.length > 160 || marks.length >= 300) throw new Error("책갈피 내용을 확인해 주세요.");
  if (last?.text === text && !last.resumed) return;
  task.marks = [...marks, { at: Math.max(now, action.expected + 1), text }];
}
