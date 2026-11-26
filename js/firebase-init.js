// Firebase初期化 + 匿名認証 + マンションマスター共有
// ES Modules (type="module") で読み込む
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  initializeFirestore,
  memoryLocalCache,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  deleteField
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {
  getStorage,
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";

// Firebase設定（公開されても問題ない識別子）
const firebaseConfig = {
  apiKey: "AIzaSyDJcMnZ8PhuAm_cRWWrNMTdh4TPTmYyZGg",
  authDomain: "cfhyou-shared.firebaseapp.com",
  projectId: "cfhyou-shared",
  storageBucket: "cfhyou-shared.firebasestorage.app",
  messagingSenderId: "1043679684977",
  appId: "1:1043679684977:web:f1798fb692cded15846ed0"
};

// ★ v649: iPhone/iPad のホーム画面アプリ（リダイレクト方式でしかログインできない）では、
//   ログインの受け口を cfhyou.pages.dev 自身にする（functions/__/auth/[[path]].js が firebaseapp.com へ中継）。
//   firebaseapp.com から戻る方式は storage-partitioned の制限で結果を受け取れないため（Firebase 公式 Option 4）。
//   PC・ブラウザはポップアップ方式で問題ないので今までどおり。
try {
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  // ★ v660: iPhone/iPad は Safari（ブラウザ）でも同じ。入口がGoogleログインだけになり、Safari でポップアップが
  //   使えずリダイレクトになったとき「Unable to process request due to missing initial state」で入れなかったため
  if (ios && location.hostname === 'cfhyou.pages.dev') firebaseConfig.authDomain = 'cfhyou.pages.dev';
  void standalone;
} catch (e) {}

// Firebase初期化
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const storage = getStorage(app);

// ★ v661: Firestore のキャッシュは「メモリだけ」にする（端末の保存領域に残さない）。
//   以前は persistentLocalCache + persistentMultipleTabManager（複数タブ共有キャッシュ）だったが、
//   SDK 10.12.0 のこの方式は、タブを複数開いたり更新直後に新旧のタブが混ざったりすると
//   「FIRESTORE (10.12.0) INTERNAL ASSERTION FAILED: Unexpected state」で止まり、
//   以後そのタブでは名簿登録・同期・マンション読込がすべて失敗していた（2026-11-06・11-26に発生）。
//   マンション一覧は housing.js が localStorage に、CF表データはアプリ自身が端末内に保存しているので、
//   Firestore 側のキャッシュを持たなくても使い勝手は変わらない。
let db;
try {
  db = initializeFirestore(app, { localCache: memoryLocalCache() });
} catch (e) {
  // 既に初期化済みの場合はフォールバック
  console.warn('Firestore persistence init failed, using default:', e);
  const { getFirestore } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
  db = getFirestore(app);
}

// グローバル公開（他のJSファイルから使えるように）
window._firebase = {
  app, auth, db, storage,
  collection, doc, getDoc, getDocs, setDoc, deleteDoc, deleteField,
  storageRef, uploadBytes, getDownloadURL, deleteObject,
  signInAnonymously,
  // クラウド同期（cloud-sync.js）用: Googleログイン
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, onAuthStateChanged
};

// Firebase準備完了を通知するPromise
window._firebaseReady = false;
window._firebaseReadyPromise = new Promise((resolve) => {
  window._firebaseReadyResolve = resolve;
});

// 匿名サインイン（Googleでログイン済みの端末では、そのログインを匿名で上書きしない）
//   以前は読み込み直後に無条件で signInAnonymously していたため、Googleログインを入れると
//   次に開いたときに匿名ユーザーに戻ってしまう。認証状態の復元を待ってから、誰もいない時だけ匿名で入る。
function _anonSignIn() {
  return signInAnonymously(auth).catch((e) => {
    console.error('Anonymous sign-in failed:', e);
    // サインイン失敗してもReadyは解決する（オフライン時も動作させるため）
    window._firebaseReadyResolve(false);
  });
}
window._firebaseAnonSignIn = _anonSignIn;

// 認証状態監視
let _firstAuthEvent = true;
onAuthStateChanged(auth, (user) => {
  if (user) {
    window._firebaseReady = true;
    window._firebaseReadyResolve(true);
    // マンションマスターを再読み込み（既に初期ロード済みでも最新に更新）
    if (typeof window.loadMansionMaster === 'function') {
      window.loadMansionMaster();
    }
  } else if (_firstAuthEvent) {
    // 復元されたログインが無い → 今までどおり匿名で入る
    _anonSignIn();
  }
  _firstAuthEvent = false;
  // クラウド同期側に通知（ログイン/ログアウトでボタン表示などを更新）
  if (typeof window._cloudSyncOnAuth === 'function') {
    try { window._cloudSyncOnAuth(user); } catch (e) { console.warn('cloudSyncOnAuth failed', e); }
  }
});

// リダイレクト方式（iPhoneのホーム画面アプリなど、ポップアップが使えない時）の戻りを受け取る
getRedirectResult(auth).catch((e) => {
  console.warn('Google redirect sign-in result error:', e);
  if (typeof window._cloudSyncOnRedirectError === 'function') {
    try { window._cloudSyncOnRedirectError(e); } catch (e2) {}
  }
});
