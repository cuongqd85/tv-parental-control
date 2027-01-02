import React, { useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut
} from 'firebase/auth';
import { get, limitToLast, onValue, push, query, ref, remove, serverTimestamp, set, update } from 'firebase/database';
import { clearFirebaseConfig, getFirebaseServices, saveFirebaseConfig } from './firebase';
import { encodePkgKey, hashSecret } from './crypto';
import {
  attachForegroundFcmListener,
  getNotificationPermission,
  getWebPushPrefs,
  isWebNotificationSupported,
  registerFcmWebPush,
  requestWebNotificationPermission,
  saveVapidKeyLocal,
  saveWebPushPrefs,
  showPwaNotification,
  unregisterFcmWebPush
} from './notifications';
import {
  compressParentPortrait34,
  getDeviceIcon,
  getDeviceTypeLabel,
  getLocalTodayDate,
  isTodayWeekend,
  LEARNING_PKGS,
  minToTime,
  timeToMin,
  VW_DAD_TEMPLATES,
  VW_MOM_TEMPLATES
} from './utils/helpers';
import ControlTab from './components/ControlTab';
import StudyTab from './components/StudyTab';
import KidStudyPage from './components/KidStudyPage';
import AppsScheduleTab from './components/AppsScheduleTab';
import WarningFilterTab from './components/WarningFilterTab';
import SettingsTab from './components/SettingsTab';
import AppDetailModal from './components/AppDetailModal';
import DonatePopup, { openDonatePopup } from './components/DonatePopup';
import { collectEffectiveAiKeys, createDefaultStudyBoard, normalizeStudyBoard } from './utils/studyHelper';
import {
  appendTutorAttempt,
  normalizeTutorProgress
} from './utils/studyTutorHelper';
import {
  getSavedAzureSpeechConfig,
  saveAzureSpeechConfigLocal
} from './utils/pronunciationEngine';
import {
  buildKidHubPayload,
  createDefaultExtraStudy,
  generateKidHubToken,
  normalizeExtraStudy
} from './utils/extraStudyHelper';
import { DEFAULT_AUTO_CONTEXT, normalizeAutoContext } from './utils/autoContextHelper';
import { useI18n } from './i18n';

function FirebaseSetupScreen({ onSaved }) {
  const [snippet, setSnippet] = useState('');
  const [cfg, setCfg] = useState({ apiKey: '', authDomain: '', databaseURL: '', projectId: '', appId: '' });

  const parseSnippet = (txt) => {
    setSnippet(txt);
    const pick = (k) => {
      const m = txt.match(new RegExp(`${k}\\s*["']?\\s*[:=]\\s*["']([^"']+)["']`, 'i'));
      return m ? m[1].trim() : '';
    };
    setCfg({
      apiKey: pick('apiKey') || cfg.apiKey,
      authDomain: pick('authDomain') || cfg.authDomain,
      databaseURL: pick('databaseURL') || pick('databaseUrl') || cfg.databaseURL,
      projectId: pick('projectId') || cfg.projectId,
      appId: pick('appId') || cfg.appId
    });
  };

  const handleSave = () => {
    if (!cfg.apiKey || !cfg.databaseURL || !cfg.projectId || !cfg.appId) {
      alert('Vui lòng điền đủ apiKey, projectId, databaseURL và appId.');
      return;
    }
    saveFirebaseConfig(cfg);
    onSaved();
  };

  return (
    <div className="wrap" style={{ maxWidth: 520, marginTop: 28 }}>
      <div className="card">
        <div className="brand" style={{ marginBottom: 14 }}>
          <div className="logo">TV</div>
          <div>
            <h1>TV Guard 4G — Kết nối Firebase</h1>
            <small>Cấu hình 1 lần để điều khiển TV &amp; Tablet qua 4G</small>
          </div>
        </div>
        <div className="field">
          <label>Dán đoạn firebaseConfig (tự tách tự động)</label>
          <textarea rows={4} value={snippet} onChange={(e) => parseSnippet(e.target.value)} style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} />
        </div>
        {['projectId', 'databaseURL', 'apiKey', 'appId'].map((k) => (
          <div key={k} className="field">
            <label>{k}</label>
            <input value={cfg[k]} onChange={(e) => setCfg({ ...cfg, [k]: e.target.value })} style={{ width: '100%' }} />
          </div>
        ))}
        <button className="primary" style={{ width: '100%', padding: 12 }} onClick={handleSave}>Lưu &amp; Tiếp tục</button>
      </div>
    </div>
  );
}

export default function App() {
  const { lang, setLang, toggleLang, isEn, t } = useI18n();
  const [services] = useState(() => getFirebaseServices());
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegister, setIsRegister] = useState(false);
  const [authError, setAuthError] = useState('');

  const [devices, setDevices] = useState({});
  const [selectedDevId, setSelectedDevId] = useState('');
  const [pairCodeInput, setPairCodeInput] = useState(() => {
    const p = new URLSearchParams(window.location.search).get('pair') || '';
    return p.trim().toUpperCase().slice(0, 6);
  });
  const [pairNameInput, setPairNameInput] = useState('TV Phòng Khách TCL');

  const [tvState, setTvState] = useState(null);
  const [deviceMeta, setDeviceMeta] = useState(null);
  const [events, setEvents] = useState([]);
  const [presence, setPresence] = useState({ online: false, lastSeen: 0 });
  const [lastAck, setLastAck] = useState(null);

  // 5 clean mobile tabs: 'control' | 'study' | 'apps' | 'warning' | 'settings'
  const [tab, setTab] = useState('control');
  const [uiTheme, setUiTheme] = useState(() => {
    try { return localStorage.getItem('tvguard_ui_theme') || 'light'; } catch { return 'light'; }
  });
  const [studyBoard, setStudyBoard] = useState(() => createDefaultStudyBoard());
  const [extraStudy, setExtraStudy] = useState(() => createDefaultExtraStudy());
  const [studySubTab, setStudySubTab] = useState('extra');
  const [sharedKidToken] = useState(() => new URLSearchParams(window.location.search).get('kid') || '');
  const [kidModeOpen, setKidModeOpen] = useState(() => new URLSearchParams(window.location.search).get('mode') === 'kid');
  const [kidHubData, setKidHubData] = useState(null);
  const [kidDoneMap, setKidDoneMap] = useState({});
  const [tutorProgress, setTutorProgress] = useState(() => normalizeTutorProgress(null));
  const [incomingSharedPhoto, setIncomingSharedPhoto] = useState(null);
  const [autoContext, setAutoContext] = useState(() => structuredClone(DEFAULT_AUTO_CONTEXT));
  const [allDeviceStates, setAllDeviceStates] = useState({});
  const [allDevicePresences, setAllDevicePresences] = useState({});
  const [allDeviceWatchHistories, setAllDeviceWatchHistories] = useState({});
  const [personalAiKeys, setPersonalAiKeys] = useState([]);
  const [sharedAiKeys, setSharedAiKeys] = useState([]);
  const [azureSpeechConfig, setAzureSpeechConfig] = useState(() => getSavedAzureSpeechConfig());
  const [studyExtState, setStudyExtState] = useState(() => {
    try { return localStorage.getItem('tvguard_ext_study_v1') || 'auto'; } catch { return 'auto'; }
  });
  const [appsSubTab, setAppsSubTab] = useState('list');
  const [warningSubTab, setWarningSubTab] = useState('ai');
  const [toast, setToast] = useState('');
  const [modalApp, setModalApp] = useState(null);

  // Alerts / PWA / FCM / Multi-device Activity Feed
  const [alertEnabled, setAlertEnabled] = useState(true);
  const [alertScreenOn, setAlertScreenOn] = useState(true);
  const [alertMediaApp, setAlertMediaApp] = useState(true);
  const [alertTimeReq, setAlertTimeReq] = useState(true);
  const [tgToken, setTgToken] = useState('');
  const [tgChatId, setTgChatId] = useState('');
  const [ntfyTopic, setNtfyTopic] = useState('');
  const [allDeviceEvents, setAllDeviceEvents] = useState([]);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);

  const initialPushPrefs = getWebPushPrefs();
  const [webPushEnabled, setWebPushEnabled] = useState(initialPushPrefs.enabled);
  const [webPushSound, setWebPushSound] = useState(initialPushPrefs.sound);
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [fcmVapidKey, setFcmVapidKey] = useState(initialPushPrefs.vapidKey);
  const [fcmToken, setFcmToken] = useState(initialPushPrefs.fcmToken);
  const [fcmTokenCount, setFcmTokenCount] = useState(0);
  const [fcmBusy, setFcmBusy] = useState(false);

  // Family Quota & Profiles & OTA
  const [familyQuotaData, setFamilyQuotaData] = useState(null);
  const [fqEnabled, setFqEnabled] = useState(false);
  const [fqDailyLimit, setFqDailyLimit] = useState(60);
  const [fqWeekendEnabled, setFqWeekendEnabled] = useState(false);
  const [fqWeekendLimit, setFqWeekendLimit] = useState(120);
  const [profiles, setProfiles] = useState({});
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileAvatar, setNewProfileAvatar] = useState('👦');

  const [otaLatest, setOtaLatest] = useState(null);
  const [otaVerCode, setOtaVerCode] = useState('16');
  const [otaVerName, setOtaVerName] = useState('9.6.0-smart-guard');
  const [otaApkUrl, setOtaApkUrl] = useState('');
  const [otaSha256, setOtaSha256] = useState('');
  const [otaChangelog, setOtaChangelog] = useState('');
  const [otaForce, setOtaForce] = useState(false);

  // Whole-Device & Video Parent Warning (v9.0)
  const [vwEnabled, setVwEnabled] = useState(true);
  const [vwScope, setVwScope] = useState('ALL_DEVICE');
  const [vwExemptLearning, setVwExemptLearning] = useState(true);
  const [vwInterval, setVwInterval] = useState(15);
  const [vwSpeakerMode, setVwSpeakerMode] = useState('ALTERNATE');
  const [vwThemeMode, setVwThemeMode] = useState('AUTO_ESCALATE');
  const [vwDadTitle, setVwDadTitle] = useState('Con dừng xem nhé, Bố nhắc đấy!');
  const [vwDadMessage, setVwDadMessage] = useState(VW_DAD_TEMPLATES[0]);
  const [vwMomTitle, setVwMomTitle] = useState('Mẹ thấy con xem hơi lâu rồi đấy!');
  const [vwMomMessage, setVwMomMessage] = useState(VW_MOM_TEMPLATES[0]);
  const [vwCountdown, setVwCountdown] = useState(5);
  const [vwAutoLockSec, setVwAutoLockSec] = useState(0);
  const [vwPauseVideo, setVwPauseVideo] = useState(true);
  const [vwPlaySound, setVwPlaySound] = useState(true);
  const [vwIncludeBrowsers, setVwIncludeBrowsers] = useState(true);
  const [vwDadPhoto, setVwDadPhoto] = useState('');
  const [vwDadPhotoDirty, setVwDadPhotoDirty] = useState(false);
  const [vwDadPhotoCleared, setVwDadPhotoCleared] = useState(false);
  const [vwMomPhoto, setVwMomPhoto] = useState('');
  const [vwMomPhotoDirty, setVwMomPhotoDirty] = useState(false);
  const [vwMomPhotoCleared, setVwMomPhotoCleared] = useState(false);
  const [vwSaving, setVwSaving] = useState(false);

  // Content Filter & Watch History
  const [cfEnabled, setCfEnabled] = useState(false);
  const [cfBlockShorts, setCfBlockShorts] = useState(true);
  const [cfSafeSocial, setCfSafeSocial] = useState(true);
  const [cfShortMaxSec, setCfShortMaxSec] = useState(65);
  const [cfShortActionMode, setCfShortActionMode] = useState('LOCK_PIN');
  const [cfShortTargetApps, setCfShortTargetApps] = useState([]);
  const [cfChannelMode, setCfChannelMode] = useState('BLACKLIST');
  const [cfBlockedChannels, setCfBlockedChannels] = useState([]);
  const [cfAllowedChannels, setCfAllowedChannels] = useState([]);
  const [cfBlockedKeywords, setCfBlockedKeywords] = useState([]);
  const [watchHistory, setWatchHistory] = useState([]);

  // Bedtime, Device Daily Limit & Master Password
  const [deviceDailyLimit, setDeviceDailyLimit] = useState(0);
  const [bedEnabled, setBedEnabled] = useState(false);
  const [bedMode, setBedMode] = useState('DAILY');
  const [bedStart, setBedStart] = useState('21:30');
  const [bedEnd, setBedEnd] = useState('06:30');
  const [bedWeekendEnabled, setBedWeekendEnabled] = useState(false);
  const [bedWeekendStart, setBedWeekendStart] = useState('22:30');
  const [bedWeekendEnd, setBedWeekendEnd] = useState('07:30');
  const [bedDaySchedules, setBedDaySchedules] = useState({
    mon: { enabled: true, start: '21:30', end: '06:30' },
    tue: { enabled: true, start: '21:30', end: '06:30' },
    wed: { enabled: true, start: '21:30', end: '06:30' },
    thu: { enabled: true, start: '21:30', end: '06:30' },
    fri: { enabled: true, start: '21:30', end: '06:30' },
    sat: { enabled: true, start: '22:30', end: '07:30' },
    sun: { enabled: true, start: '22:30', end: '07:30' }
  });
  const [bedExtraSlots, setBedExtraSlots] = useState([]);
  const [masterMode, setMasterMode] = useState('PIN_ONLY');
  const [masterPin, setMasterPin] = useState('');

  const formsHydratedDevRef = useRef('');
  const fqHydratedRef = useRef(false);
  const toastTimerRef = useRef(null);
  const seenAllEventsRef = useRef(new Set());
  const allDevBootstrappedRef = useRef(new Set());
  const allDevMapRef = useRef({});
  const lastPendingReqIdRef = useRef(null);
  const lastAckAtRef = useRef(0);
  const webPushRef = useRef({ enabled: webPushEnabled, sound: webPushSound });
  const devicesRef = useRef(devices);
  useEffect(() => { devicesRef.current = devices; }, [devices]);

  const notify = (msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3400);
  };

  useEffect(() => {
    webPushRef.current = { enabled: webPushEnabled, sound: webPushSound };
    saveWebPushPrefs(webPushEnabled, webPushSound);
  }, [webPushEnabled, webPushSound]);

  useEffect(() => {
    const isLight = uiTheme === 'light';
    document.body.classList.toggle('theme-light', isLight);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isLight ? '#f2f2f7' : '#090e1a');
    try { localStorage.setItem('tvguard_ui_theme', uiTheme); } catch {}
  }, [uiTheme]);

  // Receive image shared from Zalo / Google Photos / Gallery via Web Share Target
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('shared_photo') !== '1') return;
    let cancelled = false;
    (async () => {
      try {
        if ('caches' in window) {
          const cache = await caches.open('tvguard-shared-inbox');
          const resp = await cache.match('/shared-photo-latest');
          if (resp) {
            const blob = await resp.blob();
            const rawName = resp.headers.get('X-Shared-Filename') || 'shared-homework.jpg';
            const rawNote = resp.headers.get('X-Shared-Note') || '';
            const filename = decodeURIComponent(rawName);
            const note = decodeURIComponent(rawNote);
            await cache.delete('/shared-photo-latest');
            if (!cancelled && blob.size > 0) {
              const file = new File([blob], filename, { type: blob.type || 'image/jpeg' });
              setIncomingSharedPhoto({ file, note, receivedAt: Date.now() });
              setTab('study');
              setStudySubTab('extra');
              notify('📷 Đã nhận ảnh chia sẻ — sẵn sàng chấm AI!');
            }
          }
        }
      } catch {
        // Ignore cache read failures
      } finally {
        try {
          window.history.replaceState({}, '', window.location.pathname);
        } catch {}
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const syncKidHubSnapshot = async (nextBoard, nextExtra) => {
    if (!services || !user || !nextExtra?.kidHubToken) return;
    const payload = buildKidHubPayload({
      ownerUid: user.uid,
      studyBoard: nextBoard,
      extraStudy: nextExtra
    });
    await set(ref(services.db, `kid_study_hubs/${nextExtra.kidHubToken}`), {
      ...payload,
      kidDone: kidDoneMap || {}
    }).catch(() => {});
  };

  const saveStudyBoard = async (nextBoard) => {
    const normalized = normalizeStudyBoard(nextBoard);
    setStudyBoard(normalized);
    if (!services || !user) return;
    await set(ref(services.db, `family_quotas/${user.uid}/studyBoard`), {
      ...normalized,
      updatedAt: serverTimestamp()
    });
    await syncKidHubSnapshot(normalized, extraStudy);
  };

  const saveExtraStudy = async (nextExtra) => {
    const normalized = normalizeExtraStudy(nextExtra, studyBoard?.children);
    setExtraStudy(normalized);
    if (!services || !user) return;
    await set(ref(services.db, `family_quotas/${user.uid}/extraStudy`), {
      ...normalized,
      updatedAt: serverTimestamp()
    });
    await syncKidHubSnapshot(studyBoard, normalized);
  };

  const handleEnsureKidShareLink = async () => {
    if (!services || !user) return '';
    let token = String(extraStudy?.kidHubToken || '').trim();
    let nextExtra = extraStudy;
    if (!token) {
      token = generateKidHubToken();
      nextExtra = normalizeExtraStudy({ ...extraStudy, kidHubToken: token }, studyBoard?.children);
      setExtraStudy(nextExtra);
      await set(ref(services.db, `family_quotas/${user.uid}/extraStudy`), {
        ...nextExtra,
        updatedAt: serverTimestamp()
      });
    }
    await syncKidHubSnapshot(studyBoard, nextExtra);
    return `${window.location.origin}/?kid=${token}`;
  };

  // Independent Kid Hub Token mode (?kid=<token>) — anonymous read + kidDone & kidTutorLogs write only!
  useEffect(() => {
    if (!services || !sharedKidToken) return;
    if (!user) {
      signInAnonymously(services.auth).catch(() => {});
      return;
    }
    const unsubKid = onValue(ref(services.db, `kid_study_hubs/${sharedKidToken}`), (snap) => {
      const val = snap.val();
      setKidHubData(val || null);
      setKidDoneMap(val?.kidDone || {});
      if (val?.studyTutor) {
        setTutorProgress(normalizeTutorProgress(val.studyTutor));
      }
      if (val?.kidTutorLogs && typeof val.kidTutorLogs === 'object') {
        setTutorProgress((prev) => {
          let merged = normalizeTutorProgress(val?.studyTutor || prev);
          Object.values(val.kidTutorLogs).forEach((att) => {
            if (att?.childId && att?.id) merged = appendTutorAttempt(merged, att.childId, att);
          });
          return merged;
        });
      }
    });
    const unsubSharedAiKid = onValue(ref(services.db, 'app_release/sharedAiConfig'), (snap) => {
      const val = snap.val();
      if (!val) return setSharedAiKeys([]);
      if (Array.isArray(val.keys)) setSharedAiKeys(val.keys.filter(Boolean));
      else if (val.keys && typeof val.keys === 'object') setSharedAiKeys(Object.values(val.keys).filter(Boolean));
      else setSharedAiKeys([]);
    });
    return () => { unsubKid(); unsubSharedAiKid(); };
  }, [services, sharedKidToken, user]);

  // Parent listens to kidDone & kidTutorLogs updates when kidHubToken is active
  useEffect(() => {
    if (!services || !user || sharedKidToken || !extraStudy?.kidHubToken) return;
    const unsubDone = onValue(ref(services.db, `kid_study_hubs/${extraStudy.kidHubToken}/kidDone`), (snap) => {
      setKidDoneMap(snap.val() || {});
    });
    const unsubLogs = onValue(ref(services.db, `kid_study_hubs/${extraStudy.kidHubToken}/kidTutorLogs`), (snap) => {
      const logs = snap.val();
      if (!logs || typeof logs !== 'object') return;
      setTutorProgress((prev) => {
        let next = prev;
        Object.values(logs).forEach((att) => {
          if (att?.childId && att?.id) next = appendTutorAttempt(next, att.childId, att);
        });
        return next;
      });
    });
    return () => { unsubDone(); unsubLogs(); };
  }, [services, user, sharedKidToken, extraStudy?.kidHubToken]);

  const handleRecordTutorAttempt = async (childId, attempt) => {
    const clean = {
      ...attempt,
      id: attempt?.id || `tut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      childId,
      createdAt: Number(attempt?.createdAt || Date.now())
    };
    const next = appendTutorAttempt(tutorProgress, childId, clean);
    setTutorProgress(next);
    if (!services) return;
    if (sharedKidToken) {
      await set(ref(services.db, `kid_study_hubs/${sharedKidToken}/kidTutorLogs/${clean.id}`), {
        id: clean.id,
        childId,
        mode: clean.mode || 'quiz',
        title: String(clean.title || 'Luyện tập').slice(0, 90),
        score10: Number(clean.score10 || 0),
        stars: Number(clean.stars || 1),
        weakPoints: Array.isArray(clean.weakPoints) ? clean.weakPoints.slice(0, 6) : [],
        summaryVi: String(clean.summaryVi || '').slice(0, 240),
        providerUsed: String(clean.providerUsed || ''),
        createdAt: clean.createdAt
      });
      return;
    }
    if (user) {
      await set(ref(services.db, `family_quotas/${user.uid}/studyTutor`), {
        ...next,
        updatedAt: serverTimestamp()
      });
    }
  };

  const saveAutoContext = async (nextCfg, syncAllDevices = true) => {
    const normalized = normalizeAutoContext(nextCfg);
    setAutoContext(normalized);
    if (!services || !selectedDevId) return;
    const targetIds = syncAllDevices && Object.keys(devices).length > 0 ? Object.keys(devices) : [selectedDevId];
    for (const devId of targetIds) {
      await update(ref(services.db, `devices/${devId}/config`), {
        updatedAt: serverTimestamp(),
        autoContext: normalized
      });
    }
    notify(
      targetIds.length > 1
        ? `🤖 Đã đồng bộ AI Ngữ cảnh cho cả ${targetIds.length} thiết bị!`
        : '🤖 Đã lưu cài đặt AI Ngữ cảnh!'
    );
  };

  const savePersonalAiKeys = async (keysArr) => {
    const clean = (keysArr || []).map((k) => String(k || '').trim()).filter(Boolean);
    setPersonalAiKeys(clean);
    if (!services || !user) return;
    await update(ref(services.db, `users/${user.uid}/aiConfig`), {
      keys: clean,
      geminiKey: clean[0] || '',
      updatedAt: serverTimestamp()
    });
  };

  const saveAzureSpeechConfig = async (cfg) => {
    const clean = saveAzureSpeechConfigLocal(cfg);
    setAzureSpeechConfig(clean);
    if (!services || !user) return;
    await update(ref(services.db, `users/${user.uid}/aiConfig`), {
      azureSpeech: clean.key ? clean : null,
      updatedAt: serverTimestamp()
    });
  };

  const handleToggleStudyExtension = async (enable) => {
    const mode = enable ? 'enabled' : 'disabled';
    setStudyExtState(mode);
    try { localStorage.setItem('tvguard_ext_study_v1', mode); } catch {}
    if (!services || !user) return;
    await update(ref(services.db, `users/${user.uid}/extensions`), {
      studyTutor: mode,
      updatedAt: serverTimestamp()
    });
    notify(
      enable
        ? '✅ Đã kích hoạt Tiện ích mở rộng Góc Học Tập & Gia sư AI!'
        : '🧩 Đã tạm ẩn Tiện ích Học tập (dữ liệu của gia đình vẫn được giữ an toàn).'
    );
  };

  const saveSharedAiKeys = async (keysArr) => {
    const clean = (keysArr || []).map((k) => String(k || '').trim()).filter(Boolean);
    setSharedAiKeys(clean);
    if (!services || !user) return;
    await set(ref(services.db, 'app_release/sharedAiConfig'), {
      keys: clean,
      updatedAt: serverTimestamp()
    });
  };

  useEffect(() => {
    if (!services) return;
    if (getWebPushPrefs().fcmToken) attachForegroundFcmListener(services.app);
    return onAuthStateChanged(services.auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
  }, [services]);

  // Listen to user's devices, profiles, shared family quota + shared parent portraits, FCM & OTA
  useEffect(() => {
    if (!services || !user) return;
    const unsubDevs = onValue(ref(services.db, `users/${user.uid}/devices`), (snap) => {
      const val = snap.val() || {};
      setDevices(val);
      const ids = Object.keys(val);
      setSelectedDevId((prev) => (prev && val[prev] ? prev : ids[0] || ''));
    });
    const unsubProfiles = onValue(ref(services.db, `users/${user.uid}/profiles`), (snap) => setProfiles(snap.val() || {}));
    const unsubFq = onValue(ref(services.db, `family_quotas/${user.uid}`), (snap) => {
      const val = snap.val() || null;
      setFamilyQuotaData(val);
      if (val?.config && !fqHydratedRef.current) {
        fqHydratedRef.current = true;
        setFqEnabled(!!val.config.enabled);
        setFqDailyLimit(val.config.dailyLimitMinutes ?? 60);
        setFqWeekendEnabled(!!val.config.weekendEnabled);
        setFqWeekendLimit(val.config.weekendLimitMinutes ?? 120);
      }
      // Load shared family study board (multi-child timetable & daily reminders)
      if (val?.studyBoard) {
        setStudyBoard(normalizeStudyBoard(val.studyBoard));
      }
      if (val?.extraStudy) {
        setExtraStudy(normalizeExtraStudy(val.extraStudy, val?.studyBoard?.children));
      }
      if (val?.studyTutor) {
        setTutorProgress(normalizeTutorProgress(val.studyTutor));
      }
      // Load shared family Dad & Mom portraits if present and user hasn't modified locally
      const photos = val?.parentPhotos;
      if (photos) {
        if (typeof photos.dadPhotoBase64 === 'string' && photos.dadPhotoBase64.startsWith('data:image')) {
          setVwDadPhoto((prev) => prev || photos.dadPhotoBase64);
        }
        if (typeof photos.momPhotoBase64 === 'string' && photos.momPhotoBase64.startsWith('data:image')) {
          setVwMomPhoto((prev) => prev || photos.momPhotoBase64);
        }
      }
    });
    const unsubFcmTok = onValue(ref(services.db, `users/${user.uid}/fcmTokens`), (snap) => setFcmTokenCount(Object.keys(snap.val() || {}).length));
    const unsubFcmCfg = onValue(ref(services.db, `users/${user.uid}/fcmConfig/vapidKey`), (snap) => {
      const v = snap.val();
      if (typeof v === 'string' && v.trim()) setFcmVapidKey((prev) => prev || v.trim());
    });
    const unsubAiKey = onValue(ref(services.db, `users/${user.uid}/aiConfig`), (snap) => {
      const val = snap.val();
      if (!val) {
        setPersonalAiKeys([]);
        return;
      }
      if (Array.isArray(val.keys)) setPersonalAiKeys(val.keys.filter(Boolean));
      else if (val.keys && typeof val.keys === 'object') setPersonalAiKeys(Object.values(val.keys).filter(Boolean));
      else if (typeof val.geminiKey === 'string' && val.geminiKey.trim()) setPersonalAiKeys([val.geminiKey.trim()]);
      else setPersonalAiKeys([]);
      if (val.azureSpeech && typeof val.azureSpeech === 'object' && val.azureSpeech.key) {
        const syncedAz = saveAzureSpeechConfigLocal({
          key: val.azureSpeech.key,
          region: val.azureSpeech.region || 'southeastasia'
        });
        setAzureSpeechConfig(syncedAz);
      }
    });
    const unsubExt = onValue(ref(services.db, `users/${user.uid}/extensions/studyTutor`), (snap) => {
      const mode = snap.val();
      if (mode === 'enabled' || mode === 'disabled' || mode === 'auto') {
        setStudyExtState(mode);
        try { localStorage.setItem('tvguard_ext_study_v1', mode); } catch {}
      }
    });
    const unsubSharedAi = onValue(ref(services.db, 'app_release/sharedAiConfig'), (snap) => {
      const val = snap.val();
      if (!val) return setSharedAiKeys([]);
      if (Array.isArray(val.keys)) setSharedAiKeys(val.keys.filter(Boolean));
      else if (val.keys && typeof val.keys === 'object') setSharedAiKeys(Object.values(val.keys).filter(Boolean));
      else setSharedAiKeys([]);
    });
    const unsubOta = onValue(ref(services.db, 'app_release/latest'), (snap) => {
      const val = snap.val() || null;
      setOtaLatest(val);
      if (val) {
        setOtaVerCode(String(val.versionCode || 13));
        setOtaVerName(val.versionName || '9.3.0-smart-guard');
        setOtaApkUrl(val.apkUrl || '');
        setOtaSha256(val.sha256 || '');
        setOtaChangelog(val.changelog || '');
        setOtaForce(!!val.forceUpdate);
      }
    });
    return () => {
      unsubDevs(); unsubProfiles(); unsubFq(); unsubFcmTok(); unsubFcmCfg(); unsubAiKey(); unsubExt(); unsubSharedAi(); unsubOta();
    };
  }, [services, user]);

  const deviceIdsKey = Object.keys(devices).sort().join(',');

  // Watch events, live states, presences & watchHistories across ALL paired devices (TV + Tablet simultaneously!)
  useEffect(() => {
    if (!services || !user || !deviceIdsKey) {
      setAllDeviceEvents([]);
      setAllDeviceStates({});
      setAllDevicePresences({});
      setAllDeviceWatchHistories({});
      return;
    }
    const devIds = deviceIdsKey.split(',').filter(Boolean);
    const unsubs = [];
    devIds.forEach((devId) => {
      unsubs.push(
        onValue(ref(services.db, `devices/${devId}/state`), (snap) => {
          const val = snap.val();
          setAllDeviceStates((prev) => ({ ...prev, [devId]: val || null }));
        })
      );
      unsubs.push(
        onValue(ref(services.db, `devices/${devId}/presence`), (snap) => {
          const val = snap.val();
          setAllDevicePresences((prev) => ({ ...prev, [devId]: val || { online: false, lastSeen: 0 } }));
        })
      );
      unsubs.push(
        onValue(ref(services.db, `devices/${devId}/watchHistory`), (snap) => {
          const val = snap.val();
          const raw = Array.isArray(val) ? val : val && typeof val === 'object' ? Object.values(val) : [];
          const clean = raw.filter((i) => i && (i.title || i.channel)).sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0)).slice(0, 40);
          setAllDeviceWatchHistories((prev) => ({ ...prev, [devId]: clean }));
        })
      );
      unsubs.push(
        onValue(query(ref(services.db, `devices/${devId}/events`), limitToLast(15)), (snap) => {
        const val = snap.val() || {};
        const devInfo = devicesRef.current[devId] || {};
        const devName = devInfo.name || (devInfo.deviceType === 'tablet' ? 'Tablet' : 'TV');
        const devType = devInfo.deviceType || 'tv';
        const list = Object.entries(val).map(([id, ev]) => ({
          id: `${devId}_${id}`,
          rawId: id,
          deviceId: devId,
          deviceName: devName,
          deviceType: devType,
          ...ev
        }));

        allDevMapRef.current = { ...allDevMapRef.current, [devId]: list };
        const merged = Object.values(allDevMapRef.current)
          .flat()
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
          .slice(0, 30);
        setAllDeviceEvents(merged);

        if (!allDevBootstrappedRef.current.has(devId)) {
          list.forEach((ev) => seenAllEventsRef.current.add(ev.id));
          allDevBootstrappedRef.current.add(devId);
          return;
        }

        const fresh = list
          .filter((ev) => !seenAllEventsRef.current.has(ev.id))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        fresh.forEach((ev) => seenAllEventsRef.current.add(ev.id));

        const important = fresh.find((ev) => ev.type !== 'TIME_REQUEST');
        if (important) {
          setUnreadAlerts((c) => Math.min(99, c + fresh.length));
          if (important.type === 'SCREEN_ON' || important.type === 'DEVICE_BOOT') {
            notify(`🔔 ${important.title || `${devName} vừa được mở!`}`);
          }
          if (webPushRef.current.enabled) {
            showPwaNotification({
              title: important.title || `🔔 ${devName}`,
              body: important.detail || important.appName || `Ghi nhận trên ${devName}`,
              tag: `ev-${important.id}`,
              urgent: important.type === 'TAMPER_ATTEMPT' || important.type === 'CONTENT_BLOCKED' || important.type === 'SCREEN_ON' || important.type === 'DEVICE_BOOT',
              playSound: webPushRef.current.sound
            });
          }
        }
      })
      );
    });
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [services, user, deviceIdsKey]);

  // Listen to selected TV/Tablet state, meta, presence, events, watchHistory, and Command ACK
  useEffect(() => {
    if (!services || !selectedDevId) return;
    lastPendingReqIdRef.current = null;
    formsHydratedDevRef.current = '';
    setLastAck(null);

    // Fallback load per-device photos if shared family_quotas/parentPhotos is empty
    get(ref(services.db, `devices/${selectedDevId}/config/videoWarning`)).then((snap) => {
      const val = snap.val() || {};
      if (typeof val.dadPhotoBase64 === 'string' && val.dadPhotoBase64.startsWith('data:image')) {
        setVwDadPhoto((prev) => prev || val.dadPhotoBase64);
      } else if (typeof val.photoBase64 === 'string' && val.photoBase64.startsWith('data:image')) {
        setVwDadPhoto((prev) => prev || val.photoBase64);
      }
      if (typeof val.momPhotoBase64 === 'string' && val.momPhotoBase64.startsWith('data:image')) {
        setVwMomPhoto((prev) => prev || val.momPhotoBase64);
      }
    }).catch(() => {});

    const unsubState = onValue(ref(services.db, `devices/${selectedDevId}/state`), (snap) => {
      const s = snap.val();
      setTvState(s);
      if (s && formsHydratedDevRef.current !== selectedDevId) {
        formsHydratedDevRef.current = selectedDevId;
        if (s.bedtime) {
          setBedEnabled(!!s.bedtime.enabled);
          setBedStart(minToTime(s.bedtime.startMinutes));
          setBedEnd(minToTime(s.bedtime.endMinutes));
          const wkndOn = !!s.bedtime.weekendEnabled;
          setBedWeekendEnabled(wkndOn);
          setBedMode(s.bedtime.mode || (wkndOn ? 'WEEKEND' : 'DAILY'));
          setBedWeekendStart(minToTime(s.bedtime.weekendStartMinutes ?? (22 * 60 + 30)));
          setBedWeekendEnd(minToTime(s.bedtime.weekendEndMinutes ?? (7 * 60 + 30)));
          if (s.bedtime.daySchedules && typeof s.bedtime.daySchedules === 'object') {
            setBedDaySchedules((prev) => {
              const next = { ...prev };
              for (const k of Object.keys(next)) {
                const d = s.bedtime.daySchedules[k];
                if (d) {
                  next[k] = {
                    enabled: d.enabled !== false,
                    start: minToTime(d.startMinutes ?? (21 * 60 + 30)),
                    end: minToTime(d.endMinutes ?? (6 * 60 + 30))
                  };
                }
              }
              return next;
            });
          }
          const slotsRaw = s.bedtime.extraSlots;
          setBedExtraSlots(Array.isArray(slotsRaw) ? slotsRaw : slotsRaw && typeof slotsRaw === 'object' ? Object.values(slotsRaw) : []);
        }
        setDeviceDailyLimit(Number(s.deviceDailyLimitMinutes || 0));
        if (s.masterAuthMode) setMasterMode(s.masterAuthMode);
        if (s.alerts) {
          setAlertEnabled(s.alerts.enabled !== false);
          setAlertScreenOn(s.alerts.onScreenOn !== false);
          setAlertMediaApp(s.alerts.onMediaApp !== false);
          setAlertTimeReq(s.alerts.onTimeRequest !== false);
          if (typeof s.alerts.ntfyTopic === 'string') setNtfyTopic(s.alerts.ntfyTopic);
        }
        if (s.contentFilter) {
          const cf = s.contentFilter;
          const toList = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []).filter(Boolean);
          setCfEnabled(!!cf.enabled);
          setCfBlockShorts(cf.blockShorts !== false);
          setCfSafeSocial(cf.safeSocialEnabled !== false);
          setCfShortMaxSec(cf.shortMaxSeconds ?? 65);
          setCfShortActionMode(cf.shortActionMode === 'BACK_SKIP' ? 'BACK_SKIP' : 'LOCK_PIN');
          setCfShortTargetApps(toList(cf.shortTargetApps));
          setCfChannelMode(cf.channelFilterMode === 'WHITELIST' ? 'WHITELIST' : 'BLACKLIST');
          setCfBlockedChannels(toList(cf.blockedChannels));
          setCfAllowedChannels(toList(cf.allowedChannels));
          setCfBlockedKeywords(toList(cf.blockedKeywords));
        }
        if (s.autoContext) {
          setAutoContext(normalizeAutoContext(s.autoContext));
        }
        if (s.videoWarning) {
          const vw = s.videoWarning;
          setVwEnabled(vw.enabled !== false);
          setVwScope(['ALL_DEVICE', 'ENTERTAINMENT', 'VIDEO_ONLY'].includes(vw.scope) ? vw.scope : 'ALL_DEVICE');
          setVwExemptLearning(vw.exemptLearning !== false);
          setVwInterval(vw.intervalMinutes ?? 15);
          setVwSpeakerMode(['DAD', 'MOM', 'ALTERNATE'].includes(vw.speakerMode) ? vw.speakerMode : 'ALTERNATE');
          setVwThemeMode(['AUTO_ESCALATE', 'WARM_DARK', 'DAYLIGHT_IVORY', 'CRIMSON_STRICT'].includes(vw.themeMode) ? vw.themeMode : 'AUTO_ESCALATE');
          setVwDadTitle(vw.dadTitle || vw.title || 'Con dừng xem nhé, Bố nhắc đấy!');
          setVwDadMessage(vw.dadMessage || vw.message || VW_DAD_TEMPLATES[0]);
          setVwMomTitle(vw.momTitle || 'Mẹ thấy con xem hơi lâu rồi đấy!');
          setVwMomMessage(vw.momMessage || VW_MOM_TEMPLATES[0]);
          setVwCountdown(vw.countdownSeconds ?? 5);
          setVwAutoLockSec(vw.autoLockAfterSeconds ?? 0);
          setVwPauseVideo(vw.pauseVideo !== false);
          setVwPlaySound(vw.playSound !== false);
          setVwIncludeBrowsers(vw.includeBrowsers !== false);
        }
      }
      const req = s?.pendingRequest;
      if (req?.id) {
        if (lastPendingReqIdRef.current !== null && lastPendingReqIdRef.current !== req.id && webPushRef.current.enabled) {
          showPwaNotification({
            title: `🙋 Xin thêm +${req.requestedMinutes || 15}p: ${req.appName || req.packageName}`,
            body: 'Mở TV Guard 4G để duyệt ngay.',
            tag: `req-${req.id}`,
            urgent: true,
            playSound: webPushRef.current.sound
          });
        }
        lastPendingReqIdRef.current = req.id;
      } else {
        lastPendingReqIdRef.current = '';
      }
    });

    const unsubMeta = onValue(ref(services.db, `devices/${selectedDevId}/meta`), (snap) => {
      const m = snap.val();
      setDeviceMeta(m);
      if (m && user) {
        if (m.tvAuthUid) {
          set(ref(services.db, `family_quotas/${user.uid}/members/${m.tvAuthUid}`), true).catch(() => {});
        }
        setDevices((prev) => {
          const cur = prev[selectedDevId];
          const patch = {};
          if (cur && m.deviceType && cur.deviceType !== m.deviceType) patch.deviceType = m.deviceType;
          if (cur && m.appVersionCode && cur.appVersionCode !== m.appVersionCode) patch.appVersionCode = m.appVersionCode;
          if (cur && m.appVersionName && cur.appVersionName !== m.appVersionName) patch.appVersionName = m.appVersionName;
          if (Object.keys(patch).length > 0) {
            update(ref(services.db, `users/${user.uid}/devices/${selectedDevId}`), patch).catch(() => {});
          }
          return prev;
        });
      }
    });

    const unsubPres = onValue(ref(services.db, `devices/${selectedDevId}/presence`), (snap) => {
      setPresence(snap.val() || { online: false, lastSeen: 0 });
    });

    const unsubAck = onValue(ref(services.db, `devices/${selectedDevId}/lastCommandAck`), (snap) => {
      const ack = snap.val();
      if (!ack) return;
      setLastAck(ack);
      if (ack.at && ack.at > lastAckAtRef.current && Date.now() - ack.at < 20_000) {
        lastAckAtRef.current = ack.at;
        notify(`${ack.ok ? '✅' : '⚠️'} ${ack.message}`);
      }
    });

    const unsubEvents = onValue(query(ref(services.db, `devices/${selectedDevId}/events`), limitToLast(40)), (snap) => {
      const val = snap.val() || {};
      const list = Object.entries(val).map(([id, ev]) => ({ id, ...ev })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setEvents(list);
    });

    const unsubWh = onValue(ref(services.db, `devices/${selectedDevId}/watchHistory`), (snap) => {
      const val = snap.val();
      const raw = Array.isArray(val) ? val : val && typeof val === 'object' ? Object.values(val) : [];
      setWatchHistory(raw.filter((i) => i && (i.title || i.channel)).sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0)).slice(0, 50));
    });

    return () => {
      unsubState(); unsubMeta(); unsubPres(); unsubAck(); unsubEvents(); unsubWh();
    };
  }, [services, selectedDevId, user]);

  // ==================== ATOMIC FIREBASE WRITERS (P0 RACE-CONDITION FIX) ====================

  const sendCommand = async (payload) => {
    if (!services || !selectedDevId) return;
    try {
      await push(ref(services.db, `devices/${selectedDevId}/commands`), { ...payload, createdAt: Date.now() });
    } catch (err) {
      notify(`Lỗi gửi lệnh: ${err?.message || 'Kiểm tra mạng'}`);
    }
  };

  const sendCommandToDevices = async (devIds, payload) => {
    if (!services) return;
    const targets = (devIds && devIds.length > 0) ? devIds : (selectedDevId ? [selectedDevId] : []);
    try {
      await Promise.all(
        targets.map((devId) =>
          push(ref(services.db, `devices/${devId}/commands`), { ...payload, createdAt: Date.now() })
        )
      );
    } catch (err) {
      notify(`Lỗi gửi lệnh đa máy: ${err?.message || 'Kiểm tra mạng'}`);
    }
  };

  const updateAppRuleForDevice = async (devId, app, patch) => {
    if (!services || !devId || !app?.packageName) return;
    try {
      const key = encodePkgKey(app.packageName);
      const merged = {
        packageName: app.packageName,
        appName: app.appName,
        lockOnLaunch: !!app.lockOnLaunch,
        dailyLimitMinutes: app.dailyLimitMinutes || 0,
        weekendScheduleEnabled: !!app.weekendScheduleEnabled,
        weekendLimitMinutes: app.weekendLimitMinutes || 0,
        isLearningApp: !!app.isLearningApp,
        safeChatCallOnly: !!app.safeChatCallOnly,
        forceLocked: !!app.forceLocked,
        customAuthEnabled: !!app.customAuthEnabled,
        customAuthMode: app.customAuthMode || 'PIN_ONLY',
        ...patch
      };
      await update(ref(services.db, `devices/${devId}/config`), {
        updatedAt: serverTimestamp(),
        [`policies/${key}`]: merged
      });
      notify(`Đã cập nhật ${app.appName}!`);
    } catch (err) {
      notify(`Lỗi cập nhật app: ${err?.message || ''}`);
    }
  };

  const updateGlobalConfig = async (patch) => {
    if (!services || !selectedDevId) return;
    try {
      const atomic = { updatedAt: serverTimestamp() };
      Object.entries(patch).forEach(([k, v]) => {
        atomic[`global/${k}`] = v;
      });
      await update(ref(services.db, `devices/${selectedDevId}/config`), atomic);
    } catch (err) {
      notify(`Lỗi đồng bộ: ${err?.message || ''}`);
    }
  };

  const updateAppRule = async (app, patch) => {
    if (!services || !selectedDevId) return;
    try {
      const key = encodePkgKey(app.packageName);
      const merged = {
        packageName: app.packageName,
        appName: app.appName,
        lockOnLaunch: !!app.lockOnLaunch,
        dailyLimitMinutes: app.dailyLimitMinutes || 0,
        weekendScheduleEnabled: !!app.weekendScheduleEnabled,
        weekendLimitMinutes: app.weekendLimitMinutes || 0,
        isLearningApp: !!app.isLearningApp,
        safeChatCallOnly: !!app.safeChatCallOnly,
        forceLocked: !!app.forceLocked,
        customAuthEnabled: !!app.customAuthEnabled,
        customAuthMode: app.customAuthMode || 'COMBINED',
        ...patch
      };
      await update(ref(services.db, `devices/${selectedDevId}/config`), {
        updatedAt: serverTimestamp(),
        [`policies/${key}`]: merged
      });
      notify('Đã đồng bộ quy tắc xuống thiết bị!');
    } catch (err) {
      notify(`Lỗi lưu quy tắc: ${err?.message || ''}`);
    }
  };

  const syncFamilyMembers = async () => {
    if (!services || !user) return;
    for (const devId of Object.keys(devices)) {
      try {
        const snap = await get(ref(services.db, `devices/${devId}/meta/tvAuthUid`));
        if (snap.val()) {
          await set(ref(services.db, `family_quotas/${user.uid}/members/${snap.val()}`), true);
        }
      } catch {
        // ignore
      }
    }
  };

  const handleParentPhotoUpload = async (speaker, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressParentPortrait34(file);
      if (speaker === 'MOM') {
        setVwMomPhoto(dataUrl); setVwMomPhotoDirty(true); setVwMomPhotoCleared(false);
      } else {
        setVwDadPhoto(dataUrl); setVwDadPhotoDirty(true); setVwDadPhotoCleared(false);
      }
      notify(`Đã chọn ảnh ${speaker === 'MOM' ? 'Mẹ' : 'Bố'} — bấm Lưu để đồng bộ!`);
    } catch (err) {
      notify(err.message || 'Không xử lý được ảnh');
    } finally {
      e.target.value = '';
    }
  };

  const saveVideoWarning = async (syncAllDevices = false) => {
    if (!services || !selectedDevId || !user) return;
    setVwSaving(true);
    try {
      const now = Date.now();
      const baseCfg = {
        enabled: vwEnabled,
        scope: vwScope,
        exemptLearning: vwExemptLearning,
        intervalMinutes: Math.max(1, Math.min(180, Number(vwInterval) || 15)),
        speakerMode: vwSpeakerMode,
        themeMode: vwThemeMode,
        title: vwDadTitle.trim() || 'Con dừng xem nhé, Bố nhắc đấy!',
        message: vwDadMessage.trim() || VW_DAD_TEMPLATES[0],
        dadTitle: vwDadTitle.trim() || 'Con dừng xem nhé, Bố nhắc đấy!',
        dadMessage: vwDadMessage.trim() || VW_DAD_TEMPLATES[0],
        momTitle: vwMomTitle.trim() || 'Mẹ thấy con xem hơi lâu rồi đấy!',
        momMessage: vwMomMessage.trim() || VW_MOM_TEMPLATES[0],
        countdownSeconds: Math.max(0, Math.min(30, Number(vwCountdown) || 0)),
        autoLockAfterSeconds: Math.max(0, Math.min(600, Number(vwAutoLockSec) || 0)),
        pauseVideo: vwPauseVideo,
        playSound: vwPlaySound,
        includeBrowsers: vwIncludeBrowsers,
        avatarMode: 'PHOTO'
      };

      // 1. Save Dad & Mom portraits ONCE to shared family_quotas/{uid}/parentPhotos (syncs to BOTH TV & Tablet!)
      const photoPatch = {};
      if (vwDadPhotoCleared) {
        photoPatch.dadPhotoBase64 = ''; photoPatch.clearDadPhoto = true; photoPatch.dadPhotoUpdatedAt = 0;
      } else if (vwDadPhotoDirty && vwDadPhoto) {
        photoPatch.dadPhotoBase64 = vwDadPhoto; photoPatch.clearDadPhoto = false; photoPatch.dadPhotoUpdatedAt = now;
      }
      if (vwMomPhotoCleared) {
        photoPatch.momPhotoBase64 = ''; photoPatch.clearMomPhoto = true; photoPatch.momPhotoUpdatedAt = 0;
      } else if (vwMomPhotoDirty && vwMomPhoto) {
        photoPatch.momPhotoBase64 = vwMomPhoto; photoPatch.clearMomPhoto = false; photoPatch.momPhotoUpdatedAt = now;
      }
      if (Object.keys(photoPatch).length > 0) {
        await syncFamilyMembers();
        await update(ref(services.db, `family_quotas/${user.uid}/parentPhotos`), photoPatch);
      }

      // 2. Atomic single-call update to selected device (or ALL devices in family)
      const targetIds = syncAllDevices ? Object.keys(devices) : [selectedDevId];
      for (const devId of targetIds) {
        const atomic = { updatedAt: serverTimestamp() };
        Object.entries({ ...baseCfg, ...photoPatch }).forEach(([k, v]) => {
          atomic[`videoWarning/${k}`] = v;
        });
        await update(ref(services.db, `devices/${devId}/config`), atomic);
      }

      setVwDadPhotoDirty(false); setVwDadPhotoCleared(false);
      setVwMomPhotoDirty(false); setVwMomPhotoCleared(false);
      notify(syncAllDevices && targetIds.length > 1
        ? `✅ Đã đồng bộ cấu hình & ảnh Bố/Mẹ xuống cả ${targetIds.length} thiết bị!`
        : '✅ Đã đồng bộ cấu hình cảnh báo xuống thiết bị!');
    } catch (err) {
      notify(`Lỗi đồng bộ cảnh báo: ${err?.message || ''}`);
    } finally {
      setVwSaving(false);
    }
  };

  const handleTestWarning = async (speaker, warningNumber = 1) => {
    await saveVideoWarning(false);
    await sendCommand({ type: 'TEST_VIDEO_WARNING', speaker, warningNumber });
    notify(`${speaker === 'MOM' ? '👩' : '👨'} Đã gửi lệnh thử — chờ phản hồi từ thiết bị...`);
  };

  const handleSwitchLanguage = async (nextLang) => {
    const target = nextLang || (lang === 'vi' ? 'en' : 'vi');
    setLang(target);
    if (services && selectedDevId) {
      await updateGlobalConfig({ language: target });
    }
    notify(target === 'en' ? '🌐 Switched to English (synced to TV)' : '🌐 Đã chuyển sang Tiếng Việt (đồng bộ TV)');
  };

  const handleSetOverlayDismissMode = async (mode) => {
    const clean = mode === 'REMOTE_DIRECT' ? 'REMOTE_DIRECT' : 'PIN_REQUIRED';
    await updateGlobalConfig({ overlayDismissMode: clean });
    notify(
      clean === 'REMOTE_DIRECT'
        ? t('🎮 Đã cho phép tắt thông báo trực tiếp bằng điều khiển TV!', '🎮 Direct TV remote dismiss enabled!')
        : t('🔒 Đã bật yêu cầu nhập mã PIN phụ huynh khi tắt thông báo trên TV!', '🔒 Parent PIN required to dismiss notifications on TV!')
    );
  };

  const handleToggleWarningEnabled = async (nextEnabled) => {
    setVwEnabled(nextEnabled);
    if (!services || !selectedDevId) return;
    try {
      await update(ref(services.db, `devices/${selectedDevId}/config`), {
        updatedAt: serverTimestamp(),
        'videoWarning/enabled': nextEnabled
      });
      notify(nextEnabled ? `✅ Đã BẬT tự động nhắc mỗi ${vwInterval}p` : '⏸️ Đã TẮT tự động nhắc định kỳ');
    } catch (err) {
      notify(`Lỗi cập nhật: ${err?.message || ''}`);
    }
  };

  const handleDismissWarning = async () => {
    await sendCommand({ type: 'DISMISS_VIDEO_WARNING', resumeApp: true, goHome: false });
    notify(`▶ Đang tắt lời nhắc & tiếp tục chạy app trên ${getDeviceTypeLabel(tvState?.deviceType || deviceMeta?.deviceType || 'tv')}...`);
  };

  const handleSetDeviceDailyLimit = async (minutes) => {
    setDeviceDailyLimit(minutes);
    await updateGlobalConfig({ deviceDailyLimitMinutes: minutes });
    notify(minutes > 0 ? `⏱️ Đã đặt giới hạn toàn máy: ${minutes} phút/ngày!` : '⏱️ Đã mở tự do thời gian toàn máy');
  };

  const handleGrantDeviceBonus = async (minutes) => {
    await sendCommand({ type: 'DEVICE_BONUS', minutes });
    notify(`✅ Đã thưởng +${minutes} phút cho toàn máy!`);
  };

  const buildBedtimePayload = (enabledOverride) => {
    const serializedDays = {};
    for (const [k, r] of Object.entries(bedDaySchedules || {})) {
      serializedDays[k] = {
        enabled: !!r.enabled,
        startMinutes: timeToMin(r.start),
        endMinutes: timeToMin(r.end)
      };
    }
    return {
      enabled: enabledOverride !== undefined ? enabledOverride : bedEnabled,
      mode: bedMode,
      startMinutes: timeToMin(bedStart),
      endMinutes: timeToMin(bedEnd),
      weekendEnabled: bedMode === 'WEEKEND' || bedWeekendEnabled,
      weekendStartMinutes: timeToMin(bedWeekendStart),
      weekendEndMinutes: timeToMin(bedWeekendEnd),
      daySchedules: serializedDays,
      extraSlots: bedExtraSlots
    };
  };

  const handleToggleBedtimeEnabled = async (nextEnabled) => {
    setBedEnabled(nextEnabled);
    await updateGlobalConfig({ bedtime: buildBedtimePayload(nextEnabled) });
    notify(nextEnabled ? '🌙 Đã BẬT khung giờ cấm!' : '🌙 Đã TẮT khung giờ cấm');
  };

  const handleSaveBedtimeFull = async () => {
    await updateGlobalConfig({ bedtime: buildBedtimePayload(bedEnabled) });
    notify('💾 Đã lưu tất cả khung giờ cấm (hỗ trợ từng ngày T2–CN)!');
  };

  const handleSetZaloMode = async (socialApp, mode) => {
    if (!socialApp) return;
    const isFb = socialApp.packageName === 'com.facebook.katana' || socialApp.packageName === 'com.facebook.lite';
    const label = socialApp.appName || (isFb ? 'Facebook' : 'Zalo');
    if (mode === 'chat_call') {
      await updateAppRule(socialApp, { forceLocked: false, lockOnLaunch: false, safeChatCallOnly: true });
      if (!cfSafeSocial) {
        setCfSafeSocial(true);
        await saveContentFilter({ safeSocialEnabled: true });
      }
      notify(
        isFb
          ? `💬 ${label}: Đã bật chế độ an toàn — chặn Reels, Watch/Video & Game!`
          : `💬 ${label}: Đã mở Nhắn tin & Gọi điện — tự chặn Video, Khám phá & Game!`
      );
    } else if (mode === 'lock') {
      await updateAppRule(socialApp, { forceLocked: true, safeChatCallOnly: false });
      notify(`⛔ Đã khóa hoàn toàn ứng dụng ${label}!`);
    } else {
      await updateAppRule(socialApp, { forceLocked: false, safeChatCallOnly: false });
      notify(`✅ Đã mở tự do ứng dụng ${label}!`);
    }
  };

  const handleToggleSafeSocial = async (nextEnabled) => {
    setCfSafeSocial(nextEnabled);
    await saveContentFilter({ safeSocialEnabled: nextEnabled });
    notify(nextEnabled ? '💬 Đã BẬT: Cho nhắn tin/gọi Zalo, Mess, FB — khóa Video & Game!' : 'Đã tắt lá chắn Video/Game MXH');
  };

  const saveContentFilter = async (override = {}, syncAllDevices = false) => {
    if (!services || !selectedDevId) return;
    const rawSec = override.shortMaxSeconds !== undefined ? override.shortMaxSeconds : cfShortMaxSec;
    const clampedSec = Math.max(0, Math.min(600, Number(rawSec) || 0));
    const rawAction = override.shortActionMode !== undefined ? override.shortActionMode : cfShortActionMode;
    const rawTargets = override.shortTargetApps !== undefined ? override.shortTargetApps : cfShortTargetApps;
    const payload = {
      enabled: cfEnabled,
      blockShorts: cfBlockShorts,
      safeSocialEnabled: cfSafeSocial,
      channelFilterMode: cfChannelMode,
      blockedChannels: cfBlockedChannels,
      allowedChannels: cfAllowedChannels,
      blockedKeywords: cfBlockedKeywords,
      ...override,
      shortMaxSeconds: clampedSec,
      shortActionMode: rawAction === 'BACK_SKIP' ? 'BACK_SKIP' : 'LOCK_PIN',
      shortTargetApps: Array.isArray(rawTargets) ? rawTargets.filter(Boolean) : []
    };
    const targetIds = syncAllDevices && Object.keys(devices).length > 0 ? Object.keys(devices) : [selectedDevId];
    for (const devId of targetIds) {
      await update(ref(services.db, `devices/${devId}/config`), {
        updatedAt: serverTimestamp(),
        contentFilter: payload
      });
    }
    notify(
      targetIds.length > 1
        ? `🛡️ Đã đồng bộ bộ lọc Shorts & nội dung cho cả ${targetIds.length} thiết bị!`
        : 'Đã lưu bộ lọc nội dung xuống thiết bị!'
    );
  };

  const handleQuickToggleShortsFilter = async (nextEnabled) => {
    setCfEnabled(nextEnabled);
    if (nextEnabled) {
      setCfBlockShorts(true);
    }
    await saveContentFilter(
      nextEnabled ? { enabled: true, blockShorts: true } : { enabled: false },
      Object.keys(devices).length > 1
    );
  };

  const quickBlockChannelNow = async (channelName) => {
    const ch = (channelName || '').trim();
    if (!ch) return;
    const exists = cfBlockedChannels.some((c) => c.toLowerCase() === ch.toLowerCase());
    const nextList = exists ? cfBlockedChannels : [...cfBlockedChannels, ch];
    setCfEnabled(true); setCfChannelMode('BLACKLIST'); setCfBlockedChannels(nextList);
    await saveContentFilter({ enabled: true, channelFilterMode: 'BLACKLIST', blockedChannels: nextList });
    notify(`🚫 Đã chặn kênh "${ch}"!`);
  };

  const quickUnblockChannel = async (channelName) => {
    const nextList = cfBlockedChannels.filter((c) => c.toLowerCase() !== (channelName || '').trim().toLowerCase());
    setCfBlockedChannels(nextList);
    await saveContentFilter({ blockedChannels: nextList });
    notify(`✅ Đã bỏ chặn kênh "${channelName}"`);
  };

  const quickAllowChannel = async (channelName) => {
    const ch = (channelName || '').trim();
    if (!ch) return;
    const exists = cfAllowedChannels.some((c) => c.toLowerCase() === ch.toLowerCase());
    const nextList = exists ? cfAllowedChannels : [...cfAllowedChannels, ch];
    setCfAllowedChannels(nextList);
    await saveContentFilter({ allowedChannels: nextList });
    notify(`✅ Đã duyệt kênh "${ch}"`);
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      if (isRegister) await createUserWithEmailAndPassword(services.auth, email.trim(), password);
      else await signInWithEmailAndPassword(services.auth, email.trim(), password);
    } catch (err) {
      setAuthError(err.message || 'Đăng nhập thất bại');
    }
  };

  const handlePairTv = async () => {
    const code = pairCodeInput.trim().toUpperCase();
    if (code.length < 4) return notify('Nhập mã ghép nối 6 ký tự trên TV/Tablet');
    try {
      const snap = await get(ref(services.db, `pairing/${code}`));
      if (!snap.exists()) return notify('Không tìm thấy mã này — kiểm tra máy đã mở mạng chưa');
      const { deviceId, model, expiresAt, deviceType } = snap.val();
      const resolvedType = deviceType || 'tv';
      if (expiresAt && Date.now() > expiresAt) return notify('Mã ghép nối đã hết hạn (10 phút). Bấm tạo mã mới trên thiết bị!');
      const finalName = pairNameInput.trim() || (resolvedType === 'tablet' ? (model || 'Tablet') : (model || 'TV TCL'));
      await update(ref(services.db, `devices/${deviceId}/meta`), { ownerUid: user.uid, name: finalName });
      await set(ref(services.db, `users/${user.uid}/devices/${deviceId}`), { deviceId, name: finalName, deviceType: resolvedType, pairedAt: Date.now() });
      await remove(ref(services.db, `pairing/${code}`)).catch(() => {});
      if (window.location.search.includes('pair=')) window.history.replaceState({}, '', window.location.pathname);
      setSelectedDevId(deviceId);
      setPairCodeInput('');
      notify(`✅ Ghép nối ${getDeviceIcon(resolvedType)} ${finalName} thành công!`);
    } catch (err) {
      notify(`Ghép nối thất bại: ${err?.message || ''}`);
    }
  };

  const handleRenameDevice = async (dev) => {
    const nextName = window.prompt('Tên mới cho thiết bị:', dev.name || '');
    if (!nextName?.trim()) return;
    const clean = nextName.trim();
    await update(ref(services.db, `users/${user.uid}/devices/${dev.deviceId}`), { name: clean });
    await update(ref(services.db, `devices/${dev.deviceId}/meta`), { name: clean }).catch(() => {});
    notify(`Đã đổi tên thành "${clean}"!`);
  };

  const handleUnpairDevice = async (dev) => {
    if (!window.confirm(`Gỡ thiết bị "${dev.name}" khỏi tài khoản?`)) return;
    await remove(ref(services.db, `users/${user.uid}/devices/${dev.deviceId}`));
    await remove(ref(services.db, `devices/${dev.deviceId}/meta/ownerUid`)).catch(() => {});
    if (selectedDevId === dev.deviceId) setSelectedDevId('');
    notify(`Đã gỡ "${dev.name}"`);
  };

  const saveFamilyQuota = async (overridePatch = {}) => {
    if (!services || !user) return;
    await syncFamilyMembers();
    const curCfg = familyQuotaData?.config || {};
    await update(ref(services.db, `family_quotas/${user.uid}/config`), {
      enabled: fqEnabled,
      dailyLimitMinutes: Math.max(0, Math.min(1440, Number(fqDailyLimit) || 0)),
      weekendEnabled: fqWeekendEnabled,
      weekendLimitMinutes: Math.max(0, Math.min(1440, Number(fqWeekendLimit) || 0)),
      bonusMinutesToday: curCfg.bonusMinutesToday || 0,
      bonusDate: curCfg.bonusDate || '',
      updatedAt: Date.now(),
      ...overridePatch
    });
    notify('Đã đồng bộ Tổng hạn mức chung TV + Tablet!');
  };

  const grantFamilyBonus = async (minutes) => {
    const todayStr = tvState?.today || getLocalTodayDate();
    const curCfg = familyQuotaData?.config || {};
    const prevBonus = curCfg.bonusDate === todayStr ? Number(curCfg.bonusMinutesToday || 0) : 0;
    await saveFamilyQuota({ bonusMinutesToday: minutes === 0 ? 0 : prevBonus + minutes, bonusDate: todayStr });
  };

  const bulkSetGroupLock = async (appsInGroup, lock) => {
    if (!services || !selectedDevId || !appsInGroup.length) return;
    const atomic = { updatedAt: serverTimestamp() };
    let skippedChatCall = 0;
    appsInGroup.forEach((a) => {
      // Preserve Zalo/Messenger "Chat & Call Only" mode when bulk-locking social/browser group
      if (lock && a.safeChatCallOnly) {
        skippedChatCall += 1;
        return;
      }
      atomic[`policies/${encodePkgKey(a.packageName)}`] = {
        packageName: a.packageName, appName: a.appName, lockOnLaunch: !!a.lockOnLaunch,
        dailyLimitMinutes: a.dailyLimitMinutes || 0, weekendScheduleEnabled: !!a.weekendScheduleEnabled,
        weekendLimitMinutes: a.weekendLimitMinutes || 0, isLearningApp: !!a.isLearningApp,
        safeChatCallOnly: !!a.safeChatCallOnly,
        forceLocked: lock, customAuthEnabled: !!a.customAuthEnabled, customAuthMode: a.customAuthMode || 'COMBINED'
      };
    });
    await update(ref(services.db, `devices/${selectedDevId}/config`), atomic);
    notify(lock
      ? (skippedChatCall > 0 ? `⛔ Đã chặn nhóm (giữ nguyên chế độ Chỉ Nhắn & Gọi của Zalo/Mess)!` : `⛔ Đã chặn ${appsInGroup.length} app!`)
      : `✅ Đã mở khóa ${appsInGroup.length} app!`);
  };

  const autoMarkLearningApps = async () => {
    if (!services || !selectedDevId || !tvState?.apps) return;
    const matched = Object.values(tvState.apps).filter((a) => LEARNING_PKGS.has(a.packageName) && !a.isLearningApp);
    if (!matched.length) return notify('Không có thêm app học tập phổ biến nào chưa gắn.');
    const atomic = { updatedAt: serverTimestamp() };
    matched.forEach((a) => {
      atomic[`policies/${encodePkgKey(a.packageName)}`] = { ...a, isLearningApp: true };
    });
    await update(ref(services.db, `devices/${selectedDevId}/config`), atomic);
    notify(`Đã gắn ${matched.length} ứng dụng học tập!`);
  };

  const saveCurrentAsProfile = async () => {
    const name = newProfileName.trim();
    if (!name) return notify('Nhập tên hồ sơ (vd: Bé lớn 8 tuổi)');
    const policiesMap = {};
    (tvState?.apps ? Object.values(tvState.apps) : []).forEach((a) => {
      if (a.lockOnLaunch || a.dailyLimitMinutes > 0 || a.weekendScheduleEnabled || a.isLearningApp) {
        policiesMap[encodePkgKey(a.packageName)] = {
          packageName: a.packageName, appName: a.appName, lockOnLaunch: !!a.lockOnLaunch,
          dailyLimitMinutes: a.dailyLimitMinutes || 0, weekendScheduleEnabled: !!a.weekendScheduleEnabled,
          weekendLimitMinutes: a.weekendLimitMinutes || 0, isLearningApp: !!a.isLearningApp
        };
      }
    });
    const profRef = push(ref(services.db, `users/${user.uid}/profiles`));
    await set(profRef, {
      id: profRef.key, name, avatar: newProfileAvatar,
      bedtime: tvState?.bedtime || { enabled: bedEnabled, startMinutes: timeToMin(bedStart), endMinutes: timeToMin(bedEnd), weekendEnabled: bedWeekendEnabled, weekendStartMinutes: timeToMin(bedWeekendStart), weekendEndMinutes: timeToMin(bedWeekendEnd) },
      unlockSessionMinutes: tvState?.unlockSessionMinutes || 15, studyModeEnabled: !!tvState?.studyModeEnabled,
      policies: policiesMap, createdAt: Date.now()
    });
    setNewProfileName('');
    notify(`Đã lưu hồ sơ "${newProfileAvatar} ${name}"!`);
  };

  const applyProfileToDevice = async (prof) => {
    if (!services || !selectedDevId || !prof) return;
    const atomic = {
      updatedAt: serverTimestamp(),
      'global/studyModeEnabled': !!prof.studyModeEnabled,
      'global/studyModeUntilMs': 0,
      'global/activeProfileName': `${prof.avatar || '👤'} ${prof.name}`
    };
    if (prof.bedtime) atomic['global/bedtime'] = prof.bedtime;
    if (prof.unlockSessionMinutes) atomic['global/unlockSessionMinutes'] = prof.unlockSessionMinutes;
    const profPolicies = prof.policies || {};
    (tvState?.apps ? Object.values(tvState.apps) : []).forEach((a) => {
      const k = encodePkgKey(a.packageName);
      const t = profPolicies[k];
      atomic[`policies/${k}`] = {
        packageName: a.packageName, appName: a.appName,
        lockOnLaunch: t ? !!t.lockOnLaunch : false, dailyLimitMinutes: t ? (t.dailyLimitMinutes || 0) : 0,
        weekendScheduleEnabled: t ? !!t.weekendScheduleEnabled : false, weekendLimitMinutes: t ? (t.weekendLimitMinutes || 0) : 0,
        isLearningApp: t ? !!t.isLearningApp : false, forceLocked: false,
        customAuthEnabled: !!a.customAuthEnabled, customAuthMode: a.customAuthMode || 'COMBINED'
      };
    });
    await update(ref(services.db, `devices/${selectedDevId}/config`), atomic);
    notify(`Đã áp dụng hồ sơ "${prof.name}"!`);
  };

  const saveMaster = async () => {
    const cleanPin = (masterPin || '').trim();
    if (!/^\d{4,6}$/.test(cleanPin)) {
      return notify(t('Nhập mã PIN gồm 4–6 chữ số', 'Enter a 4–6 digit PIN'));
    }
    const patch = {
      masterAuthMode: 'PIN_ONLY',
      stealthPinEnabled: true,
      masterPinHash: await hashSecret(cleanPin),
      masterPinLen: cleanPin.length
    };
    await updateGlobalConfig(patch);
    setMasterPin('');
    notify(t('✅ Đã lưu mã PIN phụ huynh mới!', '✅ Parent PIN saved!'));
  };

  const handleSaveAlerts = async (override = {}) => {
    const targetIds = Object.keys(devices).length > 0 ? Object.keys(devices) : (selectedDevId ? [selectedDevId] : []);
    if (!targetIds.length) return;
    const nextEnabled = override.enabled !== undefined ? override.enabled : alertEnabled;
    const nextScreenOn = override.onScreenOn !== undefined ? override.onScreenOn : alertScreenOn;
    const nextMediaApp = override.onMediaApp !== undefined ? override.onMediaApp : alertMediaApp;
    const nextTimeReq = override.onTimeRequest !== undefined ? override.onTimeRequest : alertTimeReq;
    const nextNtfy = (override.ntfyTopic !== undefined ? override.ntfyTopic : ntfyTopic).trim().replace(/[^a-zA-Z0-9_-]/g, '');

    for (const devId of targetIds) {
      const atomic = {
        updatedAt: serverTimestamp(),
        'alerts/enabled': nextEnabled,
        'alerts/onScreenOn': nextScreenOn,
        'alerts/onMediaApp': nextMediaApp,
        'alerts/onTimeRequest': nextTimeReq,
        'alerts/ntfyTopic': nextNtfy
      };
      if (tgToken.trim()) atomic['alerts/telegramBotToken'] = tgToken.trim();
      if (tgChatId.trim()) atomic['alerts/telegramChatId'] = tgChatId.trim();
      await update(ref(services.db, `devices/${devId}/config`), atomic);
    }
    setTgToken('');
    if (override.ntfyTopic !== undefined) setNtfyTopic(nextNtfy);
    notify(targetIds.length > 1
      ? `✅ Đã đồng bộ thông báo cho cả ${targetIds.length} thiết bị (TV & Tablet)!`
      : '✅ Đã lưu cài đặt thông báo!');
  };

  const publishOtaRelease = async () => {
    const code = parseInt(otaVerCode, 10);
    const url = otaApkUrl.trim();
    if (!code || code < 1) return notify('versionCode không hợp lệ');
    if (!/^https:\/\//i.test(url)) return notify('Link APK bắt buộc dùng HTTPS');
    const cleanSha = otaSha256.trim().toLowerCase();
    if (cleanSha && !/^[a-f0-9]{64}$/.test(cleanSha)) return notify('SHA-256 phải gồm 64 ký tự hex');
    const adminSnap = await get(ref(services.db, 'app_release/adminUid'));
    if (!adminSnap.exists()) await set(ref(services.db, 'app_release/adminUid'), user.uid);
    await set(ref(services.db, 'app_release/latest'), {
      versionCode: code, versionName: otaVerName.trim() || `${code}.0.0`, apkUrl: url,
      sha256: cleanSha, changelog: otaChangelog.trim(), forceUpdate: otaForce, publishedAt: Date.now()
    });
    notify(`Đã phát hành OTA v${otaVerName.trim() || code}!`);
  };

  const handleToggleWebPush = async (checked) => {
    if (!checked) { setWebPushEnabled(false); return notify('Đã tắt thông báo trình duyệt'); }
    if (!isWebNotificationSupported()) return notify('Trình duyệt chưa hỗ trợ Web Notification');
    const perm = await requestWebNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') { setWebPushEnabled(true); notify('Đã bật thông báo đẩy!'); }
    else { setWebPushEnabled(false); notify('Cần cấp quyền Thông báo trong cài đặt trình duyệt.'); }
  };

  const handleEnableFcm = async () => {
    setFcmBusy(true);
    try {
      const res = await registerFcmWebPush({ app: services.app, db: services.db, uid: user.uid, vapidKey: fcmVapidKey });
      if (res.ok) {
        setFcmToken(res.token); setNotifPerm('granted'); saveVapidKeyLocal(fcmVapidKey);
        await set(ref(services.db, `users/${user.uid}/fcmConfig/vapidKey`), fcmVapidKey.trim()).catch(() => {});
        notify('Đã kích hoạt Web Push nền (FCM)!');
      } else notify(res.error || 'Kích hoạt FCM thất bại');
    } finally {
      setFcmBusy(false);
    }
  };

  if (!services) return <FirebaseSetupScreen onSaved={() => window.location.reload()} />;
  if (!authReady) return <div className="wrap"><div className="card">Đang kết nối TV Guard Cloud...</div></div>;

  // Standalone Kid Study Hub via share link (?kid=<token>) — NO parent password required!
  if (sharedKidToken) {
    if (!user || !kidHubData) {
      return <div className="wrap"><div className="card">🎓 Đang mở Góc Học Tập của con...</div></div>;
    }
    const kidStudyBoard = normalizeStudyBoard(kidHubData.studyBoard || {});
    const kidExtraStudy = normalizeExtraStudy(kidHubData.extraStudy || {}, kidStudyBoard.children);
    return (
      <KidStudyPage
        studyBoard={kidStudyBoard}
        extraStudy={kidExtraStudy}
        kidDoneMap={kidDoneMap}
        tutorProgress={tutorProgress}
        onRecordTutorAttempt={handleRecordTutorAttempt}
        effectiveKeyPool={collectEffectiveAiKeys({ personalKeys: personalAiKeys, sharedKeys: sharedAiKeys })}
        azureSpeechConfig={azureSpeechConfig}
        isSharedTokenMode={true}
        onToggleSchoolDone={async (_childId, itemId, nextDone) => {
          await set(ref(services.db, `kid_study_hubs/${sharedKidToken}/kidDone/school_${itemId}`), Boolean(nextDone));
        }}
        onToggleExtraDone={async (_childId, clsId, lessonId, nextDone) => {
          await set(ref(services.db, `kid_study_hubs/${sharedKidToken}/kidDone/extra_${clsId}_${lessonId}`), Boolean(nextDone));
        }}
      />
    );
  }

  if (!user) {
    return (
      <div className="wrap" style={{ maxWidth: 420, marginTop: 36 }}>
        <div className="card">
          <div className="brand" style={{ marginBottom: 16 }}>
            <div className="logo">TV</div>
            <div>
              <h1>TV Guard 4G — Phụ huynh</h1>
              <small>Quản lý TV &amp; Tablet gọn nhẹ qua 4G/Wi-Fi</small>
            </div>
          </div>
          <form onSubmit={handleAuth}>
            <div className="field"><label>Email phụ huynh</label><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: '100%' }} /></div>
            <div className="field"><label>{t('Mật khẩu', 'Password')}</label><input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} style={{ width: '100%' }} /></div>
            {authError && <div style={{ color: '#f87171', fontSize: 13, marginBottom: 10 }}>{authError}</div>}
            <button className="primary" style={{ width: '100%', padding: 12 }} type="submit">{isRegister ? t('Tạo tài khoản', 'Create Account') : t('Đăng nhập', 'Sign In')}</button>
          </form>
          <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
            <button className="sm ghost" onClick={() => setIsRegister(!isRegister)}>{isRegister ? t('Đăng nhập', 'Sign In') : t('Đăng ký mới', 'Register')}</button>
            <div className="row" style={{ gap: 6 }}>
              <button className="sm ghost" onClick={toggleLang}>{lang === 'vi' ? '🇬🇧 EN' : '🇻🇳 VI'}</button>
              {!isRegister && (
                <button className="sm ghost" onClick={async () => {
                  if (!email.trim()) return setAuthError(t('Nhập email trước rồi bấm Quên MK.', 'Enter your email first.'));
                  try { await sendPasswordResetEmail(services.auth, email.trim()); alert(t(`Đã gửi link đặt lại mật khẩu tới ${email.trim()}.`, `Password reset link sent to ${email.trim()}.`)); }
                  catch (err) { setAuthError(err?.message || t('Lỗi gửi email', 'Email error')); }
                }}>{t('Quên MK?', 'Forgot?')}</button>
              )}
              <button className="sm ghost" onClick={() => { clearFirebaseConfig(); window.location.reload(); }}>{t('Đổi Firebase', 'Switch Firebase')}</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const deviceEntries = Object.values(devices);
  const profileEntries = Object.values(profiles);
  const selectedDevice = devices[selectedDevId] || null;
  const selectedDeviceType = tvState?.deviceType || deviceMeta?.deviceType || selectedDevice?.deviceType || 'tv';
  const selectedIcon = getDeviceIcon(selectedDeviceType);
  const selectedTypeLabel = getDeviceTypeLabel(selectedDeviceType);

  const todayKey = tvState?.today || getLocalTodayDate();
  const fqConfig = familyQuotaData?.config || null;
  const fqUsageTodayMap = familyQuotaData?.usage?.[todayKey] || {};
  const fqDeviceBreakdown = Object.entries(fqUsageTodayMap).map(([devId, u]) => ({
    deviceId: devId, name: devices[devId]?.name || u.model || devId,
    deviceType: u.deviceType || devices[devId]?.deviceType || 'tv', seconds: Number(u.seconds || 0)
  }));
  const fqTotalUsedSec = fqDeviceBreakdown.reduce((acc, item) => acc + item.seconds, 0);
  const fqEffLimitMin = fqConfig ? (fqConfig.weekendEnabled && isTodayWeekend() ? (fqConfig.weekendLimitMinutes || 0) : (fqConfig.dailyLimitMinutes || 0)) : 0;
  const fqBonusToday = fqConfig?.bonusDate === todayKey ? Number(fqConfig.bonusMinutesToday || 0) : 0;
  const fqTotalAllowedMin = fqEffLimitMin > 0 ? fqEffLimitMin + fqBonusToday : 0;
  const fqPct = fqTotalAllowedMin > 0 ? Math.min(100, Math.round((fqTotalUsedSec / (fqTotalAllowedMin * 60)) * 100)) : 0;

  const isStudyActive = !!tvState?.studyModeEnabled && (!tvState?.studyModeUntilMs || tvState.studyModeUntilMs > Date.now());
  const studyRemainMin = isStudyActive && tvState?.studyModeUntilMs > 0 ? Math.max(1, Math.ceil((tvState.studyModeUntilMs - Date.now()) / 60_000)) : 0;

  const hasExistingStudyData =
    Boolean(extraStudy?.kidHubToken) ||
    (extraStudy?.children || []).some((c) => (c?.classes || []).some((cl) => cl?.sheetUrl || (cl?.lessons || []).length > 0)) ||
    (studyBoard?.children || []).some((c) => (c?.todayItems || []).length > 0);
  const isStudyExtensionActive =
    studyExtState === 'enabled' ? true : studyExtState === 'disabled' ? false : hasExistingStudyData;

  if (kidModeOpen) {
    return (
      <KidStudyPage
        studyBoard={studyBoard}
        extraStudy={extraStudy}
        kidDoneMap={kidDoneMap}
        tutorProgress={tutorProgress}
        onRecordTutorAttempt={handleRecordTutorAttempt}
        effectiveKeyPool={collectEffectiveAiKeys({ personalKeys: personalAiKeys, sharedKeys: sharedAiKeys })}
        azureSpeechConfig={azureSpeechConfig}
        isSharedTokenMode={false}
        kidExitPin={extraStudy?.kidExitPin || ''}
        onExitKidMode={() => setKidModeOpen(false)}
        onToggleSchoolDone={async (childId, itemId, nextDone) => {
          const next = structuredClone(studyBoard);
          const sc = next.children.find((x) => x.id === childId);
          const it = sc?.todayItems.find((x) => x.id === itemId);
          if (it) it.done = Boolean(nextDone);
          await saveStudyBoard(next);
        }}
        onToggleExtraDone={async (childId, clsId, lessonId, nextDone) => {
          const next = structuredClone(extraStudy);
          const ch = next.children.find((x) => x.id === childId);
          const cls = ch?.classes.find((x) => x.id === clsId);
          const les = cls?.lessons.find((x) => x.id === lessonId);
          if (les) les.done = Boolean(nextDone);
          await saveExtraStudy(next);
        }}
      />
    );
  }

  return (
    <div className="wrap">
      {/* Sleek Compact Sticky Topbar with 50/50 Segmented Device Switcher */}
      <div className="topbar topbar-compact">
        <div className="topbar-row">
          <div className="brand">
            <div className="logo logo-sm">{selectedDevId ? selectedIcon : 'TV'}</div>
            <div className="row" style={{ gap: 6 }}>
              <h1 style={{ fontSize: 16 }}>TV Guard</h1>
              <span style={{ fontSize: 10.5, color: 'var(--muted)', fontFamily: 'monospace' }}>
                v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '11.1.0'}
              </span>
              {selectedDevId && (
                <span className={`status-chip ${presence.online ? 'on' : 'off'}`}>
                  <span className={`dot ${presence.online ? 'on' : 'off'}`} style={{ marginRight: 4 }} />
                  {presence.online ? 'Online' : 'Offline'}
                </span>
              )}
            </div>
          </div>
          <div className="row" style={{ gap: 5, flexWrap: 'nowrap' }}>
            {selectedDevId && (
              <button
                className={`bell-btn ${unreadAlerts > 0 ? 'has-unread' : ''}`}
                title={t('Thông báo mở TV / Tablet', 'Device activity notifications')}
                onClick={() => {
                  setNotifDrawerOpen((o) => !o);
                  setUnreadAlerts(0);
                }}
              >
                🔔
                {unreadAlerts > 0 && <span className="bell-badge">{unreadAlerts > 9 ? '9+' : unreadAlerts}</span>}
              </button>
            )}
            <button
              className="sm ghost"
              style={{ padding: '5px 7px', fontSize: 11.5, fontWeight: 800 }}
              title={t('Switch to English', 'Chuyển sang Tiếng Việt')}
              onClick={() => handleSwitchLanguage()}
            >
              {lang === 'vi' ? 'EN' : 'VI'}
            </button>
            <button
              className="sm ghost"
              style={{ padding: '5px 8px', fontSize: 13 }}
              title={uiTheme === 'light' ? t('Đổi sang giao diện Tối', 'Switch to Dark Mode') : t('Đổi sang giao diện Sáng gọn', 'Switch to Light Mode')}
              onClick={() => setUiTheme((th) => (th === 'light' ? 'dark' : 'light'))}
            >
              {uiTheme === 'light' ? '🌙' : '☀️'}
            </button>
            <button
              className="sm"
              style={{ padding: '5px 9px', fontSize: 13, background: 'rgba(245,158,11,.18)', borderColor: 'rgba(251,191,36,.45)', color: 'var(--accent-gold-text)' }}
              title={t('Ủng hộ tác giả (Support Hub)', 'Support the author')}
              onClick={openDonatePopup}
            >
              ☕
            </button>
          </div>
        </div>

        {notifDrawerOpen && selectedDevId && (
          <div style={{ paddingTop: 8, borderTop: '1px solid rgba(38,53,89,.65)' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <b style={{ fontSize: 13.5, color: 'var(--cyan)' }}>🔔 Thông báo mở TV &amp; Tablet gần đây</b>
              <div className="row" style={{ gap: 6 }}>
                <button className="sm ghost" style={{ padding: '3px 8px', fontSize: 11.5 }} onClick={() => { setNotifDrawerOpen(false); setTab('settings'); }}>⚙️ Cài đặt</button>
                <button className="sm ghost" style={{ padding: '3px 8px', fontSize: 11.5 }} onClick={() => setNotifDrawerOpen(false)}>✕</button>
              </div>
            </div>
            {allDeviceEvents.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--muted)', padding: '6px 0' }}>Chưa có thông báo mở thiết bị nào hôm nay.</div>
            ) : (
              <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                {allDeviceEvents.slice(0, 10).map((ev) => {
                  const isOpenEv = ev.type === 'SCREEN_ON' || ev.type === 'DEVICE_BOOT';
                  return (
                    <div
                      key={ev.id}
                      className={`notif-feed-item ${isOpenEv ? 'is-open' : ''}`}
                      onClick={() => {
                        if (ev.deviceId) setSelectedDevId(ev.deviceId);
                        setTab('control');
                        setNotifDrawerOpen(false);
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>{ev.title}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                          {getDeviceIcon(ev.deviceType)} {ev.deviceName}{ev.detail ? ` • ${ev.detail}` : ''}
                        </div>
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--cyan)', whiteSpace: 'nowrap' }}>
                        {ev.createdAt ? new Date(ev.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {deviceEntries.length > 1 && (
          <div className="device-seg-bar">
            {deviceEntries.map((d) => {
              const dType = (d.deviceId === selectedDevId ? selectedDeviceType : d.deviceType) || 'tv';
              return (
                <button
                  key={d.deviceId}
                  className={`device-seg-btn ${d.deviceId === selectedDevId ? 'active' : ''}`}
                  onClick={() => setSelectedDevId(d.deviceId)}
                >
                  {getDeviceIcon(dType)} <span>{d.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {!selectedDevId ? (
        <div className="card">
          <b style={{ fontSize: 16 }}>Ghép nối TV / Tablet đầu tiên</b>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>Mở app TV Guard trên thiết bị, bấm <b>Ghép nối 4G (QR)</b> để lấy mã 6 ký tự.</p>
          <div className="row">
            <input placeholder="Tên thiết bị (vd: TV Phòng Khách)" value={pairNameInput} onChange={(e) => setPairNameInput(e.target.value)} style={{ flex: 1 }} />
            <input placeholder="Mã 6 ký tự" value={pairCodeInput} onChange={(e) => setPairCodeInput(e.target.value.toUpperCase())} maxLength={6} style={{ width: 140, letterSpacing: 3, fontWeight: 700 }} />
            <button className="primary" onClick={handlePairTv}>Ghép nối</button>
          </div>
        </div>
      ) : (
        <>
          {/* Dynamic Priority Banners ONLY when action is genuinely needed */}
          {pairCodeInput.length >= 4 && window.location.search.includes('pair=') && (
            <div className="card" style={{ borderColor: 'var(--cyan)', background: 'rgba(56,189,248,.12)' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <b style={{ color: 'var(--cyan)', fontSize: 14 }}>📷 Ghép thiết bị mới: {pairCodeInput}</b>
                <div className="row">
                  <input placeholder="Tên máy mới" value={pairNameInput} onChange={(e) => setPairNameInput(e.target.value)} style={{ width: 150 }} />
                  <button className="sm primary" onClick={handlePairTv}>+ Ghép</button>
                  <button className="sm ghost" onClick={() => { setPairCodeInput(''); window.history.replaceState({}, '', window.location.pathname); }}>✕</button>
                </div>
              </div>
            </div>
          )}

          {tvState?.pendingRequest?.packageName && (
            <div className="card" style={{ borderColor: 'var(--amber)', background: 'rgba(245,158,11,.15)' }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <b style={{ color: 'var(--accent-amber-text)', fontSize: 14.5 }}>🙋 Xin thêm giờ: {tvState.pendingRequest.appName || tvState.pendingRequest.packageName}</b>
                <div className="row">
                  <button className="sm ok" onClick={() => { sendCommand({ type: 'RESOLVE_REQUEST', approve: true, minutes: 15 }); notify('Đã duyệt +15p!'); }}>✅ +15p</button>
                  <button className="sm ok" onClick={() => { sendCommand({ type: 'RESOLVE_REQUEST', approve: true, minutes: 30 }); notify('Đã duyệt +30p!'); }}>✅ +30p</button>
                  <button className="sm danger" onClick={() => { sendCommand({ type: 'RESOLVE_REQUEST', approve: false, minutes: 0 }); notify('Đã từ chối'); }}>✕</button>
                </div>
              </div>
            </div>
          )}

          {/* Active Tab Content */}
          {tab === 'control' && (
            <ControlTab
              deviceEntries={deviceEntries}
              selectedDevId={selectedDevId}
              allDeviceStates={allDeviceStates}
              allDevicePresences={allDevicePresences}
              allDeviceWatchHistories={allDeviceWatchHistories}
              tvState={tvState}
              presence={presence}
              selectedTypeLabel={selectedTypeLabel}
              lastAck={lastAck}
              otaLatest={otaLatest}
              webPushEnabled={webPushEnabled}
              notifPerm={notifPerm}
              onEnablePhoneNotifs={() => handleToggleWebPush(true)}
              onSelectDevice={setSelectedDevId}
              autoContext={autoContext}
              onToggleAutoContext={(nextEnabled) => saveAutoContext({ ...autoContext, enabled: nextEnabled }, true)}
              cfEnabled={cfEnabled}
              cfBlockShorts={cfBlockShorts}
              cfShortMaxSec={cfShortMaxSec}
              cfShortActionMode={cfShortActionMode}
              cfShortTargetApps={cfShortTargetApps}
              onQuickToggleShortsFilter={handleQuickToggleShortsFilter}
              onSendCommand={sendCommand}
              onSendCommandToDevices={sendCommandToDevices}
              onQuickBlockChannel={quickBlockChannelNow}
              onQuickUpdateDeviceAppRule={updateAppRuleForDevice}
              extraStudy={extraStudy}
              onGoTab={(t, sub) => {
                setTab(t);
                if (t === 'study' && sub) setStudySubTab(sub);
                if (t === 'apps' && sub) setAppsSubTab(sub);
                if (t === 'warning' && sub) setWarningSubTab(sub);
              }}
              notify={notify}
            />
          )}

          {tab === 'study' && (
            <StudyTab
              subTab={studySubTab}
              setSubTab={setStudySubTab}
              studyBoard={studyBoard}
              onSaveStudyBoard={saveStudyBoard}
              extraStudy={extraStudy}
              onSaveExtraStudy={saveExtraStudy}
              kidDoneMap={kidDoneMap}
              tutorProgress={tutorProgress}
              onRecordTutorAttempt={handleRecordTutorAttempt}
              incomingSharedPhoto={incomingSharedPhoto}
              onClearIncomingSharedPhoto={() => setIncomingSharedPhoto(null)}
              onOpenKidMode={() => setKidModeOpen(true)}
              onEnsureKidShareLink={handleEnsureKidShareLink}
              kidShareUrl={extraStudy?.kidHubToken ? `${window.location.origin}/?kid=${extraStudy.kidHubToken}` : ''}
              firebaseDbUrl={services?.app?.options?.databaseURL || ''}
              firebaseApiKey={services?.config?.apiKey || ''}
              userEmail={user?.email || ''}
              familyUid={user?.uid || ''}
              ntfyTopic={ntfyTopic}
              onCastMediaToTv={(url, title) => {
                sendCommand({ type: 'OPEN_STUDY_MEDIA', url, title });
                notify(`📺 Đang mở "${title}" trong Trình phát Học tập an toàn trên ${selectedTypeLabel}!`);
              }}
              personalAiKeys={personalAiKeys}
              sharedAiKeys={sharedAiKeys}
              azureSpeechConfig={azureSpeechConfig}
              onSaveAzureSpeechConfig={saveAzureSpeechConfig}
              isStudyExtensionActive={isStudyExtensionActive}
              onToggleStudyExtension={handleToggleStudyExtension}
              isAdminOwner={user?.uid === 'HtpCdbDlNbPHQEqdlDe8nQmxBGP2'}
              onSavePersonalAiKeys={savePersonalAiKeys}
              onSaveSharedAiKeys={saveSharedAiKeys}
              onSendCommand={sendCommand}
              selectedTypeLabel={selectedTypeLabel}
              notify={notify}
            />
          )}

          {tab === 'apps' && (
            <AppsScheduleTab
              subTab={appsSubTab}
              setSubTab={setAppsSubTab}
              tvState={tvState}
              isStudyActive={isStudyActive}
              fqEnabled={fqEnabled} setFqEnabled={setFqEnabled}
              fqDailyLimit={fqDailyLimit} setFqDailyLimit={setFqDailyLimit}
              fqWeekendEnabled={fqWeekendEnabled} setFqWeekendEnabled={setFqWeekendEnabled}
              fqWeekendLimit={fqWeekendLimit} setFqWeekendLimit={setFqWeekendLimit}
              onSaveFamilyQuota={saveFamilyQuota}
              onGrantFamilyBonus={grantFamilyBonus}
              bedEnabled={bedEnabled} setBedEnabled={setBedEnabled}
              bedMode={bedMode} setBedMode={setBedMode}
              bedStart={bedStart} setBedStart={setBedStart}
              bedEnd={bedEnd} setBedEnd={setBedEnd}
              bedWeekendEnabled={bedWeekendEnabled} setBedWeekendEnabled={setBedWeekendEnabled}
              bedWeekendStart={bedWeekendStart} setBedWeekendStart={setBedWeekendStart}
              bedWeekendEnd={bedWeekendEnd} setBedWeekendEnd={setBedWeekendEnd}
              bedDaySchedules={bedDaySchedules} setBedDaySchedules={setBedDaySchedules}
              bedExtraSlots={bedExtraSlots} setBedExtraSlots={setBedExtraSlots}
              onSaveBedtimeFull={handleSaveBedtimeFull}
              cfSafeSocial={cfSafeSocial}
              onToggleSafeSocial={handleToggleSafeSocial}
              onUpdateGlobalConfig={updateGlobalConfig}
              onUpdateAppRule={updateAppRule}
              onBulkSetGroupLock={bulkSetGroupLock}
              onAutoMarkLearningApps={autoMarkLearningApps}
              onSendCommand={sendCommand}
              onOpenModal={setModalApp}
              notify={notify}
            />
          )}

          {tab === 'warning' && (
            <WarningFilterTab
              subTab={warningSubTab}
              setSubTab={setWarningSubTab}
              tvState={tvState}
              allDeviceStates={allDeviceStates}
              deviceCount={deviceEntries.length}
              selectedDeviceType={selectedDeviceType}
              selectedIcon={selectedIcon}
              selectedTypeLabel={selectedTypeLabel}
              autoContext={autoContext}
              setAutoContext={setAutoContext}
              onSaveAutoContext={saveAutoContext}
              vwEnabled={vwEnabled} setVwEnabled={setVwEnabled}
              vwScope={vwScope} setVwScope={setVwScope}
              vwExemptLearning={vwExemptLearning} setVwExemptLearning={setVwExemptLearning}
              vwInterval={vwInterval} setVwInterval={setVwInterval}
              vwSpeakerMode={vwSpeakerMode} setVwSpeakerMode={setVwSpeakerMode}
              vwThemeMode={vwThemeMode} setVwThemeMode={setVwThemeMode}
              vwDadTitle={vwDadTitle} setVwDadTitle={setVwDadTitle}
              vwDadMessage={vwDadMessage} setVwDadMessage={setVwDadMessage}
              vwMomTitle={vwMomTitle} setVwMomTitle={setVwMomTitle}
              vwMomMessage={vwMomMessage} setVwMomMessage={setVwMomMessage}
              vwCountdown={vwCountdown} setVwCountdown={setVwCountdown}
              vwAutoLockSec={vwAutoLockSec} setVwAutoLockSec={setVwAutoLockSec}
              vwPauseVideo={vwPauseVideo} setVwPauseVideo={setVwPauseVideo}
              vwPlaySound={vwPlaySound} setVwPlaySound={setVwPlaySound}
              vwIncludeBrowsers={vwIncludeBrowsers} setVwIncludeBrowsers={setVwIncludeBrowsers}
              vwDadPhoto={vwDadPhoto} setVwDadPhoto={setVwDadPhoto} setVwDadPhotoCleared={setVwDadPhotoCleared} setVwDadPhotoDirty={setVwDadPhotoDirty}
              vwMomPhoto={vwMomPhoto} setVwMomPhoto={setVwMomPhoto} setVwMomPhotoCleared={setVwMomPhotoCleared} setVwMomPhotoDirty={setVwMomPhotoDirty}
              vwSaving={vwSaving}
              onParentPhotoUpload={handleParentPhotoUpload}
              onSaveVideoWarning={saveVideoWarning}
              onTestWarning={handleTestWarning}
              onDismissWarning={handleDismissWarning}
              cfEnabled={cfEnabled} setCfEnabled={setCfEnabled}
              cfBlockShorts={cfBlockShorts} setCfBlockShorts={setCfBlockShorts}
              cfShortMaxSec={cfShortMaxSec} setCfShortMaxSec={setCfShortMaxSec}
              cfShortActionMode={cfShortActionMode} setCfShortActionMode={setCfShortActionMode}
              cfShortTargetApps={cfShortTargetApps} setCfShortTargetApps={setCfShortTargetApps}
              cfChannelMode={cfChannelMode} setCfChannelMode={setCfChannelMode}
              cfBlockedChannels={cfBlockedChannels} setCfBlockedChannels={setCfBlockedChannels}
              cfAllowedChannels={cfAllowedChannels} setCfAllowedChannels={setCfAllowedChannels}
              cfBlockedKeywords={cfBlockedKeywords} setCfBlockedKeywords={setCfBlockedKeywords}
              onSaveContentFilter={saveContentFilter}
              onLockStockYoutubeTv={async () => {
                const ytApp = (tvState?.apps ? Object.values(tvState.apps) : []).find((a) => a.packageName === 'com.google.android.youtube.tv');
                if (ytApp) await updateAppRule(ytApp, { lockOnLaunch: true });
                else {
                  await update(ref(services.db, `devices/${selectedDevId}/config`), {
                    updatedAt: serverTimestamp(),
                    [`policies/${encodePkgKey('com.google.android.youtube.tv')}`]: { packageName: 'com.google.android.youtube.tv', appName: 'YouTube TV', lockOnLaunch: true }
                  });
                  notify('Đã khóa mật khẩu YouTube TV gốc!');
                }
              }}
              watchHistory={watchHistory}
              onQuickBlockChannel={quickBlockChannelNow}
              onQuickUnblockChannel={quickUnblockChannel}
              onQuickAllowChannel={quickAllowChannel}
              onClearWatchHistory={async () => {
                if (!window.confirm('Xóa toàn bộ nhật ký video đã xem?')) return;
                await sendCommand({ type: 'CLEAR_WATCH_HISTORY' });
                await remove(ref(services.db, `devices/${selectedDevId}/watchHistory`));
                notify('Đã xóa nhật ký video!');
              }}
            />
          )}

          {tab === 'settings' && (
            <SettingsTab
              tvState={tvState}
              selectedDevId={selectedDevId}
              setSelectedDevId={setSelectedDevId}
              selectedDeviceType={selectedDeviceType}
              selectedTypeLabel={selectedTypeLabel}
              deviceEntries={deviceEntries}
              profileEntries={profileEntries}
              otaLatest={otaLatest}
              masterPin={masterPin} setMasterPin={setMasterPin}
              onSaveMaster={saveMaster}
              onUpdateGlobalConfig={updateGlobalConfig}
              overlayDismissMode={tvState?.overlayDismissMode || 'PIN_REQUIRED'}
              onSetOverlayDismissMode={handleSetOverlayDismissMode}
              onSwitchLanguage={handleSwitchLanguage}
              pairNameInput={pairNameInput} setPairNameInput={setPairNameInput}
              pairCodeInput={pairCodeInput} setPairCodeInput={setPairCodeInput}
              onPairTv={handlePairTv}
              onRenameDevice={handleRenameDevice}
              onUnpairDevice={handleUnpairDevice}
              newProfileAvatar={newProfileAvatar} setNewProfileAvatar={setNewProfileAvatar}
              newProfileName={newProfileName} setNewProfileName={setNewProfileName}
              onSaveCurrentAsProfile={saveCurrentAsProfile}
              onApplyProfile={applyProfileToDevice}
              onDeleteProfile={async (prof) => {
                await remove(ref(services.db, `users/${user.uid}/profiles/${prof.id}`));
                notify(`Đã xóa hồ sơ "${prof.name}"`);
              }}
              webPushEnabled={webPushEnabled}
              webPushSound={webPushSound} setWebPushSound={setWebPushSound}
              notifPerm={notifPerm}
              onToggleWebPush={handleToggleWebPush}
              onTestPwaNotif={async () => {
                let perm = getNotificationPermission();
                if (perm !== 'granted' && isWebNotificationSupported()) { perm = await requestWebNotificationPermission(); setNotifPerm(perm); }
                await showPwaNotification({ title: '🔔 Kiểm tra TV Guard', body: `${selectedDevice?.name || selectedTypeLabel} sẵn sàng!`, tag: 'test', playSound: webPushSound });
                notify('Đã thử chuông & thông báo!');
              }}
              events={events}
              onClearEvents={async () => {
                if (!window.confirm('Xóa lịch sử sự kiện?')) return;
                await remove(ref(services.db, `devices/${selectedDevId}/events`));
                notify('Đã dọn lịch sử!');
              }}
              alertEnabled={alertEnabled} setAlertEnabled={setAlertEnabled}
              alertScreenOn={alertScreenOn} setAlertScreenOn={setAlertScreenOn}
              alertMediaApp={alertMediaApp} setAlertMediaApp={setAlertMediaApp}
              alertTimeReq={alertTimeReq} setAlertTimeReq={setAlertTimeReq}
              tgToken={tgToken} setTgToken={setTgToken}
              tgChatId={tgChatId} setTgChatId={setTgChatId}
              ntfyTopic={ntfyTopic} setNtfyTopic={setNtfyTopic}
              onSaveAlerts={handleSaveAlerts}
              onSendCommand={sendCommand}
              fcmVapidKey={fcmVapidKey} setFcmVapidKey={setFcmVapidKey}
              fcmToken={fcmToken} fcmTokenCount={fcmTokenCount} fcmBusy={fcmBusy}
              onEnableFcm={handleEnableFcm}
              onDisableFcm={async () => {
                await unregisterFcmWebPush({ db: services.db, uid: user.uid, token: fcmToken });
                setFcmToken(''); notify('Đã hủy FCM');
              }}
              otaVerCode={otaVerCode} setOtaVerCode={setOtaVerCode}
              otaVerName={otaVerName} setOtaVerName={setOtaVerName}
              otaApkUrl={otaApkUrl} setOtaApkUrl={setOtaApkUrl}
              otaSha256={otaSha256} setOtaSha256={setOtaSha256}
              otaChangelog={otaChangelog} setOtaChangelog={setOtaChangelog}
              otaForce={otaForce} setOtaForce={setOtaForce}
              onPublishOta={publishOtaRelease}
              onSignOut={() => signOut(services.auth)}
              notify={notify}
            />
          )}

          {/* Clean 5-Tab Mobile Bottom Navigation Bar */}
          <nav className="bottom-nav bottom-nav-5" aria-label={t('Điều hướng chính', 'Main Navigation')}>
            {[
              ['control', '🏠', t('Chính', 'Home')],
              ['study', '📚', t('Học tập', 'Study')],
              ['apps', '📱', t('Ứng dụng', 'Apps')],
              ['warning', '🤖', t('AI & Lọc', 'AI & Filter')],
              ['settings', '⚙️', t('Cài đặt', 'Settings')]
            ].map(([k, ic, lbl]) => (
              <button
                key={k}
                type="button"
                aria-current={tab === k ? 'page' : undefined}
                className={`bottom-nav-btn ${tab === k ? 'active' : ''}`}
                onClick={() => setTab(k)}
              >
                <span className="bnav-icon" aria-hidden="true">{ic}</span>
                <span className="bnav-lbl">{lbl}</span>
              </button>
            ))}
          </nav>
        </>
      )}

      <AppDetailModal
        app={modalApp}
        onClose={() => setModalApp(null)}
        onSave={updateAppRule}
        onSendCommand={sendCommand}
        notify={notify}
      />

      <DonatePopup enabled={Boolean(user)} appName="TV Guard" />

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
