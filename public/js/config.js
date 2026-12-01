// ===============================================
// 찰칵! 생명탐험대 – 설정 파일
// 이 파일만 고치면 앱이 내 Firebase 프로젝트에 연결됩니다.
// ===============================================

// 1) Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹) → "firebaseConfig" 값
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyChsL9bxL5F3unyL0O4I100mrPAoRShY0M",
  authDomain: "class-observation-8dc4c.firebaseapp.com",
  projectId: "class-observation-8dc4c",
  storageBucket: "class-observation-8dc4c.firebasestorage.app",
  messagingSenderId: "639623470267",
  appId: "1:639623470267:web:d2e8e3e43ddce1b7e2dd9e"
};

// 2) Apps Script 웹앱 배포 주소 (https://script.google.com/macros/s/.../exec)
//    비워 두면 사진·음성을 Firestore `files` 컬렉션에 직접 저장합니다(수업 실습용 샘플 방식, PRD 19장).
export const APPS_SCRIPT_URL = "";

// 3) 받아쓰기에 쓸 Gemini 모델 이름 (Firebase AI Logic). 모델이 바뀌면 여기만 고치세요.
export const GEMINI_MODEL = "gemini-2.5-flash";

// 4) App Check (reCAPTCHA Enterprise 사이트 키). 비워 두면 App Check 없이 동작합니다.
export const APP_CHECK_SITE_KEY = "";

// 5) Firebase JS SDK 버전
export const FIREBASE_SDK_VERSION = "12.0.0";
