// 올리기(F7) + 기기 안 임시 저장(IndexedDB)
import { idb, sleep, uid8 } from "./util.js";

const pendingDB = idb("chalkak-pending", "records");

export const pending = {
  async save(rec) {
    rec.localId ||= uid8();
    await pendingDB.set(rec.localId, rec);
    return rec;
  },
  remove: (id) => pendingDB.del(id),
  async list(classId) {
    const all = (await pendingDB.all()) || [];
    return all.filter((r) => r.ready && (!classId || r.classId === classId)).sort((a, b) => a.createdAt - b.createdAt);
  },
  async clearDrafts() {
    const all = (await pendingDB.all()) || [];
    for (const r of all) if (!r.ready) await pendingDB.del(r.localId);
  },
};

/** 한 건 올리기. 이미 올라간 파일 id는 기록해 두고 다시 올리지 않는다. */
async function uploadOnce(store, rec) {
  if (!rec.photoFileId) {
    rec.photoFileId = await store.uploadFile({ blob: rec.photo, mimeType: "image/jpeg", classId: rec.classId, className: rec.className, kind: "photo", createdAt: rec.createdAt, childName: rec.childName });
    await pending.save(rec);
  }
  if (rec.audio && !rec.audioFileId) {
    rec.audioFileId = await store.uploadFile({ blob: rec.audio, mimeType: rec.audioMimeType, classId: rec.classId, className: rec.className, kind: "audio", createdAt: rec.createdAt, childName: rec.childName });
    await pending.save(rec);
  }
  await store.addObservation({
    classId: rec.classId,
    childId: rec.childId,
    childName: rec.childName,
    status: "pending",
    thumb: rec.thumb,
    photoFileId: rec.photoFileId,
    audioFileId: rec.audioFileId || "",
    audioMimeType: rec.audio ? rec.audioMimeType : "",
    durationSec: rec.durationSec || 0,
    transcript: rec.transcript || "",
    transcriptOriginal: rec.transcript || "",
    memo: "",
    memoAt: null,
    areas: [],
    createdAt: rec.createdAt,
  });
}

/** 저장 실패 시 자동 재시도 3회 (PRD 7장) */
export async function uploadRecord(store, rec, { onRetry } = {}) {
  const waits = [2000, 4000, 8000];
  for (let i = 0; i <= waits.length; i++) {
    try {
      await uploadOnce(store, rec);
      await pending.remove(rec.localId);
      return true;
    } catch (e) {
      console.warn("upload failed", i, e);
      if (i === waits.length) return false;
      onRetry?.(i + 1, e);
      await sleep(waits[i]);
    }
  }
  return false;
}
