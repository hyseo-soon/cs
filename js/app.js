import { getStore } from "./store.js";
import {
  $, $$, esc, today, options, toast, statusBadge, urgencyBadge, complaintFieldsHtml, readForm,
  CHANNELS, STATUSES, OPEN_STATUSES, URGENCIES, DEFECT_TYPES, ROLES,
} from "./common.js";

let store;
let me = null;
let timer = null; // 대시보드 자동 새로고침
const view = $("#view");

/* ---------------- 부트 & 라우팅 ---------------- */
(async function boot() {
  try {
    store = await getStore();
  } catch (e) {
    view.innerHTML = `<div class="card error-box">Firebase 초기화 실패: ${esc(e.message)}</div>`;
    return;
  }
  if (store.mode === "local") {
    const b = $("#modeBanner");
    b.hidden = false;
    b.innerHTML = `로컬 데모 모드 — 데이터는 이 브라우저에만 저장됩니다. <code>js/firebase-config.js</code> 를 채우면 Firebase 로 동작합니다.`;
  }
  $("#logout").onclick = () => store.logout();
  window.addEventListener("hashchange", route);
  store.onAuth((p) => { me = p; route(); });
})();

async function route() {
  clearInterval(timer);
  closeModal();
  if (!me) {
    $("#topbar").hidden = true;
    if (await store.needsBootstrap()) return renderBootstrap();
    return renderLogin();
  }
  $("#topbar").hidden = false;
  $("#who").textContent = `${me.name} (${me.role})`;
  $$("[data-admin]").forEach((a) => (a.hidden = me.role !== "관리자"));

  const [, page = "dashboard", arg] = location.hash.split("/");
  $$("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.route === page));
  const pages = { dashboard: renderDashboard, list: renderList, new: renderNew, links: renderLinks, users: renderUsers };
  if (page === "users" && me.role !== "관리자") return (location.hash = "#/dashboard");
  (pages[page] || renderDashboard)(arg);
}

/* ---------------- 로그인 / 최초 관리자 ---------------- */
function renderLogin() {
  const demo = store.mode === "local"
    ? `<p class="muted small">데모 계정 — 관리자 <b>admin@demo.com / admin1234</b>, 담당자 <b>park@demo.com / demo1234</b>, <b>lee@demo.com / demo1234</b></p>` : "";
  view.innerHTML = `
    <form class="card narrow" id="loginForm">
      <h2>로그인</h2>
      <label>이메일<input name="email" type="email" required autocomplete="username"></label>
      <label>비밀번호<input name="password" type="password" required autocomplete="current-password"></label>
      <button class="primary">로그인</button>
      ${demo}
      <p class="muted small">고객·채널 접수는 <a href="register.html">독립 접수 페이지</a>를 이용하세요.</p>
    </form>`;
  $("#loginForm").onsubmit = async (e) => {
    e.preventDefault();
    const { email, password } = readForm(e.target);
    try { await store.login(email, password); location.hash = "#/dashboard"; } catch (err) { toast(err.message || "로그인 실패", true); }
  };
}

function renderBootstrap() {
  view.innerHTML = `
    <form class="card narrow" id="bootForm">
      <h2>최초 관리자 생성</h2>
      <p class="muted small">아직 관리자가 없습니다. 첫 계정은 관리자 권한으로 만들어집니다.</p>
      <label>이름<input name="name" required></label>
      <label>이메일<input name="email" type="email" required></label>
      <label>비밀번호 (6자 이상)<input name="password" type="password" minlength="6" required></label>
      <button class="primary">관리자 생성</button>
    </form>`;
  $("#bootForm").onsubmit = async (e) => {
    e.preventDefault();
    try { await store.bootstrapAdmin(readForm(e.target)); toast("관리자 계정이 생성되었습니다."); location.reload(); } catch (err) { toast(err.message, true); }
  };
}

/* ---------------- 접수 목록 (등록·수정·삭제) ---------------- */
let listFilter = { q: "", status: "", channel: "", urgency: "", agent: "" };

async function renderList() {
  view.innerHTML = `<p class="muted center">불러오는 중…</p>`;
  const [rows, agents] = await Promise.all([store.listComplaints(), store.listAgents()]);
  const f = listFilter;
  view.innerHTML = `
    <div class="page-head">
      <h2>접수 목록</h2>
      <a class="btn primary" href="#/new">+ 접수 등록</a>
    </div>
    <div class="filters card">
      <input id="fq" placeholder="접수번호·고객명·품목·증상 검색" value="${esc(f.q)}">
      <select id="fstatus">${options(STATUSES, f.status, { empty: "전체 상태" })}</select>
      <select id="fchannel">${options(CHANNELS, f.channel, { empty: "전체 채널" })}</select>
      <select id="furgency">${options(URGENCIES, f.urgency, { empty: "전체 긴급도" })}</select>
      <select id="fagent">${options([["__none", "미배정"], ...agents.map((a) => [a.uid, a.name])], f.agent, { empty: "전체 담당자" })}</select>
      <label class="inline"><input type="checkbox" id="fmine" ${f.agent === me.uid ? "checked" : ""}> 내 담당만</label>
    </div>
    <div class="card table-wrap"><table class="grid">
      <thead><tr><th>접수번호</th><th>접수일</th><th>채널</th><th>국가·지사</th><th>고객명</th><th>품목</th><th>증상</th><th>불량 유형</th><th>긴급도</th><th>상태</th><th>담당자</th><th></th></tr></thead>
      <tbody id="tbody"></tbody>
    </table></div>`;

  const draw = () => {
    const q = f.q.toLowerCase();
    const list = rows.filter((r) =>
      (!f.status || r.status === f.status) &&
      (!f.channel || r.channel === f.channel) &&
      (!f.urgency || r.urgency === f.urgency) &&
      (!f.agent || (f.agent === "__none" ? !r.agentName : r.agentId === f.agent)) &&
      (!q || [r.no, r.customer, r.itemInput, r.modelCode, r.symptom].join(" ").toLowerCase().includes(q)));
    $("#tbody").innerHTML = list.length ? list.map((r) => `
      <tr>
        <td class="mono">${esc(r.no)}</td><td>${esc(r.date)}</td><td>${esc(r.channel)}</td><td>${esc(r.region)}</td>
        <td>${esc(r.customer)}</td><td>${esc(r.modelCode || r.itemInput)}</td>
        <td class="clip" title="${esc(r.symptom)}">${esc(r.symptom)}</td>
        <td>${esc(r.defectType)}</td><td>${urgencyBadge(r.urgency)}</td><td>${statusBadge(r.status)}</td>
        <td>${esc(r.agentName) || '<span class="muted">미배정</span>'}</td>
        <td class="actions"><button class="ghost sm" data-edit="${esc(r.no)}">수정</button><button class="ghost sm danger" data-del="${esc(r.no)}">삭제</button></td>
      </tr>`).join("") : `<tr><td colspan="12" class="center muted">조건에 맞는 접수가 없습니다.</td></tr>`;
    $("#tbody").insertAdjacentHTML("beforeend", `<tr class="foot"><td colspan="12" class="muted small">${list.length}건 / 전체 ${rows.length}건</td></tr>`);
  };
  draw();

  $("#fq").oninput = (e) => { f.q = e.target.value; draw(); };
  const bind = (id, key) => ($(id).onchange = (e) => { f[key] = e.target.value; $("#fmine").checked = f.agent === me.uid; draw(); });
  bind("#fstatus", "status"); bind("#fchannel", "channel"); bind("#furgency", "urgency"); bind("#fagent", "agent");
  $("#fmine").onchange = (e) => { f.agent = e.target.checked ? me.uid : ""; $("#fagent").value = f.agent; draw(); };

  $("#tbody").onclick = async (e) => {
    const edit = e.target.closest("[data-edit]")?.dataset.edit;
    const del = e.target.closest("[data-del]")?.dataset.del;
    if (edit) openEdit(rows.find((r) => r.no === edit), agents);
    if (del && confirm(`${del} 접수 건을 삭제할까요? 되돌릴 수 없습니다.`)) {
      try { await store.deleteComplaint(del); toast("삭제되었습니다."); renderList(); } catch (err) { toast(err.message, true); }
    }
  };
}

function openEdit(c, agents) {
  openModal(`
    <form id="editForm">
      <h3>접수 수정 <span class="mono muted">${esc(c.no)}</span></h3>
      <div class="grid2">
        <label>접수일<input type="date" name="date" value="${esc(c.date)}" disabled></label>
        <label>채널 *<select name="channel" required>${options(CHANNELS, c.channel)}</select></label>
        <label>처리 상태 *<select name="status" required>${options(STATUSES, c.status)}</select></label>
        <label>담당자<select name="agentId">${options(agents.map((a) => [a.uid, a.name]), c.agentId, { empty: "미배정" })}</select></label>
      </div>
      ${complaintFieldsHtml(c)}
      <p class="muted small">접수 경로: ${esc(c.source || "-")} · ${esc(c.loginType || "-")} · 최종 수정 ${esc((c.updatedAt || "").slice(0, 16).replace("T", " "))}</p>
      <div class="row-end"><button type="button" class="ghost" data-close>취소</button><button class="primary">저장</button></div>
    </form>`);
  $("#editForm").onsubmit = async (e) => {
    e.preventDefault();
    const d = readForm(e.target);
    d.agentName = agents.find((a) => a.uid === d.agentId)?.name || "";
    try { await store.updateComplaint(c.no, d); toast("저장되었습니다."); closeModal(); renderList(); } catch (err) { toast(err.message, true); }
  };
}

/* ---------------- 접수 등록 (사이트 내) ---------------- */
function renderNew() {
  view.innerHTML = `
    <form class="card form-page" id="newForm">
      <h2>접수 등록</h2>
      <div class="grid2">
        <label>접수일 *<input type="date" name="date" value="${today()}" required></label>
        <label>채널 *<select name="channel" required>${options(CHANNELS, "", { empty: "선택" })}</select></label>
        <label>로그인 여부<input value="로그인 (${esc(me.name)})" disabled></label>
        <label>담당자<input value="${esc(me.name)} — 로그인 사용자로 자동 지정" disabled></label>
      </div>
      ${complaintFieldsHtml()}
      <div class="row-end"><a class="btn ghost" href="#/list">취소</a><button class="primary">등록</button></div>
    </form>`;
  $("#newForm").onsubmit = async (e) => {
    e.preventDefault();
    const d = readForm(e.target);
    Object.assign(d, { status: "접수", agentId: me.uid, agentName: me.name, loginType: "로그인", source: "사이트" });
    try { const no = await store.createComplaint(d); toast(`${no} 접수되었습니다.`); location.hash = "#/list"; } catch (err) { toast(err.message, true); }
  };
}

/* ---------------- 독립 등록 링크 ---------------- */
async function renderLinks() {
  const agents = await store.listAgents();
  const base = new URL("register.html", location.href).href;
  const url = (p) => { const u = new URL(base); Object.entries(p).forEach(([k, v]) => v && u.searchParams.set(k, v)); return u.href; };
  const linkRow = (label, href) => `<tr><td>${esc(label)}</td><td class="mono clip"><a href="${esc(href)}" target="_blank">${esc(href)}</a></td><td><button class="ghost sm" data-copy="${esc(href)}">복사</button></td></tr>`;
  view.innerHTML = `
    <div class="page-head"><h2>독립 등록 링크</h2></div>
    <p class="muted">각 채널·담당자에게 아래 링크를 전달하세요. 링크로 열면 해당 채널/담당자가 고정된 독립 접수 화면이 열립니다 (사이트 메뉴 없음).</p>
    <div class="card">
      <h3>링크 만들기</h3>
      <div class="filters">
        <select id="lchannel">${options(CHANNELS, "", { empty: "채널 선택 가능 (고정 안 함)" })}</select>
        <select id="lagent">${options(agents.map((a) => [a.uid, a.name]), "", { empty: "담당자 선택 가능 (고정 안 함)" })}</select>
      </div>
      <div class="linkout"><code id="lurl"></code><button class="primary sm" id="lcopy">복사</button><a class="btn ghost sm" id="lopen" target="_blank">열기</a></div>
    </div>
    <div class="two-col">
      <div class="card"><h3>채널별 링크</h3><table class="grid"><tbody>${CHANNELS.map((c) => linkRow(c, url({ channel: c }))).join("")}</tbody></table></div>
      <div class="card"><h3>담당자별 링크</h3><table class="grid"><tbody>${agents.map((a) => linkRow(a.name, url({ agent: a.uid }))).join("") || '<tr><td class="muted">등록된 담당자가 없습니다.</td></tr>'}</tbody></table></div>
    </div>`;
  const upd = () => {
    const href = url({ channel: $("#lchannel").value, agent: $("#lagent").value });
    $("#lurl").textContent = href; $("#lopen").href = href; $("#lcopy").dataset.copy = href;
  };
  $("#lchannel").onchange = $("#lagent").onchange = upd;
  upd();
  view.onclick = async (e) => {
    const href = e.target.closest("[data-copy]")?.dataset.copy;
    if (!href) return;
    try { await navigator.clipboard.writeText(href); toast("링크를 복사했습니다."); } catch { prompt("링크를 복사하세요", href); }
  };
}

/* ---------------- 회원관리 (관리자) ---------------- */
async function renderUsers() {
  const users = await store.listUsers();
  view.onclick = null;
  view.innerHTML = `
    <div class="page-head"><h2>회원관리</h2><button class="primary" id="addUser">+ 회원 추가</button></div>
    <div class="card table-wrap"><table class="grid">
      <thead><tr><th>이름</th><th>이메일</th><th>구분</th><th>상태</th><th></th></tr></thead>
      <tbody>${users.map((u) => `
        <tr>
          <td>${esc(u.name)}</td><td>${esc(u.email)}</td>
          <td><span class="badge ${u.role === "관리자" ? "r-admin" : "r-agent"}">${esc(u.role)}</span></td>
          <td>${u.active === false ? '<span class="muted">비활성</span>' : "활성"}</td>
          <td class="actions">${u.uid === me.uid ? '<span class="muted small">본인</span>' : `<button class="ghost sm" data-uedit="${esc(u.uid)}">수정</button><button class="ghost sm danger" data-udel="${esc(u.uid)}">삭제</button>`}</td>
        </tr>`).join("")}</tbody>
    </table></div>
    <div class="card muted small">
      <b>관리자</b>: 모든 메뉴 + 회원관리 · 샘플 데이터 이관 &nbsp; <b>담당자</b>: 대시보드·접수 목록(등록/수정/삭제)·등록 링크
      <div style="margin-top:8px"><button class="ghost sm" id="seed">엑셀 샘플 30건 가져오기</button></div>
    </div>`;

  $("#addUser").onclick = () => {
    openModal(`
      <form id="userForm"><h3>회원 추가</h3>
        <label>이름 *<input name="name" required></label>
        <label>이메일 *<input name="email" type="email" required></label>
        <label>초기 비밀번호 * (6자 이상)<input name="password" type="password" minlength="6" required></label>
        <label>구분 *<select name="role">${options(ROLES, "담당자")}</select></label>
        <div class="row-end"><button type="button" class="ghost" data-close>취소</button><button class="primary">추가</button></div>
      </form>`);
    $("#userForm").onsubmit = async (e) => {
      e.preventDefault();
      try { await store.createUser(readForm(e.target)); toast("회원이 추가되었습니다."); closeModal(); renderUsers(); } catch (err) { toast(err.message, true); }
    };
  };
  view.querySelector("tbody").onclick = async (e) => {
    const ue = e.target.closest("[data-uedit]")?.dataset.uedit;
    const ud = e.target.closest("[data-udel]")?.dataset.udel;
    if (ue) {
      const u = users.find((x) => x.uid === ue);
      openModal(`
        <form id="userEdit"><h3>회원 수정</h3>
          <label>이름 *<input name="name" required value="${esc(u.name)}"></label>
          <label>이메일<input value="${esc(u.email)}" disabled></label>
          <label>구분 *<select name="role">${options(ROLES, u.role)}</select></label>
          <label>상태<select name="active">${options([["true", "활성"], ["false", "비활성"]], String(u.active !== false))}</select></label>
          <div class="row-end"><button type="button" class="ghost" data-close>취소</button><button class="primary">저장</button></div>
        </form>`);
      $("#userEdit").onsubmit = async (ev) => {
        ev.preventDefault();
        const d = readForm(ev.target);
        try { await store.updateUser(ue, { name: d.name, role: d.role, active: d.active === "true" }); toast("저장되었습니다."); closeModal(); renderUsers(); } catch (err) { toast(err.message, true); }
      };
    }
    if (ud && confirm("이 회원을 삭제할까요? (기존 접수 건의 담당자 이름은 유지됩니다)")) {
      try { await store.deleteUser(ud); toast("삭제되었습니다."); renderUsers(); } catch (err) { toast(err.message, true); }
    }
  };
  $("#seed").onclick = async () => {
    if (!confirm("엑셀 샘플 30건을 가져옵니다. 같은 접수번호는 덮어씁니다. 계속할까요?")) return;
    try { const n = await store.importSeed(); toast(`${n}건을 가져왔습니다.`); } catch (err) { toast(err.message, true); }
  };
}

/* ---------------- 대시보드 (15초 자동 새로고침) ---------------- */
const REFRESH_SEC = 15;

async function renderDashboard() {
  view.onclick = null;
  view.innerHTML = `
    <div class="page-head">
      <h2>접수현황 대시보드</h2>
      <div class="muted small" id="refreshInfo"></div>
    </div>
    <div id="dash"><p class="muted center">불러오는 중…</p></div>`;
  let left = REFRESH_SEC;
  let lastAt = "";
  const tick = () => { $("#refreshInfo") && ($("#refreshInfo").textContent = `마지막 갱신 ${lastAt} · ${left}초 후 새로고침`); };
  const load = async () => {
    try {
      const rows = await store.listComplaints();
      if (!$("#dash")) return;
      drawDashboard(rows);
      lastAt = new Date().toLocaleTimeString("ko-KR");
    } catch (err) { toast("대시보드 갱신 실패: " + err.message, true); }
    left = REFRESH_SEC; tick();
  };
  await load();
  timer = setInterval(() => { left -= 1; if (left <= 0) load(); else tick(); }, 1000);
}

function countBy(rows, key, order) {
  const m = new Map((order || []).map((k) => [k, 0]));
  rows.forEach((r) => { const k = r[key] || "미배정"; m.set(k, (m.get(k) || 0) + 1); });
  return [...m.entries()];
}

function hbars(title, entries, { sort = false, unit = "건" } = {}) {
  const list = sort ? [...entries].sort((a, b) => b[1] - a[1]) : entries;
  const max = Math.max(1, ...list.map(([, v]) => v));
  return `
    <div class="card chart"><h3>${esc(title)}</h3>
      <div class="hbars">${list.map(([k, v]) => `
        <div class="hbar" data-tip="${esc(k)}: ${v}${unit}">
          <span class="hb-label">${esc(k)}</span>
          <span class="hb-track"><span class="hb-fill" style="width:${(v / max) * 100}%"></span></span>
          <span class="hb-val">${v}</span>
        </div>`).join("")}</div>
    </div>`;
}

function dailyColumns(rows) {
  const counts = new Map();
  rows.forEach((r) => counts.set(r.date, (counts.get(r.date) || 0) + 1));
  const end = new Date(today());
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(end); d.setDate(end.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push([key, counts.get(key) || 0]);
  }
  const max = Math.max(1, ...days.map(([, v]) => v));
  const total = days.reduce((s, [, v]) => s + v, 0);
  return `
    <div class="card chart wide"><h3>일별 접수 추이 <span class="muted small">최근 30일 · ${total}건</span></h3>
      <div class="cols">${days.map(([k, v], i) => `
        <div class="col" data-tip="${k}: ${v}건"><span class="col-fill" style="height:${(v / max) * 100}%"></span>
          <span class="col-x">${i % 5 === 0 || i === 29 ? k.slice(5) : ""}</span></div>`).join("")}</div>
    </div>`;
}

function drawDashboard(rows) {
  const t = today();
  const open = rows.filter((r) => OPEN_STATUSES.includes(r.status));
  const urgentOpen = open.filter((r) => r.urgency === "긴급");
  const unassigned = rows.filter((r) => !r.agentName && r.status !== "종결");
  const done = rows.filter((r) => r.status === "종결" || r.status === "회신 완료");
  const tile = (label, value, sub = "", cls = "") => `<div class="card tile ${cls}"><div class="tile-label">${label}</div><div class="tile-value">${value}</div><div class="tile-sub muted small">${sub}</div></div>`;

  $("#dash").innerHTML = `
    <div class="tiles">
      ${tile("전체 접수", rows.length, `오늘 ${rows.filter((r) => r.date === t).length}건`)}
      ${tile("미처리 (접수·확인·처리 중)", open.length, `전체의 ${rows.length ? Math.round((open.length / rows.length) * 100) : 0}%`)}
      ${tile("▲ 긴급 미처리", urgentOpen.length, "즉시 확인 필요", urgentOpen.length ? "alert" : "")}
      ${tile("미배정", unassigned.length, "담당자 지정 필요")}
      ${tile("회신·종결", done.length, `완료율 ${rows.length ? Math.round((done.length / rows.length) * 100) : 0}%`)}
    </div>
    <div class="charts">
      ${dailyColumns(rows)}
      ${hbars("처리 상태별", countBy(rows, "status", STATUSES))}
      ${hbars("채널별", countBy(rows, "channel", CHANNELS), { sort: true })}
      ${hbars("불량 유형별", countBy(rows, "defectType", DEFECT_TYPES), { sort: true })}
      ${hbars("담당자별 미처리", countBy(open, "agentName"), { sort: true })}
    </div>
    <div class="card"><h3>긴급 미처리 목록</h3>
      ${urgentOpen.length ? `<table class="grid"><thead><tr><th>접수번호</th><th>접수일</th><th>채널</th><th>고객명</th><th>증상</th><th>상태</th><th>담당자</th></tr></thead><tbody>
        ${urgentOpen.map((r) => `<tr><td class="mono">${esc(r.no)}</td><td>${esc(r.date)}</td><td>${esc(r.channel)}</td><td>${esc(r.customer)}</td><td class="clip">${esc(r.symptom)}</td><td>${statusBadge(r.status)}</td><td>${esc(r.agentName) || "미배정"}</td></tr>`).join("")}
      </tbody></table>` : `<p class="muted">긴급 미처리 건이 없습니다.</p>`}
    </div>`;
}

/* ---------------- 모달 & 툴팁 ---------------- */
function openModal(html) {
  $("#modalBox").innerHTML = html;
  $("#modal").hidden = false;
  $("#modalBox").querySelector("input:not([disabled]),select,textarea")?.focus();
}
function closeModal() { $("#modal").hidden = true; $("#modalBox").innerHTML = ""; }
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal" || e.target.closest("[data-close]")) closeModal(); });
document.addEventListener("keydown", (e) => e.key === "Escape" && closeModal());

const tip = document.createElement("div");
tip.className = "tooltip";
document.body.appendChild(tip);
document.addEventListener("mousemove", (e) => {
  const el = e.target.closest?.("[data-tip]");
  if (!el) { tip.style.display = "none"; return; }
  tip.textContent = el.dataset.tip;
  tip.style.display = "block";
  tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + "px";
  tip.style.top = e.clientY + 14 + "px";
});
