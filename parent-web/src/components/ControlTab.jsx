import React, { useMemo, useState } from 'react';
import { classifyApp, fmtDuration, fmtShortDuration, minToTime, timeToMin } from '../utils/helpers';
import { useI18n } from '../i18n';

const QUICK_SLOT_PRESETS = [
  { label: '🍚 Ăn cơm', start: '18:00', end: '19:00' },
  { label: '📚 Học tối', start: '19:00', end: '20:30' },
  { label: '😴 Ngủ trưa', start: '12:00', end: '14:00' }
];

const DAY_LIST = [
  { key: 'mon', label: 'Thứ 2', isWeekend: false },
  { key: 'tue', label: 'Thứ 3', isWeekend: false },
  { key: 'wed', label: 'Thứ 4', isWeekend: false },
  { key: 'thu', label: 'Thứ 5', isWeekend: false },
  { key: 'fri', label: 'Thứ 6', isWeekend: false },
  { key: 'sat', label: 'Thứ 7', isWeekend: true },
  { key: 'sun', label: 'Chủ nhật', isWeekend: true }
];

export default function ControlTab({
  tvState,
  presence,
  selectedIcon,
  selectedTypeLabel,
  isStudyActive,
  studyRemainMin,
  lastAck,
  otaLatest,
  allDeviceEvents = [],
  webPushEnabled,
  notifPerm,
  onEnablePhoneNotifs,
  onSelectDevice,
  // Parent Reminder tied cleanly to Time Limit / Bedtime
  vwEnabled,
  vwInterval,
  onToggleWarningEnabled,
  // Per-device daily limit
  deviceDailyLimit,
  onSetDeviceDailyLimit,
  onGrantDeviceBonus,
  // Multi-slot & Per-Day (Mon-Sun) bedtime / blocked schedule right on Home
  bedEnabled, setBedEnabled,
  bedMode, setBedMode,
  bedStart, setBedStart,
  bedEnd, setBedEnd,
  bedWeekendEnabled, setBedWeekendEnabled,
  bedWeekendStart, setBedWeekendStart,
  bedWeekendEnd, setBedWeekendEnd,
  bedDaySchedules, setBedDaySchedules,
  bedExtraSlots, setBedExtraSlots,
  onToggleBedtimeEnabled,
  onSaveBedtimeFull,
  // Safe Social (Zalo / Messenger / Facebook)
  cfSafeSocial,
  onToggleSafeSocial,
  onSetZaloMode,
  // Family Quota
  fqConfig,
  fqTotalAllowedMin,
  fqTotalUsedSec,
  fqPct,
  onGrantFamilyBonus,
  // Study Board summary (v9.8)
  studyBoard,
  // Common commands
  onSendCommand,
  onQuickBlockChannel,
  onGoTab,
  notify
}) {
  const { t } = useI18n();
  const [editScheduleOpen, setEditScheduleOpen] = useState(false);
  const [newSlotLabel, setNewSlotLabel] = useState('Học bài tối');
  const [newSlotStart, setNewSlotStart] = useState('19:00');
  const [newSlotEnd, setNewSlotEnd] = useState('20:30');

  const missingOverlay = tvState && tvState.overlayPermission === false;
  const missingAcc = tvState && tvState.accessibilityEnabled === false;
  const isWarningVisible = !!tvState?.warningVisible;
  const hasOtaUpdate = Boolean(
    otaLatest?.versionCode &&
    otaLatest?.apkUrl &&
    tvState?.appVersionCode &&
    Number(otaLatest.versionCode) > Number(tvState.appVersionCode)
  );

  const lastOpenEvent = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return allDeviceEvents.find(
      (ev) => (ev.type === 'SCREEN_ON' || ev.type === 'DEVICE_BOOT') && (ev.createdAt || 0) >= startOfToday.getTime()
    ) || null;
  }, [allDeviceEvents]);

  const isEntertainmentLocked = useMemo(() => {
    const apps = tvState?.apps ? Object.values(tvState.apps) : [];
    const funApps = apps.filter((a) => {
      const cat = classifyApp(a);
      return cat === 'video' || cat === 'game';
    });
    if (funApps.length === 0) return false;
    return funApps.filter((a) => a.forceLocked).length >= Math.ceil(funApps.length * 0.6);
  }, [tvState?.apps]);

  const isLockedNow = Boolean(tvState?.currentlyLockedPackage);

  const dismissRemoteWarningContinue = () => {
    onSendCommand({ type: 'DISMISS_VIDEO_WARNING', resumeApp: true, goHome: false });
    notify(`▶ Đang tắt lời Bố/Mẹ — tiếp tục chạy app trên ${selectedTypeLabel}...`);
  };

  const dismissRemoteWarningStopApp = () => {
    onSendCommand({ type: 'DISMISS_VIDEO_WARNING', resumeApp: false, goHome: true });
    notify(`🏠 Đang tắt lời Bố/Mẹ & đưa ${selectedTypeLabel} về màn hình chính...`);
  };

  const devUsedSec = Number(tvState?.countedUsedSecondsToday ?? tvState?.totalUsedSecondsToday ?? 0);
  const devBonusMin = Number(tvState?.deviceBonusMinutesToday || 0);
  const devTotalAllowedMin = deviceDailyLimit > 0 ? deviceDailyLimit + devBonusMin : 0;
  const devPct = devTotalAllowedMin > 0 ? Math.min(100, Math.round((devUsedSec / (devTotalAllowedMin * 60)) * 100)) : 0;

  const addExtraSlot = (label, startStr, endStr) => {
    if (bedExtraSlots.length >= 4) return notify('Tối đa 4 khung giờ cấm bổ sung');
    const next = [...bedExtraSlots, { startMinutes: timeToMin(startStr), endMinutes: timeToMin(endStr), label: label || 'Cấm xem' }];
    setBedExtraSlots(next);
  };

  const updateDayRule = (dayKey, patch) => {
    setBedDaySchedules((prev) => ({
      ...prev,
      [dayKey]: { ...(prev?.[dayKey] || { enabled: true, start: bedStart, end: bedEnd }), ...patch }
    }));
  };

  const scheduleSummary = () => {
    if (!bedEnabled) return t('Đang tắt — bật để tự khóa theo khung giờ', 'Off — toggle to auto-lock by schedule');
    const base = bedMode === 'CUSTOM_DAYS'
      ? t('🗓️ Lịch riêng từng ngày (T2–CN)', '🗓️ Custom per-day schedule (Mon–Sun)')
      : bedMode === 'WEEKEND' || bedWeekendEnabled
        ? t(`🌙 T2–6: ${bedStart}→${bedEnd} • T7–CN: ${bedWeekendStart}→${bedWeekendEnd}`, `🌙 Mon–Fri: ${bedStart}→${bedEnd} • Sat–Sun: ${bedWeekendStart}→${bedWeekendEnd}`)
        : `🌙 ${bedStart}→${bedEnd}`;
    const extra = bedExtraSlots.length > 0
      ? ' • ' + bedExtraSlots.map((s) => `${minToTime(s.startMinutes)}→${minToTime(s.endMinutes)}`).join(' • ')
      : '';
    return `${base}${extra}`;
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

      {/* Active Parent Reminder Banner ONLY when currently showing on TV/Tablet */}
      {isWarningVisible && (
        <div className="card compact-card" style={{ borderColor: 'rgba(244,63,94,.75)', background: 'rgba(244,63,94,.12)' }}>
          <b style={{ fontSize: 14, color: '#fda4af', display: 'block', marginBottom: 8 }}>
            💌 Đang hiện ảnh &amp; lời nhắc Bố/Mẹ trên {selectedTypeLabel}
          </b>
          <div className="row" style={{ gap: 6 }}>
            <button className="sm ok" style={{ flex: 1 }} onClick={dismissRemoteWarningContinue}>
              ▶ Tắt lời nhắc &amp; chạy tiếp
            </button>
            <button className="sm ghost" onClick={dismissRemoteWarningStopApp}>
              🏠 Về Home
            </button>
          </div>
        </div>
      )}

      {(!webPushEnabled || notifPerm !== 'granted') && (
        <div className="card compact-card" style={{ borderColor: 'rgba(245,158,11,.45)', background: 'rgba(245,158,11,.08)' }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <b style={{ fontSize: 13.5, color: '#fcd34d' }}>🔔 Nhận thông báo khi con mở TV / Tablet</b>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>Bật 1 chạm trên điện thoại này.</div>
            </div>
            <button className="sm primary" onClick={onEnablePhoneNotifs}>🔔 Bật ngay</button>
          </div>
        </div>
      )}

      {/* 1. PRIMARY: Compact Live Status + Core 3-Tile Quick Controls FIRST! */}
      <div className="card compact-card">
        <div className="status-split" style={{ marginBottom: 10 }}>
          <div className="status-col">
            <div className="stat-label">{t('Đang mở', 'Now Open')} ({selectedIcon} {selectedTypeLabel})</div>
            <div className="stat-val cyan" style={{ fontSize: 15 }}>
              {presence.online
                ? (tvState?.currentForegroundName || tvState?.currentForegroundPackage || t('Màn hình chính', 'Home Screen'))
                : t('Đang tắt / Offline', 'Off / Offline')}
            </div>
          </div>
          <div className="status-col right">
            <div className="stat-label">{t('Đã dùng hôm nay', 'Used Today')}</div>
            <div className="stat-val" style={{ fontSize: 15 }}>{fmtDuration(devUsedSec)}</div>
          </div>
        </div>

        <div className="quick-tiles-3">
          {isLockedNow ? (
            <button className="qtile ok" onClick={() => { onSendCommand({ type: 'UNLOCK_NOW', minutes: 15 }); notify(t('🔓 Đang mở khóa +15p...', '🔓 Unlocking +15m...')); }}>
              <span className="qtile-ic">🔓</span><b>{t('Mở khóa', 'Unlock')}</b><small>{t('+15 phút', '+15 min')}</small>
            </button>
          ) : (
            <button className="qtile danger" onClick={() => { onSendCommand({ type: 'LOCK_NOW' }); notify(t(`⛔ Đang khóa ${selectedTypeLabel}...`, `⛔ Locking ${selectedTypeLabel}...`)); }}>
              <span className="qtile-ic">⛔</span><b>{t('Khóa ngay', 'Lock Now')}</b><small>{t('Toàn màn hình', 'Full screen')}</small>
            </button>
          )}

          <button
            className={`qtile ${isStudyActive ? 'ok' : 'primary'}`}
            onClick={() => {
              const next = !isStudyActive;
              onSendCommand({ type: 'STUDY_MODE', enabled: next, durationMinutes: next ? 60 : 0 });
              notify(next ? t('📚 Đã bật Giờ học (60p)!', '📚 Study Mode ON (60m)!') : t('✅ Đã tắt Giờ học!', '✅ Study Mode OFF!'));
            }}
          >
            <span className="qtile-ic">{isStudyActive ? '✅' : '📚'}</span>
            <b>{isStudyActive ? t('Tắt Giờ học', 'End Study') : t('Giờ học', 'Study Mode')}</b>
            <small>{isStudyActive ? (studyRemainMin > 0 ? t(`Còn ${studyRemainMin}p`, `${studyRemainMin}m left`) : t('Đang bật', 'Active')) : t('60p chỉ học', '60m study only')}</small>
          </button>

          <button
            className={`qtile ${isEntertainmentLocked ? 'ok' : 'amber'}`}
            onClick={() => {
              const nextLock = !isEntertainmentLocked;
              onSendCommand({ type: 'MEDIA_LOCK', lock: nextLock });
              notify(nextLock ? t('🌙 Đã khóa app giải trí!', '🌙 Entertainment apps locked!') : t('✅ Đã mở app giải trí!', '✅ Entertainment apps unlocked!'));
            }}
          >
            <span className="qtile-ic">{isEntertainmentLocked ? '✅' : '🌙'}</span>
            <b>{isEntertainmentLocked ? t('Mở giải trí', 'Allow Fun') : t('Khóa giải trí', 'Lock Fun')}</b>
            <small>{isEntertainmentLocked ? t('Bỏ chặn hết', 'Unblock all') : 'YouTube, Games'}</small>
          </button>
        </div>

        {/* Quick Silent Unlock durations whenever device is locked */}
        {isLockedNow && (
          <div className="row" style={{ marginTop: 8, gap: 6 }}>
            <span style={{ fontSize: 11.5, color: '#86efac', fontWeight: 700 }}>🔓 Mở nhanh:</span>
            {[15, 30, 60, 120].map((m) => (
              <button
                key={m}
                className="sm ok"
                style={{ flex: 1, padding: '5px 4px', fontSize: 12 }}
                onClick={() => {
                  onSendCommand({ type: 'UNLOCK_NOW', minutes: m });
                  notify(`🔓 Đã gửi lệnh mở khóa +${m === 120 ? '2 giờ' : `${m}p`}!`);
                }}
              >
                +{m === 120 ? '2g' : `${m}p`}
              </button>
            ))}
          </div>
        )}

        {lastOpenEvent && (
          <div
            onClick={() => lastOpenEvent.deviceId && onSelectDevice && onSelectDevice(lastOpenEvent.deviceId)}
            style={{
              marginTop: 9,
              paddingTop: 7,
              borderTop: '1px solid rgba(38,53,89,.5)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 12,
              cursor: 'pointer'
            }}
          >
            <span style={{ color: '#bae6fd' }}>🔔 {lastOpenEvent.title}</span>
            <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap', marginLeft: 8 }}>
              lúc {new Date(lastOpenEvent.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        )}
      </div>

      {/* 1b. Quick E-Tivi-style Study Board Summary Row (v9.8) */}
      {studyBoard && (
        <div className="etivi-group-card" style={{ marginBottom: 10 }}>
          <div className="etivi-row" onClick={() => onGoTab('study')}>
            <div className="etivi-ic ic-green">📚</div>
            <div className="etivi-row-main">
              <div className="etivi-row-title">
                {t(`Nhắc lịch học trên ${selectedTypeLabel}`, `Study Board on ${selectedTypeLabel}`)}
                <span className="badge green">{(studyBoard.children || []).length} {t('bé', 'kids')}</span>
              </div>
              <div className="etivi-row-sub">
                {studyBoard.tvDisplay?.layoutMode === 'all_grid'
                  ? t(`Hiện tất cả ${(studyBoard.children || []).length} bé cùng lúc`, `Showing all ${(studyBoard.children || []).length} kids at once`)
                  : t('Xoay vòng từng bé', 'Rotating per child')}
                {studyBoard.tvDisplay?.intervalMinutes > 0
                  ? t(` • Nhắc mỗi ${studyBoard.tvDisplay.intervalMinutes}p xem`, ` • Every ${studyBoard.tvDisplay.intervalMinutes}m`)
                  : t(' • Chiếu theo yêu cầu', ' • On demand')}
              </div>
            </div>
            <button
              className="sm primary"
              style={{ flexShrink: 0 }}
              onClick={(e) => {
                e.stopPropagation();
                onSendCommand({
                  type: 'SHOW_STUDY_BOARD',
                  layoutMode: studyBoard.tvDisplay?.layoutMode || 'all_grid'
                });
                notify(t(`📺 Đã chiếu bảng lịch học lên ${selectedTypeLabel}!`, `📺 Study Board sent to ${selectedTypeLabel}!`));
              }}
            >
              📺 {t('Chiếu', 'Show')}
            </button>
          </div>
        </div>
      )}

      {/* 2. PRIMARY: Whole-Device Viewing Time / Free Mode + Integrated Parent Photo/Message on Time-Up */}
      <div className="card compact-card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <div>
            <b style={{ fontSize: 14.5 }}>⏱️ {t(`Cho xem không chặn / Giới hạn ngày (${selectedTypeLabel})`, `Daily Screen Time Limit (${selectedTypeLabel})`)}</b>
            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              {devTotalAllowedMin > 0
                ? <>{t('Đã dùng', 'Used')} <b style={{ color: 'var(--text)' }}>{fmtDuration(devUsedSec)}</b> / {devTotalAllowedMin}{t('p', 'm')} ({devPct}%)</>
                : t('Đang mở Tự do (không giới hạn thời gian cả máy)', 'Unlimited (no daily whole-device cap)')}
            </div>
          </div>
          {devTotalAllowedMin > 0 && (
            <button className="sm ok" style={{ padding: '5px 9px' }} onClick={() => onGrantDeviceBonus(15)}>+15{t('p', 'm')}</button>
          )}
        </div>

        {devTotalAllowedMin > 0 && (
          <div className="bar-bg" style={{ marginBottom: 10, height: 6 }}>
            <div className={`bar-fill ${devPct >= 100 ? 'over' : devPct >= 75 ? 'warn' : 'ok'}`} style={{ width: `${devPct}%` }} />
          </div>
        )}

        <div className="row" style={{ gap: 6 }}>
          {[0, 30, 45, 60, 90, 120].map((m) => (
            <button
              key={m}
              className={`sm ${Number(deviceDailyLimit) === m ? 'primary' : 'ghost'}`}
              style={{ flex: '1 1 auto', padding: '7px 6px' }}
              onClick={() => onSetDeviceDailyLimit(m)}
            >
              {m === 0 ? '🔓 Tự do' : `${m}p`}
            </button>
          ))}
        </div>

        {/* Integrated Parent Photo & Gentle Message — Attached directly to Viewing Time, NOT a separate card! */}
        <div
          style={{
            marginTop: 10,
            paddingTop: 9,
            borderTop: '1px dashed rgba(38,53,89,.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: vwEnabled ? '#fde68a' : 'var(--muted)' }}>
              💌 Kèm ảnh &amp; lời Bố/Mẹ khi hết giờ
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>
              {vwEnabled ? `Đang bật (nhắc mỗi ${vwInterval}p / khi hết giờ)` : 'Đang tắt — chỉ khóa theo giờ'}
              {' • '}
              <button className="link-btn" style={{ fontSize: 11, padding: 0 }} onClick={() => onGoTab('warning', 'warning')}>
                Đổi ảnh/lời →
              </button>
            </div>
          </div>
          <label className="switch sm" style={{ flexShrink: 0 }}>
            <input type="checkbox" checked={vwEnabled} onChange={(e) => onToggleWarningEnabled(e.target.checked)} />
            <span className="slider" />
          </label>
        </div>

        {fqConfig?.enabled && fqTotalAllowedMin > 0 && (
          <div className="row" style={{ justifyContent: 'space-between', marginTop: 9, paddingTop: 8, borderTop: '1px solid rgba(38,53,89,.5)', fontSize: 12 }}>
            <span style={{ color: 'var(--cyan)' }}>🏠 Tổng chung cả nhà: <b>{fmtDuration(fqTotalUsedSec)} / {fqTotalAllowedMin}p</b> ({fqPct}%)</span>
            <button className="link-btn" onClick={() => onGrantFamilyBonus(15)}>+15p chung</button>
          </div>
        )}
      </div>

      {/* 3. PRIMARY: Blocked Schedule (Every Day / Weekend / Per-Day Mon-Sun + Extra Slots) */}
      <div className="card compact-card" style={{ borderColor: bedEnabled ? 'rgba(99,102,241,.5)' : 'var(--border)' }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <div style={{ flex: 1, minWidth: 160 }}>
            <b style={{ fontSize: 14.5 }}>🌙 {t('Khung giờ cấm xem', 'Quiet Hours / Bedtime Schedule')}</b>
            <div style={{ fontSize: 12, color: bedEnabled ? '#c4b5fd' : 'var(--muted)', marginTop: 2 }}>
              {scheduleSummary()}
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="sm ghost" style={{ padding: '5px 9px' }} onClick={() => setEditScheduleOpen(!editScheduleOpen)}>
              {editScheduleOpen ? t('▴ Đóng', '▴ Close') : t('✏️ Chọn giờ', '✏️ Edit')}
            </button>
            <label className="switch sm">
              <input type="checkbox" checked={bedEnabled} onChange={(e) => onToggleBedtimeEnabled(e.target.checked)} />
              <span className="slider" />
            </label>
          </div>
        </div>

        {editScheduleOpen && (
          <div className="schedule-box" style={{ marginBottom: 0, marginTop: 8 }}>
            {/* 3-Mode Selector: Daily / Weekend / Per-Day Mon-Sun */}
            <div className="seg-3" style={{ marginBottom: 10 }}>
              <button
                type="button"
                className={`seg-btn ${bedMode === 'DAILY' ? 'active' : ''}`}
                onClick={() => { setBedMode('DAILY'); setBedWeekendEnabled(false); }}
              >
                Mọi ngày
              </button>
              <button
                type="button"
                className={`seg-btn ${bedMode === 'WEEKEND' ? 'active' : ''}`}
                onClick={() => { setBedMode('WEEKEND'); setBedWeekendEnabled(true); }}
              >
                T2–6 / T7–CN
              </button>
              <button
                type="button"
                className={`seg-btn ${bedMode === 'CUSTOM_DAYS' ? 'active' : ''}`}
                onClick={() => { setBedMode('CUSTOM_DAYS'); setBedWeekendEnabled(false); }}
              >
                Từng ngày
              </button>
            </div>

            {bedMode !== 'CUSTOM_DAYS' && (
              <div className="row" style={{ marginBottom: 10 }}>
                <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                  <label>{bedMode === 'WEEKEND' ? '📘 T2–T6 (Khóa lúc)' : '🌙 Khóa lúc'}</label>
                  <input type="time" value={bedStart} onChange={(e) => setBedStart(e.target.value)} style={{ width: '100%' }} />
                </div>
                <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                  <label>Mở lại lúc</label>
                  <input type="time" value={bedEnd} onChange={(e) => setBedEnd(e.target.value)} style={{ width: '100%' }} />
                </div>
              </div>
            )}

            {bedMode === 'WEEKEND' && (
              <div className="row" style={{ marginBottom: 10 }}>
                <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                  <label style={{ color: '#fcd34d' }}>🌟 T7–CN (Khóa lúc)</label>
                  <input type="time" value={bedWeekendStart} onChange={(e) => setBedWeekendStart(e.target.value)} style={{ width: '100%' }} />
                </div>
                <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                  <label style={{ color: '#fcd34d' }}>Mở lại lúc</label>
                  <input type="time" value={bedWeekendEnd} onChange={(e) => setBedWeekendEnd(e.target.value)} style={{ width: '100%' }} />
                </div>
              </div>
            )}

            {bedMode === 'CUSTOM_DAYS' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                {DAY_LIST.map((d) => {
                  const r = bedDaySchedules?.[d.key] || { enabled: true, start: d.isWeekend ? bedWeekendStart : bedStart, end: d.isWeekend ? bedWeekendEnd : bedEnd };
                  return (
                    <div
                      key={d.key}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        padding: '6px 8px',
                        borderRadius: 9,
                        background: d.isWeekend ? 'rgba(245,158,11,.08)' : 'rgba(9,14,26,.55)',
                        border: `1px solid ${d.isWeekend ? 'rgba(245,158,11,.3)' : 'var(--border)'}`,
                        opacity: r.enabled ? 1 : 0.55
                      }}
                    >
                      <label className="switch-wrap" style={{ flex: 1, minWidth: 0, gap: 6, fontSize: 12 }}>
                        <span className="switch sm" style={{ flexShrink: 0 }}>
                          <input type="checkbox" checked={!!r.enabled} onChange={(e) => updateDayRule(d.key, { enabled: e.target.checked })} />
                          <span className="slider" />
                        </span>
                        <span style={{ color: d.isWeekend ? '#fcd34d' : 'var(--text)', whiteSpace: 'nowrap' }}>{d.label}</span>
                      </label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        <input
                          type="time"
                          disabled={!r.enabled}
                          value={r.start}
                          onChange={(e) => updateDayRule(d.key, { start: e.target.value })}
                          style={{ width: 82, padding: '4px', fontSize: 11.5 }}
                        />
                        <span style={{ fontSize: 11, color: 'var(--muted)' }}>→</span>
                        <input
                          type="time"
                          disabled={!r.enabled}
                          value={r.end}
                          onChange={(e) => updateDayRule(d.key, { end: e.target.value })}
                          style={{ width: 82, padding: '4px', fontSize: 11.5 }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Extra Blocked Time Slots */}
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--cyan)', marginBottom: 6 }}>➕ Khung giờ cấm bổ sung trong ngày:</div>
              {bedExtraSlots.map((slot, idx) => (
                <div key={idx} className="row" style={{ justifyContent: 'space-between', padding: '6px 9px', borderRadius: 8, background: 'rgba(9,14,26,.55)', border: '1px solid var(--border)', marginBottom: 6 }}>
                  <span style={{ fontSize: 12.5 }}>
                    <b>{slot.label || `Khung ${idx + 2}`}</b>: {minToTime(slot.startMinutes)} → {minToTime(slot.endMinutes)}
                  </span>
                  <button className="sm danger" style={{ padding: '3px 7px' }} onClick={() => setBedExtraSlots(bedExtraSlots.filter((_, i) => i !== idx))}>✕</button>
                </div>
              ))}

              <div className="chips" style={{ marginBottom: 8 }}>
                {QUICK_SLOT_PRESETS.map((p) => (
                  <span key={p.label} className="chip" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => addExtraSlot(p.label, p.start, p.end)}>
                    + {p.label} ({p.start}–{p.end})
                  </span>
                ))}
              </div>

              <div className="row" style={{ gap: 6 }}>
                <input value={newSlotLabel} onChange={(e) => setNewSlotLabel(e.target.value)} placeholder="Tên khung" style={{ flex: 1, minWidth: 85, padding: '6px 8px', fontSize: 12 }} />
                <input type="time" value={newSlotStart} onChange={(e) => setNewSlotStart(e.target.value)} style={{ width: 84, padding: '5px', fontSize: 12 }} />
                <input type="time" value={newSlotEnd} onChange={(e) => setNewSlotEnd(e.target.value)} style={{ width: 84, padding: '5px', fontSize: 12 }} />
                <button className="sm cyan" onClick={() => addExtraSlot(newSlotLabel.trim() || 'Cấm xem', newSlotStart, newSlotEnd)}>+ Thêm</button>
              </div>
            </div>

            <button
              className="primary"
              style={{ width: '100%', padding: 10 }}
              onClick={async () => {
                await onSaveBedtimeFull();
                setEditScheduleOpen(false);
              }}
            >
              💾 Lưu tất cả khung giờ cấm
            </button>
          </div>
        )}
      </div>

      {/* 4. PRIMARY: Safe Social Mode + Direct 3-Mode Controls for Zalo, Facebook & Messenger */}
      {(() => {
        const appsArr = tvState?.apps ? Object.values(tvState.apps) : [];
        const socialEntries = [
          {
            app: appsArr.find((a) => a.packageName === 'com.zing.zalo'),
            shortName: 'Zalo',
            safeBtn: '💬 Chỉ Nhắn & Gọi'
          },
          {
            app: appsArr.find((a) => a.packageName === 'com.facebook.katana' || a.packageName === 'com.facebook.lite'),
            shortName: 'Facebook',
            safeBtn: '💬 Chặn Reels/Video'
          },
          {
            app: appsArr.find((a) => a.packageName === 'com.facebook.orca'),
            shortName: 'Messenger',
            safeBtn: '💬 Chỉ Nhắn & Gọi'
          }
        ].filter((e) => Boolean(e.app));
        const anySafeMode = cfSafeSocial || socialEntries.some((e) => e.app.safeChatCallOnly && !e.app.forceLocked);

        return (
          <div
            className="card compact-card"
            style={{
              background: anySafeMode ? 'rgba(34,197,94,.08)' : undefined,
              borderColor: anySafeMode ? 'rgba(34,197,94,.4)' : undefined
            }}
          >
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: socialEntries.length > 0 ? 10 : 0 }}>
              <div style={{ flex: 1, minWidth: 180 }}>
                <b style={{ fontSize: 14, color: cfSafeSocial ? '#86efac' : 'var(--text)' }}>💬 Chế độ riêng Zalo, Facebook &amp; MXH</b>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>Cho nhắn tin / lướt cơ bản — tự chặn Zalo Video, Reels, Watch &amp; Game</div>
              </div>
              <label className="switch sm" style={{ flexShrink: 0 }}>
                <input type="checkbox" checked={cfSafeSocial} onChange={(e) => onToggleSafeSocial(e.target.checked)} />
                <span className="slider" />
              </label>
            </div>
            {socialEntries.length > 0 && onSetZaloMode && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {socialEntries.map(({ app, shortName, safeBtn }) => {
                  const mode = app.forceLocked ? 'lock' : app.safeChatCallOnly ? 'chat_call' : 'free';
                  return (
                    <div key={app.packageName}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', marginBottom: 4 }}>
                        {shortName}
                      </div>
                      <div className="seg-3">
                        <button
                          className={`seg-btn ${mode === 'free' ? 'active' : ''}`}
                          onClick={() => onSetZaloMode(app, 'free')}
                        >
                          ✅ Tự do
                        </button>
                        <button
                          className={`seg-btn ${mode === 'chat_call' ? 'active' : ''}`}
                          style={mode === 'chat_call' ? { background: 'rgba(34,197,94,.3)', color: '#86efac' } : undefined}
                          onClick={() => onSetZaloMode(app, 'chat_call')}
                        >
                          {safeBtn}
                        </button>
                        <button
                          className={`seg-btn ${mode === 'lock' ? 'active' : ''}`}
                          style={mode === 'lock' ? { background: 'rgba(239,68,68,.28)', color: '#fca5a5' } : undefined}
                          onClick={() => onSetZaloMode(app, 'lock')}
                        >
                          ⛔ Khóa hẳn
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Live Now Playing Bar */}
      {tvState?.nowPlaying && (tvState.nowPlaying.title || tvState.nowPlaying.channel) && (
        <div className="card compact-card" style={{ borderColor: 'rgba(129,140,248,.45)', background: 'rgba(99,102,241,.1)' }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <div style={{ fontSize: 11, color: 'var(--cyan)', fontWeight: 700 }}>
                🎬 ĐANG PHÁT {tvState.nowPlaying.durationSec > 0 ? `• ${fmtShortDuration(tvState.nowPlaying.durationSec)}` : ''}
              </div>
              <div style={{ fontWeight: 700, fontSize: 13.5, marginTop: 2 }}>{tvState.nowPlaying.title || '(Video)'}</div>
              {tvState.nowPlaying.channel && <div style={{ fontSize: 12, color: '#fcd34d' }}>📺 {tvState.nowPlaying.channel}</div>}
            </div>
            {tvState.nowPlaying.channel && (
              <button className="sm danger" onClick={() => onQuickBlockChannel(tvState.nowPlaying.channel)}>🚫 Chặn kênh</button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
