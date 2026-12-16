import React, {useEffect, useRef, useState} from "react";
import {Bookmark, ChevronLeft, ChevronRight, X} from "lucide-react";
import {single, complete} from "../convex/bookmarks.ts";
import {addDays, dateKey, parseDate} from "./calendar.js";
import "./bookmarks.css";

const stamp = time => dateKey(new Date(time));
export function BookmarkDialog({task, busy, error, close, act}) {
  const modal = useRef(null);
  const [text,setText] = useState("");
  useEffect(() => { modal.current.showModal(); }, []);
  const marks = task.marks ?? [];
  const last = marks.at(-1);
  const active = single(task) && !complete(task);
  const expected = last?.at ?? 0;
  return <dialog ref={modal} aria-labelledby="mark-title" onCancel={e => {e.preventDefault(); if (!busy) close();}}>
    <form onSubmit={e => {e.preventDefault(); if (text.trim() && !busy) act({op:"save",expected,text});}}>
      <div className="panelhead"><h2 id="mark-title">하루 책갈피</h2><button type="button" disabled={busy} aria-label="닫기" onClick={close}><X size={20}/></button></div>
      <strong style={{overflowWrap:"anywhere"}}>{task.title}</strong>
      {last && <div className="trail"><small>{stamp(last.at)} · 마지막 기록</small><div>{last.text}</div>
        {active && <button type="button" disabled={busy} onClick={() => act({op:"resume",expected})}>{last.resumed ? "일정 열기" : "이어하기"}</button>}</div>}
      {active && marks.length < 300 && <>
        <label>다음엔 어디서 시작할까요?<textarea rows={2} required maxLength={160} placeholder="17번까지 풀었어요. 18번부터 시작하기" value={text} onChange={e => setText(e.target.value)}/></label>
        <button className="primary" disabled={busy || !text.trim()}>책갈피 남기기</button>
      </>}
      {marks.length >= 300 && <small>기록 300개를 모두 사용했어요.</small>}
      {last && <details><summary>기록 관리 · {marks.length}개</summary>
        {marks.slice().reverse().map(m => <p className="trail" key={m.at}>{stamp(m.at)} · {m.text}</p>)}
        <button type="button" disabled={busy} onClick={() => {if (confirm("이 일정의 책갈피와 이어하기 기록을 모두 삭제할까요?")) act({op:"clear",expected});}}>이 일정의 책갈피 전체 삭제</button></details>}
      {error && <small role="alert">저장하지 못했어요. 연결 상태를 확인하고 일정을 다시 열어 주세요.</small>}
    </form>
  </dialog>;
}

export function Continue({tasks,open}) {
  const pending = tasks.filter(t => single(t) && !complete(t) && t.marks?.length)
    .sort((a,b) => b.marks.at(-1).at - a.marks.at(-1).at);
  if (!pending.length) return null;
  const row = t => <button key={t.key} className="resume-line" onClick={() => open(t)}>
    <Bookmark size={17} fill="currentColor"/><span><strong>{t.title}</strong> · {t.marks.at(-1).text}</span><ChevronRight size={17}/></button>;
  return <section className="trail" aria-label="이어서 할 일">{row(pending[0])}
    {pending.length > 1 && <details><summary>다른 책갈피 {pending.length-1}개</summary>{pending.slice(1).map(row)}</details>}
  </section>;
}

export function Review({tasks,day,setDay,open}) {
  const start = addDays(day,-((parseDate(day).getDay()+6)%7));
  const end = addDays(start,6);
  const week = at => at && stamp(at) >= start && stamp(at) <= end;
  const saved = [], resumed = [], finished = [], entries = [];
  for (const t of tasks) {
    if (!single(t)) continue;
    const marks = t.marks ?? [];
    if (marks.some(m => week(m.at))) saved.push(t);
    if (marks.some(m => week(m.resumed))) resumed.push(t);
    if (complete(t) && week(t.finishedAt)) finished.push(t);
    for (const m of marks) if (stamp(m.at) === day) entries.push({t,m});
  }
  return <section className="trail review">
    <div className="panelhead"><button aria-label="이전 주" onClick={() => setDay(addDays(day,-7))}><ChevronLeft size={18}/></button>
      <strong>주간 회고</strong><button aria-label="다음 주" onClick={() => setDay(addDays(day,7))}><ChevronRight size={18}/></button></div>
    <div style={{textAlign:"center"}}>{start.slice(5)} ~ {end.slice(5)}</div>
    <div className="totals">{[["책갈피",saved],["이어하기",resumed],["완료",finished]].map(([label,items]) =>
      <div key={label}>{label}<strong>{items.length}</strong></div>)}</div>
    <small>개인 단건 일정 기준 · 이어하기를 누른 일과 완료를 체크한 일을 각각 셉니다. 기록이 없는 이전 완료는 제외해요.</small>
    {saved.length + resumed.length + finished.length > 0 ?
      <details><summary>이번 주 활동 보기</summary>{[...new Set([...finished,...resumed,...saved])].map(t =>
        <p key={t.key}><strong>{t.title}</strong> · {[saved.includes(t) && "책갈피",resumed.includes(t) && "이어하기",finished.includes(t) && "완료"].filter(Boolean).join(" · ")}</p>)}</details>
      : <p>할 일 옆 책갈피를 눌러 다음 행동을 남겨보세요.</p>}
    {!!entries.length && <><h3>이날 남긴 책갈피</h3>{entries.map(({t,m}) => <button className="resume-line" key={t.key+m.at} onClick={() => open(t)}>{t.title} · {m.text}</button>)}</>}
  </section>;
}