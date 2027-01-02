import React, { useEffect, useMemo, useState } from 'react';
import {
  classifyApp,
  fmtDuration,
  fmtShortDuration,
  getDeviceIcon,
  getDeviceTypeLabel,
  summarizeDeviceLockState
} from '../utils/helpers';
import { getActiveContextSlotNow } from '../utils/autoContextHelper';
import { getLatestExtraNotificationSummary } from '../utils/extraStudyHelper';
import { useI18n } from '../i18n';

const VIDEO_DRILL_PKGS = new Set([
  'com.google.android.youtube.tv',
  'com.google.android.youtube',
  'com.google.android.apps.youtube.kids',
  'io.gh.reisxd.tizentube.cobalt',
  'com.liskovsoft.smarttubetv',
  'com.liskovsoft.smarttubetv.beta',
  'com.ss.android.ugc.trill',
  'com.zhiliaoapp.musically',
  'com.android.chrome',
  'com.lenovo.browser.hd',
  'com.tcl.browser'
]);

function fmtClockHm(ms) {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

export default function ControlTab({
  deviceEntries = [],
  selectedDevId,
  allDeviceStates = {},
  allDevicePresences = {},
  allDeviceWatchHistories = {},
  tvState,
  presence,
  selectedTypeLabel,
  lastAck,
  otaLatest,
  webPushEnabled,
  notifPerm,
  onEnablePhoneNotifs,
  onSelectDevice,
  // AI Contextual Auto-Pilot
  autoContext,
  onToggleAutoContext,
  // Quick Custom Shorts Filter shortcut
  cfEnabled = false,
  cfBlockShorts = true,
  cfShortMaxSec = 65,
  cfShortActionMode = 'LOCK_PIN',
  cfShortTargetApps = [],
  onQuickToggleShortsFilter,
  // Multi-device Lock & Clean Unlock
  onSendCommand,
  onSendCommandToDevices,
  onQuickBlockChannel,
  onQuickUpdateDeviceAppRule,
  // Extra Study summary strip
  extraStudy,
  onGoTab,
  notify
}) {
  const { t } = useI18n();
  const [lockDetailsOpen, setLockDetailsOpen] = useState(false);
  const [advancedControlOpen, setAdvancedControlOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState(null); // { label, at }
  const [expandedDevId, setExpandedDevId] = useState('');
  const [expandedAppKey, setExpandedAppKey] = useState('');

  useEffect(() => {
    if (!pendingAction) return;
    const timer = setTimeout(() => setPendingAction(null), 6000);
    return () => clearTimeout(timer);
  }, [pendingAction]);

  useEffect(() => {
    if (lastAck?.at && pendingAction && lastAck.at >= pendingAction.at - 1000) {
      setPendingAction(null);
    }
  }, [lastAck?.at, pendingAction]);

  const missingOverlay = tvState && tvState.overlayPermission === false;
  const missingAcc = tvState && tvState.accessibilityEnabled === false;
  const isWarningVisible = !!tvState?.warningVisible;
  const hasOtaUpdate = Boolean(
    otaLatest?.versionCode &&
    otaLatest?.apkUrl &&
    tvState?.appVersionCode &&
    Number(otaLatest.versionCode) > Number(tvState.appVersionCode)
  );

  // Build unified multi-device snapshot for Lock All, Clean Unlock & 3-Level Drill-Down
  const devicesSnapshot = useMemo(() => {
    return deviceEntries.map((dev) => {
      const st = allDeviceStates[dev.deviceId] || (dev.deviceId === selectedDevId ? tvState : null) || {};
      const pr = allDevicePresences[dev.deviceId] || (dev.deviceId === selectedDevId ? presence : { online: false });
      const dType = st.deviceType || dev.deviceType || 'tv';
      const usedSec = Number(st.countedUsedSecondsToday ?? st.totalUsedSecondsToday ?? 0);
      const locked = Boolean(st.currentlyLockedPackage || st.deviceForceLocked);
      const lockSummary = summarizeDeviceLockState(st);
      const cleanUnlockActive = Boolean(st.cleanUnlockActive);
      const cleanUnlockUntilMs = Number(st.cleanUnlockUntilMs || 0);
      const appsArr = st.apps ? (Array.isArray(st.apps) ? st.apps : Object.values(st.apps)) : [];
      const sortedApps = appsArr
        .filter((a) => (a.usedSeconds || 0) > 0 || a.packageName === st.currentForegroundPackage)
        .sort((a, b) => (b.usedSeconds || 0) - (a.usedSeconds || 0));
      return {
        deviceId: dev.deviceId,
        name: dev.name || getDeviceTypeLabel(dType),
        deviceType: dType,
        icon: getDeviceIcon(dType),
        online: Boolean(pr?.online),
        fgName: st.currentForegroundName || st.currentForegroundPackage || t('Màn hình chính', 'Home'),
        usedSec,
        locked,
        lockSummary,
        cleanUnlockActive,
        cleanUnlockUntilMs,
        apps: sortedApps,
        appSessions: st.appSessions || {},
        watchHistory: allDeviceWatchHistories[dev.deviceId] || [],
        nowPlaying: st.nowPlaying || null,
        autoContextLive: st.autoContext || null
      };
    });
  }, [deviceEntries, allDeviceStates, allDevicePresences, allDeviceWatchHistories, selectedDevId, tvState, presence, t]);

  const totalFamilySec = useMemo(
    () => devicesSnapshot.reduce((acc, d) => acc + d.usedSec, 0),
    [devicesSnapshot]
  );

  const fullLockedCount = devicesSnapshot.filter((d) => d.lockSummary.mode === 'FULL_LOCK').length;
  const partialLockedCount = devicesSnapshot.filter((d) => d.lockSummary.mode === 'PARTIAL_LOCK').length;
  const totalLockedItemsAll = devicesSnapshot.reduce((acc, d) => acc + d.lockSummary.totalLockedItems, 0);
  const anyCleanUnlock = devicesSnapshot.some((d) => d.cleanUnlockActive);
  const allCleanUnlock = devicesSnapshot.length > 0 && devicesSnapshot.every((d) => d.cleanUnlockActive);
  const allDevIds = devicesSnapshot.map((d) => d.deviceId);
  const activeSlot = getActiveContextSlotNow(autoContext);
  const liveCtx = tvState?.autoContext || null;
  const extraLatest = useMemo(() => getLatestExtraNotificationSummary(extraStudy), [extraStudy]);
  const liveNowPlayingDev = devicesSnapshot.find((d) => d.nowPlaying && (d.nowPlaying.title || d.nowPlaying.channel)) || null;

  const overallBanner = allCleanUnlock
    ? {
        bg: 'rgba(34,197,94,.13)',
        border: 'rgba(34,197,94,.5)',
        color: 'var(--accent-green-text)',
        title: `🔓 ĐANG MỞ KHÓA SẠCH (${devicesSnapshot.length}/${devicesSnapshot.length} máy)`
      }
    : fullLockedCount > 0
      ? {
          bg: 'rgba(244,63,94,.13)',
          border: 'rgba(244,63,94,.55)',
          color: 'var(--accent-red-text)',
          title: `⛔ ĐANG KHÓA TOÀN PHẦN (${fullLockedCount}/${devicesSnapshot.length} máy)`
        }
      : partialLockedCount > 0
        ? {
            bg: 'rgba(245,158,11,.13)',
            border: 'rgba(245,158,11,.5)',
            color: 'var(--accent-amber-text)',
            title: `🔒 ĐANG KHÓA 1 PHẦN (${totalLockedItemsAll} mục đang khóa)`
          }
        : {
            bg: 'rgba(148,163,184,.08)',
            border: 'var(--border)',
            color: 'var(--text)',
            title: '✅ ĐANG MỞ BÌNH THƯỜNG (0 mục khóa)'
          };

  const handleLockAll = async () => {
    setAdvancedControlOpen(false);
    const label = allDevIds.length > 1 ? `Khóa toàn phần cả ${allDevIds.length} máy` : `Khóa toàn phần ${selectedTypeLabel}`;
    setPendingAction({ label, at: Date.now() });
    await onSendCommandToDevices(allDevIds, { type: 'LOCK_NOW' });
    notify(`⛔ Đã gửi lệnh ${label}!`);
  };

  const handleCleanUnlock = async (devIds, minutes, label) => {
    setAdvancedControlOpen(false);
    const actionLabel = `Mở khóa sạch (${label})`;
    setPendingAction({ label: actionLabel, at: Date.now() });
    await onSendCommandToDevices(devIds, { type: 'CLEAN_UNLOCK', minutes });
    notify(`🔓 ${actionLabel} — Đã tắt toàn bộ cảnh báo & nhắc học!`);
  };

  const handleExtendDevice = async (devIds, minutes, targetLabel) => {
    const actionLabel = `Gia hạn +${minutes}p (${targetLabel})`;
    setPendingAction({ label: actionLabel, at: Date.now() });
    await onSendCommandToDevices(devIds, { type: 'DEVICE_BONUS', minutes });
    notify(`⏱️ ${actionLabel}!`);
  };

  const handleCancelCleanUnlock = async (targetIds) => {
    const ids = targetIds && targetIds.length
      ? targetIds
      : devicesSnapshot.filter((d) => d.cleanUnlockActive).map((d) => d.deviceId);
    const finalIds = ids.length ? ids : allDevIds;
    setPendingAction({ label: 'Bật lại chế độ khóa & giám sát', at: Date.now() });
    await onSendCommandToDevices(finalIds, { type: 'CANCEL_CLEAN_UNLOCK' });
    notify('🛡️ Đã bật lại chế độ khóa, giám sát & nhắc nhở bình thường!');
  };

  return (
    <>
      {(missingOverlay || missingAcc) && (
        <div className="alert-banner danger">
          <b>⚠️ {selectedTypeLabel} thiếu quyền {missingAcc ? 'Trợ năng' : ''}{missingAcc && missingOverlay ? ' & ' : ''}{missingOverlay ? 'Hiển thị đè' : ''}</b>
          <span>Mở TV Guard trên {selectedTypeLabel} để bật quyền.</span>
        </div>
      )}

      {hasOtaUpdate && (
        <div className="card compact-card" style={{ borderColor: 'rgba(56,189,248,.65)', background: 'rgba(56,189,248,.1)' }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <b style={{ fontSize: 14, color: 'var(--cyan)' }}>⬆️ Có bản mới v{otaLatest.versionName || otaLatest.versionCode}</b>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                {selectedTypeLabel} đang ở v{tvState?.appVersionName || tvState?.appVersionCode}
              </div>
            </div>
            <button
              className="sm primary"
              onClick={() => {
                onSendCommand({ type: 'INSTALL_UPDATE' });
                notify(`⬆️ Đã đẩy lệnh tải & cài v${otaLatest.versionName || otaLatest.versionCode} xuống ${selectedTypeLabel}!`);
              }}
            >
              ⬆️ Cập nhật
            </button>
          </div>
        </div>
      )}

      {lastAck && lastAck.at && Date.now() - lastAck.at < 90_000 && (
        <div className={`ack-strip ${lastAck.ok ? 'ok' : 'err'}`}>
          <span>{lastAck.ok ? '✅' : '⚠️'} {lastAck.message}</span>
          <small>{new Date(lastAck.at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</small>
        </div>
      )}

      {isWarningVisible && (
        <div className="card compact-card" style={{ borderColor: 'rgba(244,63,94,.75)', background: 'rgba(244,63,94,.12)' }}>
          <b style={{ fontSize: 14, color: 'var(--accent-red-text)', display: 'block', marginBottom: 8 }}>
            💌 Đang hiện lời nhắc Bố/Mẹ trên {selectedTypeLabel}
          </b>
          <div className="row" style={{ gap: 6 }}>
            <button
              className="sm ok"
              style={{ flex: 1 }}
              onClick={() => {
                onSendCommand({ type: 'DISMISS_VIDEO_WARNING', resumeApp: true, goHome: false });
                notify(`▶ Đang tắt lời nhắc trên ${selectedTypeLabel}...`);
              }}
            >
              ▶ Tắt lời nhắc &amp; chạy tiếp
            </button>
            <button
              className="sm ghost"
              onClick={() => {
                onSendCommand({ type: 'DISMISS_VIDEO_WARNING', resumeApp: false, goHome: true });
                notify(`🏠 Đưa ${selectedTypeLabel} về màn hình chính...`);
              }}
            >
              🏠 Về Home
            </button>
          </div>
        </div>
      )}

      {(!webPushEnabled || notifPerm !== 'granted') && (
        <div className="card compact-card" style={{ borderColor: 'rgba(245,158,11,.45)', background: 'rgba(245,158,11,.08)' }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <b style={{ fontSize: 13.5, color: 'var(--accent-amber-text)' }}>🔔 Nhận thông báo khi con mở TV / có bài học mới</b>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>Bật 1 chạm trên điện thoại này.</div>
            </div>
            <button className="sm primary" onClick={onEnablePhoneNotifs}>🔔 Bật ngay</button>
          </div>
        </div>
      )}

      <div className="control-desktop-grid">
      <div className="control-desktop-col">
      {/* ==================== 1. AI TỰ ĐỘNG THEO HOÀN CẢNH ==================== */}
      <div className="card compact-card" style={{ borderColor: autoContext?.enabled ? 'rgba(56,189,248,.55)' : 'var(--border)' }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: autoContext?.enabled ? 8 : 0 }}>
          <div style={{ flex: 1, minWidth: 160 }}>
            <div className="row" style={{ gap: 6 }}>
              <b style={{ fontSize: 15 }}>🤖 {t('AI Tự động theo hoàn cảnh', 'AI Smart Auto-Pilot')}</b>
              {autoContext?.enabled && (
                <span className={`badge ${liveCtx?.liveExempt ? 'green' : 'live'}`}>
                  {liveCtx?.liveExempt ? '✓ Miễn trừ TV/Thể thao' : activeSlot?.label}
                </span>
              )}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
              {autoContext?.enabled
                ? (liveCtx?.liveReason || `${activeSlot?.label} • Miễn trừ TV/Thể thao, chỉ tự tắt YouTube trẻ em`)
                : t('Đang tắt — bật để tự nhắc theo buổi Sáng/Chiều/Tối', 'Off — toggle for Morning/Afternoon/Evening auto-guidance')}
            </div>
          </div>
          <label className="switch" style={{ flexShrink: 0 }}>
            <input
              type="checkbox"
              checked={Boolean(autoContext?.enabled)}
              onChange={(e) => onToggleAutoContext(e.target.checked)}
            />
            <span className="slider" />
          </label>
        </div>

        {autoContext?.enabled && (
          <div
            style={{
              padding: '7px 10px',
              borderRadius: 10,
              background: 'rgba(148,163,184,.08)',
              border: '1px solid var(--border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              fontSize: 12
            }}
          >
            <span style={{ color: 'var(--muted)', flex: 1 }}>
              “{activeSlot?.title || 'Tự nhắc đúng khung giờ'}”
            </span>
            <button
              className="link-btn"
              style={{ fontSize: 11.5, padding: 0, flexShrink: 0 }}
              onClick={() => onGoTab('warning', 'ai')}
            >
              Chỉnh kịch bản →
            </button>
          </div>
        )}
      </div>

      {/* ==================== 2 & 3. TRẠNG THÁI & KHÓA / MỞ KHÓA TRỰC QUAN ==================== */}
      <div className="card compact-card">
        {/* Clickable Live Status Banner */}
        <div
          style={{
            padding: '9px 11px',
            borderRadius: 12,
            background: overallBanner.bg,
            border: `1px solid ${overallBanner.border}`,
            marginBottom: 10,
            cursor: 'pointer'
          }}
          onClick={() => {
            setLockDetailsOpen((v) => !v);
            setAdvancedControlOpen(false);
          }}
        >
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <b style={{ fontSize: 13.5, color: overallBanner.color }}>{overallBanner.title}</b>
            <span style={{ fontSize: 11, color: 'var(--muted)', flexShrink: 0 }}>
              {lockDetailsOpen ? 'Thu gọn ▴' : 'Xem chi tiết ▾'}
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 5 }}>
            {devicesSnapshot.map((d) => (
              <div key={d.deviceId} style={{ fontSize: 11.5, color: 'var(--text)', opacity: 0.92 }}>
                <b>{d.icon} {d.name}:</b>{' '}
                <span>{d.lockSummary.shortBadge}</span>
                <span style={{ color: 'var(--muted)' }}> • {d.lockSummary.summaryLine}</span>
              </div>
            ))}
          </div>
        </div>

        {/* 2 Clear Primary Buttons: Lock & Clean Unlock */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            type="button"
            className="qtile danger"
            style={{
              width: '100%',
              padding: '12px 8px',
              boxShadow: fullLockedCount > 0 ? '0 0 0 2px rgba(244,63,94,.75)' : undefined
            }}
            onClick={handleLockAll}
          >
            <span className="qtile-ic" aria-hidden="true">⛔</span>
            <b>{fullLockedCount > 0 ? 'Đang khóa toàn phần' : (allDevIds.length > 1 ? 'Khóa toàn phần' : 'Khóa toàn màn hình')}</b>
            <small>{fullLockedCount > 0 ? 'Bấm để khóa lại ngay' : 'Khóa toàn bộ màn hình'}</small>
          </button>

          {anyCleanUnlock ? (
            <button
              type="button"
              className="qtile cyan"
              style={{
                width: '100%',
                padding: '12px 8px'
              }}
              onClick={() => handleCancelCleanUnlock()}
            >
              <span className="qtile-ic" aria-hidden="true">🛡️</span>
              <b>Bật lại khóa</b>
              <small>Thoát chế độ mở sạch</small>
            </button>
          ) : (
            <button
              type="button"
              className="qtile ok"
              style={{ width: '100%', padding: '12px 8px' }}
              onClick={() => handleCleanUnlock(allDevIds, 0, 'Tự do')}
            >
              <span className="qtile-ic" aria-hidden="true">🔓</span>
              <b>{t('Mở khóa sạch', 'Clean Unlock')}</b>
              <small>Mở tự do &amp; tắt cảnh báo</small>
            </button>
          )}
        </div>

        {/* Clear Quick Extend Strip (+15m / +30m / +60m) */}
        <div className="extend-strip">
          <span className="extend-strip-label">⏱️ {t('Gia hạn nhanh:', 'Quick Extend:')}</span>
          <div className="extend-strip-btns">
            {[15, 30, 60].map((min) => (
              <button
                key={min}
                type="button"
                className="sm cyan"
                onClick={() => handleExtendDevice(
                  selectedDevId ? [selectedDevId] : allDevIds,
                  min,
                  selectedDevId ? selectedTypeLabel : 'Tất cả máy'
                )}
              >
                +{min}p
              </button>
            ))}
          </div>
        </div>

        {/* Instant Pending Action Feedback */}
        {pendingAction && (
          <div
            style={{
              marginTop: 8,
              padding: '7px 10px',
              borderRadius: 9,
              background: 'rgba(56,189,248,.14)',
              border: '1px solid rgba(56,189,248,.45)',
              color: 'var(--cyan)',
              fontSize: 12,
              fontWeight: 700
            }}
          >
            ⏳ Đang thực hiện: {pendingAction.label}...
          </div>
        )}

        {/* 2 Compact Secondary Toggles */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 8 }}>
          <button
            className={`sm ${lockDetailsOpen ? 'cyan' : 'ghost'}`}
            style={{ width: '100%', padding: '6px 8px', fontSize: 12 }}
            onClick={() => {
              setLockDetailsOpen((v) => !v);
              setAdvancedControlOpen(false);
            }}
          >
            🔍 Đang khóa gì? ({totalLockedItemsAll}) {lockDetailsOpen ? '▴' : '▾'}
          </button>
          <button
            className={`sm ${advancedControlOpen ? 'primary' : 'ghost'}`}
            style={{ width: '100%', padding: '6px 8px', fontSize: 12 }}
            onClick={() => {
              setAdvancedControlOpen((v) => !v);
              setLockDetailsOpen(false);
            }}
          >
            ⚙️ Từng máy / Hẹn giờ {advancedControlOpen ? '▴' : '▾'}
          </button>
        </div>

        {/* Drawer 1: Exact Breakdown of What Is Locked on Each Device */}
        {lockDetailsOpen && (
          <div className="schedule-box" style={{ marginTop: 10, marginBottom: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {devicesSnapshot.map((d) => {
              const ls = d.lockSummary;
              return (
                <div key={d.deviceId} style={{ paddingBottom: 8, borderBottom: '1px solid rgba(148,163,184,.15)' }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <b style={{ fontSize: 13 }}>{d.icon} {d.name}</b>
                    <span className={`badge ${ls.tone === 'danger' ? 'red' : ls.tone === 'ok' ? 'green' : ls.tone === 'amber' ? 'amber' : ''}`} style={{ fontSize: 10.5 }}>
                      {ls.badgeText}
                    </span>
                  </div>

                  {ls.fullReasons.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 6 }}>
                      {ls.fullReasons.map((r, ri) => (
                        <div key={ri} className="row" style={{ justifyContent: 'space-between', fontSize: 12, padding: '5px 8px', borderRadius: 8, background: 'rgba(244,63,94,.12)', border: '1px solid rgba(244,63,94,.35)' }}>
                          <span>⛔ {r}</span>
                          <button
                            className="sm ok"
                            style={{ padding: '2px 7px', fontSize: 11 }}
                            onClick={() => handleCleanUnlock([d.deviceId], 0, d.name)}
                          >
                            🔓 Mở sạch
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {ls.lockedApps.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 6 }}>
                      {ls.lockedApps.map((item) => (
                        <div key={item.packageName} className="row" style={{ justifyContent: 'space-between', fontSize: 12, padding: '5px 8px', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--border)' }}>
                          <span style={{ flex: 1, minWidth: 0 }}>
                            <b>{item.appName}</b> <span style={{ color: 'var(--muted)' }}>— {item.ruleLabel}</span>
                          </span>
                          {onQuickUpdateDeviceAppRule && (
                            <button
                              className="sm ghost"
                              style={{ padding: '2px 7px', fontSize: 11, flexShrink: 0 }}
                              onClick={() => {
                                setPendingAction({ label: `Mở ${item.appName} trên ${d.name}`, at: Date.now() });
                                onQuickUpdateDeviceAppRule(d.deviceId, item.rawApp, {
                                  forceLocked: false,
                                  lockOnLaunch: false,
                                  safeChatCallOnly: false
                                });
                              }}
                            >
                              🔓 Mở app
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {ls.activeGuards.length > 0 && (
                    <div className="chips" style={{ gap: 4 }}>
                      {ls.activeGuards.map((g, gi) => (
                        <span
                          key={gi}
                          className="chip"
                          style={{ fontSize: 11, padding: '3px 8px' }}
                          onClick={() => onGoTab(g.includes('Giờ cấm') ? 'apps' : 'warning', g.includes('Giờ cấm') ? 'schedule' : 'filter')}
                        >
                          {g} →
                        </span>
                      ))}
                    </div>
                  )}

                  {ls.totalLockedItems === 0 && (
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      ✅ Chưa có ứng dụng hay khung giờ nào bị khóa trên {d.name}.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Drawer 2: Unified Timed Clean Unlock & Per-Device Control */}
        {advancedControlOpen && (
          <div className="schedule-box" style={{ marginTop: 10, marginBottom: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', marginBottom: 6 }}>
              Mở khóa sạch có hẹn giờ cho tất cả máy:
            </div>
            <div className="row" style={{ gap: 6, marginBottom: 10 }}>
              {[
                [30, '30p'],
                [60, '1 giờ'],
                [120, '2 giờ'],
                [0, 'Tự do']
              ].map(([min, lbl]) => (
                <button
                  key={min}
                  className="sm ok"
                  style={{ flex: 1, padding: '6px 4px' }}
                  onClick={() => handleCleanUnlock(allDevIds, min, lbl)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', marginBottom: 6 }}>
              Khóa / Mở riêng từng máy:
            </div>
            {devicesSnapshot.map((d) => (
              <div key={d.deviceId} className="row" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid rgba(148,163,184,.12)', gap: 6 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>
                    {d.icon} {d.name}
                    <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}> • {d.online ? 'Online' : 'Offline'}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>{d.lockSummary.shortBadge}</div>
                </div>
                <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="sm cyan"
                    style={{ padding: '4px 8px', fontSize: 11.5 }}
                    onClick={() => handleExtendDevice([d.deviceId], 15, d.name)}
                  >
                    +15p
                  </button>
                  <button
                    type="button"
                    className="sm danger"
                    style={{ padding: '4px 8px', fontSize: 11.5 }}
                    onClick={() => {
                      setPendingAction({ label: `Khóa toàn phần ${d.name}`, at: Date.now() });
                      onSendCommandToDevices([d.deviceId], { type: 'LOCK_NOW' });
                      notify(`⛔ Đang khóa toàn phần ${d.name}...`);
                    }}
                  >
                    ⛔ Khóa
                  </button>
                  {d.cleanUnlockActive ? (
                    <button
                      type="button"
                      className="sm cyan"
                      style={{ padding: '4px 8px', fontSize: 11.5 }}
                      onClick={() => handleCancelCleanUnlock([d.deviceId])}
                    >
                      🛡️ Bật lại
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="sm ok"
                      style={{ padding: '4px 8px', fontSize: 11.5 }}
                      onClick={() => handleCleanUnlock([d.deviceId], 0, d.name)}
                    >
                      🔓 Mở sạch
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ==================== 3b. LỌC KHÓA SHORTS THEO TỰ CHỌN ==================== */}
      {onQuickToggleShortsFilter && (
        <div className="card compact-card" style={{ borderColor: cfEnabled && cfBlockShorts ? 'rgba(56,189,248,.45)' : 'var(--border)' }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <div className="row" style={{ gap: 6 }}>
                <b style={{ fontSize: 14 }}>🛡️ {t('Lọc khóa Shorts theo tự chọn', 'Custom Shorts Filter')}</b>
                {cfEnabled && cfBlockShorts && (
                  <span className="badge live" style={{ fontSize: 10 }}>
                    {Number(cfShortMaxSec) > 0 ? `≤ ${cfShortMaxSec}s` : '#shorts'}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                {cfEnabled && cfBlockShorts
                  ? `${cfShortActionMode === 'BACK_SKIP' ? 'Tự thoát Short nhẹ nhàng' : 'Khóa màn hình PIN ngay'} • ${cfShortTargetApps.length > 0 ? `${cfShortTargetApps.length} app tự chọn` : 'Tất cả app Video/Shorts'}`
                  : 'Đang tắt — chạm để bật nhanh chặn Shorts / TikTok'}
              </div>
            </div>
            <div className="row" style={{ gap: 8, flexShrink: 0 }}>
              <button
                className="link-btn"
                style={{ fontSize: 11.5, padding: 0 }}
                onClick={() => onGoTab('warning', 'filter')}
              >
                Tùy chỉnh →
              </button>
              <label className="switch sm">
                <input
                  type="checkbox"
                  checked={Boolean(cfEnabled && cfBlockShorts)}
                  onChange={(e) => onQuickToggleShortsFilter(e.target.checked)}
                />
                <span className="slider" />
              </label>
            </div>
          </div>
        </div>
      )}

      </div>
      <div className="control-desktop-col">
      {/* ==================== 4. TỔNG THỜI GIAN SỬ DỤNG (DRILL-DOWN 3 TẦNG) ==================== */}
      <div className="card compact-card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', fontWeight: 700 }}>
              ⏱️ {t('Tổng thời gian sử dụng hôm nay', 'Total Screen Time Today')}
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--cyan)', lineHeight: 1.2 }}>
              {fmtDuration(totalFamilySec)}
              <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginLeft: 6 }}>
                ({devicesSnapshot.length} {t('thiết bị', 'devices')})
              </span>
            </div>
          </div>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>Chạm máy xem chi tiết ▾</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {devicesSnapshot.map((d) => {
            const isDevOpen = expandedDevId === d.deviceId;
            return (
              <div
                key={d.deviceId}
                style={{
                  borderRadius: 12,
                  border: `1px solid ${isDevOpen ? 'var(--cyan)' : 'var(--border)'}`,
                  background: 'var(--card)',
                  overflow: 'hidden'
                }}
              >
                {/* Level 1 Row: Device summary */}
                <div
                  className="row"
                  style={{ justifyContent: 'space-between', padding: '10px 11px', cursor: 'pointer' }}
                  onClick={() => {
                    setExpandedDevId(isDevOpen ? '' : d.deviceId);
                    setExpandedAppKey('');
                    if (onSelectDevice && d.deviceId !== selectedDevId) onSelectDevice(d.deviceId);
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row" style={{ gap: 6 }}>
                      <b style={{ fontSize: 13.5 }}>{d.icon} {d.name}</b>
                      <span className={`dot ${d.online ? 'on' : 'off'}`} />
                      {d.locked && <span className="badge red" style={{ fontSize: 10 }}>⛔ Khóa</span>}
                      {!d.locked && d.cleanUnlockActive && <span className="badge green" style={{ fontSize: 10 }}>🔓 Sạch</span>}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                      {d.online ? `Đang mở: ${d.fgName}` : 'Đang tắt / Offline'}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 8, flexShrink: 0 }}>
                    <b style={{ fontSize: 14.5 }}>{fmtShortDuration(d.usedSec)}</b>
                    <span className="etivi-chev">{isDevOpen ? '▾' : '›'}</span>
                  </div>
                </div>

                {/* Level 2: Per-app usage inside selected device */}
                {isDevOpen && (
                  <div style={{ padding: '8px 10px 10px', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {d.apps.length === 0 ? (
                      <div style={{ fontSize: 12, color: 'var(--muted)', padding: '4px 2px' }}>
                        Chưa ghi nhận thời gian dùng ứng dụng nào hôm nay trên {d.name}.
                      </div>
                    ) : (
                      d.apps.map((app) => {
                        const appKey = `${d.deviceId}::${app.packageName}`;
                        const isAppOpen = expandedAppKey === appKey;
                        const cat = classifyApp(app);
                        const isVideoApp = VIDEO_DRILL_PKGS.has(app.packageName) || cat === 'video';
                        const appVideos = d.watchHistory.filter((w) => w.packageName === app.packageName).slice(0, 12);
                        const appSessions = d.appSessions?.[app.packageName] || [];

                        return (
                          <div
                            key={appKey}
                            style={{
                              borderRadius: 10,
                              border: `1px solid ${isAppOpen ? 'rgba(56,189,248,.55)' : 'var(--border)'}`,
                              overflow: 'hidden'
                            }}
                          >
                            <div
                              className="row"
                              style={{ justifyContent: 'space-between', padding: '8px 10px', cursor: 'pointer' }}
                              onClick={() => setExpandedAppKey(isAppOpen ? '' : appKey)}
                            >
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 700 }}>{app.appName}</div>
                                <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                                  {isVideoApp
                                    ? (appVideos.length > 0 ? `${appVideos.length} video đã xem • Chạm xem cụ thể` : 'Chạm xem chi tiết nội dung')
                                    : (appSessions.length > 0 ? `${appSessions.length} phiên mở hôm nay` : 'Ứng dụng')}
                                </div>
                              </div>
                              <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                                <b style={{ fontSize: 13, color: 'var(--cyan)' }}>{fmtShortDuration(app.usedSeconds || 0)}</b>
                                <span className="etivi-chev">{isAppOpen ? '▾' : '›'}</span>
                              </div>
                            </div>

                            {/* Level 3: Exact Content (Videos + Channels) or App Sessions */}
                            {isAppOpen && (
                              <div style={{ padding: '8px 10px', borderTop: '1px solid var(--border)', background: 'rgba(148,163,184,.06)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                                {onQuickUpdateDeviceAppRule && (
                                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 2 }}>
                                    <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Thao tác nhanh cho {app.appName}:</span>
                                    <button
                                      className={`sm ${app.forceLocked ? 'ok' : 'danger'}`}
                                      style={{ padding: '3px 8px', fontSize: 11 }}
                                      onClick={() => onQuickUpdateDeviceAppRule(d.deviceId, app, { forceLocked: !app.forceLocked })}
                                    >
                                      {app.forceLocked ? '✅ Bỏ khóa app' : '⛔ Khóa app này'}
                                    </button>
                                  </div>
                                )}

                                {appVideos.length > 0 ? (
                                  appVideos.map((v, vi) => (
                                    <div
                                      key={`${v.id || vi}-${v.watchedAt}`}
                                      style={{
                                        padding: '7px 9px',
                                        borderRadius: 8,
                                        background: 'var(--card)',
                                        border: '1px solid var(--border)',
                                        fontSize: 12
                                      }}
                                    >
                                      <div style={{ fontWeight: 700, lineHeight: 1.35 }}>{v.title || '(Video)'}</div>
                                      <div className="row" style={{ justifyContent: 'space-between', marginTop: 4 }}>
                                        <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                                          {v.channel ? `📺 ${v.channel} • ` : ''}
                                          {fmtClockHm(v.watchedAt)}
                                          {v.durationSec > 0 ? ` (${fmtShortDuration(v.durationSec)})` : ''}
                                        </span>
                                        {v.channel && (
                                          <button
                                            className="sm danger"
                                            style={{ padding: '2px 7px', fontSize: 10.5 }}
                                            onClick={() => onQuickBlockChannel(v.channel)}
                                          >
                                            🚫 Chặn kênh
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  ))
                                ) : appSessions.length > 0 ? (
                                  appSessions.map((s, si) => (
                                    <div
                                      key={si}
                                      className="row"
                                      style={{
                                        justifyContent: 'space-between',
                                        padding: '6px 9px',
                                        borderRadius: 8,
                                        background: 'var(--card)',
                                        border: '1px solid var(--border)',
                                        fontSize: 12
                                      }}
                                    >
                                      <span>🕒 {fmtClockHm(s.startMs)} → {fmtClockHm(s.endMs)}</span>
                                      <b>{fmtShortDuration(s.durationSec)}</b>
                                    </div>
                                  ))
                                ) : (
                                  <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                                    {isVideoApp
                                      ? 'Chưa có dữ liệu video chi tiết (bật quyền Đọc thông báo trên thiết bị để ghi tên video & kênh).'
                                      : `Tổng thời gian dùng hôm nay: ${fmtDuration(app.usedSeconds || 0)}.`}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ==================== 5. DẢI PHỤ GỌN: ĐANG PHÁT & DẶN DÒ HỌC THÊM MỚI ==================== */}
      {liveNowPlayingDev && (
        <div className="card compact-card" style={{ borderColor: 'rgba(129,140,248,.45)', background: 'rgba(99,102,241,.09)' }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <div style={{ fontSize: 11, color: 'var(--cyan)', fontWeight: 700 }}>
                🎬 ĐANG PHÁT ({liveNowPlayingDev.icon} {liveNowPlayingDev.name})
              </div>
              <div style={{ fontWeight: 700, fontSize: 13, marginTop: 2 }}>{liveNowPlayingDev.nowPlaying.title || '(Video)'}</div>
              {liveNowPlayingDev.nowPlaying.channel && <div style={{ fontSize: 11.5, color: 'var(--accent-amber-text)' }}>📺 {liveNowPlayingDev.nowPlaying.channel}</div>}
            </div>
            {liveNowPlayingDev.nowPlaying.channel && (
              <button className="sm danger" onClick={() => onQuickBlockChannel(liveNowPlayingDev.nowPlaying.channel)}>🚫 Chặn</button>
            )}
          </div>
        </div>
      )}

      {extraLatest && (
        <div className="etivi-group-card" style={{ marginBottom: 10 }}>
          <div className="etivi-row" onClick={() => onGoTab('study', 'extra')}>
            <div className="etivi-ic ic-green">📝</div>
            <div className="etivi-row-main">
              <div className="etivi-row-title">
                Dặn dò mới • {extraLatest.className}
                {extraLatest.date && <span className="badge live">{extraLatest.date}</span>}
              </div>
              <div className="etivi-row-sub">
                {extraLatest.hasChildComment ? `🌟 Cô có nhắc riêng ${extraLatest.childName}` : `${extraLatest.childName} • ${extraLatest.unit || 'Bài mới'}`}
                {extraLatest.materialsCount > 0 ? ` • ${extraLatest.materialsCount} video/tài liệu` : ''}
              </div>
            </div>
            <span className="etivi-chev">›</span>
          </div>
        </div>
      )}
      </div>
      </div>
    </>
  );
}
