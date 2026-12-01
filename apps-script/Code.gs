/**
 * 찰칵! 생명탐험대 – 사진·음성 업로드 서버 (Google Apps Script)
 *
 * 하는 일
 *  - upload : 로그인한 선생님이 보낸 사진·음성을 Drive `찰칵/반이름/` 폴더에 저장하고 파일 id를 돌려준다.
 *  - get    : 앱에서 보고 들을 때, 선생님을 확인한 뒤 파일 내용을 건네준다 (Drive 공개 링크 없음).
 *  - trash  : 기록을 지울 때 파일을 휴지통으로 옮긴다.
 *
 * 보안
 *  - 모든 요청에 Firebase 로그인 토큰(idToken)이 있어야 한다.
 *  - 토큰이 진짜인지 확인 → teachers 문서가 있는지(등록된 선생님) → 그 반(classes)을 읽을 수 있는지(담당 선생님) 확인한다.
 *    Firestore REST API를 선생님 토큰으로 호출하므로, Firestore 보안 규칙이 그대로 적용된다.
 *  - 파일 설명(description)에 classId를 적어 두고, 다른 반 파일은 건네주거나 지우지 않는다.
 *
 * 배포 방법은 README.md '3. Apps Script' 참고.
 * 반드시 '원 공용 Google 계정'으로 만들고 배포하세요. (Drive 파일 주인이 이 계정 하나가 됩니다)
 */

// ▼▼▼ 여기 두 값을 내 Firebase 프로젝트 값으로 바꾸세요 (config.js의 apiKey, projectId와 같음) ▼▼▼
const FIREBASE_API_KEY = 'AIza...여기에_붙여넣기';
const FIREBASE_PROJECT_ID = 'my-project-id';
// ▲▲▲
const ROOT_FOLDER_NAME = '찰칵';

function doGet() {
  return ContentService.createTextOutput('찰칵! 업로드 서버가 동작 중입니다.');
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const uid = verifyToken_(req.idToken);

    if (!firestoreGet_('teachers/' + uid, req.idToken)) throw new Error('등록된 선생님이 아닙니다.');
    if (!req.classId) throw new Error('반 정보가 없습니다.');
    const cls = firestoreGet_('classes/' + req.classId, req.idToken);
    if (!cls) throw new Error('이 반에 대한 권한이 없습니다.');
    const tag = 'classId:' + req.classId;

    switch (req.action) {
      case 'upload': {
        const className = (cls.fields && cls.fields.name && cls.fields.name.stringValue) || req.className || req.classId;
        const folder = getFolder_(className);
        const bytes = Utilities.base64Decode(req.data);
        if (bytes.length > 3 * 1024 * 1024) throw new Error('파일이 너무 큽니다.');
        const blob = Utilities.newBlob(bytes, req.mimeType || 'application/octet-stream', req.fileName || ('file_' + Date.now()));
        const file = folder.createFile(blob);
        file.setDescription(tag);
        return json_({ ok: true, fileId: file.getId() });
      }
      case 'get': {
        const file = DriveApp.getFileById(req.fileId);
        if (file.getDescription() !== tag) throw new Error('이 반의 파일이 아닙니다.');
        const b = file.getBlob();
        return json_({ ok: true, mimeType: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) });
      }
      case 'trash': {
        (req.fileIds || []).forEach(function (id) {
          try {
            const file = DriveApp.getFileById(id);
            if (file.getDescription() === tag) file.setTrashed(true);
          } catch (err) { /* 이미 없는 파일은 넘어감 */ }
        });
        return json_({ ok: true });
      }
      case 'ping':
        return json_({ ok: true, uid: uid });
      default:
        throw new Error('알 수 없는 요청입니다.');
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/** Firebase 로그인 토큰이 진짜인지 확인하고 uid를 돌려준다 */
function verifyToken_(idToken) {
  if (!idToken) throw new Error('로그인이 필요합니다.');
  const res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ idToken: idToken }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('로그인 확인에 실패했습니다. 다시 로그인해 주세요.');
  const users = JSON.parse(res.getContentText()).users;
  if (!users || !users.length) throw new Error('로그인 확인에 실패했습니다.');
  return users[0].localId;
}

/** 선생님 토큰으로 Firestore 문서를 읽는다 (보안 규칙 적용). 없거나 권한이 없으면 null */
function firestoreGet_(path, idToken) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + FIREBASE_PROJECT_ID + '/databases/(default)/documents/' + path;
  const res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + idToken }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  return JSON.parse(res.getContentText());
}

function getFolder_(className) {
  const root = findOrCreate_(DriveApp.getRootFolder(), ROOT_FOLDER_NAME);
  return findOrCreate_(root, className);
}

function findOrCreate_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** 처음 한 번 실행해서 Drive 권한을 허용하고 폴더를 만들어 둡니다 (편집기에서 ▶ 실행) */
function setup() {
  const root = findOrCreate_(DriveApp.getRootFolder(), ROOT_FOLDER_NAME);
  UrlFetchApp.fetch('https://www.google.com', { muteHttpExceptions: true });
  Logger.log('준비 완료: ' + root.getUrl());
}
