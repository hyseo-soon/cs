import { getStore } from "./store.js";
import { mountDashboard } from "./dashboard.js";
import {
  $, $$, esc, today, options, toast, statusBadge, urgencyBadge, complaintFieldsHtml, readForm, errMsg,
  CHANNELS, STATUSES, OPEN_STATUSES, URGENCIES, DEFECT_TYPES, ROLES,
} from "./common.js";

// 회원 추가 시 기본으로 채워지는 초기 비밀번호 (Firebase 최소 길이 6자)
const INITIAL_PASSWORD = "000000";

let store;
let me = null;
let timer = null; // 대시보드 자동 새로고침
let routeGen = 0; // 화면 전환 세대: 늦게 끝난 이전 화면의 타이머를 버리기 위함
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
  $("#pwBtn").onclick = openChangePassword;
  window.addEventListener("hashchange", route);
  store.onAuth((p) => { me = p; route(); });
})();

async function route() {
  clearInterval(timer);
  routeGen++;
  closeModal();
  setTabs([]);
  view.onclick = null;
  if (!me) {
    $("#topbar").hidden = $("#side").hidden = true;
    document.body.classList.add("auth");
    if (await store.needsBootstrap()) return renderBootstrap();
    return renderLogin();
  }
  $("#topbar").hidden = $("#side").hidden = false;
  document.body.classList.remove("auth");
  $("#who").innerHTML = `<span class="avatar sm">${esc(me.name.slice(0, 1))}</span>${esc(me.name)} · ${esc(me.role)}`;
  $$("[data-admin]").forEach((a) => (a.hidden = me.role !== "관리자"));

  const [, page = "dashboard", arg] = location.hash.split("/");
  $$("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.route === page));
  const titles = { dashboard: "접수현황", list: "접수 목록", new: "접수 등록", links: "등록 링크", users: "회원관리" };
  $("#pageTitle").textContent = titles[page] || titles.dashboard;
  const pages = { dashboard: renderDashboard, list: renderList, new: renderNew, links: renderLinks, users: renderUsers };
  if (page === "users" && me.role !== "관리자") return (location.hash = "#/dashboard");
  (pages[page] || renderDashboard)(arg);
}

// 상단 가운데 알약 탭 (페이지별 빠른 필터)
function setTabs(items, active, onPick) {
  const el = $("#tabs");
  el.innerHTML = items.map(([v, label]) => `<button class="pill${v === active ? " on" : ""}" data-v="${esc(v)}">${esc(label)}</button>`).join("");
  el.classList.toggle("empty", !items.length);
  el.onclick = (e) => {
    const b = e.target.closest("[data-v]");
    if (!b) return;
    $$(".pill", el).forEach((x) => x.classList.toggle("on", x === b));
    onPick(b.dataset.v);
  };
}

/* ---------------- 로그인 / 최초 관리자 ---------------- */
// 2단 레이아웃: 왼쪽 큰 배경 이미지 + 플랫폼명, 오른쪽 폼
function authShell(formHtml) {
  return `
    <div class="auth-split">
      <section class="auth-hero">
        <div class="auth-hero-logo"><span class="side-logo">Complain</span></div>
        <div class="auth-hero-text">
          <h1>불만접수관리</h1>
          <p>고객 불만 접수부터 처리·회신까지 한 곳에서 관리하세요.</p>
        </div>
      </section>
      <section class="auth-panel">${formHtml}</section>
    </div>`;
}

function renderLogin() {
  const demo = store.mode === "local"
    ? `<p class="muted small">데모 계정 — 관리자 <b>admin@demo.com / admin1234</b>, 담당자 <b>park@demo.com / demo1234</b>, <b>lee@demo.com / demo1234</b></p>` : "";
  view.innerHTML = authShell(`
    <form class="auth-form" id="loginForm">
      <h2>로그인</h2>
      <p class="muted small auth-sub">등록된 관리자·담당자 계정으로 로그인하세요.</p>
      <label>이메일<input name="email" type="email" required autocomplete="username"></label>
      <label>비밀번호<input name="password" type="password" required autocomplete="current-password"></label>
      <button class="primary">로그인</button>
      <p class="small"><a href="#" id="resetPw">비밀번호를 잊으셨나요?</a></p>
      ${demo}
      <p class="muted small">고객·채널 접수는 <a href="register.html">독립 접수 페이지</a>를 이용하세요.</p>
    </form>`);
  $("#loginForm").onsubmit = async (e) => {
    e.preventDefault();
    const { email, password } = readForm(e.target);
    try { await store.login(email, password); location.hash = "#/dashboard"; } catch (err) { toast(errMsg(err, "로그인 실패"), true); }
  };
  $("#resetPw").onclick = async (e) => {
    e.preventDefault();
    const email = $("#loginForm").email.value.trim() || prompt("가입한 이메일을 입력하세요");
    if (!email) return;
    try { await store.resetPassword(email); toast("비밀번호 재설정 메일을 보냈습니다. 메일함을 확인하세요."); } catch (err) { toast(errMsg(err), true); }
  };
}

function renderBootstrap() {
  view.innerHTML = authShell(`
    <form class="auth-form" id="bootForm">
      <h2>최초 관리자 생성</h2>
      <p class="muted small auth-sub">아직 관리자가 없습니다. 첫 계정은 관리자 권한으로 만들어집니다.</p>
      <label>이름<input name="name" required></label>
      <label>이메일<input name="email" type="email" required></label>
      <label>비밀번호 (6자 이상)<input name="password" minlength="6" required value="${INITIAL_PASSWORD}"></label>
      <p class="muted small" style="margin:-6px 0 14px">초기 비밀번호는 <b>${INITIAL_PASSWORD}</b> 입니다. 로그인 후 상단 <b>비밀번호 변경</b>에서 바꾸세요.</p>
      <button class="primary">관리자 생성</button>
    </form>`);
  $("#bootForm").onsubmit = async (e) => {
    e.preventDefault();
    try { await store.bootstrapAdmin(readForm(e.target)); toast("관리자 계정이 생성되었습니다."); location.reload(); } catch (err) { toast(errMsg(err), true); }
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
  setTabs([["", "전체"], ...["접수", "확인 중", "처리 중", "회신 완료", "종결"].map((s) => [s, s])], f.status, (v) => {
    f.status = v; $("#fstatus").value = v; draw();
  });

  $("#fq").oninput = (e) => { f.q = e.target.value; draw(); };
  const bind = (id, key) => ($(id).onchange = (e) => {
    f[key] = e.target.value; $("#fmine").checked = f.agent === me.uid;
    if (key === "status") $$("#tabs .pill").forEach((p) => p.classList.toggle("on", p.dataset.v === f.status));
    draw();
  });
  bind("#fstatus", "status"); bind("#fchannel", "channel"); bind("#furgency", "urgency"); bind("#fagent", "agent");
  $("#fmine").onchange = (e) => { f.agent = e.target.checked ? me.uid : ""; $("#fagent").value = f.agent; draw(); };

  $("#tbody").onclick = async (e) => {
    const edit = e.target.closest("[data-edit]")?.dataset.edit;
    const del = e.target.closest("[data-del]")?.dataset.del;
    if (edit) openEdit(rows.find((r) => r.no === edit), agents);
    if (del && confirm(`${del} 접수 건을 삭제할까요? 되돌릴 수 없습니다.`)) {
      try { await store.deleteComplaint(del); toast("삭제되었습니다."); renderList(); } catch (err) { toast(errMsg(err), true); }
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
    try { await store.updateComplaint(c.no, d); toast("저장되었습니다."); closeModal(); renderList(); } catch (err) { toast(errMsg(err), true); }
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
    try { const no = await store.createComplaint(d); toast(`${no} 접수되었습니다.`); location.hash = "#/list"; } catch (err) { toast(errMsg(err), true); }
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
        <label>초기 비밀번호 * (6자 이상)<input name="password" minlength="6" required value="${INITIAL_PASSWORD}"></label>
        <p class="muted small" style="margin:-6px 0 14px">초기 비밀번호는 <b>${INITIAL_PASSWORD}</b> 입니다. 첫 로그인 후 상단 <b>비밀번호 변경</b>에서 바꾸도록 안내하세요.</p>
        <label>구분 *<select name="role">${options(ROLES, "담당자")}</select></label>
        <div class="row-end"><button type="button" class="ghost" data-close>취소</button><button class="primary">추가</button></div>
      </form>`);
    $("#userForm").onsubmit = async (e) => {
      e.preventDefault();
      try { await store.createUser(readForm(e.target)); toast("회원이 추가되었습니다."); closeModal(); renderUsers(); } catch (err) { toast(errMsg(err), true); }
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
        try { await store.updateUser(ue, { name: d.name, role: d.role, active: d.active === "true" }); toast("저장되었습니다."); closeModal(); renderUsers(); } catch (err) { toast(errMsg(err), true); }
      };
    }
    if (ud && confirm("이 회원을 삭제할까요? (기존 접수 건의 담당자 이름은 유지됩니다)")) {
      try { await store.deleteUser(ud); toast("삭제되었습니다."); renderUsers(); } catch (err) { toast(errMsg(err), true); }
    }
  };
  $("#seed").onclick = async () => {
    if (!confirm("엑셀 샘플 30건을 가져옵니다. 같은 접수번호는 덮어씁니다. 계속할까요?")) return;
    try { const n = await store.importSeed(); toast(`${n}건을 가져왔습니다.`); } catch (err) { toast(errMsg(err), true); }
  };
}

/* ---------------- 대시보드 (js/dashboard.js) ---------------- */
async function renderDashboard() {
  const gen = routeGen;
  const id = await mountDashboard({
    store, me, view, setTabs,
    goMine: () => { listFilter = { ...listFilter, status: "", agent: me.uid }; location.hash = "#/list"; },
  });
  if (gen !== routeGen) clearInterval(id); // 그 사이 다른 화면으로 전환됨
  else timer = id;
}

/* ---------------- 비밀번호 변경 (본인) ---------------- */
function openChangePassword() {
  openModal(`
    <form id="pwForm"><h3>비밀번호 변경</h3>
      <label>현재 비밀번호 *<input name="current" type="password" required autocomplete="current-password"></label>
      <label>새 비밀번호 * (6자 이상)<input name="next" type="password" minlength="6" required autocomplete="new-password"></label>
      <label>새 비밀번호 확인 *<input name="confirm" type="password" minlength="6" required autocomplete="new-password"></label>
      <div class="row-end"><button type="button" class="ghost" data-close>취소</button><button class="primary">변경</button></div>
    </form>`);
  $("#pwForm").onsubmit = async (e) => {
    e.preventDefault();
    const { current, next, confirm: again } = readForm(e.target);
    if (next !== again) return toast("새 비밀번호가 서로 다릅니다.", true);
    if (next === current) return toast("현재 비밀번호와 다른 비밀번호를 입력하세요.", true);
    try { await store.changePassword(current, next); toast("비밀번호가 변경되었습니다."); closeModal(); } catch (err) { toast(errMsg(err), true); }
  };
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
