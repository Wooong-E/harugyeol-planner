import { useEffect, useLayoutEffect, useRef, useState } from "react";

const actionWidth = 60;
const swipeThreshold = 48;
const inside = (box, x, y) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

export function useTaskDrag(sheet, items, onReorder, onDrop) {
  const pointer = useRef(null), previous = useRef(null), swallowClick = useRef(0), dismissedBackdrop = useRef(0);
  const [drag, setDrag] = useState(null);
  const [draft, setDraft] = useState(null);
  const [swipe, setSwipe] = useState(null);
  const tasks = draft ? draft.map(key => items.find(task => task.key === key)).filter(Boolean) : items;
  const rows = () => Array.from(sheet.current.querySelectorAll("[data-drag-task]"));
  useEffect(() => () => clearTimeout(pointer.current?.timer), []);
  useEffect(() => {
    if (!pointer.current?.active && draft && draft.every((key, index) => items[index]?.key === key)) setDraft(null);
  }, [items, draft]);
  useLayoutEffect(() => {
    if (!previous.current || !sheet.current) return;
    const before = previous.current;
    previous.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const node of rows()) {
      const y = before.get(node.dataset.dragTask);
      if (y === undefined) continue;
      const delta = y - node.getBoundingClientRect().top;
      if (Math.abs(delta) > 1) node.animate([{ transform: "translateY(" + delta + "px)" }, { transform: "translateY(0)" }], { duration: 165, easing: "ease-out" });
    }
  }, [draft]);
  function begin(event, task) {
    if (event.button !== 0 || !event.isPrimary || pointer.current) return;
    const element = event.currentTarget;
    const state = { id: event.pointerId, task, x: event.clientX, y: event.clientY, lastY: event.clientY, active: false, order: tasks.map(item => item.key) };
    pointer.current = state;
    if (swipe && swipe.key !== task.key) setSwipe(null);
    element.setPointerCapture(event.pointerId);
    state.timer = setTimeout(() => {
      setSwipe(null);
      state.active = true;
      setDrag({ task, x: state.x, y: state.y, outside: false });
    }, 350);
  }
  function move(event) {
    const state = pointer.current;
    if (!state || state.id !== event.pointerId) return;
    const x = event.clientX, y = event.clientY;
    if (!state.active) {
      const dx = x - state.x, dy = y - state.y;
      if (!state.mode && Math.hypot(dx, dy) > 9) {
        clearTimeout(state.timer);
        state.mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? "swipe" : "scroll";
      }
      if (state.mode === "swipe") {
        state.dx = dx;
        setSwipe({ key: state.task.key, x: Math.max(-actionWidth, Math.min(actionWidth, dx * .68)), moving: true });
      }
      if (state.mode === "scroll" && event.pointerType === "touch") {
        sheet.current.querySelector(".day-items").scrollTop += state.lastY - y;
      }
      state.lastY = y;
      return;
    }
    state.outside ||= !inside(sheet.current.getBoundingClientRect(), x, y);
    const outside = state.outside;
    const cell = outside ? dateAt(x, y) : null;
    if (state.target !== cell) {
      state.target?.classList.remove("drop-target");
      cell?.classList.add("drop-target");
      state.target = cell;
    }
    setDrag({ task: state.task, x, y, outside });
    if (outside) return;
    const candidates = rows();
    const target = candidates.find(node => {
      const box = node.getBoundingClientRect();
      return y >= box.top && y <= box.bottom;
    })?.dataset.dragTask;
    if (!target || target === state.task.key) return;
    const from = state.order.indexOf(state.task.key), to = state.order.indexOf(target);
    const box = candidates.find(row => row.dataset.dragTask === target).getBoundingClientRect();
    if (from < to ? y < box.top + box.height / 2 : y > box.top + box.height / 2) return;
    const next = state.order.slice();
    next.splice(from, 1);
    next.splice(to, 0, state.task.key);
    previous.current = new Map(candidates.map(node => [node.dataset.dragTask, node.getBoundingClientRect().top]));
    state.order = next;
    state.reordered = true;
    setDraft(next);
  }
  function dateAt(x, y) {
    return Array.from(document.querySelectorAll(".month-swipe .day-cell"))
      .find(node => inside(node.getBoundingClientRect(), x, y));
  }
  function finish(event, cancelled = false) {
    const state = pointer.current;
    if (!state && !cancelled && swipe && !event.target.closest(".task-row, button, input, select, textarea, a")) {
      if (event.target === sheet.current) dismissedBackdrop.current = Date.now() + 400;
      setSwipe(null);
    }
    if (!state || state.id !== event.pointerId) return;
    pointer.current = null;
    clearTimeout(state.timer);
    state.target?.classList.remove("drop-target");
    if (state.active || state.mode) swallowClick.current = Date.now() + 400;
    if (state.mode === "swipe") {
      setSwipe(!cancelled && Math.abs(state.dx) >= swipeThreshold ? { key: state.task.key, x: Math.sign(state.dx) * actionWidth } : null);
    }
    if (!state.active) return;
    setDrag(null);
    if (cancelled) { setDraft(null); return; }
    const outside = state.outside || !inside(sheet.current.getBoundingClientRect(), event.clientX, event.clientY);
    if (outside) {
      setDraft(null);
      const destination = dateAt(event.clientX, event.clientY);
      if (destination) onDrop(state.task, destination.getAttribute("aria-label"), event.clientX, event.clientY);
    } else if (state.reordered) {
      Promise.resolve(onReorder(state.order)).then(ok => { if (!ok) setDraft(null); });
    }
  }
  return { tasks, drag, swipe, begin, move, finish, closeSwipe: () => setSwipe(null),
    reveal(task, direction) { setSwipe({ key: task.key, x: direction * actionWidth }); },
    async pin(task) {
      setSwipe(null);
      const current = tasks.map(item => item.key);
      if (current[0] !== task.key) {
        previous.current = new Map(rows().map(node => [node.dataset.dragTask, node.getBoundingClientRect().top]));
        setDraft([task.key, ...current.filter(key => key !== task.key)]);
      }
      if (!await onReorder(current, task.key)) setDraft(null);
    },
    click(event) {
      if ((Date.now() < swallowClick.current && event.target.closest(".taskname")) ||
          (Date.now() < dismissedBackdrop.current && event.target === sheet.current)) {
        dismissedBackdrop.current = 0;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (swipe && !event.target.closest(".task-row")) {
        setSwipe(null);
        if (!event.target.closest("button, input, select, textarea, a")) event.stopPropagation();
      }
  } };
}