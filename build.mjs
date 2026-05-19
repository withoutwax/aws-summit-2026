// AWS Summit Seoul 2026 — 일정 데이터 수집 & 캘린더 페이지 생성기
//
// 데이터 출처: AWS 공개 디렉터리 API
//   https://aws.amazon.com/api/dirs/items/search?item.directoryId=events-cards-interactive-summits-seoul-2026
// 이 스크립트는 모든 세션을 받아 data/sessions.json 으로 저장하고,
// 데이터가 그대로 박혀있는 self-contained index.html 을 생성합니다. (서버/CORS 불필요)
//
// 사용법:  node build.mjs

import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIRECTORY_ID = "events-cards-interactive-summits-seoul-2026";
const API = "https://aws.amazon.com/api/dirs/items/search";

const LEVEL_LABEL = {
  foundational: "100 · 입문",
  intermediate: "200 · 중급",
  advanced: "300 · 고급",
  expert: "400 · 전문가",
};

function api(params) {
  const u = new URL(API);
  u.searchParams.set("item.directoryId", DIRECTORY_ID);
  u.searchParams.set("item.locale", "ko_KR");
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u;
}

async function fetchAll() {
  const size = 200;
  let page = 0;
  const all = [];
  let total = Infinity;
  while (all.length < total) {
    const url = api({
      size: String(size),
      page: String(page),
      sort_by: "item.additionalFields.publishedDate",
      sort_order: "asc",
    });
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (!res.ok) throw new Error(`API ${res.status} ${res.statusText}`);
    const json = await res.json();
    total = json.metadata?.totalHits ?? json.items.length;
    all.push(...json.items);
    page += 1;
    if (json.items.length === 0) break;
  }
  return all;
}

const tagsOf = (item, ns) =>
  item.tags
    .filter((t) => t.tagNamespaceId === `GLOBAL#${ns}`)
    .map((t) => t.name);

function normalize(raw) {
  const f = raw.item.additionalFields || {};
  // body 예: "AIM204 | 5월 20일 | 11:00 - 18:00"
  const body = f.body || "";
  const tm = body.match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
  const start = tm ? tm[1] : "";
  const end = tm ? tm[2] : "";

  // 날짜: publishedDate 의 날짜 부분(KST 현지시각이 Z로 인코딩됨)
  const pub = f.publishedDate || "";
  const dateISO = pub.slice(0, 10); // YYYY-MM-DD
  const dayTags = tagsOf(raw, "local-tags-aws-summit-korea");
  let day = null;
  if (dayTags.includes("seoul-day1-session")) day = 1;
  if (dayTags.includes("seoul-day2-session")) day = day === 1 ? 0 : 2; // 0 = 양일
  if (day === null) day = dateISO === "2026-05-21" ? 2 : 1;

  return {
    code: raw.item.name || "",
    title: (f.title || "").trim(),
    day, // 1, 2, 또는 0(양일)
    date: dateISO,
    start,
    end,
    sortKey: pub || `${dateISO}T${start}:00`,
    track: f.heading || "",
    level: f.level || "",
    levelLabel: LEVEL_LABEL[f.level] || "",
    sessionType: tagsOf(raw, "aws-session-type")[0] || "",
    speakers: (f.namePerson || "").trim(),
    topics: tagsOf(raw, "aws-technology-categories"),
    industries: tagsOf(raw, "aws-session-industry"),
    roles: tagsOf(raw, "aws-session-role"),
    descriptionHtml: f.bodyBack || "",
    link: f.ctaLink || "",
  };
}

function buildHtml(sessions, meta) {
  // </script> 가 설명문에 들어가도 페이지가 깨지지 않도록 이스케이프
  const data = JSON.stringify(sessions).replace(/<\/(script)/gi, "<\\/$1");
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AWS Summit Seoul 2026 · 일정표</title>
<style>
  :root{
    --bg:#0d1117; --panel:#161b22; --panel2:#1c2330; --line:#2b3340;
    --text:#e6edf3; --muted:#8b97a6; --accent:#ff9900; --accent2:#3da5ff;
    --d1:#ff9900; --d2:#3da5ff;
  }
  *{box-sizing:border-box}
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Apple SD Gothic Neo",Roboto,"Malgun Gothic",sans-serif;
       background:var(--bg);color:var(--text);line-height:1.5}
  a{color:var(--accent2)}
  header{padding:28px 20px 18px;border-bottom:1px solid var(--line);
          background:linear-gradient(180deg,#16202e,var(--bg))}
  .wrap{max-width:1180px;margin:0 auto;padding:0 16px}
  h1{margin:0 0 4px;font-size:24px;letter-spacing:-.3px}
  .sub{color:var(--muted);font-size:14px}
  .toolbar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:18px 0 8px}
  .tabs{display:flex;gap:6px;background:var(--panel);padding:4px;border-radius:10px}
  .tab{border:0;background:transparent;color:var(--muted);padding:8px 14px;border-radius:7px;
       cursor:pointer;font-size:14px;font-weight:600}
  .tab.on{background:var(--panel2);color:var(--text);box-shadow:0 0 0 1px var(--line)}
  select,input[type=search]{background:var(--panel);color:var(--text);border:1px solid var(--line);
       border-radius:8px;padding:8px 10px;font-size:13px;outline:none}
  input[type=search]{min-width:220px;flex:1}
  .seg{display:flex;gap:6px;background:var(--panel);padding:4px;border-radius:10px;margin-left:auto}
  .count{color:var(--muted);font-size:13px;margin:6px 0 0}
  main{padding:14px 0 60px}
  /* 캘린더(시간표) */
  .slot{margin:22px 0}
  .slot-h{position:sticky;top:0;background:var(--bg);padding:8px 0;z-index:2;
          font-size:14px;font-weight:700;color:var(--accent);border-bottom:1px solid var(--line)}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:12px;margin-top:12px}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px;cursor:pointer;
         transition:.12s;display:flex;flex-direction:column;gap:8px}
  .card:hover{border-color:var(--accent2);transform:translateY(-2px)}
  .card .top{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--muted)}
  .card .ttl{font-size:15px;font-weight:600;letter-spacing:-.2px}
  .badges{display:flex;flex-wrap:wrap;gap:6px}
  .b{font-size:11px;padding:3px 8px;border-radius:20px;background:var(--panel2);color:var(--muted);
     border:1px solid var(--line)}
  .b.day1{color:#1a1206;background:var(--d1);border-color:var(--d1)}
  .b.day2{color:#04121f;background:var(--d2);border-color:var(--d2)}
  .b.trk{color:var(--text)}
  .spk{font-size:12px;color:var(--muted)}
  /* 표 */
  table{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px}
  th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--line);vertical-align:top}
  th{position:sticky;top:0;background:var(--panel);color:var(--muted);font-weight:600;z-index:2;cursor:pointer;white-space:nowrap}
  tbody tr{cursor:pointer}
  tbody tr:hover{background:var(--panel)}
  td.code{font-family:ui-monospace,Menlo,monospace;color:var(--muted);white-space:nowrap}
  td.tm{white-space:nowrap;color:var(--muted)}
  .hidden{display:none}
  /* 상세 모달 */
  .ov{position:fixed;inset:0;background:rgba(0,0,0,.66);display:none;align-items:flex-start;
      justify-content:center;padding:40px 16px;z-index:50;overflow:auto}
  .ov.on{display:flex}
  .modal{background:var(--panel);border:1px solid var(--line);border-radius:14px;max-width:760px;width:100%;padding:24px}
  .modal h2{margin:6px 0 10px;font-size:20px}
  .modal .meta{color:var(--muted);font-size:13px;margin-bottom:14px}
  .modal .desc{font-size:14px;color:#cdd6e0}
  .modal .desc ul{padding-left:18px}
  .x{float:right;border:0;background:var(--panel2);color:var(--text);border-radius:8px;
     width:34px;height:34px;cursor:pointer;font-size:16px}
  .row{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
  .star{border:0;background:transparent;color:var(--muted);cursor:pointer;font-size:18px;
        line-height:1;padding:2px 5px;border-radius:6px}
  .star:hover{background:var(--panel2);color:var(--accent)}
  .star.on{color:var(--accent)}
  .card.picked{border-color:var(--accent)}
  .card.conflict{border-color:#e5534b !important;box-shadow:0 0 0 1px #e5534b}
  .conflict-tag{font-size:11px;padding:3px 8px;border-radius:20px;background:#3d1d1b;
        color:#ff8a80;border:1px solid #e5534b}
  .btn{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:8px;
        padding:7px 12px;font-size:13px;cursor:pointer}
  .btn:hover{border-color:var(--accent2)}
  .mine-sum{background:var(--panel);border:1px solid var(--line);border-radius:12px;
        padding:14px 16px;margin:14px 0;font-size:14px;display:flex;flex-wrap:wrap;
        align-items:center;gap:10px}
  .mine-sum .actions{display:flex;gap:8px;margin-left:auto;flex-wrap:wrap}
  td.pickcell,th.pickcell{width:36px;text-align:center}
  .empty{color:var(--muted);text-align:center;padding:50px 0}
  footer{color:var(--muted);font-size:12px;padding:24px 0;border-top:1px solid var(--line);text-align:center}
  @media(max-width:560px){.seg{margin-left:0;width:100%}.grid{grid-template-columns:1fr}}
</style>
</head>
<body>
<header><div class="wrap">
  <h1>AWS Summit Seoul 2026 · 일정표</h1>
  <div class="sub">2026년 5월 20일(수) Industry Day · 5월 21일(목) AI Day &nbsp;|&nbsp; COEX, 서울 &nbsp;|&nbsp; 총 <b id="total">0</b>개 세션</div>
</div></header>

<main><div class="wrap">
  <div class="toolbar">
    <div class="tabs" id="dayTabs">
      <button class="tab on" data-day="all">전체</button>
      <button class="tab" data-day="1">5/20 (수) · Industry Day</button>
      <button class="tab" data-day="2">5/21 (목) · AI Day</button>
    </div>
    <div class="seg tabs">
      <button class="tab on" data-view="cal">📅 캘린더</button>
      <button class="tab" data-view="tbl">📋 표</button>
      <button class="tab" data-view="mine">⭐ 내 일정 <span id="mineCount">(0)</span></button>
    </div>
  </div>
  <div class="toolbar">
    <input type="search" id="q" placeholder="제목 · 코드 · 연사 검색">
    <select id="track"><option value="">전체 트랙</option></select>
    <select id="level">
      <option value="">전체 레벨</option>
      <option value="foundational">100 · 입문</option>
      <option value="intermediate">200 · 중급</option>
      <option value="advanced">300 · 고급</option>
      <option value="expert">400 · 전문가</option>
    </select>
    <select id="topic"><option value="">전체 토픽</option></select>
  </div>
  <p class="count" id="count"></p>

  <div id="calView"></div>
  <div id="myView" class="hidden"></div>
  <div id="tblView" class="hidden">
    <table>
      <thead><tr>
        <th class="pickcell">★</th>
        <th data-sort="sortKey">시간</th><th data-sort="code">코드</th>
        <th data-sort="title">제목</th><th data-sort="track">트랙</th>
        <th data-sort="level">레벨</th><th>연사</th>
      </tr></thead>
      <tbody id="tblBody"></tbody>
    </table>
  </div>
  <input type="file" id="importFile" accept="application/json,.json" hidden>
</div></main>

<div class="ov" id="ov"><div class="modal">
  <button class="x" id="x">×</button>
  <div id="mBody"></div>
</div></div>

<footer><div class="wrap">
  데이터 출처: AWS 공개 디렉터리 API (<code>directoryId=${DIRECTORY_ID}</code>) ·
  생성: ${meta.generatedAt} ·
  <a href="https://aws.amazon.com/ko/events/summits/seoul/agenda/" target="_blank" rel="noopener">공식 일정 페이지</a><br>
  비공식 정리본입니다. 최신 정보는 공식 페이지를 확인하세요. · <code>node build.mjs</code> 로 갱신
</div></footer>

<script>
const SESSIONS = ${data};
const DOW = ["일","월","화","수","목","금","토"];
const TYPE_KO = {keynote:"기조연설","Keynote":"기조연설","lightning-talk":"라이트닝 토크","Breakout Session":"브레이크아웃","workshop":"워크숍",roundtable:"라운드테이블","dev-chat":"개발자 채팅","startup-talk":"스타트업 토크","gamified-learning":"게임형 학습"};
let state = {day:"all", view:"cal", q:"", track:"", level:"", topic:"", sort:"sortKey", dir:1};

// ── 내 일정: localStorage 에 JSON(세션 코드 배열)으로 저장 ──
const STORE_KEY = "aws-summit-seoul-2026:my-schedule";
let picked = new Set();
try {
  const v = JSON.parse(localStorage.getItem(STORE_KEY) || "[]");
  if (Array.isArray(v)) picked = new Set(v);
} catch(e){}
function savePicked(){ try{ localStorage.setItem(STORE_KEY, JSON.stringify([...picked])); }catch(e){} }
function isPicked(code){ return picked.has(code); }
function togglePick(code){
  if(picked.has(code)) picked.delete(code); else picked.add(code);
  savePicked(); updateMineCount();
}
function updateMineCount(){
  const el=document.getElementById("mineCount");
  if(el) el.textContent="("+picked.size+")";
}

document.getElementById("total").textContent = SESSIONS.length;

// 필터 옵션 채우기
const trackSel = document.getElementById("track");
[...new Set(SESSIONS.map(s=>s.track).filter(Boolean))].sort().forEach(t=>{
  trackSel.add(new Option(t,t));
});
const topicSel = document.getElementById("topic");
[...new Set(SESSIONS.flatMap(s=>s.topics))].sort().forEach(t=>{
  topicSel.add(new Option(t,t));
});

function dateLabel(iso){
  const d = new Date(iso+"T00:00:00");
  return \`\${iso.slice(5,7)}/\${iso.slice(8,10)} (\${DOW[d.getDay()]})\`;
}
function matchesDay(s){
  return state.day==="all" || s.day===0 || String(s.day)===state.day;
}
function filtered(){
  const q = state.q.trim().toLowerCase();
  return SESSIONS.filter(s=>{
    if(!matchesDay(s)) return false;
    if(state.track && s.track!==state.track) return false;
    if(state.level && s.level!==state.level) return false;
    if(state.topic && !s.topics.includes(state.topic)) return false;
    if(q){
      const hay = (s.title+" "+s.code+" "+s.speakers+" "+s.track).toLowerCase();
      if(!hay.includes(q)) return false;
    }
    return true;
  });
}
function cmp(a,b,k){
  const x=(a[k]??"")+"", y=(b[k]??"")+"";
  return x<y?-1:x>y?1:0;
}
function dayBadge(s){
  if(s.day===0) return '<span class="b day1">5/20·21 양일</span>';
  return s.day===2 ? '<span class="b day2">5/21 목</span>' : '<span class="b day1">5/20 수</span>';
}

function render(){
  updateMineCount();
  const cal=document.getElementById("calView"),
        tbl=document.getElementById("tblView"),
        mine=document.getElementById("myView"),
        cnt=document.getElementById("count");
  [cal,tbl,mine].forEach(el=>el.classList.add("hidden"));
  if(state.view==="mine"){
    cnt.textContent = \`내 일정 \${picked.size}개 (검색·필터와 무관하게 담은 전체 표시)\`;
    mine.classList.remove("hidden"); renderMine();
    return;
  }
  const list = filtered();
  cnt.textContent =
    \`\${list.length}개 세션 표시\` + (list.length!==SESSIONS.length?\` (전체 \${SESSIONS.length}개 중)\`:"");
  if(state.view==="cal"){ cal.classList.remove("hidden"); renderCal(list); }
  else { tbl.classList.remove("hidden"); renderTbl(list); }
}

function renderCal(list){
  const cal=document.getElementById("calView");
  if(!list.length){ cal.innerHTML='<div class="empty">조건에 맞는 세션이 없습니다.</div>'; return; }
  // 날짜 → 시작시간 슬롯으로 그룹
  const byDate={};
  list.slice().sort((a,b)=>cmp(a,b,"sortKey")).forEach(s=>{
    (byDate[s.date]=byDate[s.date]||{});
    const slot=s.start||"기타";
    (byDate[s.date][slot]=byDate[s.date][slot]||[]).push(s);
  });
  let html="";
  Object.keys(byDate).sort().forEach(date=>{
    const isAI = date==="2026-05-21";
    html+=\`<h2 style="margin:30px 0 6px;font-size:18px">\${dateLabel(date)} · \${isAI?"AI Day":"Industry Day"}</h2>\`;
    const slots=byDate[date];
    Object.keys(slots).sort().forEach(slot=>{
      const arr=slots[slot];
      const endMax=arr.map(s=>s.end).filter(Boolean).sort().pop()||"";
      html+=\`<section class="slot"><div class="slot-h">\${slot}\${endMax?" – "+endMax:""} · \${arr.length}개</div><div class="grid">\`;
      arr.forEach(s=>{ html+=cardHtml(s); });
      html+="</div></section>";
    });
  });
  cal.innerHTML=html;
  bindCards(cal);
}
function bindCards(root){
  root.querySelectorAll(".star").forEach(b=>b.onclick=e=>{
    e.stopPropagation(); togglePick(b.dataset.code); render();
  });
  root.querySelectorAll(".card[data-i]").forEach(el=>el.onclick=()=>openModal(+el.dataset.i));
}
function cardHtml(s, extra){
  const i=SESSIONS.indexOf(s);
  const on=isPicked(s.code), cf=extra&&extra.conflict;
  return \`<div class="card\${on?" picked":""}\${cf?" conflict":""}" data-i="\${i}">
    <div class="row">
      <div class="top" style="flex:1"><span>\${s.code}</span><span>\${s.start}\${s.end?" – "+s.end:""}</span></div>
      <button class="star\${on?" on":""}" data-code="\${s.code}" title="내 일정에 담기/빼기">\${on?"★":"☆"}</button>
    </div>
    <div class="ttl">\${esc(s.title)}</div>
    <div class="badges">\${dayBadge(s)}
      \${s.track?\`<span class="b trk">\${esc(s.track)}</span>\`:""}
      \${s.levelLabel?\`<span class="b">\${s.levelLabel}</span>\`:""}
      \${cf?\`<span class="conflict-tag">⚠ 시간 겹침</span>\`:""}</div>
    \${s.speakers?\`<div class="spk">👤 \${esc(s.speakers)}</div>\`:""}
  </div>\`;
}
function renderTbl(list){
  const body=document.getElementById("tblBody");
  const arr=list.slice().sort((a,b)=>state.dir*cmp(a,b,state.sort));
  if(!arr.length){ body.innerHTML='<tr><td colspan="7" class="empty">조건에 맞는 세션이 없습니다.</td></tr>'; return; }
  body.innerHTML=arr.map(s=>{
    const i=SESSIONS.indexOf(s), on=isPicked(s.code);
    return \`<tr data-i="\${i}">
      <td class="pickcell"><button class="star\${on?" on":""}" data-code="\${s.code}" title="내 일정에 담기/빼기">\${on?"★":"☆"}</button></td>
      <td class="tm">\${dateLabel(s.date)}<br>\${s.start}\${s.end?"–"+s.end:""}</td>
      <td class="code">\${s.code}</td>
      <td>\${esc(s.title)}</td>
      <td>\${esc(s.track)}</td>
      <td>\${s.levelLabel||"-"}</td>
      <td>\${esc(s.speakers||"-")}</td></tr>\`;
  }).join("");
  body.querySelectorAll(".star").forEach(b=>b.onclick=e=>{
    e.stopPropagation(); togglePick(b.dataset.code); render();
  });
  body.querySelectorAll("tr[data-i]").forEach(el=>el.onclick=()=>openModal(+el.dataset.i));
}

// ── 내 일정 (개인 일정) ──
function renderMine(){
  const mine=document.getElementById("myView");
  const picks = SESSIONS.filter(s=>picked.has(s.code));
  const bar = \`<div class="mine-sum">
    <span><b>⭐ 내 일정</b> · 총 \${picks.length}개\${picks.length?\` · <span id="confInfo"></span>\`:""}</span>
    <span class="actions">
      <button class="btn" id="impBtn">⬆ JSON 가져오기</button>
      \${picks.length?\`<button class="btn" id="expBtn">⬇ JSON 내보내기</button>
      <button class="btn" id="clrBtn">전체 비우기</button>\`:""}
    </span></div>\`;
  if(!picks.length){
    mine.innerHTML = bar + '<div class="empty">아직 담은 세션이 없습니다.<br>📅 캘린더 또는 📋 표에서 ☆ 버튼을 눌러 세션을 담아보세요.</div>';
    bindMineActions(); return;
  }
  // 시간 겹침(충돌) 계산
  const toMin=t=>{ const m=(t||"").match(/(\\d{1,2}):(\\d{2})/); return m? (+m[1])*60+(+m[2]) : null; };
  const conf=new Set();
  for(let i=0;i<picks.length;i++) for(let j=i+1;j<picks.length;j++){
    const a=picks[i], b=picks[j];
    if(a.date!==b.date) continue;
    const as=toMin(a.start),ae=toMin(a.end),bs=toMin(b.start),be=toMin(b.end);
    if(as==null||ae==null||bs==null||be==null) continue;
    if(as<be && bs<ae){ conf.add(a.code); conf.add(b.code); }
  }
  const byDate={};
  picks.slice().sort((a,b)=>cmp(a,b,"sortKey")).forEach(s=>{
    (byDate[s.date]=byDate[s.date]||{});
    const slot=s.start||"기타";
    (byDate[s.date][slot]=byDate[s.date][slot]||[]).push(s);
  });
  let html=bar;
  Object.keys(byDate).sort().forEach(date=>{
    const isAI=date==="2026-05-21";
    const n=Object.values(byDate[date]).reduce((a,x)=>a+x.length,0);
    html+=\`<h2 style="margin:26px 0 6px;font-size:18px">\${dateLabel(date)} · \${isAI?"AI Day":"Industry Day"} · \${n}개</h2>\`;
    const slots=byDate[date];
    Object.keys(slots).sort().forEach(slot=>{
      const arr=slots[slot];
      const endMax=arr.map(s=>s.end).filter(Boolean).sort().pop()||"";
      html+=\`<section class="slot"><div class="slot-h">\${slot}\${endMax?" – "+endMax:""} · \${arr.length}개</div><div class="grid">\`;
      arr.forEach(s=>{ html+=cardHtml(s,{conflict:conf.has(s.code)}); });
      html+="</div></section>";
    });
  });
  mine.innerHTML=html;
  const ci=document.getElementById("confInfo");
  if(ci) ci.innerHTML = conf.size
    ? \`<span class="conflict-tag">⚠ 시간이 겹치는 세션 \${conf.size}개</span>\`
    : '<span style="color:#3fb950">✅ 시간 충돌 없음</span>';
  bindCards(mine);
  bindMineActions();
}
function bindMineActions(){
  const e=document.getElementById("expBtn"); if(e) e.onclick=exportJSON;
  const im=document.getElementById("impBtn");
  if(im) im.onclick=()=>document.getElementById("importFile").click();
  const c=document.getElementById("clrBtn");
  if(c) c.onclick=()=>{ if(confirm("내 일정을 모두 비울까요?")){ picked.clear(); savePicked(); render(); } };
}
function exportJSON(){
  const picks=SESSIONS.filter(s=>picked.has(s.code));
  const payload={
    event:"AWS Summit Seoul 2026",
    exportedAt:new Date().toISOString(),
    count:picks.length,
    codes:[...picked],
    sessions:picks
  };
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download="aws-summit-seoul-2026-my-schedule.json";
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(a.href);
}
document.getElementById("importFile").onchange=e=>{
  const f=e.target.files[0]; if(!f){ return; }
  const r=new FileReader();
  r.onload=()=>{
    try{
      const j=JSON.parse(r.result);
      const codes = Array.isArray(j) ? j
        : (Array.isArray(j.codes) ? j.codes
        : (Array.isArray(j.sessions) ? j.sessions.map(s=>s.code) : null));
      if(!codes) throw new Error("형식 오류");
      const known=new Set(SESSIONS.map(s=>s.code));
      let added=0;
      codes.forEach(c=>{ if(known.has(c) && !picked.has(c)){ picked.add(c); added++; } });
      savePicked();
      state.view="mine";
      document.querySelectorAll(".seg .tab").forEach(t=>t.classList.toggle("on",t.dataset.view==="mine"));
      render();
      alert(\`가져오기 완료: \${added}개 추가 (현재 총 \${picked.size}개)\`);
    }catch(err){ alert("JSON 파일을 읽을 수 없습니다: "+err.message); }
    e.target.value="";
  };
  r.readAsText(f);
};

function openModal(i){
  const s=SESSIONS[i];
  document.getElementById("mBody").innerHTML=\`
    <div class="badges" style="margin-bottom:6px">\${dayBadge(s)}
      \${s.track?\`<span class="b trk">\${esc(s.track)}</span>\`:""}
      \${s.levelLabel?\`<span class="b">\${s.levelLabel}</span>\`:""}
      \${s.sessionType?\`<span class="b">\${TYPE_KO[s.sessionType]||s.sessionType}</span>\`:""}</div>
    <h2>\${esc(s.code)} · \${esc(s.title)}</h2>
    <div class="meta">🗓 \${dateLabel(s.date)} \${s.start}\${s.end?" – "+s.end:""}
      \${s.speakers?" &nbsp;|&nbsp; 👤 "+esc(s.speakers):""}
      \${s.topics.length?"<br>토픽: "+s.topics.map(esc).join(", "):""}
      \${s.industries.length?"<br>산업: "+s.industries.map(esc).join(", "):""}</div>
    <p style="margin:2px 0 14px"><button class="btn" id="mToggle">\${isPicked(s.code)?"★ 내 일정에서 빼기":"☆ 내 일정에 담기"}</button></p>
    <div class="desc">\${s.descriptionHtml||"<p>상세 설명이 제공되지 않았습니다.</p>"}</div>
    \${s.link?\`<p style="margin-top:16px"><a href="\${s.link}" target="_blank" rel="noopener">참가 등록 →</a></p>\`:""}\`;
  const mt=document.getElementById("mToggle");
  if(mt) mt.onclick=()=>{ togglePick(s.code); openModal(i); render(); };
  document.getElementById("ov").classList.add("on");
}
function esc(t){return (t||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}

// 이벤트 바인딩
document.getElementById("ov").onclick=e=>{ if(e.target.id==="ov") closeModal(); };
document.getElementById("x").onclick=closeModal;
document.addEventListener("keydown",e=>{ if(e.key==="Escape") closeModal(); });
function closeModal(){ document.getElementById("ov").classList.remove("on"); }

document.getElementById("dayTabs").onclick=e=>{
  if(!e.target.dataset.day) return;
  state.day=e.target.dataset.day;
  document.querySelectorAll("#dayTabs .tab").forEach(t=>t.classList.toggle("on",t===e.target));
  render();
};
document.querySelector(".seg").onclick=e=>{
  const btn=e.target.closest("[data-view]");
  if(!btn) return;
  state.view=btn.dataset.view;
  document.querySelectorAll(".seg .tab").forEach(t=>t.classList.toggle("on",t===btn));
  render();
};
document.getElementById("q").oninput=e=>{ state.q=e.target.value; render(); };
document.getElementById("track").onchange=e=>{ state.track=e.target.value; render(); };
document.getElementById("level").onchange=e=>{ state.level=e.target.value; render(); };
document.getElementById("topic").onchange=e=>{ state.topic=e.target.value; render(); };
document.querySelectorAll("th[data-sort]").forEach(th=>{
  th.onclick=()=>{
    const k=th.dataset.sort;
    state.dir = state.sort===k ? -state.dir : 1;
    state.sort=k; render();
  };
});

render();
</script>
</body>
</html>`;
}

// ── 실행 ────────────────────────────────────────────────
const raw = await fetchAll();
const sessions = raw.map(normalize).sort((a, b) =>
  a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0
);
const meta = {
  generatedAt: new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC",
  total: sessions.length,
  source: api({}).toString(),
};

await mkdir(join(ROOT, "data"), { recursive: true });
await writeFile(
  join(ROOT, "data", "sessions.json"),
  JSON.stringify({ meta, sessions }, null, 2)
);
await writeFile(join(ROOT, "index.html"), buildHtml(sessions, meta));

const days = sessions.reduce((m, s) => ((m[s.day] = (m[s.day] || 0) + 1), m), {});
console.log(`✓ ${sessions.length}개 세션 수집`);
console.log(`  5/20(수): ${days[1] || 0} · 5/21(목): ${days[2] || 0} · 양일: ${days[0] || 0}`);
console.log("✓ data/sessions.json 작성");
console.log("✓ index.html 작성 (브라우저에서 바로 열기 가능)");
