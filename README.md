# 찰칵! 생명탐험대 – 설치·배포 안내

PRD v3(2026-12-01)의 1차(MVP) 기능을 HTML·CSS·JavaScript로 만든 웹앱입니다.
빌드 도구 없이 파일 그대로 Firebase Hosting에 올리면 됩니다.

## 0. 먼저 데모로 열어 보기

`js/config.js`의 `FIREBASE_CONFIG`가 `null`이면 **데모 모드**로 동작합니다.
아무 이메일·비밀번호로 로그인되고, 데이터는 그 브라우저 안에만 저장됩니다(테스트용).

내 PC에서 열 때는 파일을 더블클릭하지 말고 작은 웹서버로 여세요. (모듈 방식이라 `file://`에서는 안 열립니다)

```
cd public
python3 -m http.server 8080      # 그리고 브라우저에서 http://localhost:8080
```

> 카메라·마이크는 `https` 주소나 `localhost`에서만 켜집니다.

## 폴더 구성

| 파일 | 하는 일 |
| --- | --- |
| `public/index.html` | 앱 첫 화면 |
| `public/css/style.css` | 선생님(민트·아이보리·네이비) / 어린이(큰 그림 버튼) 디자인 |
| `public/js/config.js` | **설정 파일 – 여기만 고치면 됩니다** |
| `public/js/main.js` | 시작, 로그인 상태에 따라 화면 전환 |
| `public/js/teacher.js` | 선생님 화면 8개 (로그인·대시보드·반·어린이·관찰일지·상세·엑셀·설정) |
| `public/js/kid.js` | 어린이 화면 5개 (친구 선택·관찰하기·확인하기·올리기 완료·내 관찰장) + PIN 잠금 |
| `public/js/media.js` | 사진 압축(1280px·JPEG 0.7·썸네일 240px), 녹음(30초·32kbps) |
| `public/js/voice.js` | 음성 안내 (mp3 파일 → 없으면 기기 음성) |
| `public/js/upload.js` | 올리기, 기기 안 임시 저장(IndexedDB), 자동 재시도 3회 |
| `public/js/store-firebase.js` | Firebase Auth·Firestore·Gemini·Apps Script 연결 |
| `public/js/store-demo.js` | 데모 모드 저장소 |
| `public/audio/` | 음성 안내 mp3 넣는 곳 (목록은 `audio/README.txt`) |
| `apps-script/Code.gs` | 사진·음성을 Drive에 저장하는 Apps Script |
| `firestore.rules` | 보안 규칙 (PRD 10장 + 실습용 `files` 규칙) |
| `firestore.indexes.json` | 관찰 기록 검색에 필요한 색인 2개 |

## 1. Firebase 프로젝트 준비 (무료 Spark 요금제)

1. [Firebase 콘솔](https://console.firebase.google.com)에서 프로젝트를 만듭니다.
2. **Authentication** → 시작하기 → 로그인 방법에서 **이메일/비밀번호**, **Google**을 켭니다.
3. **Firestore Database** → 데이터베이스 만들기 (위치: `asia-northeast3` 서울 권장).
4. **AI Logic** → 시작하기 → **Gemini Developer API**를 고릅니다. (받아쓰기용, API 키를 코드에 넣지 않습니다)
5. 프로젝트 설정 → 내 앱 → 웹 앱 추가(`</>`) → 나오는 `firebaseConfig`를 복사해 `public/js/config.js`의 `FIREBASE_CONFIG`에 붙여 넣습니다.

## 2. 보안 규칙·색인 게시

- **콘솔에서**: Firestore → 규칙 탭에 `firestore.rules` 내용을 붙여 넣고 **게시**.
- 색인은 관찰일지를 처음 열 때 콘솔(F12)에 나오는 링크를 누르면 자동으로 만들어집니다. 또는 아래 CLI 배포를 쓰면 함께 올라갑니다.

## 3. Apps Script (사진·음성 → Google Drive)

> 반드시 **원 공용 Google 계정**으로 로그인해서 진행하세요. Drive 파일의 주인이 이 계정이 됩니다.

1. [script.google.com](https://script.google.com) → 새 프로젝트 → `apps-script/Code.gs` 내용을 통째로 붙여 넣습니다.
2. 맨 위 `FIREBASE_API_KEY`, `FIREBASE_PROJECT_ID`를 `config.js`의 `apiKey`, `projectId` 값으로 바꿉니다.
3. 함수 선택에서 `setup` → ▶ 실행 → 권한 허용. (Drive에 `찰칵` 폴더가 생깁니다)
4. 배포 → 새 배포 → 유형 **웹 앱** → 실행 사용자: **나**, 액세스 권한: **모든 사용자** → 배포.
   (모든 사용자여도 Firebase 로그인 토큰이 없으면 거부합니다)
5. 나온 주소(`https://script.google.com/macros/s/…/exec`)를 `config.js`의 `APPS_SCRIPT_URL`에 넣습니다.
6. Drive의 `찰칵` 폴더를 선생님들 Google 계정에 **보기 권한으로 공유**합니다. (엑셀의 사진·음성 링크가 이 계정에서만 열립니다. '링크가 있는 모든 사용자' 공개는 하지 마세요)

코드를 고친 뒤에는 배포 → 배포 관리 → 수정(연필) → 버전 '새 버전'으로 다시 배포해야 반영됩니다.

**수업 실습 단계 (PRD 19장 마지막 항목)**: `APPS_SCRIPT_URL`을 비워 두면 사진·음성을 Firestore `files` 컬렉션에 직접 저장합니다. Apps Script 없이 바로 만들어 볼 수 있지만 문서 하나 1MB·전체 1GB 한도가 있으니, 실제 운영 때는 Drive로 바꾸세요.

## 4. 배포 (Firebase Hosting)

```
npm install -g firebase-tools
firebase login
firebase use --add            # 내 프로젝트 고르기
firebase deploy               # 화면 + 보안 규칙 + 색인 한 번에
```

배포 후:
- Authentication → 설정 → **승인된 도메인**에 앱 주소가 있는지 확인합니다. (`…web.app`은 보통 자동 등록)
- (권장) App Check → reCAPTCHA Enterprise 사이트 키를 만들어 `config.js`의 `APP_CHECK_SITE_KEY`에 넣고, AI Logic에 App Check 적용을 켭니다.
- Google Cloud 콘솔 → API 및 서비스 → 사용자 인증 정보에서 브라우저 키에 **웹사이트 제한**(내 앱 주소)을 겁니다.

## 5. 처음 쓰는 순서

1. 선생님 회원가입(또는 Google 로그인)
2. **반 관리**에서 반 만들기 → **어린이 관리**에서 아이 이름·캐릭터 등록, 보호자 동의 체크
3. **설정**에서 어린이 모드 PIN(숫자 4자리) 정하기
4. 태블릿에서 로그인 → 대시보드 **어린이 모드 시작** → 마이크 권한 '허용'
5. 아이가 캐릭터 누르기 → 📷 찍기 → 🎤 말하기 → ✔ 올리기
6. 선생님 PC의 **관찰일지**에서 카드 클릭 → 승인·메모·발달 영역 → **엑셀 다운로드**

어린이 모드를 나갈 때: 오른쪽 위 🔒를 **3초 길게** 누르고 PIN 입력. (새로고침해도 어린이 모드가 유지됩니다)

## 6. PRD와 맞춰 둔 것 / 조금 더한 것

- 컬렉션·필드 이름은 PRD 9장 표 그대로입니다. 더한 필드는 `teachers.retentionYears`(설정 화면의 보관 기간) 하나입니다.
- 2차 기능 중 **F12 발달 영역**은 간단해서 상세 패널·검색에 미리 넣었습니다.
- 엑셀에는 PRD 표의 7개 열에 `선생님 메모`, `발달 영역`을 더했고, `이름 가리기(김OO)` 옵션이 있습니다.
- 인터넷이 끊겨 못 올린 기록은 기기에 남고, 대시보드에 '올리지 못한 기록 n개'와 **다시 올리기** 버튼이 나옵니다. (연결되면 자동 업로드는 2차 F14)
- 보호자 삭제 요청: 어린이 관리 → 삭제를 누르면 그 아이의 기록과 Drive 파일을 한 번에 지웁니다.
- 보관 기간이 지난 기록은 설정 → '기간 지난 기록 찾기'로 확인·삭제합니다.

## 7. 테스트할 때 (PRD 18장)

- 실제 아이 사진·목소리 대신 인형·교실 사물과 선생님 목소리로 테스트하세요.
- iPhone Safari, Android Chrome에서 녹음한 것이 선생님 PC에서 재생되는지 꼭 확인하세요. (iPhone은 mp4, Android는 webm으로 녹음됩니다)
- 화면 캡처를 공유할 때 `config.js` 값과 Apps Script 주소가 보이지 않게 가리세요.
- 운영 전에 테스트 기록과 Drive 테스트 파일을 모두 지우세요.
