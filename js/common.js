// 엑셀(Ch07_불만접수사례_샘플.xlsx) 컬럼/코드값 기준
export const CHANNELS = ["전화", "카카오톡", "홈페이지", "이메일", "지사 폼"];
export const REGIONS = ["본사(한국)", "미국 지사", "베트남 지사", "일본 대리점"];
export const DEFECT_TYPES = ["작동 불량", "누수", "소음·진동", "냄새", "외관 파손", "부품 누락", "기타"];
export const URGENCIES = ["긴급", "보통", "낮음"];
export const STATUSES = ["접수", "확인 중", "처리 중", "회신 완료", "종결", "보류"];
export const OPEN_STATUSES = ["접수", "확인 중", "처리 중"];
export const ROLES = ["관리자", "담당자"];
export const MODELS = [
  { code: "SA-AP100", name: "새솔 공기청정기 100" },
  { code: "SA-AP200", name: "새솔 공기청정기 200" },
  { code: "SA-DH200", name: "새솔 제습기 200" },
  { code: "SA-WP300", name: "새솔 정수기 300" },
  { code: "SA-RC400", name: "새솔 로봇청소기 400" },
  { code: "SA-HM500", name: "새솔 가습기 500" },
];

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function options(list, selected, { empty } = {}) {
  const head = empty !== undefined ? `<option value="">${esc(empty)}</option>` : "";
  return head + list.map((v) => {
    const [val, label] = Array.isArray(v) ? v : [v, v];
    return `<option value="${esc(val)}"${val === selected ? " selected" : ""}>${esc(label)}</option>`;
  }).join("");
}

export function toast(msg, isError = false) {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = "show" + (isError ? " error" : "");
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.className = ""), 2600);
}

export function statusBadge(s) {
  const cls = { "접수": "s-new", "확인 중": "s-check", "처리 중": "s-doing", "회신 완료": "s-replied", "종결": "s-done", "보류": "s-hold" }[s] || "";
  return `<span class="badge ${cls}">${esc(s)}</span>`;
}

export function urgencyBadge(u) {
  const cls = { "긴급": "u-high", "보통": "u-mid", "낮음": "u-low" }[u] || "";
  const icon = { "긴급": "▲", "보통": "■", "낮음": "▽" }[u] || "";
  return `<span class="badge ${cls}">${icon} ${esc(u)}</span>`;
}

// 접수 폼 공통 필드 (고객/제품/증상)
export function complaintFieldsHtml(c = {}) {
  return `
    <div class="grid2">
      <label>고객명 *<input name="customer" required maxlength="60" value="${esc(c.customer)}"></label>
      <label>국가·지사 *<select name="region" required>${options(REGIONS, c.region || "본사(한국)")}</select></label>
      <label>모델코드<select name="modelCode">${options(MODELS.map((m) => [m.code, `${m.code} (${m.name})`]), c.modelCode, { empty: "모름 / 직접 입력" })}</select></label>
      <label>품목 입력값<input name="itemInput" maxlength="100" placeholder="예) 공청기 100" value="${esc(c.itemInput)}"></label>
      <label>불량 유형 *<select name="defectType" required>${options(DEFECT_TYPES, c.defectType, { empty: "선택" })}</select></label>
      <label>긴급도 *<select name="urgency" required>${options(URGENCIES, c.urgency || "보통")}</select></label>
    </div>
    <label>증상 *<textarea name="symptom" required maxlength="1000" rows="4" placeholder="고객이 말한 증상을 그대로 적어 주세요">${esc(c.symptom)}</textarea></label>`;
}

export function readForm(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  for (const k of Object.keys(data)) if (typeof data[k] === "string") data[k] = data[k].trim();
  if (data.modelCode && !data.itemInput) {
    data.itemInput = MODELS.find((m) => m.code === data.modelCode)?.name || "";
  }
  return data;
}
