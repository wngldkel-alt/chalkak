// 어린이 모드: 친구 고르기 → 찍기 → 말하기 → 확인 → 올리기 → 칭찬 (+ 내 관찰장, PIN 잠금)
import { $, $$, h, esc, sha256, charOf, toast } from "./util.js";
import { compressPhoto, Recorder } from "./media.js";
import { say, tts, ding, pop, stopVoice } from "./voice.js";
import { pending, uploadRecord } from "./upload.js";

const RING = 2 * Math.PI * 54; // 진행 원 둘레

export function startKid(ctx, classId) {
  const { store } = ctx;
  const root = h(`<div id="kid" class="kid"></div>`);
  document.body.appendChild(root);
  document.body.classList.add("kid-on");
  document.getElementById("toasts")?.remove();

  let kids = [];
  let screen = "pick";
  let child = null;
  let shot = null;      // { photo, thumb, url }
  let voice = null;     // { blob, mimeType, durationSec, url }
  let recorder = null;
  let draft = null;
  let unsubBook = null;
  let busy = false;
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const className = () => ctx.classes.find((c) => c.id === classId)?.name || "";

  // 뒤로 가기 버튼으로 나가지 못하게
  history.pushState({ kid: 1 }, "");
  const onPop = () => history.pushState({ kid: 1 }, "");
  window.addEventListener("popstate", onPop);

  pending.clearDrafts();
  const unsubKids = store.watchChildren(classId, (list) => {
    kids = list.filter((c) => c.active && c.consent);
    if (screen === "pick") renderPick(false);
  });

  // ---------- 공통 틀 ----------
  function frame(cls, body, { home = true, onHome = goPick } = {}) {
    root.className = `kid k-${cls}`;
    root.innerHTML = `
      <div class="k-top">
        ${home ? `<button class="k-icon" id="k-home" aria-label="처음으로">🏠</button>` : `<div class="k-classname">🌿 ${esc(className())}</div>`}
        ${child && home ? `<div class="k-me" style="background:${charOf(child.character).color}">${charOf(child.character).emoji} ${esc(child.name)}</div>` : "<span></span>"}
        <button class="k-lock" id="k-lock" aria-label="선생님 잠금"><svg viewBox="0 0 40 40"><circle class="lk-ring" cx="20" cy="20" r="18"/></svg><span>🔒</span></button>
      </div>
      <div class="k-body">${body}</div>`;
    $("#k-home")?.addEventListener("click", () => { pop(); onHome(); });
    bindLock($("#k-lock"));
    $$("button", root).forEach((b) => b.addEventListener("pointerdown", () => b.classList.add("pressed")));
    $$("button", root).forEach((b) => ["pointerup", "pointerleave"].forEach((ev) => b.addEventListener(ev, () => b.classList.remove("pressed"))));
  }

  function resetObservation() {
    recorder?.cancel();
    recorder = null;
    if (shot?.url) URL.revokeObjectURL(shot.url);
    if (voice?.url) URL.revokeObjectURL(voice.url);
    shot = voice = null;
    if (draft && !draft.ready) pending.remove(draft.localId);
    draft = null;
  }

  function goPick() {
    resetObservation();
    unsubBook?.(); unsubBook = null;
    child = null;
    renderPick(false);
  }

  // ---------- 1. 친구 고르기 ----------
  function renderPick(speak = true) {
    screen = "pick";
    frame("pick", `
      <div class="k-hint">👆 <span>내 얼굴을 찾아 눌러줘</span></div>
      <div class="k-grid">${kids.length ? kids.map((c) => `
        <button class="k-card" data-id="${c.id}" style="--c:${charOf(c.character).color}">
          <span class="k-emoji">${charOf(c.character).emoji}</span><span class="k-name">${esc(c.name)}</span></button>`).join("")
        : `<div class="k-empty">🧒<br><small>선생님이 아직 친구를 등록하지 않았어요<br>(보호자 동의가 된 아이만 보여요)</small></div>`}</div>`, { home: false });
    $$(".k-card", root).forEach((b) => (b.onclick = () => {
      pop();
      child = kids.find((c) => c.id === b.dataset.id);
      tts(child.name);
      b.classList.add("chosen");
      later(() => renderObserve(true), 450);
    }));
    if (speak) say("pickMe");
  }

  // ---------- 2. 찍기 + 말하기 ----------
  function renderObserve(speak) {
    screen = "observe";
    const steps = `<div class="k-steps"><span class="${shot ? "done" : "now"}">📷</span><i></i><span class="${shot ? "now" : ""}">🎤</span><i></i><span>✅</span></div>`;
    if (!shot) {
      frame("observe", `${steps}
        <label class="k-big k-camera" id="k-cam" role="button" aria-label="사진 찍기">
          <input type="file" accept="image/*" capture="environment" hidden id="k-file">
          <span class="k-big-ico">📷</span></label>
        <button class="k-sub k-bookbtn" id="k-book" aria-label="내 관찰장">📒</button>`);
      $("#k-cam").addEventListener("click", () => pop());
      $("#k-file").onchange = onPhoto;
      $("#k-book").onclick = () => { pop(); renderBook(); };
      if (speak) say("takePhoto");
      return;
    }
    frame("observe", `${steps}
      <div class="k-photo-wrap"><img class="k-photo" src="${shot.url}" alt="">
        <button class="k-mini red" id="k-retake" aria-label="다시 찍기">↺</button></div>
      <button class="k-big k-mic" id="k-mic" aria-label="말하기">
        <svg class="k-ring" viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" class="bg"/><circle cx="60" cy="60" r="54" class="fg" id="k-ring-fg" style="stroke-dasharray:${RING};stroke-dashoffset:${RING}"/></svg>
        <span class="k-big-ico">🎤</span></button>
      <div class="k-timer" id="k-timer" hidden></div>
      <button class="k-sub k-skip" id="k-skip" aria-label="말하지 않고 넘어가기">⏭️</button>`);
    $("#k-retake").onclick = () => { pop(); resetObservation(); renderObserve(false); say("retryPhoto"); };
    $("#k-mic").onclick = toggleRecord;
    $("#k-skip").onclick = () => { pop(); voice = null; renderConfirm(); };
    if (speak) say("speak");
  }

  async function onPhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const cam = $("#k-cam");
    cam?.classList.add("loading");
    try {
      const { photo, thumb } = await compressPhoto(file);
      shot = { photo, thumb, url: URL.createObjectURL(photo) };
      ding();
      renderObserve(true);
    } catch (err) {
      console.error(err);
      cam?.classList.remove("loading");
      bubble("🔁📷");
      say("retryPhoto");
    }
  }

  async function toggleRecord() {
    if (busy) return;
    if (!recorder) {
      busy = true;
      pop();
      stopVoice();
      recorder = new Recorder({
        maxSec: 30,
        onTick: (sec) => {
          const fg = $("#k-ring-fg");
          if (fg) fg.style.strokeDashoffset = String(RING * (1 - Math.min(1, sec / 30)));
          const t = $("#k-timer");
          if (t) t.innerHTML = "●".repeat(Math.max(0, Math.ceil((30 - sec) / 6))) + "<span>" + "○".repeat(5 - Math.max(0, Math.ceil((30 - sec) / 6))) + "</span>";
        },
        onAutoStop: () => finishRecord(),
      });
      try {
        await recorder.start();
        $("#k-mic").classList.add("recording");
        $("#k-timer").hidden = false;
        $("#k-skip").hidden = true;
      } catch (err) {
        console.warn(err);
        recorder = null;
        showPermissionHelp("마이크");
      }
      busy = false;
    } else {
      finishRecord();
    }
  }

  async function finishRecord() {
    if (!recorder || busy) return;
    busy = true;
    const r = recorder;
    recorder = null;
    const res = await r.stop();
    busy = false;
    $("#k-mic")?.classList.remove("recording");
    if (res.durationSec < 1 || res.peak < 0.04 || res.blob.size < 1000) {
      renderObserve(false);
      bubble("🔁🎤");
      say("retrySpeak");
      return;
    }
    voice = { ...res, url: URL.createObjectURL(res.blob) };
    pop();
    renderConfirm();
  }

  // ---------- 3. 확인 ----------
  async function renderConfirm() {
    screen = "confirm";
    frame("confirm", `
      <img class="k-photo big" src="${shot.url}" alt="">
      ${voice ? `<button class="k-play" id="k-play" aria-label="내 목소리 듣기">🔊</button>` : ""}
      <div class="k-bubble-text" id="k-tr">${voice ? `<span class="dots"><i></i><i></i><i></i></span>` : "📷"}</div>
      <div class="k-yesno">
        <button class="k-round red" id="k-no" aria-label="다시 하기">✖</button>
        <button class="k-round green" id="k-yes" aria-label="올리기" disabled>✔</button>
      </div>`);
    $("#k-play")?.addEventListener("click", () => { stopVoice(); new Audio(voice.url).play(); });
    $("#k-no").onclick = () => { pop(); resetObservation(); renderObserve(false); say("takePhoto"); };
    $("#k-yes").onclick = doUpload;

    // 올리기 전에 기기 안에 임시 저장
    draft = await pending.save({
      ready: false, classId, className: className(), childId: child.id, childName: child.name,
      photo: shot.photo, thumb: shot.thumb,
      audio: voice?.blob || null, audioMimeType: voice?.mimeType || "", durationSec: voice?.durationSec || 0,
      transcript: "", createdAt: Date.now(),
    });

    if (voice) {
      say("thinking");
      let text = "";
      try { text = await store.transcribe(voice.blob, voice.mimeType); }
      catch (err) { console.warn("받아쓰기 실패", err); }
      if (screen !== "confirm") return;
      draft.transcript = text;
      await pending.save(draft);
      const box = $("#k-tr");
      box.innerHTML = text ? esc(text) : "🎤";
      box.classList.toggle("has-text", !!text);
      if (text) await tts(text);
    }
    if (screen !== "confirm") return;
    $("#k-yes").disabled = false;
    $("#k-yes").classList.add("bounce");
    say("askUpload");
  }

  // ---------- 4. 올리기 ----------
  async function doUpload() {
    if (!draft) return;
    pop();
    screen = "sending";
    const rec = draft;
    rec.ready = true;
    await pending.save(rec);
    draft = null;
    frame("sending", `<div class="k-fly">🕊️</div><div class="k-dots"><i></i><i></i><i></i></div>`, { home: false });
    say("sending");
    const ok = await uploadRecord(store, rec, { onRetry: (n) => n === 1 && say("waitRetry") });
    if (ok) renderDone();
    else renderFailed();
  }

  function renderDone() {
    screen = "done";
    if (shot?.url) URL.revokeObjectURL(shot.url);
    if (voice?.url) URL.revokeObjectURL(voice.url);
    shot = voice = null;
    frame("done", `<div class="k-star">⭐</div><div class="k-confetti">${"🌸🍃✨🌼🦋".repeat(3).split("").filter((x) => x.trim()).map((e, i) => `<span style="--i:${i}">${e}</span>`).join("")}</div>`, { home: false });
    ding();
    later(() => say("great"), 500);
    later(goPick, 2800);
  }

  function renderFailed() {
    screen = "failed";
    shot = voice = null;
    frame("failed", `<div class="k-big-emoji">📮</div><div class="k-hint">🙋 선생님</div>`, { home: false });
    say("failed");
    later(goPick, 3500);
  }

  // ---------- 내 관찰장 ----------
  function renderBook() {
    screen = "book";
    const back = () => { unsubBook?.(); unsubBook = null; renderObserve(true); };
    frame("book", `<div class="k-book-title">📒 ${esc(child.name)}</div><div class="k-book-grid" id="k-book-grid"><div class="k-dots"><i></i><i></i><i></i></div></div>`, { onHome: back });
    say("myBook");
    let first = true;
    unsubBook = store.watchObservations({ classId, childId: child.id, limit: 60 }, (list) => {
      if (screen !== "book") return;
      const mine = list.filter((o) => o.status !== "hidden");
      const grid = $("#k-book-grid");
      grid.innerHTML = mine.length ? mine.map((o) => `
        <button class="k-book-card" data-id="${o.id}"><img src="${o.thumb}" alt="">
          <span class="k-tag">${o.status === "published" ? "⭐" : "⏳"}</span>${o.audioFileId ? '<span class="k-snd">🔊</span>' : ""}</button>`).join("")
        : `<div class="k-empty">📷❓</div>`;
      if (!mine.length && first) say("empty");
      first = false;
      $$(".k-book-card", grid).forEach((b) => (b.onclick = () => openBookItem(mine.find((o) => o.id === b.dataset.id))));
    });
  }

  async function openBookItem(o) {
    pop();
    const ov = h(`<div class="k-overlay"><img src="${o.thumb}" alt=""><div class="k-dots" ${o.audioFileId ? "" : "hidden"}><i></i><i></i><i></i></div><button class="k-round red sm" aria-label="닫기">✖</button></div>`);
    root.appendChild(ov);
    let audio = null;
    const urls = [];
    ov.querySelector("button").onclick = () => { audio?.pause(); urls.forEach(URL.revokeObjectURL); ov.remove(); };
    store.getFileBlob(o.photoFileId, classId).then((b) => { const u = URL.createObjectURL(b); urls.push(u); ov.querySelector("img").src = u; }).catch(() => {});
    if (o.audioFileId) {
      try {
        const b = await store.getFileBlob(o.audioFileId, classId);
        const u = URL.createObjectURL(b); urls.push(u);
        ov.querySelector(".k-dots").hidden = true;
        stopVoice();
        audio = new Audio(u);
        audio.play().catch(() => {});
      } catch { ov.querySelector(".k-dots").hidden = true; }
    }
  }

  // ---------- 말풍선, 권한 안내 ----------
  function bubble(emoji) {
    const b = h(`<div class="k-pop">${emoji}</div>`);
    root.appendChild(b);
    setTimeout(() => b.remove(), 1800);
  }

  function showPermissionHelp(what) {
    const ov = h(`<div class="k-overlay help">
      <div class="k-big-emoji">🙋</div>
      <div class="teacher-help"><b>선생님께</b> ${what} 권한이 꺼져 있어요.<br>
        · iPhone/iPad: 설정 → Safari → ${what} → 허용 (또는 주소창 'ᴀA' → 웹 사이트 설정)<br>
        · Android Chrome: 주소창 왼쪽 아이콘 → 권한 → ${what} 허용<br>
        · 카카오톡 안 브라우저라면 Safari·Chrome으로 열어 주세요. 바꾼 뒤 새로고침하세요.</div>
      <button class="k-round green sm" aria-label="닫기">✔</button></div>`);
    root.appendChild(ov);
    ov.querySelector("button").onclick = () => ov.remove();
    say("callTeacher");
  }

  // ---------- 자물쇠: 3초 길게 누르기 → PIN ----------
  function bindLock(btn) {
    let t = null;
    const start = (e) => {
      e.preventDefault();
      btn.classList.add("holding");
      t = setTimeout(() => { btn.classList.remove("holding"); openPin(); }, 3000);
    };
    const cancel = () => { clearTimeout(t); btn.classList.remove("holding"); };
    btn.addEventListener("pointerdown", start);
    ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => btn.addEventListener(ev, cancel));
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  async function openPin() {
    const teacher = await ctx.refreshTeacher().catch(() => ctx.teacher);
    let code = "";
    const ov = h(`<div class="pin-bg"><div class="pin-box">
      <div class="pin-title">선생님 PIN</div><div class="pin-dots">${"<i></i>".repeat(4)}</div>
      <div class="pin-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, "취소", 0, "⌫"].map((k) => `<button data-k="${k}">${k}</button>`).join("")}</div></div></div>`);
    document.body.appendChild(ov);
    const dots = $$(".pin-dots i", ov);
    const paint = () => dots.forEach((d, i) => d.classList.toggle("on", i < code.length));
    $$(".pin-pad button", ov).forEach((b) => (b.onclick = async () => {
      const k = b.dataset.k;
      if (k === "취소") return ov.remove();
      if (k === "⌫") { code = code.slice(0, -1); return paint(); }
      if (code.length >= 4) return;
      code += k;
      paint();
      if (code.length === 4) {
        const hash = await sha256(`${ctx.user.uid}:${code}`);
        if (hash === teacher?.pinHash) { ov.remove(); exit(); }
        else { $(".pin-box", ov).classList.add("shake"); setTimeout(() => { $(".pin-box", ov)?.classList.remove("shake"); code = ""; paint(); }, 500); }
      }
    }));
  }

  function exit() {
    resetObservation();
    stopVoice();
    timers.forEach(clearTimeout);
    unsubKids?.();
    unsubBook?.();
    window.removeEventListener("popstate", onPop);
    root.remove();
    document.body.classList.remove("kid-on");
    localStorage.removeItem("chalkak-kidmode");
    toast("어린이 모드를 나왔어요.", "ok");
    location.hash = "#dashboard";
    ctx.showTeacher();
  }

  renderPick(true);
}
