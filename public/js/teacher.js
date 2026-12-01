// 선생님 화면: 로그인, 대시보드, 반 관리, 어린이 관리, 관찰일지(목록+상세), 엑셀, 설정
import { $, $$, h, esc, toast, confirmBox, fmtDate, fmtDateTime, dateInputToMs, sha256, CHARACTERS, charOf, AREAS, STATUS_LABEL, isInAppBrowser } from "./util.js";
import { pending, uploadRecord } from "./upload.js";
import { warmUpMic } from "./media.js";
import { LINES, say } from "./voice.js";

// ================= 로그인 (F1) =================
export function renderLogin(root, ctx) {
  const demo = ctx.store.mode === "demo";
  root.innerHTML = `
  <div class="login-wrap">
    <div class="login-card">
      <div class="login-logo">📸</div>
      <h1>찰칵! 생명탐험대</h1>
      <p class="sub">사진과 목소리로 자연 속 생물을 기록하는 어린이 관찰일지</p>
      ${isInAppBrowser() ? `<div class="notice warn">카카오톡 등 앱 안의 브라우저에서는 마이크가 막힐 수 있어요. <b>Safari나 Chrome으로 열어 주세요.</b> (오른쪽 위 메뉴 → 다른 브라우저로 열기)</div>` : ""}
      ${demo ? `<div class="notice">지금은 <b>데모 모드</b>예요. 아무 이메일·비밀번호로 들어갈 수 있고, 데이터는 이 브라우저 안에만 저장돼요. 실제 운영은 <code>js/config.js</code>에 Firebase 설정을 넣어 주세요.</div>` : ""}
      <form id="login-form">
        <label>이메일<input name="email" type="email" required autocomplete="username" placeholder="teacher@example.com"></label>
        <label>비밀번호<input name="pw" type="password" required minlength="6" autocomplete="current-password" placeholder="6자 이상"></label>
        <button class="btn primary wide" type="submit" id="login-btn">로그인</button>
      </form>
      <button class="btn ghost wide" id="google-btn"><span class="g">G</span> Google로 로그인</button>
      <p class="switch"><a href="#" id="mode-switch">처음이신가요? 회원가입</a></p>
    </div>
  </div>`;
  let signup = false;
  $("#mode-switch").onclick = (e) => {
    e.preventDefault();
    signup = !signup;
    $("#login-btn").textContent = signup ? "회원가입" : "로그인";
    $("#mode-switch").textContent = signup ? "이미 계정이 있어요. 로그인" : "처음이신가요? 회원가입";
  };
  $("#login-form").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = $("#login-btn");
    btn.disabled = true;
    try {
      await (signup ? ctx.store.signupEmail : ctx.store.loginEmail)(f.get("email").trim(), f.get("pw"));
    } catch (err) {
      toast(authMsg(err), "error");
      btn.disabled = false;
    }
  };
  $("#google-btn").onclick = async () => {
    try { await ctx.store.loginGoogle(); } catch (err) { toast(authMsg(err), "error"); }
  };
}

function authMsg(err) {
  const c = err?.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "이메일 또는 비밀번호가 맞지 않아요.";
  if (c.includes("email-already-in-use")) return "이미 가입된 이메일이에요. 로그인해 주세요.";
  if (c.includes("weak-password")) return "비밀번호는 6자 이상이어야 해요.";
  if (c.includes("popup")) return "팝업이 막혔어요. 배포한 주소에서 다시 시도해 주세요.";
  if (c.includes("unauthorized-domain")) return "이 주소가 Firebase '승인된 도메인'에 없어요.";
  return err?.message || "로그인하지 못했어요.";
}

// ================= 화면 틀 =================
const ROUTES = {
  dashboard: { icon: "🏠", label: "대시보드", render: pageDashboard },
  records: { icon: "📒", label: "관찰일지", render: pageRecords },
  children: { icon: "🧒", label: "어린이 관리", render: pageChildren },
  classes: { icon: "🏫", label: "반 관리", render: pageClasses },
  excel: { icon: "📊", label: "엑셀 다운로드", render: pageExcel },
  settings: { icon: "⚙️", label: "설정", render: pageSettings },
};

let shellCleanup = [];
export function mountTeacher(root, ctx) {
  shellCleanup.forEach((f) => f());
  shellCleanup = [];
  const demo = ctx.store.mode === "demo";
  root.innerHTML = `
  <div class="t-shell">
    <aside class="t-nav">
      <div class="brand">📸 찰칵! <b>생명탐험대</b></div>
      <label class="cls-pick"><span>반</span><select id="cls-select"></select></label>
      <nav>${Object.entries(ROUTES).map(([k, r]) => `<a href="#${k}" data-r="${k}"><span>${r.icon}</span>${r.label}</a>`).join("")}</nav>
      <button class="btn kid-start-side" id="kid-side">🧒 어린이 모드 시작</button>
      <div class="me">
        <div><b>${esc(ctx.teacher?.name)}</b> 선생님</div>
        <small>${esc(ctx.user?.email)}</small>
        <button class="btn ghost sm" id="logout">로그아웃</button>
      </div>
      ${demo ? '<div class="demo-badge">데모 모드</div>' : ""}
    </aside>
    <main class="t-main" id="t-main"></main>
  </div>`;

  const sel = $("#cls-select");
  const fillClasses = () => {
    sel.innerHTML = ctx.classes.length
      ? ctx.classes.map((c) => `<option value="${c.id}" ${c.id === ctx.classId ? "selected" : ""}>${esc(c.name)}</option>`).join("")
      : `<option value="">(반 없음)</option>`;
  };
  fillClasses();
  sel.onchange = () => ctx.setClass(sel.value);
  $("#logout").onclick = () => ctx.store.logout();
  $("#kid-side").onclick = () => beginKidMode(ctx);

  let pageCleanup = null;
  const route = () => {
    if (document.getElementById("kid")) return;
    const [name, qs] = (location.hash.slice(1) || "dashboard").split("?");
    const key = ROUTES[name] ? name : "dashboard";
    $$(".t-nav nav a").forEach((a) => a.classList.toggle("on", a.dataset.r === key));
    pageCleanup?.();
    const main = $("#t-main");
    main.innerHTML = "";
    main.scrollTop = 0;
    pageCleanup = ROUTES[key].render(main, ctx, new URLSearchParams(qs || "")) || null;
  };
  window.addEventListener("hashchange", route);
  shellCleanup.push(() => window.removeEventListener("hashchange", route), () => pageCleanup?.());
  shellCleanup.push(ctx.on("classes", () => { fillClasses(); }));
  shellCleanup.push(ctx.on("class", () => { fillClasses(); route(); }));
  route();
}

function needClass(main, ctx) {
  if (ctx.currentClass()) return false;
  main.innerHTML = `<div class="empty-state"><div class="big">🏫</div><h2>먼저 반을 만들어 주세요</h2><p>반을 만들고 아이들을 등록하면 관찰 기록을 시작할 수 있어요.</p><a class="btn primary" href="#classes">반 만들기</a></div>`;
  return true;
}

async function beginKidMode(ctx) {
  const cls = ctx.currentClass();
  if (!cls) return toast("먼저 반을 만들어 주세요.", "error");
  const t = await ctx.refreshTeacher();
  if (!t?.pinHash) {
    toast("어린이 모드를 나갈 때 쓸 PIN을 먼저 정해 주세요.", "error");
    location.hash = "#settings";
    return;
  }
  const ok = await confirmBox(`'${cls.name}' 어린이 모드를 시작할까요?\n\n나갈 때는 오른쪽 위 자물쇠를 3초 길게 누르고 PIN을 입력합니다.\n처음이면 마이크 권한을 묻는 창에서 '허용'을 눌러 주세요.`, "시작");
  if (!ok) return;
  const mic = await warmUpMic();
  if (!mic) toast("마이크 권한이 꺼져 있어요. 녹음 없이 사진만 올릴 수 있어요.", "error");
  ctx.startKid(cls.id);
}

const charBadge = (c) => `<span class="char-badge" style="background:${charOf(c?.character).color}">${charOf(c?.character).emoji}</span>`;
const statusBadge = (s) => `<span class="badge st-${s}">${STATUS_LABEL[s] || s}</span>`;

// ================= 대시보드 =================
function pageDashboard(main, ctx) {
  if (needClass(main, ctx)) return;
  const cls = ctx.currentClass();
  main.innerHTML = `
    <header class="page-head"><h1>대시보드 <span class="muted">· ${esc(cls.name)}</span></h1></header>
    <section class="dash-top">
      <a class="stat stat-pending" href="#records?status=pending"><span>승인 대기</span><b id="pend-n">–</b><em>건</em><small>눌러서 확인하기 →</small></a>
      <div class="stat stat-unsent"><span>올리지 못한 기록 <small>(이 기기)</small></span><b id="unsent-n">–</b><em>개</em>
        <button class="btn sm" id="retry-unsent" hidden>다시 올리기</button></div>
      <button class="stat stat-kid" id="kid-start"><span>🧒</span><b>어린이 모드 시작</b><small>이 기기에서 아이들이 기록해요</small></button>
    </section>
    <section><div class="sec-head"><h2>최근 기록</h2><a href="#records">전체 보기 →</a></div>
      <div class="card-grid" id="recent"><div class="muted">불러오는 중…</div></div></section>`;
  $("#kid-start").onclick = () => beginKidMode(ctx);

  const u1 = ctx.store.watchPendingCount(cls.id, (n) => { const el = $("#pend-n"); if (el) el.textContent = n; });
  const u2 = ctx.store.watchObservations({ classId: cls.id, limit: 30 }, (list) => {
    const box = $("#recent");
    if (!box) return;
    box.innerHTML = list.length ? list.map(obsCard).join("") : `<div class="empty-mini">아직 기록이 없어요. 어린이 모드를 시작해 보세요.</div>`;
    $$(".obs-card", box).forEach((el) => (el.onclick = () => (location.hash = `#records?open=${el.dataset.id}`)));
  });

  const refreshUnsent = async () => {
    const list = await pending.list(cls.id);
    const n = $("#unsent-n");
    if (!n) return;
    n.textContent = list.length;
    $("#retry-unsent").hidden = !list.length;
    return list;
  };
  refreshUnsent();
  $("#retry-unsent").onclick = async (e) => {
    e.target.disabled = true;
    const list = await refreshUnsent();
    let ok = 0;
    for (const r of list) if (await uploadRecord(ctx.store, r)) ok++;
    toast(`${ok}개를 올렸어요.${list.length - ok ? ` ${list.length - ok}개는 아직 못 올렸어요.` : ""}`, ok ? "ok" : "error");
    e.target.disabled = false;
    refreshUnsent();
  };
  return () => { u1(); u2(); };
}

function obsCard(o) {
  return `<div class="obs-card" data-id="${o.id}">
    <div class="thumb">${o.thumb ? `<img src="${o.thumb}" alt="">` : "📷"}</div>
    <div class="oc-body">
      <div class="oc-top"><b>${esc(o.childName)}</b>${statusBadge(o.status)}</div>
      <div class="oc-text">${o.transcript ? esc(o.transcript) : `<span class="muted">${o.audioFileId ? "받아쓰기 없음" : "녹음 없음"}</span>`}</div>
      <div class="oc-foot"><small>${fmtDateTime(o.createdAt)}</small>${o.memo ? '<span class="badge memo">메모 완료</span>' : ""}${o.audioFileId ? "<span>🔊</span>" : ""}</div>
    </div></div>`;
}

// ================= 관찰일지 목록 + 상세 (F8, F9, F10, F12, F13) =================
function pageRecords(main, ctx, params) {
  if (needClass(main, ctx)) return;
  const cls = ctx.currentClass();
  const f = {
    start: params.get("start") || "",
    end: params.get("end") || "",
    childId: params.get("child") || "",
    status: params.get("status") || "",
    area: "",
    view: localStorage.getItem("chalkak-view") || "card",
    limit: 100,
  };
  let openId = params.get("open") || null;
  let rows = [], children = [];

  main.innerHTML = `
    <header class="page-head"><h1>관찰일지 <span class="muted">· ${esc(cls.name)}</span></h1>
      <div class="seg" id="view-seg"><button data-v="card">카드</button><button data-v="table">표</button></div></header>
    <div class="filters">
      <label>시작일<input type="date" id="f-start" value="${f.start}"></label>
      <label>종료일<input type="date" id="f-end" value="${f.end}"></label>
      <label>어린이<select id="f-child"><option value="">전체</option></select></label>
      <label>상태<select id="f-status"><option value="">전체</option>${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}" ${f.status === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label>발달 영역<select id="f-area"><option value="">전체</option>${AREAS.map((a) => `<option>${a}</option>`).join("")}</select></label>
      <button class="btn ghost sm" id="f-reset">조건 지우기</button>
    </div>
    <div class="rec-layout" id="rec-layout">
      <div><div id="rec-count" class="muted small"></div><div id="rec-list"></div><div class="more-wrap"><button class="btn ghost" id="more" hidden>더 보기</button></div></div>
      <aside class="detail" id="detail" hidden></aside>
    </div>`;

  const uC = ctx.store.watchChildren(cls.id, (list) => {
    children = list;
    const sel = $("#f-child");
    if (!sel) return;
    sel.innerHTML = `<option value="">전체</option>` + list.map((c) => `<option value="${c.id}" ${c.id === f.childId ? "selected" : ""}>${charOf(c.character).emoji} ${esc(c.name)}</option>`).join("");
  });

  let unsub = null;
  const subscribe = () => {
    unsub?.();
    $("#rec-list").innerHTML = '<div class="muted">불러오는 중…</div>';
    unsub = ctx.store.watchObservations({
      classId: cls.id, childId: f.childId || null,
      start: dateInputToMs(f.start), end: dateInputToMs(f.end, true), limit: f.limit,
    }, (list, err) => {
      if (err) {
        $("#rec-list").innerHTML = `<div class="notice warn">기록을 불러오지 못했어요. ${esc(err.message)}<br><small>처음이면 Firestore 색인(index)이 필요할 수 있어요. 개발자 도구 콘솔의 링크를 눌러 색인을 만들거나, firestore.indexes.json을 배포해 주세요.</small></div>`;
        return;
      }
      rows = list;
      $("#more").hidden = list.length < f.limit;
      draw();
      if (openId) openDetail(openId, false);
    });
  };

  const filtered = () => rows.filter((o) => (!f.status || o.status === f.status) && (!f.area || (o.areas || []).includes(f.area)));
  const draw = () => {
    const list = filtered();
    $("#rec-count").textContent = `${list.length}건`;
    const box = $("#rec-list");
    $$("#view-seg button").forEach((b) => b.classList.toggle("on", b.dataset.v === f.view));
    if (!list.length) { box.innerHTML = `<div class="empty-mini">조건에 맞는 기록이 없어요.</div>`; return; }
    if (f.view === "card") {
      box.innerHTML = `<div class="card-grid">${list.map(obsCard).join("")}</div>`;
    } else {
      box.innerHTML = `<table class="tbl rec-tbl"><thead><tr><th>사진</th><th>날짜</th><th>어린이</th><th>상태</th><th>관찰 내용</th><th>메모</th><th>발달 영역</th></tr></thead><tbody>
        ${list.map((o) => `<tr class="obs-card" data-id="${o.id}"><td><img class="tthumb" src="${o.thumb || ""}" alt=""></td><td>${fmtDateTime(o.createdAt)}</td><td>${esc(o.childName)}</td><td>${statusBadge(o.status)}</td>
          <td>${esc(o.transcript) || '<span class="muted">-</span>'}</td><td>${o.memo ? "✔︎" : ""}</td><td>${esc((o.areas || []).join(", "))}</td></tr>`).join("")}</tbody></table>`;
    }
    $$(".obs-card", box).forEach((el) => {
      el.classList.toggle("sel", el.dataset.id === openId);
      el.onclick = () => openDetail(el.dataset.id, true);
    });
  };

  // ---------- 상세 패널 ----------
  const urls = [];
  const openDetail = async (id, force) => {
    const o = rows.find((r) => r.id === id);
    const panel = $("#detail");
    if (!o) { if (force) closeDetail(); return; }
    if (!force && panel.dataset.id === id) { // 실시간 변경: 상태 배지만 갱신
      const st = $(".d-status", panel);
      if (st) st.innerHTML = statusBadge(o.status);
      renderActions(o);
      return;
    }
    openId = id;
    $$(".obs-card").forEach((el) => el.classList.toggle("sel", el.dataset.id === id));
    panel.dataset.id = id;
    panel.hidden = false;
    $("#rec-layout").classList.add("open");
    const child = children.find((c) => c.id === o.childId);
    panel.innerHTML = `
      <div class="d-head"><div>${charBadge(child)} <b>${esc(o.childName)}</b> <span class="d-status">${statusBadge(o.status)}</span></div><button class="icon-btn" id="d-close" aria-label="닫기">✕</button></div>
      <div class="d-meta">${fmtDateTime(o.createdAt)}${o.durationSec ? ` · 녹음 ${o.durationSec}초` : ""}</div>
      <div class="d-photo"><img id="d-img" src="${o.thumb || ""}" alt="관찰 사진"><span class="d-loading" id="d-img-load">원본 불러오는 중…</span></div>
      ${o.audioFileId ? `<div class="d-audio"><audio id="d-audio" controls preload="none"></audio><span class="muted small" id="d-audio-load">음성 불러오는 중…</span></div>` : `<div class="muted small">녹음 없음</div>`}
      <div class="d-sec"><div class="d-label">받아쓰기 <small class="muted">(선생님만 수정 가능)</small></div>
        <textarea id="d-tr" rows="3" placeholder="받아쓰기 내용이 없어요">${esc(o.transcript)}</textarea>
        ${o.transcriptOriginal && o.transcriptOriginal !== o.transcript ? `<div class="orig">Gemini 원본: ${esc(o.transcriptOriginal)}</div>` : ""}
        <div class="row-btns"><button class="btn sm" id="d-tr-save">받아쓰기 저장</button>${o.audioFileId ? `<button class="btn ghost sm" id="d-retr">🎙 받아쓰기 다시 하기</button>` : ""}</div></div>
      <div class="d-sec"><div class="d-label">관찰 메모 ${o.memoAt ? `<small class="muted">· ${fmtDateTime(o.memoAt)}</small>` : ""}</div>
        <textarea id="d-memo" rows="3" placeholder="예: 날개 무늬를 세심히 관찰함">${esc(o.memo)}</textarea>
        <div class="row-btns"><button class="btn sm" id="d-memo-save">메모 저장</button></div></div>
      <div class="d-sec"><div class="d-label">발달 영역 <small class="muted">(누리과정)</small></div>
        <div class="chips">${AREAS.map((a) => `<label class="chip"><input type="checkbox" value="${a}" ${(o.areas || []).includes(a) ? "checked" : ""}><span>${a}</span></label>`).join("")}</div></div>
      <div class="d-actions" id="d-actions"></div>`;
    renderActions(o);
    $("#d-close").onclick = closeDetail;

    const upd = async (patch, msg) => {
      try { await ctx.store.updateObservation(o.id, patch); Object.assign(o, patch); toast(msg, "ok"); }
      catch (e) { toast("저장하지 못했어요: " + e.message, "error"); }
    };
    $("#d-tr-save").onclick = () => upd({ transcript: $("#d-tr").value.trim() }, "받아쓰기를 저장했어요.");
    $("#d-memo-save").onclick = async () => {
      await upd({ memo: $("#d-memo").value.trim(), memoAt: Date.now() }, "메모를 저장했어요.");
    };
    $$(".chips input", panel).forEach((cb) => (cb.onchange = () =>
      upd({ areas: $$(".chips input:checked", panel).map((x) => x.value) }, "발달 영역을 저장했어요.")));

    // 원본 사진·음성은 카드를 눌렀을 때 하나만 불러온다
    ctx.store.getFileBlob(o.photoFileId, o.classId).then((b) => {
      const u = URL.createObjectURL(b); urls.push(u);
      if (panel.dataset.id === id) { $("#d-img").src = u; $("#d-img-load").remove(); }
    }).catch((e) => { const l = $("#d-img-load"); if (l) l.textContent = "원본을 불러오지 못했어요 (" + e.message + ")"; });
    let audioBlob = null;
    if (o.audioFileId) {
      ctx.store.getFileBlob(o.audioFileId, o.classId).then((b) => {
        audioBlob = b;
        const u = URL.createObjectURL(b); urls.push(u);
        if (panel.dataset.id === id) { $("#d-audio").src = u; $("#d-audio-load").remove(); }
      }).catch((e) => { const l = $("#d-audio-load"); if (l) l.textContent = "음성을 불러오지 못했어요 (" + e.message + ")"; });
      $("#d-retr").onclick = async (e) => {
        e.target.disabled = true;
        e.target.textContent = "받아쓰는 중…";
        try {
          const b = audioBlob || (await ctx.store.getFileBlob(o.audioFileId, o.classId));
          const text = await ctx.store.transcribe(b, o.audioMimeType || b.type);
          $("#d-tr").value = text;
          await upd({ transcript: text, transcriptOriginal: text }, "받아쓰기를 다시 했어요.");
        } catch (err) { toast("받아쓰기 실패: " + err.message, "error"); }
        e.target.disabled = false;
        e.target.textContent = "🎙 받아쓰기 다시 하기";
      };
    }
  };

  const renderActions = (o) => {
    const box = $("#d-actions");
    if (!box) return;
    const b = [];
    if (o.status !== "published") b.push(`<button class="btn primary" data-s="published">✔︎ ${o.status === "hidden" ? "다시 게시" : "승인(게시)"}</button>`);
    if (o.status !== "hidden") b.push(`<button class="btn ghost" data-s="hidden">숨김</button>`);
    if (o.status === "published") b.push(`<button class="btn ghost" data-s="pending">승인 대기로</button>`);
    b.push(`<button class="btn danger" id="d-del">삭제</button>`);
    box.innerHTML = b.join("");
    $$("[data-s]", box).forEach((btn) => (btn.onclick = async () => {
      try { await ctx.store.updateObservation(o.id, { status: btn.dataset.s }); o.status = btn.dataset.s; toast(`'${STATUS_LABEL[o.status]}'(으)로 바꿨어요.`, "ok"); renderActions(o); $(".d-status").innerHTML = statusBadge(o.status); }
      catch (e) { toast("바꾸지 못했어요: " + e.message, "error"); }
    }));
    $("#d-del").onclick = async () => {
      if (!(await confirmBox("이 기록을 지울까요?\n사진·음성 파일도 함께 휴지통으로 옮깁니다.", "삭제", true))) return;
      try {
        await ctx.store.trashFiles([o.photoFileId, o.audioFileId], o.classId);
        await ctx.store.deleteObservation(o.id);
        toast("삭제했어요.", "ok");
        closeDetail();
      } catch (e) { toast("삭제하지 못했어요: " + e.message, "error"); }
    };
  };

  const closeDetail = () => {
    openId = null;
    const p = $("#detail");
    if (!p) return;
    p.hidden = true;
    p.dataset.id = "";
    $("#rec-layout").classList.remove("open");
    $$(".obs-card").forEach((el) => el.classList.remove("sel"));
  };

  // 필터
  $("#f-start").onchange = (e) => { f.start = e.target.value; subscribe(); };
  $("#f-end").onchange = (e) => { f.end = e.target.value; subscribe(); };
  $("#f-child").onchange = (e) => { f.childId = e.target.value; subscribe(); };
  $("#f-status").onchange = (e) => { f.status = e.target.value; draw(); };
  $("#f-area").onchange = (e) => { f.area = e.target.value; draw(); };
  $("#f-reset").onclick = () => {
    Object.assign(f, { start: "", end: "", childId: "", status: "", area: "" });
    ["#f-start", "#f-end", "#f-child", "#f-status", "#f-area"].forEach((s) => ($(s).value = ""));
    subscribe();
  };
  $$("#view-seg button").forEach((b) => (b.onclick = () => { f.view = b.dataset.v; localStorage.setItem("chalkak-view", f.view); draw(); }));
  $("#more").onclick = () => { f.limit += 100; subscribe(); };

  subscribe();
  return () => { unsub?.(); uC(); urls.forEach(URL.revokeObjectURL); };
}

// ================= 어린이 관리 (F2) =================
function pageChildren(main, ctx) {
  if (needClass(main, ctx)) return;
  const cls = ctx.currentClass();
  let children = [];
  let editId = null;

  main.innerHTML = `
    <header class="page-head"><h1>어린이 관리 <span class="muted">· ${esc(cls.name)}</span></h1></header>
    <div class="two-col">
      <section class="panel">
        <h2 id="form-title">아이 등록하기</h2>
        <form id="child-form">
          <label>이름 또는 별명<input name="name" required maxlength="20" placeholder="예: 김하늘"></label>
          <div class="field-label">캐릭터 <small class="muted">(한 반에서 같은 캐릭터는 한 아이만)</small></div>
          <div class="char-pick" id="char-pick"></div>
          <label class="check"><input type="checkbox" name="consent"> 보호자 동의 완료 <small class="muted">(동의서를 받은 뒤 체크)</small></label>
          <div class="row-btns"><button class="btn primary" type="submit" id="child-submit">등록</button><button class="btn ghost" type="button" id="child-cancel" hidden>취소</button></div>
        </form>
        <p class="muted small">생년월일·연락처는 받지 않아요. 동의가 안 된 아이는 어린이 모드에 나오지 않아요.</p>
      </section>
      <section class="panel"><h2>우리 반 아이들 <span class="muted" id="kid-n"></span></h2><div id="child-list"></div></section>
    </div>`;

  const form = $("#child-form");
  const drawPick = (selected) => {
    const used = new Set(children.filter((c) => c.id !== editId).map((c) => c.character));
    $("#char-pick").innerHTML = CHARACTERS.map((c) => `
      <label class="char-opt ${used.has(c.id) ? "used" : ""}" style="--c:${c.color}" title="${c.name}">
        <input type="radio" name="character" value="${c.id}" ${used.has(c.id) ? "disabled" : ""} ${selected === c.id ? "checked" : ""}>
        <span class="e">${c.emoji}</span><span class="n">${c.name}</span></label>`).join("");
  };
  const resetForm = () => {
    editId = null;
    form.reset();
    $("#form-title").textContent = "아이 등록하기";
    $("#child-submit").textContent = "등록";
    $("#child-cancel").hidden = true;
    drawPick();
  };
  $("#child-cancel").onclick = resetForm;

  const drawList = () => {
    $("#kid-n").textContent = `${children.length}명`;
    $("#child-list").innerHTML = children.length ? `<table class="tbl"><thead><tr><th></th><th>이름</th><th>보호자 동의</th><th>사용 중</th><th></th></tr></thead><tbody>
      ${children.map((c) => `<tr data-id="${c.id}">
        <td>${charBadge(c)}</td><td><b>${esc(c.name)}</b><br><small class="muted">${charOf(c.character).name}</small></td>
        <td><label class="switch"><input type="checkbox" data-f="consent" ${c.consent ? "checked" : ""}><i></i></label></td>
        <td><label class="switch"><input type="checkbox" data-f="active" ${c.active ? "checked" : ""}><i></i></label></td>
        <td class="nowrap"><button class="btn ghost sm" data-a="edit">수정</button> <button class="btn ghost sm danger-t" data-a="del">삭제</button></td></tr>`).join("")}
      </tbody></table>` : `<div class="empty-mini">아직 등록된 아이가 없어요.</div>`;
    $$("#child-list tr[data-id]").forEach((tr) => {
      const c = children.find((x) => x.id === tr.dataset.id);
      $$("input[data-f]", tr).forEach((cb) => (cb.onchange = () => ctx.store.updateChild(c.id, { [cb.dataset.f]: cb.checked }).catch((e) => toast(e.message, "error"))));
      $('[data-a="edit"]', tr).onclick = () => {
        editId = c.id;
        form.name.value = c.name;
        form.consent.checked = !!c.consent;
        $("#form-title").textContent = `${c.name} 수정하기`;
        $("#child-submit").textContent = "수정 저장";
        $("#child-cancel").hidden = false;
        drawPick(c.character);
        form.name.focus();
      };
      $('[data-a="del"]', tr).onclick = () => deleteChild(c);
    });
  };

  const deleteChild = async (c) => {
    const obs = await ctx.store.getObservations({ classId: cls.id, childId: c.id });
    const ok = await confirmBox(`${c.name}을(를) 지울까요?\n\n이 아이의 관찰 기록 ${obs.length}건과 사진·음성 파일도 모두 지웁니다. (보호자 삭제 요청 처리)\n되돌릴 수 없어요.`, "모두 삭제", true);
    if (!ok) return;
    try {
      await ctx.store.trashFiles(obs.flatMap((o) => [o.photoFileId, o.audioFileId]), cls.id);
      for (const o of obs) await ctx.store.deleteObservation(o.id);
      await ctx.store.deleteChild(c.id);
      toast(`${c.name}의 정보와 기록을 모두 지웠어요.`, "ok");
      if (editId === c.id) resetForm();
    } catch (e) { toast("삭제 중 문제가 생겼어요: " + e.message, "error"); }
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const name = form.name.value.trim();
    const character = form.character.value;
    if (!character) return toast("캐릭터를 골라 주세요.", "error");
    if (children.some((c) => c.character === character && c.id !== editId)) return toast("이미 다른 아이가 쓰는 캐릭터예요.", "error");
    const data = { name, character, color: charOf(character).color, consent: form.consent.checked };
    try {
      if (editId) { await ctx.store.updateChild(editId, data); toast("수정했어요.", "ok"); }
      else { await ctx.store.addChild({ classId: cls.id, ...data, active: true, createdAt: Date.now() }); toast(`${name}을(를) 등록했어요.`, "ok"); }
      resetForm();
    } catch (err) { toast("저장하지 못했어요: " + err.message, "error"); }
  };

  const unsub = ctx.store.watchChildren(cls.id, (list) => {
    children = list;
    drawList();
    drawPick(form.character?.value);
  });
  return unsub;
}

// ================= 반 관리 =================
function pageClasses(main, ctx) {
  const myUid = ctx.user.uid;
  const draw = () => {
    main.innerHTML = `
      <header class="page-head"><h1>반 관리</h1></header>
      <div class="two-col">
        <section class="panel"><h2>새 반 만들기</h2>
          <form id="class-form" class="inline-form"><input name="name" required maxlength="20" placeholder="예: 햇살반"><button class="btn primary">만들기</button></form>
          <div class="my-uid"><div class="field-label">내 사용자 ID (uid)</div><code>${esc(myUid)}</code> <button class="btn ghost sm" id="copy-uid">복사</button>
          <p class="muted small">함께 담당할 선생님은 이 ID를 서로 알려 주고, 아래 '담당 선생님'에 추가하세요.</p></div>
        </section>
        <section class="panel"><h2>내 반 <span class="muted">${ctx.classes.length}개</span></h2>
          ${ctx.classes.length ? ctx.classes.map((c) => `
            <div class="class-row" data-id="${c.id}">
              <div class="cr-head"><input class="cr-name" value="${esc(c.name)}" maxlength="20"><button class="btn sm" data-a="save">저장</button><button class="btn ghost sm danger-t" data-a="del">삭제</button></div>
              <label class="small">담당 선생님 uid <span class="muted">(쉼표로 구분, 내 uid는 꼭 포함)</span><input class="cr-teachers" value="${esc((c.teacherIds || []).join(", "))}"></label>
            </div>`).join("") : `<div class="empty-mini">아직 반이 없어요.</div>`}
        </section>
      </div>`;
    $("#copy-uid").onclick = () => navigator.clipboard?.writeText(myUid).then(() => toast("복사했어요.", "ok"));
    $("#class-form").onsubmit = async (e) => {
      e.preventDefault();
      const name = e.target.name.value.trim();
      try {
        const id = await ctx.store.addClass({ name, teacherIds: [myUid], createdAt: Date.now() });
        ctx.setClass(id);
        toast(`'${name}'을(를) 만들었어요. 이제 아이들을 등록해 주세요.`, "ok");
      } catch (err) { toast("만들지 못했어요: " + err.message, "error"); }
    };
    $$(".class-row").forEach((row) => {
      const id = row.dataset.id;
      $('[data-a="save"]', row).onclick = async () => {
        const ids = [...new Set($(".cr-teachers", row).value.split(",").map((s) => s.trim()).filter(Boolean))];
        if (!ids.includes(myUid)) return toast("내 uid를 빼면 이 반에 다시 들어올 수 없어요.", "error");
        try { await ctx.store.updateClass(id, { name: $(".cr-name", row).value.trim(), teacherIds: ids }); toast("저장했어요.", "ok"); }
        catch (e) { toast("저장하지 못했어요: " + e.message, "error"); }
      };
      $('[data-a="del"]', row).onclick = async () => {
        const c = ctx.classes.find((x) => x.id === id);
        if (!(await confirmBox(`'${c.name}' 반을 지울까요?\n반에 속한 아이·기록은 자동으로 지워지지 않으니, 먼저 어린이 관리에서 정리해 주세요.`, "반 삭제", true))) return;
        try { await ctx.store.deleteClass(id); toast("지웠어요.", "ok"); } catch (e) { toast(e.message, "error"); }
      };
    });
  };
  draw();
  return ctx.on("classes", draw);
}

// ================= 엑셀 다운로드 (F11) =================
function loadSheetJS() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
    s.onload = () => res(window.XLSX);
    s.onerror = () => rej(new Error("엑셀 도구(SheetJS)를 불러오지 못했어요. 인터넷 연결을 확인해 주세요."));
    document.head.appendChild(s);
  });
}

function pageExcel(main, ctx) {
  if (needClass(main, ctx)) return;
  const today = new Date();
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  main.innerHTML = `
    <header class="page-head"><h1>엑셀 다운로드</h1></header>
    <section class="panel narrow">
      <form id="xl-form" class="grid-form">
        <label>시작일<input type="date" name="start" value="${fmtDate(first.getTime())}" required></label>
        <label>종료일<input type="date" name="end" value="${fmtDate(today.getTime())}" required></label>
        <label>반<select name="cls"><option value="__all">내 반 전체</option>${ctx.classes.map((c) => `<option value="${c.id}" ${c.id === ctx.classId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
        <label>어린이<select name="child"><option value="">전체</option></select></label>
        <label>상태<select name="status"><option value="">전체</option>${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
        <label class="check"><input type="checkbox" name="mask"> 이름 가리기 (김OO)</label>
        <button class="btn primary wide" id="xl-go">📥 .xlsx 내려받기</button>
      </form>
      <p class="muted small">사진·음성 링크는 Drive 폴더를 공유받은 선생님 Google 계정으로만 열려요. 엑셀 안에 사진 자체는 넣지 않아요.</p>
    </section>`;
  const form = $("#xl-form");
  let unsubKids = null;
  const loadKids = () => {
    unsubKids?.();
    const sel = form.child;
    if (form.cls.value === "__all") { sel.innerHTML = `<option value="">전체</option>`; sel.disabled = true; return; }
    sel.disabled = false;
    unsubKids = ctx.store.watchChildren(form.cls.value, (list) => {
      sel.innerHTML = `<option value="">전체</option>` + list.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
    });
  };
  form.cls.onchange = loadKids;
  loadKids();

  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = $("#xl-go");
    btn.disabled = true;
    btn.textContent = "만드는 중…";
    try {
      const XLSX = await loadSheetJS();
      const start = dateInputToMs(form.start.value), end = dateInputToMs(form.end.value, true);
      const classes = form.cls.value === "__all" ? ctx.classes : ctx.classes.filter((c) => c.id === form.cls.value);
      const mask = form.mask.checked;
      const maskName = (n) => (mask && n ? n[0] + "O".repeat(Math.max(1, n.length - 1)) : n);
      const rows = [];
      for (const c of classes) {
        const list = await ctx.store.getObservations({ classId: c.id, childId: form.child.value || null, start, end });
        for (const o of list) {
          if (form.status.value && o.status !== form.status.value) continue;
          rows.push({
            날짜: fmtDateTime(o.createdAt), 반: c.name, 어린이: maskName(o.childName), 상태: STATUS_LABEL[o.status] || o.status,
            "관찰 내용": o.transcript || "", "선생님 메모": o.memo || "", "발달 영역": (o.areas || []).join(", "),
            "사진 링크": ctx.store.fileLink(o.photoFileId), "음성 링크": ctx.store.fileLink(o.audioFileId),
            _t: o.createdAt,
          });
        }
      }
      rows.sort((a, b) => a._t - b._t).forEach((r) => delete r._t);
      if (!rows.length) { toast("고른 기간에 기록이 없어요.", "error"); return; }
      const ws = XLSX.utils.json_to_sheet(rows);
      ws["!cols"] = [16, 10, 10, 10, 40, 40, 24, 45, 45].map((w) => ({ wch: w }));
      rows.forEach((r, i) => {
        ["H", "I"].forEach((col, k) => {
          const link = k ? r["음성 링크"] : r["사진 링크"];
          if (link) ws[`${col}${i + 2}`].l = { Target: link };
        });
      });
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "관찰기록");
      const clsName = classes.length === 1 ? classes[0].name : "전체반";
      XLSX.writeFile(wb, `찰칵_관찰기록_${clsName}_${form.start.value}~${form.end.value}.xlsx`);
      toast(`${rows.length}건을 내려받았어요.`, "ok");
    } catch (err) {
      toast(err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "📥 .xlsx 내려받기";
    }
  };
  return () => unsubKids?.();
}

// ================= 설정 (PIN, 보관 기간) =================
function pageSettings(main, ctx) {
  const t = ctx.teacher || {};
  const cls = ctx.currentClass();
  const store = ctx.store;
  main.innerHTML = `
    <header class="page-head"><h1>설정</h1></header>
    <div class="two-col">
      <section class="panel"><h2>선생님 정보</h2>
        <form id="name-form" class="inline-form"><input name="name" value="${esc(t.name)}" required maxlength="20"><button class="btn">저장</button></form>
        <p class="muted small">${esc(ctx.user.email)} · uid <code>${esc(ctx.user.uid)}</code></p>
      </section>
      <section class="panel"><h2>어린이 모드 PIN ${t.pinHash ? '<span class="badge st-published">설정됨</span>' : '<span class="badge st-pending">미설정</span>'}</h2>
        <form id="pin-form" class="grid-form">
          <label>새 PIN (숫자 4자리)<input name="p1" inputmode="numeric" pattern="\\d{4}" maxlength="4" required type="password"></label>
          <label>한 번 더<input name="p2" inputmode="numeric" pattern="\\d{4}" maxlength="4" required type="password"></label>
          <button class="btn primary">PIN 저장</button>
        </form>
        <p class="muted small">어린이 모드를 나갈 때 자물쇠를 3초 누른 뒤 입력해요. PIN은 암호화(해시)해서 저장합니다.</p>
      </section>
      <section class="panel"><h2>보관 기간</h2>
        <form id="ret-form" class="inline-form"><span>학년도 종료(2월 말) 후</span>
          <select name="y">${[1, 2, 3, 5].map((y) => `<option value="${y}" ${(t.retentionYears || 1) === y ? "selected" : ""}>${y}년</option>`).join("")}</select><button class="btn">저장</button></form>
        ${cls ? `<button class="btn ghost" id="find-old">'${esc(cls.name)}'에서 기간 지난 기록 찾기</button><div id="old-result"></div>` : ""}
        <p class="muted small">기간은 원 내부 지침과 교육청 안내에 맞춰 정해 주세요.</p>
      </section>
      <section class="panel"><h2>음성 안내 미리 듣기</h2>
        <div class="voice-list">${Object.entries(LINES).map(([k, v]) => `<button class="btn ghost sm" data-k="${k}" title="audio/${k}.mp3">🔊 ${esc(v)}</button>`).join("")}</div>
        <p class="muted small"><code>public/audio/키.mp3</code> 파일을 넣으면 그 녹음이 나오고, 없으면 기기 음성으로 읽어요. (버튼에 마우스를 올리면 파일 이름이 보여요)</p>
      </section>
      <section class="panel"><h2>앱 정보</h2>
        <p>저장 방식: <b>${store.mode === "demo" ? "데모 모드 (이 브라우저 안)" : store.useDrive ? "Firebase + Apps Script(Google Drive)" : "Firebase (사진·음성을 Firestore에 직접 저장하는 실습 방식)"}</b></p>
        ${store.mode === "demo" ? `<button class="btn danger" id="demo-reset">데모 데이터 모두 지우기</button>` : ""}
      </section>
    </div>`;

  $("#name-form").onsubmit = async (e) => {
    e.preventDefault();
    await store.setTeacher(ctx.user.uid, { name: e.target.name.value.trim() });
    await ctx.refreshTeacher();
    toast("저장했어요.", "ok");
    $(".me b").textContent = ctx.teacher.name;
  };
  $("#pin-form").onsubmit = async (e) => {
    e.preventDefault();
    const { p1, p2 } = e.target;
    if (!/^\d{4}$/.test(p1.value)) return toast("숫자 4자리로 정해 주세요.", "error");
    if (p1.value !== p2.value) return toast("두 PIN이 달라요.", "error");
    await store.setTeacher(ctx.user.uid, { pinHash: await sha256(`${ctx.user.uid}:${p1.value}`) });
    await ctx.refreshTeacher();
    toast("PIN을 저장했어요.", "ok");
    e.target.reset();
    pageSettings(main, ctx);
  };
  $("#ret-form").onsubmit = async (e) => {
    e.preventDefault();
    await store.setTeacher(ctx.user.uid, { retentionYears: Number(e.target.y.value) });
    await ctx.refreshTeacher();
    toast("보관 기간을 저장했어요.", "ok");
  };
  $$(".voice-list button").forEach((b) => (b.onclick = () => say(b.dataset.k)));
  $("#demo-reset")?.addEventListener("click", async () => {
    if (!(await confirmBox("데모 데이터를 모두 지울까요?", "모두 지우기", true))) return;
    localStorage.removeItem("chalkak-demo-db");
    indexedDB.deleteDatabase("chalkak-demo-files");
    location.reload();
  });

  $("#find-old")?.addEventListener("click", async () => {
    const years = ctx.teacher.retentionYears || 1;
    // 기록이 속한 학년도(3월~다음 해 2월)가 끝난 뒤 years년이 지나면 보관 기간 만료
    const expiry = (ms) => {
      const d = new Date(ms);
      const endYear = d.getMonth() >= 2 ? d.getFullYear() + 1 : d.getFullYear();
      return new Date(endYear + years, 2, 1).getTime();
    };
    const now = Date.now();
    const list = (await store.getObservations({ classId: cls.id, end: now - years * 365 * 864e5 })).filter((o) => expiry(o.createdAt) <= now);
    const box = $("#old-result");
    if (!list.length) { box.innerHTML = `<p class="ok-text">기간이 지난 기록이 없어요. 👍</p>`; return; }
    box.innerHTML = `<p>기간이 지난 기록 <b>${list.length}건</b> (${fmtDate(list.at(-1).createdAt)} ~ ${fmtDate(list[0].createdAt)})</p><button class="btn danger sm" id="del-old">모두 삭제</button>`;
    $("#del-old").onclick = async () => {
      if (!(await confirmBox(`${list.length}건과 사진·음성 파일을 지울까요? 먼저 엑셀로 내려받아 두는 것을 권해요.`, "삭제", true))) return;
      try {
        await store.trashFiles(list.flatMap((o) => [o.photoFileId, o.audioFileId]), cls.id);
        for (const o of list) await store.deleteObservation(o.id);
        box.innerHTML = `<p class="ok-text">${list.length}건을 지웠어요.</p>`;
      } catch (e) { toast(e.message, "error"); }
    };
  });
}
