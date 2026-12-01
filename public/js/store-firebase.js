// Firebase 저장소: Auth + Firestore + Firebase AI Logic(Gemini) + Apps Script(Drive)
// 컬렉션·필드 이름은 PRD 9장 필드 표와 똑같이 쓴다.
import { blobToBase64, base64ToBlob, baseMime } from "./util.js";

const TS_FIELDS = ["createdAt", "memoAt"];

export async function createFirebaseStore(cfg) {
  const base = `https://www.gstatic.com/firebasejs/${cfg.FIREBASE_SDK_VERSION}`;
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-auth.js`),
    import(`${base}/firebase-firestore.js`),
  ]);
  const app = initializeApp(cfg.FIREBASE_CONFIG);

  if (cfg.APP_CHECK_SITE_KEY) {
    const AC = await import(`${base}/firebase-app-check.js`);
    AC.initializeAppCheck(app, { provider: new AC.ReCaptchaEnterpriseProvider(cfg.APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
  }

  const auth = A.getAuth(app);
  auth.languageCode = "ko";
  const db = F.getFirestore(app);
  const { collection, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, query, where, orderBy, limit, onSnapshot, getDocs, Timestamp } = F;

  // Timestamp ↔ 숫자(ms) 변환: 앱 안에서는 숫자로 다룬다
  const fromDoc = (d) => {
    const v = { id: d.id, ...d.data() };
    for (const k of TS_FIELDS) if (v[k]?.toMillis) v[k] = v[k].toMillis();
    return v;
  };
  const toDoc = (o) => {
    const v = { ...o };
    for (const k of TS_FIELDS) if (typeof v[k] === "number") v[k] = Timestamp.fromMillis(v[k]);
    return v;
  };
  const errLog = (e) => console.error("Firestore", e);

  // ---------- Gemini (Firebase AI Logic) ----------
  let model = null;
  async function getModel() {
    if (model) return model;
    const AI = await import(`${base}/firebase-ai.js`);
    const ai = AI.getAI(app, { backend: new AI.GoogleAIBackend() });
    model = AI.getGenerativeModel(ai, { model: cfg.GEMINI_MODEL });
    return model;
  }
  const PROMPT =
    "다음은 유치원 어린이가 생물을 관찰하며 말한 녹음입니다. 들리는 말을 한국어로 그대로 받아쓰세요. " +
    "고치거나 설명을 덧붙이지 말고 받아쓴 문장만 출력하세요. 말소리가 없으면 아무것도 출력하지 마세요.";

  // ---------- Apps Script (Drive) ----------
  async function callScript(payload) {
    const idToken = await auth.currentUser.getIdToken();
    const r = await fetch(cfg.APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // 사전 요청(CORS preflight)을 피하기 위해 text/plain
      body: JSON.stringify({ ...payload, idToken }),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || "Apps Script 오류");
    return j;
  }
  const useDrive = !!cfg.APPS_SCRIPT_URL;
  const blobCache = new Map();

  return {
    mode: "firebase",
    useDrive,
    onAuth(cb) { A.onAuthStateChanged(auth, (u) => cb(u ? { uid: u.uid, email: u.email, displayName: u.displayName } : null)); },
    loginEmail: (e, p) => A.signInWithEmailAndPassword(auth, e, p),
    signupEmail: (e, p) => A.createUserWithEmailAndPassword(auth, e, p),
    loginGoogle: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    logout: () => A.signOut(auth),
    currentUid: () => auth.currentUser?.uid,

    async getTeacher(uid) {
      const s = await getDoc(doc(db, "teachers", uid));
      return s.exists() ? fromDoc(s) : null;
    },
    setTeacher: (uid, patch) => setDoc(doc(db, "teachers", uid), toDoc(patch), { merge: true }),

    watchClasses(uid, cb) {
      const q = query(collection(db, "classes"), where("teacherIds", "array-contains", uid));
      return onSnapshot(q, (s) => cb(s.docs.map(fromDoc).sort((a, b) => a.createdAt - b.createdAt)), errLog);
    },
    addClass: async (d) => (await addDoc(collection(db, "classes"), toDoc(d))).id,
    updateClass: (id, p) => updateDoc(doc(db, "classes", id), toDoc(p)),
    deleteClass: (id) => deleteDoc(doc(db, "classes", id)),

    watchChildren(classId, cb) {
      const q = query(collection(db, "children"), where("classId", "==", classId));
      return onSnapshot(q, (s) => cb(s.docs.map(fromDoc).sort((a, b) => a.createdAt - b.createdAt)), errLog);
    },
    addChild: async (d) => (await addDoc(collection(db, "children"), toDoc(d))).id,
    updateChild: (id, p) => updateDoc(doc(db, "children", id), toDoc(p)),
    deleteChild: (id) => deleteDoc(doc(db, "children", id)),

    // 반(+어린이)·기간으로 최신순. 상태·발달영역은 화면에서 거른다 → 필요한 복합 색인 2개(firestore.indexes.json)
    watchObservations({ classId, childId, start, end, limit: n = 30 }, cb) {
      return onSnapshot(obsQuery({ classId, childId, start, end, n }), (s) => cb(s.docs.map(fromDoc)), (e) => { errLog(e); cb([], e); });
    },
    watchPendingCount(classId, cb) {
      const q = query(collection(db, "observations"), where("classId", "==", classId), where("status", "==", "pending"));
      return onSnapshot(q, (s) => cb(s.size), errLog);
    },
    async getObservations({ classId, childId, start, end }) {
      const s = await getDocs(obsQuery({ classId, childId, start, end, n: 5000 }));
      return s.docs.map(fromDoc);
    },
    addObservation: async (d) => (await addDoc(collection(db, "observations"), toDoc(d))).id,
    updateObservation: (id, p) => updateDoc(doc(db, "observations", id), toDoc(p)),
    deleteObservation: (id) => deleteDoc(doc(db, "observations", id)),

    // 사진·음성 파일
    async uploadFile({ blob, mimeType, classId, className, kind, createdAt, childName }) {
      const data = await blobToBase64(blob);
      if (useDrive) {
        const ext = kind === "photo" ? "jpg" : baseMime(mimeType).includes("mp4") ? "m4a" : "webm";
        const stamp = new Date(createdAt || Date.now()).toISOString().replace(/[:.]/g, "-").slice(0, 19);
        const j = await callScript({ action: "upload", classId, className, mimeType: baseMime(mimeType), data, fileName: `${stamp}_${childName || ""}_${kind}.${ext}` });
        return j.fileId;
      }
      // 샘플 방식: Firestore `files` 컬렉션에 직접 (문서 하나 1MB 한도)
      const ref = await addDoc(collection(db, "files"), { classId, mimeType: baseMime(mimeType), data, createdAt: Timestamp.now() });
      return "fs_" + ref.id;
    },
    async getFileBlob(fileId, classId) {
      if (blobCache.has(fileId)) return blobCache.get(fileId);
      let blob;
      if (fileId.startsWith("fs_")) {
        const s = await getDoc(doc(db, "files", fileId.slice(3)));
        if (!s.exists()) throw new Error("파일이 없습니다");
        blob = base64ToBlob(s.data().data, s.data().mimeType);
      } else {
        const j = await callScript({ action: "get", classId, fileId });
        blob = base64ToBlob(j.data, j.mimeType);
      }
      blobCache.set(fileId, blob);
      return blob;
    },
    async trashFiles(ids, classId) {
      ids = ids.filter(Boolean);
      const fsIds = ids.filter((i) => i.startsWith("fs_"));
      const driveIds = ids.filter((i) => !i.startsWith("fs_"));
      for (const i of fsIds) await deleteDoc(doc(db, "files", i.slice(3)));
      if (driveIds.length) await callScript({ action: "trash", classId, fileIds: driveIds });
    },
    fileLink: (id) => (id && !id.startsWith("fs_") ? `https://drive.google.com/file/d/${id}/view` : ""),

    async transcribe(blob, mimeType) {
      const m = await getModel();
      const data = await blobToBase64(blob);
      const job = m.generateContent([{ text: PROMPT }, { inlineData: { data, mimeType: baseMime(mimeType) } }]);
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("받아쓰기 시간 초과")), 20000));
      const res = await Promise.race([job, timeout]);
      return res.response.text().trim();
    },
  };

  function obsQuery({ classId, childId, start, end, n }) {
    const parts = [where("classId", "==", classId)];
    if (childId) parts.push(where("childId", "==", childId));
    if (start != null) parts.push(where("createdAt", ">=", Timestamp.fromMillis(start)));
    if (end != null) parts.push(where("createdAt", "<=", Timestamp.fromMillis(end)));
    return query(collection(db, "observations"), ...parts, orderBy("createdAt", "desc"), limit(n));
  }
}
