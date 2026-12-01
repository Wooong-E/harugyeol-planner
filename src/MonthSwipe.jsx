import React, { useEffect, useMemo, useRef, useState } from "react";

export default function MonthSwipe({ children, adjacent, onMonth }) {
  const frame = useRef(null), tracking = useRef(null), timer = useRef(null);
  const [motion, setMotion] = useState(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const direction = motion?.direction;
  const preview = useMemo(() => direction ? adjacent(direction) : null, [adjacent, direction]);
  function start(event) {
    if (timer.current || event.touches.length !== 1) return;
    const point = event.touches[0];
    tracking.current = { x: point.clientX, y: point.clientY, distance: 0 };
  }
  function move(event) {
    const state = tracking.current;
    if (!state || event.touches.length !== 1) return;
    const point = event.touches[0];
    const dx = point.clientX - state.x, dy = point.clientY - state.y;
    if (!state.horizontal && Math.max(Math.abs(dx), Math.abs(dy)) > 8) {
      if (Math.abs(dx) <= Math.abs(dy) * 1.2) { tracking.current = null; return; }
      state.horizontal = true;
    }
    if (!state.horizontal) return;
    const width = frame.current.clientWidth;
    state.distance = Math.max(-width, Math.min(width, dx));
    setMotion({ x: state.distance, direction: state.distance < 0 ? 1 : -1, settling: false });
  }
  function finish(event, cancel = false) {
    const state = tracking.current;
    tracking.current = null;
    if (!state?.horizontal) return;
    const width = frame.current.clientWidth;
    const direction = state.distance < 0 ? 1 : -1;
    const commit = !cancel && Math.abs(state.distance) >= Math.min(72, width * .2);
    if (event.cancelable) event.preventDefault();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (commit) onMonth(direction);
      setMotion(null);
      return;
    }
    setMotion({ x: commit ? direction * -width : 0, direction, settling: true });
    timer.current = setTimeout(() => {
      timer.current = null;
      if (commit) onMonth(direction);
      setMotion(null);
    }, 190);
  }
  return <div ref={frame} className={"month-viewport" + (motion ? " swiping" : "")}
    onTouchStart={start} onTouchMove={move} onTouchEnd={finish} onTouchCancel={event => finish(event, true)}
    onClickCapture={event => { if (motion) { event.preventDefault(); event.stopPropagation(); } }}>
    <div className={"month-track" + (motion?.settling ? " settling" : "")} style={{ transform: "translateX(" + (motion?.x || 0) + "px)" }}>
      {children}
      {motion && <div className="month-preview" aria-hidden="true" inert style={{ left: motion.direction * 100 + "%" }}>
        {preview}
      </div>}
    </div>
  </div>;
}