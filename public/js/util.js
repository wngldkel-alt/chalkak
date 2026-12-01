// 공통 도우미 함수
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function h(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const pad = (n) => String(n).padStart(2, "0");
export function fmtDate(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function fmtDateTime(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  return `${fmtDate(ms)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function dateInputToMs(v, endOfDay = false) {
  if (!v) return null;
  const [y, m, d] = v.split("-").map(Number);
  return endOfDay ? new Date(y, m - 1, d, 23, 59, 59, 999).getTime() : new Date(y, m - 1, d).getTime();
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const uid8 = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] || "");
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
export function base64ToBlob(b64, mime) {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
export const baseMime = (m) => String(m || "").split(";")[0].trim();

export function toast(msg, type = "info") {
  let box = $("#toasts");
  if (!box) {
    box = h('<div id="toasts"></div>');
    document.body.appendChild(box);
  }
  const t = h(`<div class="toast ${type}">${esc(msg)}</div>`);
  box.appendChild(t);
  setTimeout(() => t.classList.add("out"), 2600);
  setTimeout(() => t.remove(), 3000);
}

export function confirmBox(message, okText = "확인", danger = false) {
  return new Promise((res) => {
    const m = h(`<div class="modal-bg"><div class="modal">
      <p>${esc(message).replace(/\n/g, "<br>")}</p>
      <div class="modal-actions"><button class="btn ghost" data-v="0">취소</button>
      <button class="btn ${danger ? "danger" : "primary"}" data-v="1">${esc(okText)}</button></div></div></div>`);
    m.addEventListener("click", (e) => {
      const v = e.target.dataset?.v;
      if (v !== undefined) { m.remove(); res(v === "1"); }
    });
    document.body.appendChild(m);
  });
}

// 아주 작은 IndexedDB 도우미 (키-값 저장소 하나)
export function idb(dbName, storeName) {
  const ready = new Promise((res, rej) => {
    const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(storeName);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const run = async (mode, fn) => {
    const db = await ready;
    return new Promise((res, rej) => {
      const tx = db.transaction(storeName, mode);
      const req = fn(tx.objectStore(storeName));
      tx.oncomplete = () => res(req ? req.result : undefined);
      tx.onerror = () => rej(tx.error);
    });
  };
  return {
    get: (k) => run("readonly", (s) => s.get(k)),
    set: (k, v) => run("readwrite", (s) => s.put(v, k)),
    del: (k) => run("readwrite", (s) => s.delete(k)),
    all: () => run("readonly", (s) => s.getAll()),
  };
}

// 캐릭터 16개 (한 반에서 같은 캐릭터는 한 아이만)
export const CHARACTERS = [
  { id: "ladybug", emoji: "🐞", name: "무당벌레", color: "#F9C6D3" },
  { id: "butterfly", emoji: "🦋", name: "나비", color: "#C9DDFB" },
  { id: "bee", emoji: "🐝", name: "꿀벌", color: "#FFE7A0" },
  { id: "ant", emoji: "🐜", name: "개미", color: "#E6D3C3" },
  { id: "snail", emoji: "🐌", name: "달팽이", color: "#F6DDB8" },
  { id: "caterpillar", emoji: "🐛", name: "애벌레", color: "#CFEFB8" },
  { id: "frog", emoji: "🐸", name: "개구리", color: "#BDEBC8" },
  { id: "turtle", emoji: "🐢", name: "거북이", color: "#B8E2D6" },
  { id: "fish", emoji: "🐟", name: "물고기", color: "#BFE6F7" },
  { id: "bird", emoji: "🐦", name: "새", color: "#D3E4FF" },
  { id: "rabbit", emoji: "🐰", name: "토끼", color: "#F3D9F2" },
  { id: "squirrel", emoji: "🐿️", name: "다람쥐", color: "#F2D2B6" },
  { id: "hedgehog", emoji: "🦔", name: "고슴도치", color: "#E2D6CC" },
  { id: "beetle", emoji: "🪲", name: "딱정벌레", color: "#D9D2F5" },
  { id: "sunflower", emoji: "🌻", name: "해바라기", color: "#FFF1A8" },
  { id: "mushroom", emoji: "🍄", name: "버섯", color: "#FBD0C4" },
];
export const charOf = (id) => CHARACTERS.find((c) => c.id === id) || { emoji: "🙂", name: "", color: "#eee" };

export const AREAS = ["신체운동·건강", "의사소통", "사회관계", "예술경험", "자연탐구"];
export const STATUS_LABEL = { pending: "승인 대기", published: "게시됨", hidden: "숨김" };

export function isInAppBrowser() {
  return /KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER|DaumApps|everytimeApp/i.test(navigator.userAgent);
}
