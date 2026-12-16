import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { ConvexReactClient, useMutation, useQuery, useConvexAuth } from "convex/react";
import { anyApi } from "convex/server";
import { ConvexAuthProvider, useAuthActions } from "@convex-dev/auth/react";
import { useSignInWithUsernamePassword, useSignUpWithUsernamePassword } from "@convex-dev/auth/methods/username-password/react";
import { useOauth, useSignInWithGoogle } from "@convex-dev/auth/methods/google/react";
import { DEFAULT_MIN_PASSWORD_LENGTH } from "@convex-dev/auth/methods/username-password";
import { CalendarDays, CircleCheck, BookOpen, Plus, ChevronLeft, ChevronRight, Search, Settings2, Cloud, Tag, X, SlidersHorizontal, Clock, Send, NotebookPen, CalendarRange, Pin, Trash2 } from "lucide-react";
import { addDays, dateKey, monthGrid, occurs, parseDate, extractTime, titleMatcher } from "./calendar.js";
import { pushPublicKey, supportsPush, currentSubscription, enableSubscription, disableSubscription } from "./pushClient.js";
import { nextReminder } from "../convex/reminderTime.ts";
import { placeTask } from "../convex/taskPlacement.ts";
import MonthSwipe from "./MonthSwipe.jsx";
import { useTaskDrag } from "./useTaskDrag.js";
import { single, complete, updateProgress } from "../convex/bookmarks.ts";
import { Bookmark } from "lucide-react";
import { BookmarkDialog, Continue, Review } from "./Bookmarks.jsx";
import "./style.css";

const defaults = [
  { key: "toeic", kind: "category", name: "토익", color: "#117768" },
  { key: "coding", kind: "category", name: "코딩테스트", color: "#5651a4" },
  { key: "personal", kind: "category", name: "개인", color: "#a15d2b" },
];
const weekday = ["일", "월", "화", "수", "목", "금", "토"];
const repeats = { none: "반복 없음", daily: "매일", weekly: "매주", monthly: "매월", yearly: "매년" };
const localKey = "harugyeol-v1";
function load() {
  try {
    const rows = JSON.parse(localStorage.getItem(localKey) ?? "[]");
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row.key !== "string" ||
      !["task","category","settings","journal","dayOrder"].includes(row.kind) ||
      (row.kind === "task" && (typeof row.title !== "string" ||
        [row.done,row.skip].some(value => value != null && !Array.isArray(value)))) ||
      (row.kind === "dayOrder" && !Array.isArray(row.keys)))) return null;
    return rows;
  } catch { return null; }
}

function Local() {
  const [rows, setRows] = useState(load);
  useEffect(() => {
    const sync = (event) => { if (event.key === localKey || event.key === null) setRows(load()); };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  if (rows === null) return <main className="login"><section>
    <h1>기록을 읽지 못했어요</h1>
    <p role="alert">기존 기록을 보호하기 위해 저장을 멈췄어요. 브라우저 데이터를 삭제하지 말고 저장소 접근 설정을 확인해 주세요.</p>
    <button className="primary" onClick={() => setRows(load())}>다시 읽기</button>
  </section></main>;
  async function change({ key, kind, patch, remove, toggle, date, bookmark }) {
    const current = load();
    if (!current) throw new Error("저장된 기록을 읽지 못했어요.");
    const old = current.find(row => row.key === key);
    if ((!old && (toggle || bookmark)) || (old && old.kind !== kind)) throw new Error("다른 탭에서 변경된 항목이에요.");
    const data = { ...old, ...patch, key, kind };
    if (toggle) {
      const dates = old?.[toggle] || [];
      data[toggle] = dates.includes(date) ? dates.filter(value => value !== date) : [...dates, date];
    }
    if (kind === "task") updateProgress(data, bookmark, toggle === "done");
    const next = current.filter(row => row.key !== key);
    if (!remove) next.push(data);
    localStorage.setItem(localKey, JSON.stringify(next));
    setRows(next);
  }
  function reorderDay({ date, keys }) {
    return change({ key: "day-order:" + date, kind: "dayOrder", patch: { keys } });
  }
  async function place({ key, newKey, from, to, mode }) {
    const current = load();
    if (!current) throw new Error("저장된 기록을 읽지 못했어요.");
    const task = current.find(row => row.kind === "task" && row.key === key);
    if (!task) throw new Error("일정을 찾을 수 없어요.");
    const { placed, replace, source } = placeTask(task, from, to, mode);
    const next = current.map(row => row.key === key && (replace || source) ? { ...row, ...(source ?? placed), key, kind: "task" } : row);
    if (!replace) next.push({ ...placed, key: newKey, kind: "task" });
    localStorage.setItem(localKey, JSON.stringify(next));
    setRows(next);
  }
  return <Planner rows={rows} change={change} reorderDay={reorderDay} place={place} cloud={false} />;
}

function CloudPlanner() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const [active, setActive] = useState("");
  const calendars = useQuery(anyApi.calendars.list, isAuthenticated ? {} : "skip");
  const rows = useQuery(anyApi.records.list, isAuthenticated ? active ? { calendar: active } : {} : "skip");
  const create = useMutation(anyApi.calendars.create);
  const join = useMutation(anyApi.calendars.join);
  const closeInvites = useMutation(anyApi.calendars.closeInvites);
  const registerPush = useMutation(anyApi.push.register);
  const unregisterPush = useMutation(anyApi.push.unregister);
  const testNotification = useMutation(anyApi.push.testNotification);
  const change = useMutation(anyApi.records.change).withOptimisticUpdate((store, { calendar, toggle, key, date }) => {
    if (toggle !== "done") return;
    const args = calendar ? { calendar } : {};
    const cached = store.getQuery(anyApi.records.list, args);
    if (!cached) return;
    store.setQuery(anyApi.records.list, args, cached.map(row => {
      if (row.key !== key) return row;
      const done = row.done ?? [];
      return { ...row, done: done.includes(date) ? done.filter(value => value !== date) : [...done, date] };
    }));
  });
  const reorderDay = useMutation(anyApi.records.reorderDay);
  const place = useMutation(anyApi.records.place);
  const { signOut } = useAuthActions();
  const { signIn } = useSignInWithUsernamePassword(anyApi.auth);
  const { signUp } = useSignUpWithUsernamePassword(anyApi.auth);
  const { signIn: signInWithGoogle } = useSignInWithGoogle(anyApi.auth);
  const { flowError } = useOauth();
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (isLoading || (isAuthenticated && !rows)) return <main className="login">플래너를 불러오는 중…</main>;
  if (isAuthenticated) return <Planner key={active} rows={rows}
    change={args => change(active ? { ...args, calendar: active } : args)}
    reorderDay={args => reorderDay(active ? { ...args, calendar: active } : args)}
    place={args => place(active ? { ...args, calendar: active } : args)} cloud
    logout={async () => { try { await disableSubscription(unregisterPush); } catch { /* The device subscription was already closed locally. */ } finally { await signOut(); setActive(""); } }}
    push={pushPublicKey ? { registerPush, unregisterPush, testNotification } : null}
    sharing={{ calendars: calendars || [], active, setActive, create, join, closeInvites }}/>;

  return <main className="login"><form onSubmit={async event => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const data = new FormData(event.currentTarget);
      const result = await (signup ? signUp : signIn)({ username: data.get("username").trim(), password: data.get("password") });
      if (result.status !== "complete") {
        const code = result.userError.error;
        setError(code === "USERNAME_TAKEN" ? "이미 사용 중인 아이디예요." :
          code === "PASSWORD_TOO_COMMON" ? "추측하기 어려운 비밀번호를 입력해 주세요." :
          code === "RATE_LIMITED" ? "시도가 너무 많아요. 잠시 뒤 다시 시도해 주세요." :
          "아이디와 비밀번호를 확인하고 다시 시도해 주세요.");
      }
    }
    catch { setError("로그인 정보를 확인하고 다시 시도해 주세요."); }
    finally { setBusy(false); }
  }}>
    <Brand /><h1>{signup ? "계정 만들기" : "로그인"}</h1>
    <p>같은 계정으로 PC와 휴대폰을 연결하세요.</p>
    <label>아이디<input required name="username" autoComplete="username" autoCapitalize="none"/></label>
    <label>비밀번호<input required minLength={signup ? DEFAULT_MIN_PASSWORD_LENGTH : undefined} type="password" name="password" autoComplete={signup ? "new-password" : "current-password"}/></label>

    {(error || flowError) && <p role="alert">{error || (flowError.error === "ACCESS_DENIED" ? "Google 로그인이 취소됐어요." : "Google 로그인을 완료할 수 없어요. 다시 시도해 주세요.")}</p>}
    <button className="primary" disabled={busy}>{signup ? "가입" : "로그인"}</button>
    {import.meta.env.VITE_GOOGLE_LOGIN === "true" && <button className="google-login" type="button" disabled={busy} onClick={async () => {
      setBusy(true); setError("");
      try {
        const result = await signInWithGoogle();
        if (result.status !== "redirect") setError("Google 로그인을 시작할 수 없어요. 다시 시도해 주세요.");
      } catch { setError("Google 로그인을 시작할 수 없어요. 다시 시도해 주세요."); }
      finally { setBusy(false); }
    }}>Google로 로그인</button>}
    <button type="button" onClick={() => { setError(""); setSignup(!signup); }}>{signup ? "로그인 화면" : "계정 만들기"}</button>
  </form></main>;
}

function Brand() {
  return <div className="brand"><span><CalendarDays size={21}/></span><div><strong>하루결</strong><small>일정과 기록</small></div></div>;
}
const formatDay = key => new Intl.DateTimeFormat("ko", { month: "long", day: "numeric", weekday: "long" }).format(parseDate(key));

function Planner({ rows, change, reorderDay, place, cloud, logout, sharing, push }) {
  const today = dateKey();
  const [day, setDay] = useState(() => {
    const date = new URLSearchParams(window.location.search).get("date");
    return date && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(+parseDate(date)) && dateKey(parseDate(date)) === date ? date : today;
  });
  const [view, setView] = useState("calendar");
  const [slide, setSlide] = useState(0);
  const [placement, setPlacement] = useState(null);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const searchInput = useRef(null);
  const [someday, setSomeday] = useState(false);
  const [rangeStart, setRangeStart] = useState("");
  const [reminderKeys] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem("harugyeol-reminders") ?? "[]");
      if (Array.isArray(saved)) return new Set(saved.filter(key => typeof key === "string"));
    } catch { /* Session storage may be unavailable. */ }
    return new Set();
  });
  const [showFilters, setShowFilters] = useState(false);

  const [dialog, setDialog] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reminders, setReminders] = useState([]);
  const tasks = rows.filter(row => row.kind === "task");
  useEffect(() => {
    function checkReminders() {
      const now = Date.now();
      const minute = Math.floor(now / 60_000) * 60_000;
      const date = new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
      const seen = reminderKeys;
      const fresh = tasks.filter(task => {
        return nextReminder(task, minute - 1)?.at === minute && !seen.has(task.key + ":" + date + ":" + minute);
      });
      if (!fresh.length) return;
      fresh.forEach(task => seen.add(task.key + ":" + date + ":" + minute));
      for (const key of seen) if (!key.includes(":" + date + ":")) seen.delete(key);
      try { sessionStorage.setItem("harugyeol-reminders", JSON.stringify([...seen])); }
      catch { /* The in-memory set still prevents duplicates in this tab. */ }
      setReminders(items => [...items, ...fresh.map(task => task.title)]);
    }
    checkReminders();
    const id = setInterval(checkReminders, 10_000);
    return () => clearInterval(id);
  }, [rows]);
  const theme = rows.find(row => row.key === "appearance")?.theme || "rose";
  const themeColors = { toeic: "#bf6787", coding: "#786ab9", personal: "#a86b43" };
  const categories = [...defaults.map(item => theme === "rose" ? { ...item, color: themeColors[item.key] } : item), ...rows.filter(row => row.kind === "category")];
  const journal = rows.find(row => row.key === "journal:" + day);
  const category = key => categories.find(item => item.key === key);
  const nav = [["calendar", "캘린더", CalendarDays], ["tasks", "할 일", CircleCheck]];
  if (!sharing?.active) nav.push(["journal", "일기", BookOpen]);
  const matches = titleMatcher(search);
  const visible = tasks.filter(task => (!filter || task.category === filter) && matches(task.title));
  function forDay(date, source = visible) {
    const ordered = rows.find(row => row.key === "day-order:" + date)?.keys ?? [];
    const rank = new Map(ordered.map((key, index) => [key, index]));
    return source.filter(task => occurs(task, date)).sort((a, b) => (rank.get(a.key) ?? Infinity) - (rank.get(b.key) ?? Infinity) || (a.time || "99").localeCompare(b.time || "99"));
  }
  const agenda = forDay(day);
  function adjacentMonth(amount) {
    const date = parseDate(day.slice(0, 7) + "-01");
    date.setMonth(date.getMonth() + amount);
    return dateKey(date);
  }
  function moveMonth(amount) { setSlide(Math.sign(amount)); setDay(adjacentMonth(amount)); }
  function open(value) { setError(""); setDialog(value); }
  async function save(args, close = false) {
    setError(""); setBusy(true);
    try { await change(args); if (close) setDialog(dialog?.fromDay ? { type: "day" } : null); return true; }
    catch { setError("저장하지 못했어요. 연결 또는 기기 저장 공간을 확인하고 다시 시도해 주세요."); return false; }
    finally { setBusy(false); }
  }
  function list(items, dated, fromDay = false, gesture = null) {
    return items.length ? <div className="task-list">{items.map(task => {
      const date = dated ? day : task.date || "someday";
      const done = !!task.done?.includes(date);
      const swipe = gesture?.swipe?.key === task.key ? gesture.swipe : null;
      function applySwipe(direction) {
        if (direction > 0) return gesture.pin(task);
        gesture.closeSwipe();
        const repeated = (task.repeat && task.repeat !== "none") || (task.end && task.end !== task.date);
        if (!window.confirm(repeated ? "이 날짜에서만 일정을 제외할까요?" : "이 일정을 삭제할까요?")) return;
        return save({ key: task.key, kind: "task", patch: {}, ...(repeated ? { toggle: "skip", date } : { remove: true }) });
      }
      const body = <div className="task">
        <button className="check" disabled={busy} aria-label={task.title + (done ? " 완료 취소" : " 완료")} aria-pressed={done}
          onClick={() => save({ key: task.key, kind: "task", patch: {}, toggle: "done", date })}>
          <span className="check-ring" aria-hidden="true"/>
          <svg className="check-mark" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 10.5 8 14.5 16 5.5" pathLength="1"/>
          </svg>
        </button>
        <button className={"taskname" + (done ? " done" : "")} onPointerDown={gesture ? event => { if (!busy) gesture.begin(event, task); } : undefined} onContextMenu={gesture ? event => event.preventDefault() : undefined} onKeyDown={gesture ? event => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          gesture.reveal(task, event.key === "ArrowRight" ? 1 : -1);
        } : undefined} onClick={() => {
          if (swipe) gesture.closeSwipe();
          else open({ type: "task", task, fromDay });
        }}>
          <strong>{task.title}</strong><small>{[!dated && task.date, task.time, category(task.category)?.name, task.repeat !== "none" && repeats[task.repeat]].filter(Boolean).join(" · ")}</small>
        </button>
        {!sharing?.active && ((single(task) && !complete(task)) || task.marks?.length > 0) && <button className="mark-icon" aria-label={task.title + " 책갈피"} disabled={busy} onClick={() => open({ type: "bookmark", task, fromDay })}><Bookmark size={18} fill={task.marks?.length ? "currentColor" : "none"}/></button>}
      </div>;
      return <div className={"task-row" + (gesture?.drag?.task.key === task.key ? " lifted" : "") + (swipe?.moving ? " swiping" : "")}
        data-drag-task={fromDay ? task.key : undefined} key={task.key} style={{ "--category": category(task.category)?.color || "#587b75", "--task-slide": (swipe?.x ?? 0) + "px" }}>
        {gesture && [[1, "pin", " 맨 위로", Pin], [-1, "delete", " 삭제", Trash2]].map(([direction, action, label, Icon]) => {
          const exposed = Math.sign(swipe?.x ?? 0) === direction;
          const enabled = exposed && !swipe.moving;
          return <button key={action} className={"task-action " + action} type="button" disabled={!enabled || busy}
            aria-hidden={!enabled} aria-label={task.title + label} data-exposed={exposed}
            onPointerUp={event => {
              if (event.pointerType !== "touch" || !event.isPrimary) return;
              const box = event.currentTarget.getBoundingClientRect();
              if (event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom) applySwipe(direction);
            }}
            onClick={event => { if (event.nativeEvent.pointerType !== "touch") applySwipe(direction); }}><Icon size={19}/></button>;
        })}
        {body}
      </div>;
    })}</div> : <div className="empty"><CircleCheck size={27}/><p>{filter || search.trim() ? "조건에 맞는 일정이 없어요. 검색어와 카테고리를 확인해 주세요." : "표시할 일정이 없어요."}</p></div>;
  }
  function renderMonth(month, preview = false) {
    return <div className={preview ? "grid month-preview-grid" : "grid month-swipe"} style={{ "--weeks": monthGrid(month).length / 7 }}>
            {weekday.map(name => <span className="weekday" key={name}>{name}</span>)}
            {monthGrid(month).map((key, index) => {
              const entries = view === "journal" ? rows.filter(row => row.key === "journal:" + key) : forDay(key);
              const numberClass = index % 7 === 0 ? " sunday" : index % 7 === 6 ? " saturday" : "";
              const cellClass = "day-cell" + numberClass + (key.slice(0, 7) !== month.slice(0, 7) ? " outside" : "");
              return <button key={key} tabIndex={preview ? -1 : undefined} aria-label={key} aria-description={entries.length ? entries.length + "개 기록" : undefined} aria-current={key === today ? "date" : undefined} aria-pressed={key === day} className={cellClass} onClick={event => {
                  if (rangeStart || event.shiftKey) {
                    const [date, end] = [rangeStart || day, key].sort();
                    setRangeStart(""); setDay(date); open({ type: "task", date, end });
                  } else {
                    setDay(key);
                    if (view === "calendar") open({ type: "day" });
                  }
                }}>
                <span className="day-number">{Number(key.slice(8))}</span>
                <span className="cell-entries" aria-hidden="true">{entries.slice(0, 4).map(item =>
                  <span className={"cell-entry" + (item.done?.includes(key) ? " cell-entry-done" : "")}
                    key={item.key} style={{ "--entry-color": category(item.category)?.color || (theme === "rose" ? "#bf6787" : "#398173") }} title={item.title || "일기"}>{item.title || "일기"}</span>
                )}{entries.length > 4 && <span className="cell-more">+{entries.length - 4}</span>}{entries.length > 2 && <span className="cell-more-mobile">+{entries.length - 2}</span>}</span>
              </button>;
            })}
          </div>;
  }
  return <div className={"shell " + theme + (view === "calendar" ? " calendar-view" : "") + (rangeStart ? " choosing-range" : "")}>
    <aside className="sidebar"><Brand /><nav aria-label="메뉴">{nav.map(([id, label, Icon]) =>
      <button key={id} aria-current={view === id ? "page" : undefined} onClick={() => { const order = nav.map(item => item[0]); setSlide(Math.sign(order.indexOf(id) - order.indexOf(view))); setView(id); }}><Icon size={19}/>{label}</button>
    )}</nav><div className="sidebar-bottom"><button onClick={() => open({ type: "settings" })}><Settings2 size={18}/>설정</button><small><Cloud size={15}/>{cloud ? "Convex 동기화" : "이 브라우저에 저장"}</small></div></aside>
    <main className="workspace">
      <header className="pagehead"><div><p>{view === "calendar" ? day.slice(0, 4) + "년 · 하루결" : formatDay(today)}</p><h1>{view === "calendar" ? <><span className="sr-only">캘린더 </span>{Number(day.slice(5, 7))}월</> : nav.find(([id]) => id === view)[1]}</h1></div>{view === "calendar" && sharing && <SharedCalendars sharing={sharing}/>} {view === "journal" && <button className="primary" onClick={() => open({ type: "journal" })}><Plus size={18}/>일기 쓰기</button>}</header>
      {view !== "calendar" && sharing && <SharedCalendars sharing={sharing}/>}
      {reminders.length > 0 && <section className="reminder" role="status"><span>일정 알림 · {reminders.join(", ")}</span><button onClick={() => setReminders([])}>닫기</button></section>}
      {error && !dialog && <p role="alert" className="error">{error}</p>}
      {view !== "journal" && <section className={"filters" + (showFilters ? " filters-open" : "")} id="schedule-filters" aria-label="일정 필터">
        <label className="search"><Search size={17}/><input ref={searchInput} aria-label="일정 검색" placeholder="일정 검색" value={search} onChange={event => setSearch(event.target.value)}/></label>
        {(search || filter) && <button type="button" className="filter-reset" aria-label="검색어와 카테고리 초기화" onClick={() => {
          setSearch("");
          setFilter("");
          searchInput.current?.focus();
        }}><X size={16} aria-hidden="true"/>초기화</button>}
        <div className="chips">
        <button aria-pressed={!filter} onClick={() => setFilter("")}>전체</button>
        {categories.map(item => <button key={item.key} aria-pressed={filter === item.key} onClick={() => setFilter(item.key)}><i style={{ background: item.color }}/>{item.name}</button>)}
        <button aria-label="카테고리 추가" onClick={() => open({ type: "category" })}><Plus size={15}/></button>
      </div></section>}
      {!sharing?.active && view !== "journal" && !rangeStart && <Continue tasks={visible} open={task => open({ type:"bookmark", task })}/>}
      <div key={view} className="board view-transition" style={{ "--slide-from": slide * 24 + "px" }}>
        {view !== "tasks" && <section className="panel calendar">
          <div className="panelhead calendar-tools">{view === "calendar" ? <button className="filter-toggle" aria-controls="schedule-filters" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}><SlidersHorizontal size={17}/>검색·필터{(filter || search) && <span className="filter-active" aria-label="적용 중"/>}</button> : <h2>{day.slice(0, 4)}년 {Number(day.slice(5, 7))}월</h2>}<div className="monthnav">
            {view === "calendar" && <button aria-label={rangeStart ? "기간 선택 취소" : "선택한 날짜부터 기간 지정"} title={rangeStart ? "기간 선택 취소" : "기간 지정"} aria-pressed={!!rangeStart} onClick={() => setRangeStart(rangeStart ? "" : day)}><CalendarRange size={17}/></button>}
            <button onClick={() => setDay(today)}>오늘</button><button aria-label="이전 달" onClick={() => moveMonth(-1)}><ChevronLeft size={19}/></button><button aria-label="다음 달" onClick={() => moveMonth(1)}><ChevronRight size={19}/></button>
          </div></div>
          {view === "calendar" && rangeStart && <p className="range-hint" role="status">달력에서 종료일을 선택하세요.</p>}
          <MonthSwipe adjacent={direction => renderMonth(adjacentMonth(direction), true)} onMonth={moveMonth}>{renderMonth(day)}</MonthSwipe>
        </section>}
        {view === "tasks" && <section className="panel agenda all"><div className="panelhead"><h2>등록된 일정</h2><button aria-pressed={someday} onClick={() => setSomeday(!someday)}>{someday ? "모든 일정 보기" : "언젠가 할 일만 보기"}</button></div>{list(visible.filter(task => !someday || !task.date).sort((a, b) => a.date.localeCompare(b.date)), false)}</section>}
        {view === "journal" && <section className="panel agenda"><div className="panelhead"><h2>{formatDay(day)}</h2></div><Review tasks={tasks} day={day} setDay={setDay} open={task => open({ type:"bookmark", task })}/>{journal ? <div className="journal"><p>{journal.text}</p>{journal.photo && <img src={journal.photo} alt="일기 사진"/>}<button onClick={() => open({ type: "journal" })}>일기 수정</button></div> : <div className="empty"><BookOpen size={27}/><p>아직 작성한 일기가 없어요.</p><button onClick={() => open({ type: "journal" })}>일기 쓰기</button></div>}</section>}
      </div>
    </main>
    {placement && <PlacementMenu placement={placement} busy={busy} onCancel={() => setPlacement(null)} onConfirm={async mode => {
      setBusy(true);
      try {
        await place({ key: placement.task.key, newKey: crypto.randomUUID(), from: placement.from, to: placement.to, mode });
        setDay(placement.to); setPlacement(null);
      } catch { setError("일정을 변경하지 못했어요. 다시 시도해 주세요."); setPlacement(null); }
      finally { setBusy(false); }
    }}/>}
    {dialog?.type === "day" && <DaySheet day={day} items={agenda} renderAgenda={(items, drag) => list(items, true, true, drag)}
      onReorder={async (keys, pin) => {
        const all = forDay(day, tasks).map(task => task.key);
        const reordered = keys.values();
        const ordered = pin ? [pin, ...all.filter(key => key !== pin)] : all.map(key => keys.includes(key) ? reordered.next().value : key);
        try { await reorderDay({ date: day, keys: ordered }); return true; }
        catch { setError("순서를 저장하지 못했어요."); return false; }
      }}
      onDrop={(task, to, x, y) => { setDialog(null); if (to !== day) setPlacement({ task, from: day, to, x, y }); }}
      categories={categories} initialCategory={filter} busy={busy} error={error}
      close={() => setDialog(null)} details={draft => open({ type: "task", date: day, fromDay: true, draft })} draft={dialog.draft}
      onAdd={draft => save({ key: crypto.randomUUID(), kind: "task", patch: { ...draft, date: day, remind: draft.time ? "0" : "", repeat: "none" } })}/>}
    {dialog?.type === "bookmark" && <BookmarkDialog task={dialog.task} busy={busy} error={error} close={() => setDialog(dialog.fromDay ? { type:"day" } : null)}
      act={async bookmark => {
        if (await save({ kind:"task", key:dialog.task.key, patch:{}, bookmark }, true) && bookmark.op === "resume")
          open({ type:"task", task:dialog.task, fromDay:dialog.fromDay });
      }}/>}
    {dialog && dialog.type !== "bookmark" && dialog.type !== "day" && <Editor key={dialog.type} dialog={dialog}
      setDialog={value => setDialog(value ?? (dialog.fromDay ? { type: "day" } : null))}
      categories={categories} day={day} journal={journal} theme={theme} logout={logout}
      shared={!!sharing?.active} cloud={cloud} push={push} save={save} busy={busy} error={error}/>}

  </div>;
}

function PlacementMenu({ placement, busy, onCancel, onConfirm }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const width = 174, height = 106;
  const left = Math.min(window.innerWidth - width - 10, Math.max(10, placement.x - width / 2));
  const top = placement.y > height + 14 ? placement.y - height - 8 : placement.y + 10;
  return <dialog ref={ref} className="placement-menu" style={{ left, top }} aria-label={formatDay(placement.to) + " 일정 배치"}
    onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}
    onClick={event => { if (event.target === ref.current && !busy) onCancel(); }}>
    <button type="button" disabled={busy} onClick={() => onConfirm("move")}>이동</button>
    <button type="button" disabled={busy} onClick={() => onConfirm("copy")}>복사</button>
  </dialog>;
}

function DaySheet({ day, items, renderAgenda, onReorder, onDrop, categories, initialCategory, busy, error, close, details, draft, onAdd }) {
  const ref = useRef(null);
  const input = useRef(null);
  const openingTimer = useRef(0);
  const [composing, setComposing] = useState(!!draft);
  const [title, setTitle] = useState(draft?.title ?? "");
  const [category, setCategory] = useState(draft?.category ?? initialCategory);
  const [chosenTime, setTime] = useState(draft?.time ?? "");
  const [note, setNote] = useState(draft?.note ?? "");
  const [field, setField] = useState("");
  const time = chosenTime || extractTime(title);
  const taskDraft = { title: title.trim(), category, time, note: note.trim() };
  function cancelComposer() {
    input.current.blur();
    clearTimeout(openingTimer.current);
    ref.current.classList.remove("opening-keyboard");
    flushSync(() => setComposing(false));
    ref.current.querySelector(".compose-trigger").focus({ preventScroll: true });
    setField("");
    setTitle("");
    setTime("");
    setNote("");
  }
  const gesture = useTaskDrag(ref, items, onReorder, onDrop);
  useEffect(() => {
    const sheet = ref.current;
    sheet.querySelector("h2").setAttribute("autofocus", "");
    sheet.showModal();
    const viewport = window.visualViewport;
    const adjust = () => {
      const inset = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
      const offset = Math.max(0, viewport?.offsetTop ?? 0);
      const keyboard = viewport ? window.innerHeight - viewport.height : 0;
      sheet.style.setProperty("--keyboard-inset", inset + "px");
      sheet.style.setProperty("--viewport-offset", offset + "px");
      sheet.style.setProperty("--layout-height", window.innerHeight + "px");
      sheet.classList.toggle("keyboard-visible", keyboard > 100);
      if (keyboard > 100) {
        clearTimeout(openingTimer.current);
        sheet.classList.remove("opening-keyboard");
      }
    };
    adjust();
    viewport?.addEventListener("resize", adjust);
    viewport?.addEventListener("scroll", adjust);
    return () => {
      clearTimeout(openingTimer.current);
      viewport?.removeEventListener("resize", adjust);
      viewport?.removeEventListener("scroll", adjust);
    };
  }, []);
  return <dialog ref={ref} className={"day-sheet" + (gesture.drag?.outside ? " carrying-outside" : "")} aria-labelledby="day-sheet-title"
    onPointerMove={gesture.move} onPointerUp={gesture.finish} onPointerCancel={event => gesture.finish(event, true)}
    onClickCapture={gesture.click} onClick={event => { if (event.target === ref.current && !gesture.drag && !busy) close(); }}
    onCancel={event => { event.preventDefault(); if (!busy) composing ? cancelComposer() : close(); }}>
    <header className="panelhead"><h2 id="day-sheet-title" tabIndex={-1}>{formatDay(day)}</h2>
      <button type="button" aria-label="날짜 닫기" disabled={busy} onClick={close}><X size={20}/></button>
    </header>
    <div className="day-items">{renderAgenda(gesture.tasks, gesture)}</div>
    {gesture.drag && <div className="drag-card" aria-hidden="true" style={{ left: gesture.drag.x, top: gesture.drag.y }}>{gesture.drag.task.title}</div>}
    <footer className="day-footer">
      {error && !composing && <p role="alert">{error}</p>}
      <button type="button" className="compose-trigger" onClick={() => {
        const sheet = ref.current;
        if (window.matchMedia("(max-width: 580px) and (pointer: coarse)").matches) {
          sheet.classList.add("opening-keyboard");
          openingTimer.current = setTimeout(() => sheet.classList.remove("opening-keyboard"), 650);
        }
        flushSync(() => setComposing(true));
        input.current.focus({ preventScroll: true });
      }}><Plus size={17}/>할 일 추가</button>
    </footer>
    <form className="quick-add" aria-label="할 일 작성" hidden={!composing} onSubmit={async event => {
      event.preventDefault();
      if (taskDraft.title && await onAdd(taskDraft)) cancelComposer();
    }}>
      <div className="compose-heading">
        <input ref={input} aria-label="할 일 추가" tabIndex={composing ? 0 : -1} value={title} required maxLength={160} onChange={event => setTitle(event.target.value)} placeholder="무엇을 할까요?" enterKeyHint="done"/>
        <button type="button" aria-label="작성 닫기" disabled={busy} onClick={cancelComposer}><X size={18}/></button>
      </div>
      {time && <small role="status">{time} · 1시간 전과 5분 전 알림</small>}
      {field === "time" && <label>시간<input type="time" value={chosenTime || time} onChange={event => setTime(event.target.value)}/></label>}
      {field === "note" && <label>메모<textarea rows={2} maxLength={4000} value={note} onChange={event => setNote(event.target.value)}/></label>}
      <div className="compose-tools">
        <span className="compose-date"><CalendarDays size={15}/>{Number(day.slice(5, 7))}/{Number(day.slice(8))}</span>
        <button type="button" aria-label="시간 설정" aria-expanded={field === "time"} onClick={() => setField(field === "time" ? "" : "time")}><Clock size={18}/></button>
        <button type="button" aria-label="메모 추가" aria-expanded={field === "note"} onClick={() => setField(field === "note" ? "" : "note")}><NotebookPen size={18}/></button>
        <select aria-label="빠른 카테고리" value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">미분류</option>{categories.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}
        </select>
        <button type="button" aria-label="상세 설정" disabled={busy} onClick={() => details(taskDraft)}><SlidersHorizontal size={18}/></button>
        <button className="primary" aria-label="추가" disabled={busy || !title.trim()}><Send size={17}/></button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  </dialog>;
}

function PushSettings({ push }) {
  const [enabled, setEnabled] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const supported = supportsPush();
  useEffect(() => { currentSubscription().then(value => setEnabled(!!value)).catch(() => {}); }, []);
  async function change(action) {
    setPending(true); setMessage(action === "enable" ? "사이트 알림을 허용하면 기기를 등록합니다." : "처리 중…");
    try {
      if (action === "enable") { await enableSubscription(push.registerPush); setEnabled(true); setMessage("알림을 켰어요. 테스트 알림으로 수신을 확인하세요."); }
      if (action === "disable") { await disableSubscription(push.unregisterPush); setEnabled(false); setMessage("알림을 껐어요."); }
      if (action === "test") {
        const current = await currentSubscription();
        if (!current) throw new Error("이 기기의 알림을 먼저 켜 주세요.");
        await push.testNotification({ endpoint: current.endpoint });
        setMessage("테스트 알림을 요청했어요.");
      }
    } catch (error) {
      setMessage(action === "test" ? "알림 연결을 확인해 주세요. 테스트 발송은 1분마다 가능해요." : error.message);
    } finally { setPending(false); }
  }
  return <section className="push-settings" aria-label="기기 푸시 알림">
    <strong>이 기기에서 알림 받기</strong>
    {!supported ? <p>iPhone·iPad에서는 홈 화면에 앱을 추가한 뒤 아이콘으로 열어 주세요.</p> : <>
      <p>잠금 화면에는 일정 제목을 표시하지 않아요. 오전 8시와 오후 9시에는 남은 할 일 수를 알려줘요.</p>
      <div className="quick-tools">
        <button type="button" disabled={pending} onClick={() => change(enabled ? "disable" : "enable")}>{enabled ? "알림 끄기" : "알림 켜기"}</button>
        {enabled && <button type="button" disabled={pending} onClick={() => change("test")}>테스트 알림 보내기</button>}
      </div>
    </>}
    {message && <p role="status">{message}</p>}
  </section>;
}

function SharedCalendars({ sharing }) {
  const { calendars, active, setActive, create, join, closeInvites } = sharing;
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const invite = calendars.find(calendar => calendar.id === active)?.invite;
  async function submit(event, action) {
    event.preventDefault();
    setError(""); setBusy(true);
    try {
      const data = new FormData(event.currentTarget);
      setActive(await action(data.get("value").trim()));
    } catch { setError("캘린더 이름 또는 초대 코드를 확인해 주세요."); }
    finally { setBusy(false); }
  }
  return <section className="sharing" aria-label="공유 캘린더">
    <select aria-label="캘린더 선택" value={active} onChange={event => setActive(event.target.value)}>
      <option value="">내 캘린더</option>{calendars.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
    <button aria-label="공유 관리" title="공유 관리" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><Settings2 size={16}/></button>
    {expanded && <div className="sharing-panel">
      <p>초대 코드를 받은 사람은 일정을 보고 수정·삭제할 수 있어요. 초대를 닫아도 기존 참여자는 남습니다.</p>
      <form onSubmit={event => submit(event, name => create({ name, invite: crypto.randomUUID() }))}>
        <input required maxLength={50} name="value" aria-label="공유 캘린더 이름" placeholder="캘린더 이름"/>
        <button disabled={busy}>만들기</button>
      </form>
      <form onSubmit={event => submit(event, code => join({ invite: code }))}>
        <input required name="value" aria-label="초대 코드 입력" placeholder="초대 코드"/>
        <button disabled={busy}>참여</button>
      </form>
      {invite && <div><label>이 캘린더 초대 코드<input value={invite} readOnly onFocus={event => event.target.select()}/></label>
        <button onClick={async () => {
          if (!window.confirm("이 초대 코드를 종료할까요? 기존 참여자의 접근은 유지됩니다.")) return;
          try { await closeInvites({ calendar: active }); } catch { setError("초대를 종료할 수 없어요."); }
        }}>새 초대 닫기</button></div>}
      {error && <p role="alert">{error}</p>}
    </div>}
  </section>;
}

function Editor({ dialog, setDialog, categories, day, journal, theme, logout, shared, cloud, push, save, busy, error }) {
  const task = dialog.task;
  const names = { task: task ? "일정 수정" : "새 일정", category: "카테고리 추가", journal: "일기 쓰기", settings: "설정" };
  const [inputError, setInputError] = useState("");
  const [undated, setUndated] = useState(task ? !task.date : false);
  useEffect(() => {
    const element = document.querySelector("dialog");
    element.querySelector("h2").setAttribute("autofocus", "");
    element.showModal();
  }, []);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setInputError("");
    if (dialog.type === "task") {
      const title = form.get("title").trim(), date = undated ? "" : form.get("date"), end = undated ? "" : form.get("end"), repeat = undated ? "none" : form.get("repeat");
      const time = form.get("time") || extractTime(title);
      const reminderChoice = form.get("remind");
      const remind = undated ? "" : reminderChoice === "auto" ? time ? "0" : "" : reminderChoice;
      if (remind && !time) {
        setInputError("알림을 쓰려면 일정 시간을 입력해 주세요."); return;
      }
      if (!title || (end && end < date) || (end && end !== date && repeat !== "none")) {
        setInputError("제목과 날짜를 확인해 주세요. 반복 일정은 하루 단위로 등록할 수 있어요."); return;
      }
      await save({ kind: "task", key: task?.key || crypto.randomUUID(), patch: { title, date, end, repeat, time, remind, category: form.get("category"), note: form.get("note").trim() } }, true);
    }
    if (dialog.type === "category") {
      const name = form.get("name").trim();
      if (!name || categories.some(item => item.name === name)) { setInputError("새 카테고리 이름을 입력해 주세요."); return; }
      await save({ kind: "category", key: crypto.randomUUID(), patch: { name, color: form.get("color") } }, true);
    }
    if (dialog.type === "journal") {
      const file = form.get("photo");
      const text = form.get("text").trim();
      let photo = form.get("removePhoto") ? "" : journal?.photo || "";
      if (file?.size) {
        if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type) || file.size > 300_000) {
          setInputError("300KB 이하의 JPG, PNG, WebP, GIF 사진을 선택해 주세요."); return;
        }
        photo = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); }).catch(() => null);
        if (photo === null) { setInputError("사진을 읽을 수 없어요."); return; }
      }
      if (!text && !photo) { setInputError("일기 내용이나 사진을 추가해 주세요."); return; }
      await save({ kind: "journal", key: "journal:" + day, patch: { date: day, text, photo } }, true);
    }
    if (dialog.type === "settings") await save({ kind: "settings", key: "appearance", patch: { theme: form.get("theme") } }, true);
  }
  return <dialog onCancel={event => { event.preventDefault(); if (!busy) setDialog(null); }} aria-labelledby="editor-title"><form onSubmit={submit}>
    <div className="panelhead"><h2 id="editor-title" tabIndex={-1}>{names[dialog.type]}</h2><button type="button" aria-label="닫기" disabled={busy} onClick={() => setDialog(null)}><X size={20}/></button></div>
    {dialog.type === "task" && <>
      {!shared && task?.marks?.length > 0 && !complete(task) && <div className="trail">다음 행동 · {task.marks.at(-1).text}</div>}
      <label>일정 제목<input name="title" required maxLength={160} defaultValue={task?.title ?? dialog.draft?.title} placeholder="예: 오후 7시 토익 복습"/></label>
      <label className="inline"><input type="checkbox" checked={undated} onChange={event => setUndated(event.target.checked)}/>언젠가 할 일</label>
      <div className="formgrid"><label>시작일<input name="date" required={!undated} disabled={undated} type="date" defaultValue={task?.date || dialog.date || day}/></label><label>종료일<input name="end" disabled={undated} type="date" defaultValue={task?.end || dialog.end}/></label></div>
      <div className="formgrid"><label>시간<input name="time" type="time" defaultValue={task?.time ?? dialog.draft?.time}/></label><label>반복<select aria-label="반복" name="repeat" disabled={undated} defaultValue={task?.repeat || "none"}>{Object.entries(repeats).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label></div>
      <label>카테고리<select aria-label="카테고리" name="category" defaultValue={task?.category ?? dialog.draft?.category ?? ""}><option value="">미분류</option>{categories.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}</select></label>
      <label>{cloud && !shared ? "알림 (한국 시간)" : "앱 내 알림"}<select name="remind" disabled={undated} defaultValue={task?.remind ? "0" : task?.remind ?? "auto"}><option value="auto">시각 입력 시 자동</option><option value="">사용 안 함</option><option value="0">1시간 전과 5분 전</option></select></label>
      <label>메모<textarea name="note" maxLength={4000} defaultValue={task?.note ?? dialog.draft?.note}/></label>
    </>}
    {dialog.type === "category" && <><label><Tag size={15}/> 이름<input name="name" required maxLength={40}/></label><label>색상<input type="color" name="color" defaultValue="#1d7567"/></label></>}
    {dialog.type === "journal" && <><label>일기 내용<textarea name="text" maxLength={8000} rows={5} defaultValue={journal?.text}/></label><label>사진 첨부<input type="file" name="photo" accept="image/png,image/jpeg,image/webp,image/gif"/><small>JPG, PNG, WebP, GIF · 최대 300KB</small></label>{journal?.photo && <label className="inline"><input type="checkbox" name="removePhoto"/>기존 사진 제거</label>}</>}
    {dialog.type === "settings" && !shared && <label>테마<select name="theme" defaultValue={theme}><option value="rose">로즈</option><option value="forest">포레스트</option><option value="indigo">인디고</option><option value="night">다크</option></select></label>}
    {dialog.type === "settings" && push && <PushSettings push={push}/>}
    {(error || inputError) && <p role="alert" className="error">{error || inputError}</p>}
    <div className="actions">
      {task && <button type="button" disabled={busy} className="danger" onClick={() => { if (window.confirm("이 일정을 모두 삭제할까요?")) save({ kind: "task", key: task.key, patch: {}, remove: true }, true); }}>전체 삭제</button>}
      {task?.repeat !== undefined && task.repeat !== "none" && occurs(task, day) && <button type="button" disabled={busy} onClick={() => save({ kind: "task", key: task.key, patch: {}, toggle: "skip", date: day }, true)}>이 날짜만 제외</button>}
      {dialog.type === "journal" && journal && <button type="button" disabled={busy} className="danger" onClick={() => { if (window.confirm("일기를 삭제할까요?")) save({ kind: "journal", key: journal.key, patch: {}, remove: true }, true); }}>일기 삭제</button>}
      {dialog.type === "settings" && import.meta.env.PROD && <a href="/third-party-licenses.txt" target="_blank" rel="noopener noreferrer">오픈소스 라이선스</a>}
      {dialog.type === "settings" && logout && <button type="button" onClick={logout}>로그아웃</button>}
      {!(dialog.type === "settings" && shared) && <button className="primary" disabled={busy}>저장</button>}
    </div>
  </form></dialog>;
}

const url = import.meta.env.VITE_CONVEX_URL;
const app = url ? <ConvexAuthProvider client={new ConvexReactClient(url)} api={anyApi.auth}><CloudPlanner/></ConvexAuthProvider> : <Local/>;
createRoot(document.getElementById("root")).render(app);
if (import.meta.env.PROD && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(console.error);
