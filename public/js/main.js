// 앱 시작점: Firebase 저장소를 초기화하고, 로그인 상태에 따라 선생님 화면 또는 어린이 모드를 띄운다.
import * as CFG from "./config.js";
import { $, esc } from "./util.js";

const root = $("#app");
root.innerHTML = '<div class="boot"><div class="boot-logo">📸</div>불러오는 중…</div>';

let store;
try {
  if (!CFG.FIREBASE_CONFIG) {
    throw new Error("public/js/config.js에 FIREBASE_CONFIG를 입력해 주세요.");
  }
  store = await (await import("./store-firebase.js")).createFirebaseStore(CFG);
} catch (e) {
  root.innerHTML = `<div class="boot error">앱을 시작하지 못했어요.<br><small>${esc(e.message)}</small><br><small>config.js 설정과 인터넷 연결을 확인해 주세요.</small></div>`;
  throw e;
}

const { mountTeacher, renderLogin } = await import("./teacher.js");
const { startKid } = await import("./kid.js");

// 화면들이 함께 쓰는 상태
const listeners = {};
const ctx = {
  store,
  cfg: CFG,
  user: null,
  teacher: null,
  classes: [],
  classesLoaded: false,
  classId: localStorage.getItem("chalkak-class") || null,
  on(evt, fn) { (listeners[evt] ||= new Set()).add(fn); return () => listeners[evt].delete(fn); },
  emit(evt, v) { listeners[evt]?.forEach((f) => f(v)); },
  setClass(id) {
    ctx.classId = id;
    localStorage.setItem("chalkak-class", id || "");
    ctx.emit("class");
  },
  currentClass() { return ctx.classes.find((c) => c.id === ctx.classId) || null; },
  async refreshTeacher() { ctx.teacher = await store.getTeacher(ctx.user.uid); return ctx.teacher; },
  showTeacher() { root.hidden = false; mountTeacher(root, ctx); },
  startKid(classId) {
    localStorage.setItem("chalkak-kidmode", classId);
    root.hidden = true;
    root.innerHTML = "";
    startKid(ctx, classId);
  },
};
window.__chalkak = ctx; // 디버그용

let unsubClasses = null;

store.onAuth(async (u) => {
  unsubClasses?.();
  ctx.user = u;
  ctx.classesLoaded = false;
  if (!u) {
    localStorage.removeItem("chalkak-kidmode");
    document.getElementById("kid")?.remove();
    root.hidden = false;
    renderLogin(root, ctx);
    return;
  }
  try {
    let t = await store.getTeacher(u.uid);
    if (!t) {
      t = { name: u.displayName || (u.email || "선생님").split("@")[0], email: u.email || "", createdAt: Date.now(), retentionYears: 1 };
      await store.setTeacher(u.uid, t);
    }
    ctx.teacher = t;
  } catch (e) {
    root.innerHTML = `<div class="boot error">선생님 정보를 불러오지 못했어요.<br><small>${esc(e.message)}</small><br><small>Firestore 보안 규칙을 게시했는지 확인해 주세요.</small></div>`;
    return;
  }

  let first = true;
  unsubClasses = store.watchClasses(u.uid, (cls) => {
    ctx.classes = cls;
    ctx.classesLoaded = true;
    if (!cls.some((c) => c.id === ctx.classId)) ctx.setClass(cls[0]?.id || null);
    ctx.emit("classes");
    if (first) {
      first = false;
      const kidClass = localStorage.getItem("chalkak-kidmode");
      if (kidClass && cls.some((c) => c.id === kidClass)) ctx.startKid(kidClass);
      else { localStorage.removeItem("chalkak-kidmode"); ctx.showTeacher(); }
    }
  });
});
