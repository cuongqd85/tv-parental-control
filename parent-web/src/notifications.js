import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import { ref, remove, set } from 'firebase/database';

const KEY_PUSH_ENABLED = 'tvguard_web_push_enabled_v1';
const KEY_PUSH_SOUND = 'tvguard_web_push_sound_v1';
const KEY_FCM_VAPID = 'tvguard_fcm_vapid_v1';
const KEY_FCM_TOKEN = 'tvguard_fcm_token_v1';

let foregroundUnsub = null;

export function isWebNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission() {
  if (!isWebNotificationSupported()) return 'unsupported';
  return Notification.permission; // 'default' | 'granted' | 'denied'
}

export function getWebPushPrefs() {
  try {
    return {
      enabled: localStorage.getItem(KEY_PUSH_ENABLED) === 'true',
      sound: localStorage.getItem(KEY_PUSH_SOUND) !== 'false',
      vapidKey: localStorage.getItem(KEY_FCM_VAPID) || import.meta.env.VITE_FIREBASE_VAPID_KEY || '',
      fcmToken: localStorage.getItem(KEY_FCM_TOKEN) || ''
    };
  } catch {
    return { enabled: false, sound: true, vapidKey: '', fcmToken: '' };
  }
}

export function saveWebPushPrefs(enabled, sound) {
  try {
    localStorage.setItem(KEY_PUSH_ENABLED, enabled ? 'true' : 'false');
    localStorage.setItem(KEY_PUSH_SOUND, sound ? 'true' : 'false');
  } catch {
    // ignore storage quota errors
  }
}

export function saveVapidKeyLocal(vapidKey) {
  try {
    localStorage.setItem(KEY_FCM_VAPID, (vapidKey || '').trim());
  } catch {
    // ignore
  }
}

let swAutoReloadBound = false;

export async function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const hadController = Boolean(navigator.serviceWorker.controller);
    if (!swAutoReloadBound) {
      swAutoReloadBound = true;
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloading) return;
        reloading = true;
        window.location.reload();
      });
    }
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    reg.update().catch(() => {});
    if (typeof document !== 'undefined' && !window.__tvguardSwVisBound) {
      window.__tvguardSwVisBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          reg.update().catch(() => {});
        }
      });
      window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          reg.update().catch(() => {});
        }
      }, 10 * 60 * 1000);
    }
    return reg;
  } catch {
    return null;
  }
}

export async function requestWebNotificationPermission() {
  if (!isWebNotificationSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

let audioCtx = null;

export function playAlertSound(urgent = false) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    const now = audioCtx.currentTime;
    const notes = urgent ? [880, 1174.66, 880, 1174.66] : [783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = urgent ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.22, now + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.13);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.14);
    });
  } catch {
    // autoplay policy may block audio before user gesture
  }
}

export async function showPwaNotification({ title, body = '', tag = 'tvguard-alert', urgent = false, playSound = true }) {
  if (playSound) {
    playAlertSound(urgent);
  }
  if (!isWebNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }
  const options = {
    body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag,
    renotify: true,
    vibrate: urgent ? [250, 100, 250, 100, 250] : [180, 80, 180],
    requireInteraction: urgent
  };
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // fallback below
  }
  try {
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

function tokenKeyFromToken(token) {
  let h = 0;
  for (let i = 0; i < token.length; i++) {
    h = ((h << 5) - h + token.charCodeAt(i)) | 0;
  }
  return `tok_${Math.abs(h).toString(36)}_${token.slice(-10).replace(/[^a-zA-Z0-9]/g, '')}`;
}

export async function attachForegroundFcmListener(app) {
  if (!app || foregroundUnsub) return;
  const supported = await isSupported().catch(() => false);
  if (!supported) return;
  try {
    const messaging = getMessaging(app);
    foregroundUnsub = onMessage(messaging, (payload) => {
      const n = payload?.notification || {};
      const d = payload?.data || {};
      showPwaNotification({
        title: n.title || d.title || '🔔 TV Guard 4G',
        body: n.body || d.body || '',
        tag: d.tag || 'tvguard-fcm-fg',
        urgent: d.urgent === '1',
        playSound: getWebPushPrefs().sound
      });
    });
  } catch {
    // ignore
  }
}

export async function registerFcmWebPush({ app, db, uid, vapidKey }) {
  const cleanVapid = (vapidKey || '').trim();
  if (!cleanVapid) {
    return { ok: false, error: 'Vui lòng nhập Web Push VAPID Key từ Firebase Console → Cloud Messaging → Web Push certificates.' };
  }
  const supported = await isSupported().catch(() => false);
  if (!supported || !('serviceWorker' in navigator)) {
    return { ok: false, error: 'Trình duyệt hiện tại không hỗ trợ FCM Web Push (hãy dùng Chrome/Edge/Safari PWA).' };
  }
  const perm = await requestWebNotificationPermission();
  if (perm !== 'granted') {
    return { ok: false, error: 'Bạn chưa cấp quyền Thông báo (Notifications) cho trình duyệt.' };
  }
  try {
    // Unified Service Worker (/sw.js) handles BOTH offline PWA shell and FCM push — no scope collision!
    const swReg = await registerServiceWorker();
    await navigator.serviceWorker.ready;
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey: cleanVapid,
      serviceWorkerRegistration: swReg || (await navigator.serviceWorker.ready)
    });
    if (!token) {
      return { ok: false, error: 'Không nhận được FCM token từ trình duyệt.' };
    }
    const key = tokenKeyFromToken(token);
    const ua = navigator.userAgent || '';
    const deviceLabel = /Android/i.test(ua)
      ? 'Điện thoại Android'
      : /iPhone|iPad/i.test(ua)
      ? 'iPhone / iPad'
      : 'Trình duyệt máy tính';
    await set(ref(db, `users/${uid}/fcmTokens/${key}`), {
      token,
      deviceLabel,
      updatedAt: Date.now()
    });
    saveVapidKeyLocal(cleanVapid);
    localStorage.setItem(KEY_FCM_TOKEN, token);

    await attachForegroundFcmListener(app);

    return { ok: true, token };
  } catch (err) {
    return { ok: false, error: err?.message || 'Đăng ký FCM thất bại' };
  }
}

export async function unregisterFcmWebPush({ db, uid, token }) {
  if (!token || !db || !uid) return;
  try {
    const key = tokenKeyFromToken(token);
    await remove(ref(db, `users/${uid}/fcmTokens/${key}`));
    localStorage.removeItem(KEY_FCM_TOKEN);
  } catch {
    // ignore
  }
}
