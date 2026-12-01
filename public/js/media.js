// 사진 압축(F4)과 녹음(F5)

async function loadBitmap(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    URL.revokeObjectURL(url);
    return img;
  }
}

function draw(src, maxSide) {
  const w = src.width, hgt = src.height;
  const scale = Math.min(1, maxSide / Math.max(w, hgt));
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(hgt * scale);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return c;
}
const toBlob = (canvas, q) => new Promise((r) => canvas.toBlob(r, "image/jpeg", q));

/** 긴 변 1280px, JPEG 0.7 (500KB 넘으면 품질을 낮춤) + 240px 썸네일(20KB 이하) */
export async function compressPhoto(file) {
  const bmp = await loadBitmap(file);
  const big = draw(bmp, 1280);
  let q = 0.7, photo = await toBlob(big, q);
  while (photo.size > 500 * 1024 && q > 0.35) {
    q -= 0.1;
    photo = await toBlob(big, q);
  }
  const small = draw(bmp, 240);
  let tq = 0.7, thumb = small.toDataURL("image/jpeg", tq);
  while (thumb.length * 0.75 > 20 * 1024 && tq > 0.3) {
    tq -= 0.1;
    thumb = small.toDataURL("image/jpeg", tq);
  }
  bmp.close?.();
  return { photo, thumb };
}

export function pickAudioMime() {
  if (typeof MediaRecorder === "undefined") return "";
  const list = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
  return list.find((m) => MediaRecorder.isTypeSupported?.(m)) || "";
}

/** 최대 30초, 32kbps 녹음. 소리 크기(peak)도 함께 잰다. */
export class Recorder {
  constructor({ maxSec = 30, onTick, onAutoStop } = {}) {
    Object.assign(this, { maxSec, onTick, onAutoStop });
  }
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mimeType = pickAudioMime();
    this.mr = new MediaRecorder(this.stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 32000 });
    this.chunks = [];
    this.mr.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    // 소리 크기 측정
    this.peak = 0;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ac = new AC();
      const an = this.ac.createAnalyser();
      an.fftSize = 512;
      this.ac.createMediaStreamSource(this.stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const loop = () => {
        an.getByteTimeDomainData(buf);
        let m = 0;
        for (const v of buf) m = Math.max(m, Math.abs(v - 128));
        this.peak = Math.max(this.peak, m / 128);
        this.raf = requestAnimationFrame(loop);
      };
      loop();
    } catch { this.peak = 1; }
    this.t0 = performance.now();
    this.mr.start(250);
    this.timer = setInterval(() => {
      const sec = (performance.now() - this.t0) / 1000;
      this.onTick?.(sec);
      if (sec >= this.maxSec) this.onAutoStop?.();
    }, 100);
  }
  stop() {
    return new Promise((res) => {
      clearInterval(this.timer);
      cancelAnimationFrame(this.raf);
      const durationSec = Math.min(this.maxSec, Math.round((performance.now() - this.t0) / 100) / 10);
      this.mr.onstop = () => {
        this.stream.getTracks().forEach((t) => t.stop());
        this.ac?.close?.();
        const type = this.mr.mimeType || this.chunks[0]?.type || "audio/webm";
        res({ blob: new Blob(this.chunks, { type }), mimeType: type, durationSec, peak: this.peak });
      };
      if (this.mr.state !== "inactive") this.mr.stop();
      else this.mr.onstop();
    });
  }
  cancel() {
    clearInterval(this.timer);
    cancelAnimationFrame(this.raf);
    try { this.mr?.state !== "inactive" && this.mr.stop(); } catch {}
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ac?.close?.();
  }
}

/** 어린이 모드 시작 전에 선생님이 마이크 권한을 미리 허용해 두도록 */
export async function warmUpMic() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    return true;
  } catch { return false; }
}
