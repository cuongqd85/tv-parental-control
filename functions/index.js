const { onValueCreated, onValueWritten } = require('firebase-functions/v2/database');
const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();

const DB_INSTANCE = 'tv-control-e1d8e-default-rtdb';
const DB_REGION = 'asia-southeast1';
const APP_URL = 'https://tv-control-e1d8e.web.app/';

async function sendFcmToOwner(ownerUid, { title, body, tag, urgent = false }) {
  if (!ownerUid) return;
  const db = getDatabase();
  const tokensSnap = await db.ref(`users/${ownerUid}/fcmTokens`).get();
  if (!tokensSnap.exists()) return;

  const entries = [];
  tokensSnap.forEach((child) => {
    const val = child.val();
    if (val && typeof val.token === 'string' && val.token.length > 20) {
      entries.push({ key: child.key, token: val.token });
    }
  });
  if (entries.length === 0) return;

  const message = {
    tokens: entries.map((e) => e.token),
    notification: {
      title: title || 'TV Guard 4G',
      body: body || ''
    },
    data: {
      title: title || 'TV Guard 4G',
      body: body || '',
      tag: tag || 'tvguard-fcm',
      urgent: urgent ? '1' : '0',
      url: APP_URL
    },
    webpush: {
      headers: {
        Urgency: urgent ? 'high' : 'normal',
        TTL: '3600'
      },
      notification: {
        title: title || 'TV Guard 4G',
        body: body || '',
        icon: `${APP_URL}icon.svg`,
        badge: `${APP_URL}icon.svg`,
        tag: tag || 'tvguard-fcm',
        renotify: true,
        requireInteraction: urgent
      },
      fcmOptions: {
        link: APP_URL
      }
    }
  };

  const resp = await getMessaging().sendEachForMulticast(message);
  // Clean up dead/unregistered browser tokens automatically
  const cleanup = {};
  resp.responses.forEach((r, idx) => {
    if (!r.success) {
      const code = r.error?.code || '';
      if (
        code.includes('registration-token-not-registered') ||
        code.includes('invalid-registration-token')
      ) {
        cleanup[`users/${ownerUid}/fcmTokens/${entries[idx].key}`] = null;
      }
    }
  });
  if (Object.keys(cleanup).length > 0) {
    await db.ref().update(cleanup);
  }
}

exports.onDeviceEventCreated = onValueCreated(
  {
    ref: '/devices/{deviceId}/events/{eventId}',
    instance: DB_INSTANCE,
    region: DB_REGION
  },
  async (event) => {
    const ev = event.data.val();
    if (!ev) return;

    // Avoid duplicate urgent push: onPendingRequestWritten already handles TIME_REQUEST
    if (ev.type === 'TIME_REQUEST') return;

    const deviceId = event.params.deviceId;
    const db = getDatabase();
    const [metaSnap, alertsSnap] = await Promise.all([
      db.ref(`devices/${deviceId}/meta`).get(),
      db.ref(`devices/${deviceId}/state/alerts`).get()
    ]);

    const meta = metaSnap.val() || {};
    const ownerUid = meta.ownerUid;
    if (!ownerUid) return;

    const alerts = alertsSnap.val() || {};
    if (
      alerts.enabled === false &&
      ev.type !== 'TAMPER_ATTEMPT' &&
      ev.type !== 'CONTENT_BLOCKED' &&
      ev.type !== 'TEST_ALERT'
    ) {
      return;
    }

    const deviceName = meta.name || meta.model || 'Thiết bị';
    const urgent =
      ev.type === 'TAMPER_ATTEMPT' ||
      ev.type === 'TIME_REQUEST' ||
      ev.type === 'CONTENT_BLOCKED';
    await sendFcmToOwner(ownerUid, {
      title: ev.title || `🔔 ${deviceName}`,
      body: ev.detail ? `${deviceName} • ${ev.detail}` : deviceName,
      tag: `ev-${event.params.eventId}`,
      urgent
    });
  }
);

exports.onPendingRequestWritten = onValueWritten(
  {
    ref: '/devices/{deviceId}/state/pendingRequest',
    instance: DB_INSTANCE,
    region: DB_REGION
  },
  async (event) => {
    const after = event.data.after.val();
    const before = event.data.before.val();
    if (!after || !after.id || after.id === before?.id) return;

    const deviceId = event.params.deviceId;
    const metaSnap = await getDatabase().ref(`devices/${deviceId}/meta`).get();
    const meta = metaSnap.val() || {};
    if (!meta.ownerUid) return;

    const deviceName = meta.name || meta.model || 'Thiết bị';
    await sendFcmToOwner(meta.ownerUid, {
      title: `🙋 ${deviceName} xin thêm +${after.requestedMinutes || 15}p`,
      body: `Ứng dụng: ${after.appName || after.packageName} — Bấm để duyệt ngay`,
      tag: `req-${after.id}`,
      urgent: true
    });
  }
);
