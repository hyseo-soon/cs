// 독립 접수 페이지: register.html?channel=카카오톡&agent=<uid>
// - channel / agent 파라미터가 있으면 해당 값으로 고정
// - 로그인 시 담당자 = 로그인 사용자 (담당자 선택 숨김)
import { getStore } from "./store.js";
import { $, esc, today, options, toast, complaintFieldsHtml, readForm, errMsg, CHANNELS } from "./common.js";

const params = new URLSearchParams(location.search);
const fixedChannel = CHANNELS.includes(params.get("channel")) ? params.get("channel") : "";
const fixedAgentId = params.get("agent") || "";
const view = $("#view");

let store, me = null, agents = [];
let loginMode = "비로그인";
let draft = {}; // 로그인 전환 시 입력값 유지

(async function boot() {
  try {
    store = await getStore();
    agents = await store.listAgents();
  } catch (e) {
    view.innerHTML = `<div class="card error-box">초기화 실패: ${esc(e.message)}</div>`;
    return;
  }
  store.onAuth((p) => {
    me = p;
    if (me) loginMode = "로그인";
    render();
  });
})();

function keepDraft() {
  const f = $("#regForm");
  if (f) draft = readForm(f);
}

function render() {
  const fixedAgent = agents.find((a) => a.uid === fixedAgentId);
  const subtitle = [fixedChannel && `채널: ${fixedChannel}`, fixedAgent && `담당: ${fixedAgent.name}`].filter(Boolean).join(" · ");

  const channelField = fixedChannel
    ? `<label>채널<input value="${esc(fixedChannel)}" disabled><input type="hidden" name="channel" value="${esc(fixedChannel)}"></label>`
    : `<label>채널 *<select name="channel" required>${options(CHANNELS, draft.channel, { empty: "선택" })}</select></label>`;

  let authBlock = "";
  if (loginMode === "로그인") {
    authBlock = me
      ? `<div class="note">로그인: <b>${esc(me.name)}</b> (${esc(me.role)}) — 담당자는 본인으로 지정됩니다. <a href="#" id="logout">로그아웃</a></div>`
      : `<div class="note login-inline">
           <input id="lemail" type="email" placeholder="이메일" autocomplete="username">
           <input id="lpw" type="password" placeholder="비밀번호" autocomplete="current-password">
           <button type="button" class="primary sm" id="loginBtn">로그인</button>
         </div>`;
  }

  let agentField = "";
  if (loginMode === "비로그인") {
    agentField = fixedAgent
      ? `<label>담당자<input value="${esc(fixedAgent.name)}" disabled><input type="hidden" name="agentId" value="${esc(fixedAgent.uid)}"></label>`
      : `<label>담당자 선택<select name="agentId">${options(agents.map((a) => [a.uid, a.name]), draft.agentId, { empty: "지정 안 함" })}</select></label>`;
  }

  view.innerHTML = `
    <form class="card" id="regForm">
      <h2>고객 불만 접수</h2>
      ${subtitle ? `<p class="muted">${esc(subtitle)}</p>` : ""}
      <div class="grid2">
        ${channelField}
        <fieldset class="radio-row"><legend>로그인 여부</legend>
          <label class="inline"><input type="radio" name="loginMode" value="비로그인" ${loginMode === "비로그인" ? "checked" : ""}> 비로그인</label>
          <label class="inline"><input type="radio" name="loginMode" value="로그인" ${loginMode === "로그인" ? "checked" : ""}> 로그인</label>
        </fieldset>
      </div>
      ${authBlock}
      ${agentField ? `<div class="grid2">${agentField}</div>` : ""}
      ${complaintFieldsHtml(draft)}
      <div class="row-end"><button class="primary" ${loginMode === "로그인" && !me ? "disabled" : ""}>접수하기</button></div>
      ${store.mode === "local" ? `<p class="muted small">로컬 데모 모드 · 데모 담당자 park@demo.com / demo1234</p>` : ""}
    </form>`;

  view.querySelectorAll('input[name="loginMode"]').forEach((r) => (r.onchange = (e) => { keepDraft(); loginMode = e.target.value; render(); }));
  $("#logout")?.addEventListener("click", async (e) => { e.preventDefault(); keepDraft(); await store.logout(); loginMode = "비로그인"; render(); });
  $("#loginBtn")?.addEventListener("click", async () => {
    keepDraft();
    try { await store.login($("#lemail").value.trim(), $("#lpw").value); } catch (err) { toast(errMsg(err, "로그인 실패"), true); }
  });

  $("#regForm").onsubmit = async (e) => {
    e.preventDefault();
    const d = readForm(e.target);
    delete d.loginMode;
    const viaLogin = loginMode === "로그인" && me;
    const agent = viaLogin ? { uid: me.uid, name: me.name } : agents.find((a) => a.uid === d.agentId);
    Object.assign(d, {
      date: today(),
      status: "접수",
      agentId: agent?.uid || "",
      agentName: agent?.name || "",
      loginType: viaLogin ? "로그인" : "비로그인",
      source: "독립링크",
    });
    const btn = e.target.querySelector("button.primary:not([type=button])");
    btn.disabled = true;
    try {
      const no = await store.createComplaint(d);
      draft = {};
      view.innerHTML = `
        <div class="card center done">
          <h2>접수되었습니다</h2>
          <p>접수번호 <b class="mono">${esc(no)}</b></p>
          <p class="muted">담당자가 확인 후 연락드리겠습니다.</p>
          <button class="primary" id="again">추가 접수</button>
        </div>`;
      $("#again").onclick = render;
    } catch (err) {
      btn.disabled = false;
      toast("접수 실패: " + errMsg(err), true);
    }
  };
}
