// 데이터 계층: Firebase(Auth + Firestore) 또는 로컬 데모(localStorage)
import { firebaseConfig } from "./firebase-config.js";
import { seedComplaints, SEED_ROWS } from "./seed.js";

const FB = "https://www.gstatic.com/firebasejs/10.14.1";
const pad3 = (n) => String(n).padStart(3, "0");
const ymd = (dateStr) => dateStr.replaceAll("-", "");
const nowIso = () => new Date().toISOString();
const COMPLAINT_FIELDS = ["date", "channel", "region", "customer", "modelCode", "itemInput", "symptom", "defectType", "urgency", "status", "agentId", "agentName", "loginType", "source"];
const pick = (o) => Object.fromEntries(COMPLAINT_FIELDS.filter((k) => o[k] !== undefined).map((k) => [k, o[k] ?? ""]));
const byNoDesc = (a, b) => (a.no < b.no ? 1 : -1);

export const isFirebase = !!firebaseConfig.apiKey;

/* ------------------------------------------------------------------ */
/*  Firebase 백엔드                                                    */
/* ------------------------------------------------------------------ */
async function firebaseBackend() {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`${FB}/firebase-app.js`),
    import(`${FB}/firebase-auth.js`),
    import(`${FB}/firebase-firestore.js`),
  ]);
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const db = F.getFirestore(app);
  let profile = null;

  async function loadProfile(user) {
    if (!user) return null;
    const snap = await F.getDoc(F.doc(db, "users", user.uid));
    if (!snap.exists()) return null;
    const p = { uid: user.uid, ...snap.data() };
    return p.active === false ? null : p;
  }

  return {
    mode: "firebase",
    onAuth(cb) {
      return A.onAuthStateChanged(auth, async (user) => {
        try { profile = await loadProfile(user); } catch { profile = null; }
        cb(profile);
      });
    },
    me: () => profile,
    async login(email, password) {
      const cred = await A.signInWithEmailAndPassword(auth, email, password);
      const p = await loadProfile(cred.user);
      if (!p) { await A.signOut(auth); throw new Error("등록되지 않았거나 비활성화된 계정입니다."); }
      profile = p;
      return p;
    },
    logout: () => A.signOut(auth),
    resetPassword: (email) => A.sendPasswordResetEmail(auth, email),
    async changePassword(current, next) {
      const user = auth.currentUser;
      if (!user) throw new Error("로그인이 필요합니다.");
      // 비밀번호 변경은 최근 로그인 확인(재인증)이 필요하다
      await A.reauthenticateWithCredential(user, A.EmailAuthProvider.credential(user.email, current));
      await A.updatePassword(user, next);
    },

    async needsBootstrap() {
      return !(await F.getDoc(F.doc(db, "config", "bootstrap"))).exists();
    },
    async bootstrapAdmin({ email, password, name }) {
      const cred = await A.createUserWithEmailAndPassword(auth, email, password);
      const batch = F.writeBatch(db);
      batch.set(F.doc(db, "users", cred.user.uid), { email, name, role: "관리자", active: true, createdAt: nowIso() });
      batch.set(F.doc(db, "config", "bootstrap"), { adminUid: cred.user.uid, at: nowIso() });
      await batch.commit();
      profile = await loadProfile(cred.user);
      return profile;
    },

    async listComplaints() {
      const snap = await F.getDocs(F.query(F.collection(db, "complaints"), F.orderBy("no", "desc")));
      return snap.docs.map((d) => d.data());
    },
    async getComplaint(no) {
      const snap = await F.getDoc(F.doc(db, "complaints", no));
      return snap.exists() ? snap.data() : null;
    },
    async createComplaint(data) {
      const key = ymd(data.date);
      return F.runTransaction(db, async (tx) => {
        const cRef = F.doc(db, "counters", key);
        const cSnap = await tx.get(cRef);
        const seq = (cSnap.exists() ? cSnap.data().seq : 0) + 1;
        const no = `VOC-${key}-${pad3(seq)}`;
        tx.set(cRef, { seq });
        tx.set(F.doc(db, "complaints", no), { ...pick(data), no, createdAt: nowIso(), updatedAt: nowIso() });
        return no;
      });
    },
    async updateComplaint(no, data) {
      await F.updateDoc(F.doc(db, "complaints", no), { ...pick(data), updatedAt: nowIso() });
    },
    deleteComplaint: (no) => F.deleteDoc(F.doc(db, "complaints", no)),

    async listAgents() {
      const snap = await F.getDocs(F.collection(db, "agents"));
      return snap.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((a) => a.active !== false).sort((a, b) => a.name.localeCompare(b.name));
    },
    async listUsers() {
      const snap = await F.getDocs(F.collection(db, "users"));
      return snap.docs.map((d) => ({ uid: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name));
    },
    async createUser({ email, password, name, role }) {
      // 관리자 세션을 유지하기 위해 보조 앱 인스턴스로 계정을 만든다
      const sec = initializeApp(firebaseConfig, "secondary-" + Date.now());
      const secAuth = A.getAuth(sec);
      const cred = await A.createUserWithEmailAndPassword(secAuth, email, password);
      await A.signOut(secAuth);
      const batch = F.writeBatch(db);
      batch.set(F.doc(db, "users", cred.user.uid), { email, name, role, active: true, createdAt: nowIso() });
      // 담당자 구분만 공개 담당자 목록(agents)에 올린다
      if (role === "담당자") batch.set(F.doc(db, "agents", cred.user.uid), { name, active: true });
      await batch.commit();
    },
    async updateUser(uid, { name, role, active }) {
      const batch = F.writeBatch(db);
      batch.update(F.doc(db, "users", uid), { name, role, active });
      if (role === "담당자") batch.set(F.doc(db, "agents", uid), { name, active });
      else batch.delete(F.doc(db, "agents", uid));
      await batch.commit();
    },
    async deleteUser(uid) {
      // Auth 계정 자체는 Firebase 콘솔에서 삭제. 프로필이 없으면 로그인할 수 없다.
      const batch = F.writeBatch(db);
      batch.delete(F.doc(db, "users", uid));
      batch.delete(F.doc(db, "agents", uid));
      await batch.commit();
    },

    async importSeed() {
      const agents = await this.listAgents();
      const map = Object.fromEntries(agents.map((a) => [a.name, a.uid]));
      const rows = seedComplaints(map);
      const batch = F.writeBatch(db);
      const counters = {};
      for (const r of rows) {
        batch.set(F.doc(db, "complaints", r.no), { ...r, createdAt: nowIso(), updatedAt: nowIso() });
        const [, d, s] = r.no.split("-");
        counters[d] = Math.max(counters[d] || 0, Number(s));
      }
      for (const [d, seq] of Object.entries(counters)) {
        const cur = await F.getDoc(F.doc(db, "counters", d));
        if (!cur.exists() || cur.data().seq < seq) batch.set(F.doc(db, "counters", d), { seq });
      }
      await batch.commit();
      return rows.length;
    },
  };
}

/* ------------------------------------------------------------------ */
/*  로컬 데모 백엔드 (Firebase 설정 전 체험용)                         */
/* ------------------------------------------------------------------ */
function localBackend() {
  const KEY = "cs-demo-db";
  const SKEY = "cs-demo-session";
  const listeners = new Set();

  function fresh() {
    const users = [
      { uid: "u-admin", email: "admin@demo.com", password: "admin1234", name: "관리자", role: "관리자", active: true },
      { uid: "u-park", email: "park@demo.com", password: "demo1234", name: "박준호", role: "담당자", active: true },
      { uid: "u-lee", email: "lee@demo.com", password: "demo1234", name: "이서연", role: "담당자", active: true },
    ];
    const complaints = seedComplaints({ 박준호: "u-park", 이서연: "u-lee" }).map((r) => ({ ...r, createdAt: nowIso(), updatedAt: nowIso() }));
    const counters = {};
    for (const [no] of SEED_ROWS) {
      const [, d, s] = no.split("-");
      counters[d] = Math.max(counters[d] || 0, Number(s));
    }
    return { users, complaints, counters };
  }
  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch { return fresh(); }
  };
  const save = (db) => localStorage.setItem(KEY, JSON.stringify(db));
  if (!localStorage.getItem(KEY)) save(fresh());

  const publicUser = (u) => u && { uid: u.uid, email: u.email, name: u.name, role: u.role, active: u.active };
  const current = () => {
    const uid = localStorage.getItem(SKEY);
    const u = load().users.find((x) => x.uid === uid && x.active);
    return publicUser(u) || null;
  };
  const emit = () => listeners.forEach((cb) => cb(current()));
  window.addEventListener("storage", (e) => e.key === SKEY && emit());
  const wait = (v) => new Promise((r) => setTimeout(() => r(v), 60));

  return {
    mode: "local",
    onAuth(cb) { listeners.add(cb); setTimeout(() => cb(current())); return () => listeners.delete(cb); },
    me: current,
    async login(email, password) {
      const u = load().users.find((x) => x.email === email && x.password === password);
      if (!u || !u.active) throw new Error("이메일 또는 비밀번호가 올바르지 않거나 비활성화된 계정입니다.");
      localStorage.setItem(SKEY, u.uid);
      emit();
      return publicUser(u);
    },
    async logout() { localStorage.removeItem(SKEY); emit(); },
    async resetPassword() { throw new Error("로컬 데모 모드에서는 비밀번호 재설정을 지원하지 않습니다."); },
    async changePassword(current, next) {
      const db = load();
      const u = db.users.find((x) => x.uid === localStorage.getItem(SKEY));
      if (!u) throw new Error("로그인이 필요합니다.");
      if (u.password !== current) throw new Error("현재 비밀번호가 올바르지 않습니다.");
      u.password = next;
      save(db);
    },
    needsBootstrap: async () => false,
    bootstrapAdmin: async () => { throw new Error("로컬 모드에서는 사용하지 않습니다."); },

    listComplaints: async () => wait(load().complaints.sort(byNoDesc)),
    getComplaint: async (no) => load().complaints.find((c) => c.no === no) || null,
    async createComplaint(data) {
      const db = load();
      const key = ymd(data.date);
      const seq = (db.counters[key] || 0) + 1;
      db.counters[key] = seq;
      const no = `VOC-${key}-${pad3(seq)}`;
      db.complaints.push({ ...pick(data), no, createdAt: nowIso(), updatedAt: nowIso() });
      save(db);
      return no;
    },
    async updateComplaint(no, data) {
      const db = load();
      const c = db.complaints.find((x) => x.no === no);
      if (!c) throw new Error("접수 건을 찾을 수 없습니다.");
      Object.assign(c, pick(data), { updatedAt: nowIso() });
      save(db);
    },
    async deleteComplaint(no) {
      const db = load();
      db.complaints = db.complaints.filter((x) => x.no !== no);
      save(db);
    },

    listAgents: async () => load().users.filter((u) => u.active && u.role === "담당자").map((u) => ({ uid: u.uid, name: u.name, active: true })).sort((a, b) => a.name.localeCompare(b.name)),
    listUsers: async () => load().users.map(publicUser).sort((a, b) => a.name.localeCompare(b.name)),
    async createUser({ email, password, name, role }) {
      const db = load();
      if (db.users.some((u) => u.email === email)) throw new Error("이미 등록된 이메일입니다.");
      db.users.push({ uid: "u-" + Date.now(), email, password, name, role, active: true });
      save(db);
    },
    async updateUser(uid, { name, role, active }) {
      const db = load();
      Object.assign(db.users.find((u) => u.uid === uid), { name, role, active });
      save(db);
      emit();
    },
    async deleteUser(uid) {
      const db = load();
      db.users = db.users.filter((u) => u.uid !== uid);
      save(db);
    },
    async importSeed() {
      localStorage.setItem(KEY, JSON.stringify({ ...fresh(), users: load().users }));
      return SEED_ROWS.length;
    },
  };
}

let _store;
export function getStore() {
  if (!_store) _store = isFirebase ? firebaseBackend() : Promise.resolve(localBackend());
  return _store;
}
