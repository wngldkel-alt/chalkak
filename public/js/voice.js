// 음성 안내 (F17)
// public/audio/<키>.mp3 파일이 있으면 그 녹음을 틀고, 없으면 기기의 한국어 음성(TTS)으로 대신 읽는다.

export const LINES = {
  pickMe: "내 얼굴을 찾아서 눌러줘",
  takePhoto: "사진을 찍어줘",
  retryPhoto: "다시 찍어 볼까?",
  speak: "무엇을 봤는지 말해줘",
  listening: "듣고 있어요. 다 말하면 한 번 더 눌러줘",
  retrySpeak: "다시 말해 볼까?",
  thinking: "잠깐만, 글자로 바꾸고 있어",
  askUpload: "우리 반 게시판에 올릴까?",
  sending: "선생님께 보내고 있어",
  great: "잘했어!",
  waitRetry: "잠깐 후에 다시 해 볼게",
  failed: "지금은 못 보냈어. 선생님께 알려줄게",
  callTeacher: "선생님을 불러줘",
  myBook: "내 관찰장이야. 사진을 누르면 내 목소리가 나와",
  myVoice: "내 목소리야",
  empty: "아직 올린 사진이 없어. 생물을 찾아서 찍어 볼까?",
};

let enabled = true;
let current = null;
const missing = new Set();

export function setSound(on) { enabled = on; if (!on) stopVoice(); }
export function soundOn() { return enabled; }

export function stopVoice() {
  try { current?.pause(); } catch {}
  try { speechSynthesis.cancel(); } catch {}
}

export function tts(text) {
  if (!enabled || !text || !("speechSynthesis" in window)) return Promise.resolve();
  stopVoice();
  return new Promise((res) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ko-KR";
    u.rate = 0.95;
    u.pitch = 1.15;
    const ko = speechSynthesis.getVoices().find((v) => v.lang?.startsWith("ko"));
    if (ko) u.voice = ko;
    u.onend = u.onerror = () => res();
    speechSynthesis.speak(u);
    setTimeout(res, 8000);
  });
}

export async function say(key) {
  if (!enabled) return;
  const text = LINES[key] || key;
  if (!LINES[key] || missing.has(key)) return tts(text);
  stopVoice();
  const a = new Audio(`audio/${key}.mp3`);
  current = a;
  try {
    await a.play();
    await new Promise((r) => { a.onended = r; a.onerror = r; });
  } catch {
    missing.add(key);
    if (current === a) return tts(text);
  }
}

// '딩동' 효과음 (파일 없이 만들어 냄)
export function ding() {
  if (!enabled) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    [[880, 0], [660, 0.28]].forEach(([f, t]) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ac.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.4, ac.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.6);
      o.connect(g).connect(ac.destination);
      o.start(ac.currentTime + t);
      o.stop(ac.currentTime + t + 0.65);
    });
    setTimeout(() => ac.close(), 1200);
  } catch {}
}

// 버튼 누를 때 '톡' 소리
export function pop() {
  if (!enabled) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(520, ac.currentTime);
    o.frequency.exponentialRampToValueAtTime(900, ac.currentTime + 0.08);
    g.gain.setValueAtTime(0.25, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.12);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + 0.13);
    setTimeout(() => ac.close(), 300);
  } catch {}
}
