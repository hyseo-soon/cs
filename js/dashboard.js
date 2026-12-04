// 접수현황 대시보드 (15초 자동 새로고침)
import { $, esc, today, statusBadge, urgencyBadge, CHANNELS, DEFECT_TYPES, OPEN_STATUSES } from "./common.js";

const REFRESH_SEC = 15;
let period = "all"; // all | 7 | 30

const PERIODS = [["all", "전체"], ["30", "최근 30일"], ["7", "최근 7일"]];

function addDays(dateStr, n) {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + n);
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** ctx: { store, me, view, setTabs, goMine } → interval id 반환 */
export async function mountDashboard(ctx) {
  const { store, view, setTabs } = ctx;
  view.innerHTML = `
    <div class="page-head">
      <div><h2>접수현황 대시보드</h2><div class="muted small">고객 불만 접수와 처리 상태를 한눈에 봅니다</div></div>
      <div class="live"><span class="dot"></span><span id="refreshInfo">불러오는 중…</span></div>
    </div>
    <div id="dash"></div>`;

  let rows = [];
  let left = REFRESH_SEC;
  let lastAt = "";
  const tick = () => { const el = $("#refreshInfo"); if (el) el.textContent = `${lastAt} 갱신 · ${left}초 후 새로고침`; };
  const draw = () => $("#dash") && drawDashboard(rows, ctx);
  const load = async () => {
    try {
      rows = await store.listComplaints();
      lastAt = new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      draw();
    } catch (err) {
      const el = $("#refreshInfo"); if (el) el.textContent = "갱신 실패: " + err.message;
    }
    left = REFRESH_SEC; tick();
  };

  setTabs(PERIODS, period, (v) => { period = v; draw(); });
  await load();
  return setInterval(() => { left -= 1; if (left <= 0) load(); else tick(); }, 1000);
}

/* ---------------- 그리기 ---------------- */
function drawDashboard(all, { me, goMine }) {
  const t = today();
  const from = period === "all" ? "" : addDays(t, -(Number(period) - 1));
  const rows = from ? all.filter((r) => r.date >= from) : all;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  const open = rows.filter((r) => OPEN_STATUSES.includes(r.status));
  const done = rows.filter((r) => r.status === "종결" || r.status === "회신 완료");
  const urgentAll = rows.filter((r) => r.urgency === "긴급");
  const urgentOpen = open.filter((r) => r.urgency === "긴급");
  const unassigned = rows.filter((r) => !r.agentName && r.status !== "종결");

  const mine = all.filter((r) => r.agentId === me.uid);
  const mineOpen = mine.filter((r) => OPEN_STATUSES.includes(r.status));
  const mineDone = mine.filter((r) => r.status === "종결" || r.status === "회신 완료");

  $("#dash").innerHTML = `
    <div class="dash-grid">
      ${kpi("gray", "전체 접수", rows.length, `오늘 ${all.filter((r) => r.date === t).length}건 접수`, pct(done.length, rows.length), `처리 완료율 ${pct(done.length, rows.length)}%`, ICON.inbox)}
      ${kpi("mint", "미처리", open.length, "접수 · 확인 중 · 처리 중", pct(open.length, rows.length), `미배정 ${unassigned.length}건`, ICON.clock)}
      ${kpi("lav", "긴급 미처리", urgentOpen.length, `긴급 ${urgentAll.length}건 중`, pct(urgentOpen.length, urgentAll.length), urgentOpen.length ? "▲ 즉시 확인 필요" : "긴급 건 모두 대응", ICON.alert, urgentOpen.length > 0)}

      <div class="card profile">
        <div class="avatar lg">${esc(me.name.slice(0, 1))}</div>
        <div class="p-name">${esc(me.name)}</div>
        <div class="muted small">${esc(me.role)} · ${esc(me.email || "")}</div>
        <div class="p-stats">
          <div><b>${mine.length}</b><span>내 담당</span></div>
          <div><b>${mineOpen.length}</b><span>미처리</span></div>
          <div><b>${mineDone.length}</b><span>완료</span></div>
        </div>
        <button class="pill-btn dark" id="goMine">내 담당 보기</button>
      </div>

      <div class="card span2">
        <div class="card-head"><h3>일별 접수 추이</h3><span class="chip">${period === "all" ? "전체 기간" : `최근 ${period}일`} · ${rows.length}건</span></div>
        ${areaChart(all, period)}
      </div>

      <div class="card">
        <div class="card-head"><h3>채널별 접수</h3></div>
        ${columnBars(countBy(rows, "channel", CHANNELS))}
      </div>

      <div class="card">
        <div class="card-head"><h3>처리 현황</h3></div>
        ${donut(rows)}
      </div>

      <div class="card span2">
        <div class="card-head"><h3>불량 유형별</h3></div>
        ${hbars(countBy(rows, "defectType", DEFECT_TYPES).sort((a, b) => b[1] - a[1]))}
      </div>

      <div class="card span2">
        <div class="card-head"><h3>담당자별 미처리</h3></div>
        ${hbars(countBy(open, "agentName").sort((a, b) => b[1] - a[1]))}
      </div>

      <div class="card span4">
        <div class="card-head"><h3>긴급 미처리 목록</h3><span class="chip">${urgentOpen.length}건</span></div>
        ${urgentOpen.length ? `<div class="table-wrap"><table class="grid"><thead><tr><th>접수번호</th><th>접수일</th><th>채널</th><th>고객명</th><th>증상</th><th>긴급도</th><th>상태</th><th>담당자</th></tr></thead><tbody>
          ${urgentOpen.map((r) => `<tr><td class="mono">${esc(r.no)}</td><td>${esc(r.date)}</td><td>${esc(r.channel)}</td><td>${esc(r.customer)}</td><td class="clip">${esc(r.symptom)}</td><td>${urgencyBadge(r.urgency)}</td><td>${statusBadge(r.status)}</td><td>${esc(r.agentName) || '<span class="muted">미배정</span>'}</td></tr>`).join("")}
        </tbody></table></div>` : `<p class="muted">긴급 미처리 건이 없습니다.</p>`}
      </div>
    </div>`;
  $("#goMine").onclick = goMine;
}

const ICON = {
  inbox: `<svg viewBox="0 0 24 24"><path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5 5h14l2 8v6H3v-6z"/></svg>`,
  clock: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  alert: `<svg viewBox="0 0 24 24"><path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5v.01"/></svg>`,
};

function kpi(tone, label, value, sub, barPct, foot, icon, alert = false) {
  return `
    <div class="card kpi ${tone}${alert ? " alert" : ""}">
      <div class="kpi-top"><span class="kpi-label">${esc(label)}</span><span class="kpi-icon">${icon}</span></div>
      <div class="kpi-value">${value}<small>건</small></div>
      <div class="kpi-sub">${esc(sub)}</div>
      <div class="kpi-bar"><span style="width:${barPct}%"></span></div>
      <div class="kpi-foot">${esc(foot)}</div>
    </div>`;
}

function countBy(rows, key, order) {
  const m = new Map((order || []).map((k) => [k, 0]));
  rows.forEach((r) => { const k = r[key] || "미배정"; m.set(k, (m.get(k) || 0) + 1); });
  return [...m.entries()];
}

function hbars(entries) {
  const max = Math.max(1, ...entries.map(([, v]) => v));
  if (!entries.length) return `<p class="muted">데이터가 없습니다.</p>`;
  return `<div class="hbars">${entries.map(([k, v]) => `
    <div class="hbar" data-tip="${esc(k)}: ${v}건">
      <span class="hb-label">${esc(k)}</span>
      <span class="hb-track"><span class="hb-fill" style="width:${(v / max) * 100}%"></span></span>
      <span class="hb-val">${v}</span>
    </div>`).join("")}</div>`;
}

// 세로 막대: 최댓값 막대만 진하게 강조 + 값 표시
function columnBars(entries) {
  const max = Math.max(1, ...entries.map(([, v]) => v));
  const top = entries.reduce((a, b) => (b[1] > a[1] ? b : a), entries[0] || ["", 0]);
  return `
    <div class="vbars">${entries.map(([k, v]) => `
      <div class="vbar${k === top[0] && v > 0 ? " top" : ""}" data-tip="${esc(k)}: ${v}건">
        <span class="vb-val">${v}</span>
        <span class="vb-fill" style="height:${Math.max(2, (v / max) * 100)}%"></span>
        <span class="vb-x">${esc(k)}</span>
      </div>`).join("")}</div>`;
}

// 처리 현황 도넛
function donut(rows) {
  const groups = [
    ["완료", ["회신 완료", "종결"], "var(--c-done)"],
    ["진행 중", ["확인 중", "처리 중"], "var(--c-doing)"],
    ["접수", ["접수"], "var(--c-new)"],
    ["보류", ["보류"], "var(--c-hold)"],
  ].map(([label, sts, color]) => ({ label, color, n: rows.filter((r) => sts.includes(r.status)).length }));
  const total = groups.reduce((s, g) => s + g.n, 0);
  const R = 52, C = 2 * Math.PI * R, GAP = total > 1 ? 3 : 0;
  let off = 0;
  const segs = groups.filter((g) => g.n).map((g) => {
    const len = (g.n / total) * C;
    const s = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${g.color}" stroke-width="18"
      stroke-dasharray="${Math.max(0, len - GAP)} ${C}" stroke-dashoffset="${-off}" data-tip="${g.label}: ${g.n}건 (${Math.round((g.n / total) * 100)}%)"/>`;
    off += len;
    return s;
  }).join("");
  return `
    <div class="donut">
      <svg viewBox="0 0 140 140" role="img" aria-label="처리 현황">
        <circle r="${R}" cx="70" cy="70" fill="none" stroke="var(--track)" stroke-width="18"/>
        <g transform="rotate(-90 70 70)">${segs}</g>
        <text x="70" y="68" text-anchor="middle" class="d-num">${total}</text>
        <text x="70" y="86" text-anchor="middle" class="d-lab">전체</text>
      </svg>
      <ul class="legend">${groups.map((g) => `<li><i style="background:${g.color}"></i>${g.label}<b>${g.n}</b></li>`).join("")}</ul>
    </div>`;
}

// 일별 추이: 부드러운 면적 차트 (SVG)
function areaChart(all, period) {
  const t = today();
  let days;
  if (period === "all") {
    const first = all.reduce((m, r) => (r.date && r.date < m ? r.date : m), t);
    days = Math.min(90, Math.max(7, Math.round((new Date(t) - new Date(first)) / 864e5) + 1));
  } else days = Number(period);
  const counts = new Map();
  all.forEach((r) => counts.set(r.date, (counts.get(r.date) || 0) + 1));
  const pts = Array.from({ length: days }, (_, i) => { const d = addDays(t, i - days + 1); return [d, counts.get(d) || 0]; });

  const W = 640, H = 230, L = 30, R = 12, T = 14, B = 26;
  const max = Math.max(2, ...pts.map(([, v]) => v));
  const step = max <= 4 ? 1 : Math.ceil(max / 4);
  const yMax = Math.ceil(max / step) * step;
  const x = (i) => L + (days === 1 ? 0 : (i / (days - 1)) * (W - L - R));
  const y = (v) => T + (1 - v / yMax) * (H - T - B);
  const P = pts.map(([, v], i) => [x(i), y(v)]);

  // 단조 보간(monotone): 곡선이 실제 값보다 위/아래로 튀지 않는다
  const s = P.slice(1).map((p, i) => (p[1] - P[i][1]) / (p[0] - P[i][0] || 1));
  const tan = P.map((_, i) => {
    if (i === 0) return s[0] || 0;
    if (i === P.length - 1) return s[i - 1] || 0;
    return s[i - 1] * s[i] <= 0 ? 0 : 2 / (1 / s[i - 1] + 1 / s[i]);
  });
  let line = `M${P[0][0]},${P[0][1]}`;
  for (let i = 0; i < P.length - 1; i++) {
    const dx = (P[i + 1][0] - P[i][0]) / 3;
    line += ` C${P[i][0] + dx},${P[i][1] + tan[i] * dx} ${P[i + 1][0] - dx},${P[i + 1][1] - tan[i + 1] * dx} ${P[i + 1][0]},${P[i + 1][1]}`;
  }
  const area = `${line} L${P[P.length - 1][0]},${y(0)} L${P[0][0]},${y(0)} Z`;

  const grid = [];
  for (let v = 0; v <= yMax; v += step) {
    grid.push(`<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="${v ? "gl" : "base"}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" class="ax">${v}</text>`);
  }
  const every = Math.ceil(days / 8);
  const xl = pts.map(([d], i) => (i % every === 0 || i === days - 1) && (days - 1 - i >= every / 2 || i === days - 1)
    ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" class="ax">${d.slice(5).replace("-", "/")}</text>` : "").join("");
  const colW = (W - L - R) / Math.max(1, days - 1);
  const hits = pts.map(([d, v], i) => `<rect x="${x(i) - colW / 2}" y="${T}" width="${colW}" height="${H - T - B}" class="hit" data-tip="${d}: ${v}건"/>`).join("");
  const dots = pts.map(([, v], i) => (v === max ? `<circle cx="${P[i][0]}" cy="${P[i][1]}" r="4.5" class="peak"/>` : "")).join("");

  return `
    <svg class="area" viewBox="0 0 ${W} ${H}" role="img" aria-label="일별 접수 추이">
      <defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="var(--accent)" stop-opacity=".45"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/>
      </linearGradient></defs>
      ${grid.join("")}
      <path d="${area}" fill="url(#ag)"/>
      <path d="${line}" class="ln"/>
      ${dots}${xl}${hits}
    </svg>`;
}
