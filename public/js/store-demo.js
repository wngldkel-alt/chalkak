// 데모 모드 저장소: Firebase 없이 이 브라우저 안(localStorage + IndexedDB)에만 저장한다.
// Firebase 저장소(store-firebase.js)와 똑같은 함수 이름을 쓴다.
import { idb, uid8, sha256, sleep } from "./util.js";

const KEY = "chalkak-demo-db";
const USER_KEY = "chalkak-demo-user";

export async function createDemoStore() {
  const files = idb("chalkak-demo-files", "files");
  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
  };
  let data = load() || { teachers: {}, classes: {}, children: {}, observations: {} };
  const listeners = new Set();
  const bc = "BroadcastChannel" in window ? new BroadcastChannel("chalkak-demo") : null;
  if (bc) bc.onmessage = () => { data = load() || data; notify(); };

  const notify = () => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
  const save = () => {
    localStorage.setItem(KEY, JSON.stringify(data));
    bc?.postMessage(1);
    setTimeout(notify, 0);
  };
  const watch = (fn) => { listeners.add(fn); fn(); return () => listeners.delete(fn); };
  const list = (col) => Object.entries(data[col]).map(([id, v]) => ({ id, ...v }));

  let user = JSON.parse(localStorage.getItem(USER_KEY) || "null");
  const authCbs = new Set();
  const setUser = (u) => {
    user = u;
    localStorage.setItem(USER_KEY, JSON.stringify(u));
    authCbs.forEach((cb) => cb(u));
  };
  const fakeLogin = async (email) => {
    await sleep(200);
    setUser({ uid: "demo-" + (await sha256(email)).slice(0, 12), email, displayName: email.split("@")[0] });
  };

  function filterObs({ classId, childId, start, end }) {
    return list("observations")
      .filter((o) => o.classId === classId && (!childId || o.childId === childId)
        && (start == null || o.createdAt >= start) && (end == null || o.createdAt <= end))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  return {
    mode: "demo",
    onAuth(cb) { authCbs.add(cb); setTimeout(() => cb(user), 0); },
    loginEmail: (email) => fakeLogin(email),
    signupEmail: (email) => fakeLogin(email),
    loginGoogle: () => fakeLogin("demo.teacher@example.com"),
    async logout() { setUser(null); },
    currentUid: () => user?.uid,

    async getTeacher(uid) { return data.teachers[uid] ? { id: uid, ...data.teachers[uid] } : null; },
    async setTeacher(uid, patch) { data.teachers[uid] = { ...(data.teachers[uid] || {}), ...patch }; save(); },

    watchClasses(uid, cb) {
      return watch(() => cb(list("classes").filter((c) => c.teacherIds?.includes(uid)).sort((a, b) => a.createdAt - b.createdAt)));
    },
    async addClass(d) { const id = "c" + uid8(); data.classes[id] = d; save(); return id; },
    async updateClass(id, p) { Object.assign(data.classes[id], p); save(); },
    async deleteClass(id) { delete data.classes[id]; save(); },

    watchChildren(classId, cb) {
      return watch(() => cb(list("children").filter((c) => c.classId === classId).sort((a, b) => a.createdAt - b.createdAt)));
    },
    async addChild(d) { const id = "k" + uid8(); data.children[id] = d; save(); return id; },
    async updateChild(id, p) { Object.assign(data.children[id], p); save(); },
    async deleteChild(id) { delete data.children[id]; save(); },

    watchObservations(opts, cb) {
      return watch(() => cb(filterObs(opts).slice(0, opts.limit || 30)));
    },
    watchPendingCount(classId, cb) {
      return watch(() => cb(list("observations").filter((o) => o.classId === classId && o.status === "pending").length));
    },
    async getObservations(opts) { return filterObs(opts); },
    async addObservation(d) {
      await sleep(300);
      const id = "o" + uid8();
      data.observations[id] = d;
      save();
      return id;
    },
    async updateObservation(id, p) { Object.assign(data.observations[id], p); save(); },
    async deleteObservation(id) { delete data.observations[id]; save(); },

    async uploadFile({ blob, mimeType }) {
      await sleep(300);
      const id = "f" + uid8();
      await files.set(id, { blob, mimeType });
      return id;
    },
    async getFileBlob(fileId) {
      const f = await files.get(fileId);
      if (!f) throw new Error("파일이 없습니다");
      return f.blob;
    },
    async trashFiles(ids) { for (const id of ids) if (id) await files.del(id); },
    fileLink: () => "",

    async transcribe() {
      // 데모 모드에는 Gemini가 없으므로 예시 문장을 돌려준다.
      await sleep(900);
      return "(데모 받아쓰기) 나비를 발견했어요";
    },
  };
}
