import { occursOn, type TimedTask } from "./reminderTime";

type PlacementTask = TimedTask & { title: string; note?: string; category?: string };

export function placeTask(task: PlacementTask, from: string, to: string, mode: "move" | "copy") {
  if (from === to || !occursOn(task, from)) throw new Error("이동할 일정을 확인해 주세요.");
  const single = (!task.repeat || task.repeat === "none") && (!task.end || task.end === task.date);
  const placed = {
    title: task.title, date: to, end: "", repeat: "none", time: task.time ?? "",
    note: task.note ?? "", category: task.category ?? "", remind: task.remind ?? "",
    done: mode === "move" && task.done?.includes(from) ? [to] : [],
  };
  if (mode === "copy" || single) return { placed, replace: mode === "move" };
  if ((task.skip?.length ?? 0) >= 5000) throw new Error("반복 기록이 너무 많습니다.");
  return { placed, replace: false, source: { ...task, skip: [...(task.skip ?? []), from] } };
}