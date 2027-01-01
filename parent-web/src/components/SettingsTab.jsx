import React, { useMemo, useState } from 'react';
import { getDeviceIcon, getDeviceTypeLabel, minToTime } from '../utils/helpers';
import { useI18n } from '../i18n';

export default function SettingsTab({
  tvState,
  selectedDevId,
  setSelectedDevId,
  selectedDeviceType,
  selectedTypeLabel,
  deviceEntries,
  profileEntries,
  otaLatest,
  // Master PIN (unified single PIN mode)
  masterPin, setMasterPin,
  onSaveMaster,
  onUpdateGlobalConfig,
  overlayDismissMode = 'PIN_REQUIRED',
  onSetOverlayDismissMode,
  onSwitchLanguage,
  // Devices & Pairing
  pairNameInput, setPairNameInput,
  pairCodeInput, setPairCodeInput,
  onPairTv,
  onRenameDevice,
  onUnpairDevice,
  // Profiles (inside compact More drawer)
  newProfileAvatar, setNewProfileAvatar,
  newProfileName, setNewProfileName,
  onSaveCurrentAsProfile,
  onApplyProfile,
  onDeleteProfile,
  // Notifications
  webPushEnabled,
  webPushSound, setWebPushSound,
  notifPerm,
  onToggleWebPush,
  onTestPwaNotif,
  // Extra / Technical (hidden behind discreet footer toggle)
  events,
  onClearEvents,
  alertEnabled, setAlertEnabled,
  alertScreenOn, setAlertScreenOn,
  alertMediaApp, setAlertMediaApp,
  alertTimeReq, setAlertTimeReq,
  tgToken, setTgToken,
  tgChatId, setTgChatId,
  ntfyTopic, setNtfyTopic,
  onSaveAlerts,
  onSendCommand,
  fcmVapidKey, setFcmVapidKey,
  fcmToken, fcmTokenCount, fcmBusy,
  onEnableFcm, onDisableFcm,
  otaVerCode, setOtaVerCode,
  otaVerName, setOtaVerName,
  otaApkUrl, setOtaApkUrl,
  otaSha256, setOtaSha256,
  otaChangelog, setOtaChangelog,
  otaForce, setOtaForce,
  onPublishOta,
  onSignOut,
  notify
}) {
  const { lang, t } = useI18n();
  const [openKey, setOpenKey] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [showTech, setShowTech] = useState(false);
  const [eventTypeFilter, setEventTypeFilter] = useState('all');

  const toggle = (k) => setOpenKey((prev) => (prev === k ? '' : k));

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (eventTypeFilter === 'tamper') return ev.type === 'TAMPER_ATTEMPT';
      if (eventTypeFilter === 'content') return ev.type === 'CONTENT_BLOCKED' || ev.type === 'VIDEO_WARNING_COMPLIED' || ev.type === 'VIDEO_WARNING_SHOWN';
      if (eventTypeFilter === 'request') return ev.type === 'TIME_REQUEST';
      return true;
    }).slice(0, 20);
  }, [events, eventTypeFilter]);

  const activeDevName = deviceEntries.find((d) => d.deviceId === selectedDevId)?.name || selectedTypeLabel;
  const isDirectRemote = overlayDismissMode === 'REMOTE_DIRECT';
  const notifOn = Boolean(tvState?.alerts?.ntfyConfigured || (webPushEnabled && notifPerm === 'granted'));

  return (
    <>
      {/* Single Minimalist Settings Card — Only the 4 Core Essentials */}
      <div className="etivi-group-card" style={{ marginTop: 4 }}>
        {/* 1. Devices */}
        <div className="etivi-row" onClick={() => toggle('devices')}>
          <div className="etivi-ic ic-blue">📱</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">
              {t('Thiết bị gia đình', 'Family Devices')}
              <span className="badge">{deviceEntries.length}</span>
            </div>
            <div className="etivi-row-sub">
              {t(`Đang chọn: ${activeDevName}`, `Active: ${activeDevName}`)}
            </div>
          </div>
          <span className="etivi-chev">{openKey === 'devices' ? '▾' : '›'}</span>
        </div>

        {openKey === 'devices' && (
          <div className="etivi-drawer">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
              {deviceEntries.map((d) => {
                const dType = (d.deviceId === selectedDevId ? selectedDeviceType : d.deviceType) || 'tv';
                const isActive = d.deviceId === selectedDevId;
                const devVerCode = (isActive ? tvState?.appVersionCode : null) || d.appVersionCode || 0;
                const devVerName = (isActive ? tvState?.appVersionName : null) || d.appVersionName || '';
                const isOutdated = otaLatest?.versionCode && devVerCode > 0 && devVerCode < otaLatest.versionCode;
                return (
                  <div
                    key={d.deviceId}
                    onClick={() => setSelectedDevId(d.deviceId)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      background: isActive ? 'rgba(56,189,248,.12)' : 'var(--card)',
                      border: `1px solid ${isActive ? 'var(--cyan)' : 'var(--border)'}`
                    }}
                  >
                    <div className="row" style={{ gap: 8 }}>
                      <span style={{ fontSize: 19 }}>{getDeviceIcon(dType)}</span>
                      <div>
                        <b style={{ fontSize: 13 }}>{d.name}</b>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                          {getDeviceTypeLabel(dType)}{devVerName ? ` • v${devVerName}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="row" style={{ gap: 5 }} onClick={(e) => e.stopPropagation()}>
                      {isOutdated && isActive && (
                        <button
                          className="sm cyan"
                          style={{ padding: '4px 7px' }}
                          onClick={() => {
                            onSendCommand({ type: 'INSTALL_UPDATE' });
                            notify(t(`⬆️ Đã đẩy cập nhật v${otaLatest.versionName || otaLatest.versionCode} xuống ${d.name}!`, `⬆️ Pushed update to ${d.name}!`));
                          }}
                        >
                          ⬆️
                        </button>
                      )}
                      <button className="sm ghost" style={{ padding: '4px 7px' }} onClick={() => onRenameDevice(d)}>✏️</button>
                      <button className="sm danger" style={{ padding: '4px 7px' }} onClick={() => onUnpairDevice(d)}>🗑️</button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="row" style={{ gap: 6 }}>
              <input
                placeholder={t('Tên máy mới', 'New device name')}
                value={pairNameInput}
                onChange={(e) => setPairNameInput(e.target.value)}
                style={{ flex: 1, minWidth: 110 }}
              />
              <input
                placeholder={t('Mã 6 số', '6-char code')}
                value={pairCodeInput}
                onChange={(e) => setPairCodeInput(e.target.value.toUpperCase())}
                maxLength={6}
                style={{ width: 96, letterSpacing: 2, fontWeight: 700 }}
              />
              <button className="sm primary" onClick={onPairTv}>{t('+ Ghép', '+ Pair')}</button>
            </div>
          </div>
        )}

        {/* 2. Unified Parent PIN & TV Remote Dismiss */}
        <div className="etivi-row" onClick={() => toggle('pin')}>
          <div className="etivi-ic ic-indigo">🔐</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">{t('Mã PIN & Remote TV', 'Parent PIN & TV Remote')}</div>
            <div className="etivi-row-sub">
              {t('PIN 4–6 số', '4–6 digit PIN')} • {isDirectRemote ? t('Remote: Tắt trực tiếp', 'Remote: Direct dismiss') : t('Remote: Cần PIN', 'Remote: PIN required')}
            </div>
          </div>
          <span className="etivi-chev">{openKey === 'pin' ? '▾' : '›'}</span>
        </div>

        {openKey === 'pin' && (
          <div className="etivi-drawer">
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8, lineHeight: 1.45 }}>
              {selectedDeviceType === 'tablet'
                ? t('Một mã PIN duy nhất (4–6 số) dùng cho Tablet.', 'Single 4–6 digit PIN for your Tablet.')
                : t('Một mã PIN duy nhất (4–6 số). Trên TV tự nhập kín bằng vòng tròn phím: ↑↓ đổi hàng • ← 1 | OK 2 | → 3.', 'Single 4–6 digit PIN. TV automatically uses stealth D-pad wheel: ↑↓ row • ← 1 | OK 2 | → 3.')}
            </div>

            <div className="row" style={{ gap: 6, marginBottom: 8 }}>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={masterPin}
                onChange={(e) => setMasterPin(e.target.value.replace(/\D/g, ''))}
                placeholder={t('Nhập PIN mới (4–6 số)', 'New PIN (4–6 digits)')}
                style={{ flex: 1, textAlign: 'center', fontSize: 16, letterSpacing: 4 }}
              />
              <button
                type="button"
                className="sm amber"
                onClick={() => {
                  const rnd = String(1000 + Math.floor(Math.random() * 9000));
                  setMasterPin(rnd);
                  notify(t(`🎲 PIN ngẫu nhiên: ${rnd} — bấm Lưu để áp dụng!`, `🎲 Random PIN: ${rnd} — tap Save to apply!`));
                }}
              >
                🎲
              </button>
              <button className="sm primary" onClick={onSaveMaster}>
                {t('💾 Lưu', '💾 Save')}
              </button>
            </div>

            {selectedDeviceType === 'tablet' && (
              <div className="row" style={{ justifyContent: 'space-between', padding: '6px 2px', marginBottom: 8 }}>
                <span style={{ fontSize: 12.5 }}>{t('🔀 Xáo trộn phím số chống nhìn lén', '🔀 Shuffle keypad digits')}</span>
                <label className="switch sm">
                  <input
                    type="checkbox"
                    checked={tvState?.shuffledPinEnabled !== false}
                    onChange={async (e) => {
                      await onUpdateGlobalConfig({ shuffledPinEnabled: e.target.checked });
                      notify(t('Đã cập nhật bàn phím Tablet!', 'Tablet keypad updated!'));
                    }}
                  />
                  <span className="slider" />
                </label>
              </div>
            )}

            {onSetOverlayDismissMode && (
              <div style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                  {t('🎮 Tắt thông báo trên điều khiển TV', '🎮 Dismiss TV Notice via Remote')}
                </div>
                <div className="seg-2">
                  <button
                    type="button"
                    className={`seg-btn ${!isDirectRemote ? 'active' : ''}`}
                    onClick={() => onSetOverlayDismissMode('PIN_REQUIRED')}
                  >
                    🔒 {t('Cần mã PIN', 'Require PIN')}
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${isDirectRemote ? 'active' : ''}`}
                    onClick={() => onSetOverlayDismissMode('REMOTE_DIRECT')}
                  >
                    ▶ {t('Tắt trực tiếp', 'Direct Dismiss')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3. Phone Notifications when child opens TV/Tablet */}
        <div className="etivi-row" onClick={() => toggle('notifs')}>
          <div className="etivi-ic ic-amber">🔔</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">{t('Báo khi con mở máy', 'Device Open Alerts')}</div>
            <div className="etivi-row-sub">
              {notifOn ? t('Đang bật thông báo', 'Alerts enabled') : t('Chạm để bật báo trên điện thoại', 'Tap to enable phone alerts')}
            </div>
          </div>
          <span className="etivi-chev">{openKey === 'notifs' ? '▾' : '›'}</span>
        </div>

        {openKey === 'notifs' && (
          <div className="etivi-drawer">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{t('Chuông báo trên máy này', 'Alerts on this phone')}</span>
              <div className="row" style={{ gap: 8 }}>
                <button className="sm ghost" onClick={onTestPwaNotif}>{t('🔔 Thử', '🔔 Test')}</button>
                <label className="switch sm">
                  <input type="checkbox" checked={webPushEnabled && notifPerm === 'granted'} onChange={(e) => onToggleWebPush(e.target.checked)} />
                  <span className="slider" />
                </label>
              </div>
            </div>

            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <label className="switch-wrap" style={{ fontSize: 12.5 }}>
                <span className="switch sm">
                  <input
                    type="checkbox"
                    checked={alertScreenOn}
                    onChange={(e) => {
                      setAlertScreenOn(e.target.checked);
                      setAlertEnabled(true);
                      onSaveAlerts({ enabled: true, onScreenOn: e.target.checked });
                    }}
                  />
                  <span className="slider" />
                </span>
                {t('Báo ngay mỗi khi bật TV / Tablet', 'Notify whenever TV / Tablet turns on')}
              </label>
              <label className="switch-wrap" style={{ fontSize: 12, color: 'var(--muted)' }}>
                <span className="switch sm"><input type="checkbox" checked={webPushSound} onChange={(e) => setWebPushSound(e.target.checked)} /><span className="slider" /></span>
                🔊
              </label>
            </div>

            <div style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>
                {t('Báo khi khóa màn hình (kênh ntfy 0đ):', 'Lock-screen push (free ntfy topic):')}
              </div>
              <div className="row" style={{ gap: 6 }}>
                <input
                  placeholder="tvguard-nha-8392"
                  value={ntfyTopic}
                  onChange={(e) => setNtfyTopic(e.target.value)}
                  style={{ flex: 1, minWidth: 120, fontFamily: 'monospace', fontSize: 12 }}
                />
                <button
                  className="sm ghost"
                  onClick={() => setNtfyTopic(`tvguard-nha-${Math.random().toString(36).slice(2, 8)}`)}
                >
                  🎲
                </button>
                <button className="sm primary" onClick={() => onSaveAlerts({ enabled: true, onScreenOn: alertScreenOn, ntfyTopic })}>
                  {t('Lưu', 'Save')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 4. Sign Out */}
        {onSignOut && (
          <div className="etivi-row" onClick={onSignOut}>
            <div className="etivi-ic ic-amber">🚪</div>
            <div className="etivi-row-main">
              <div className="etivi-row-title" style={{ color: 'var(--red)' }}>{t('Đăng xuất', 'Sign Out')}</div>
              <div className="etivi-row-sub">{t('Thoát tài khoản trên trình duyệt này', 'Sign out on this browser')}</div>
            </div>
            <span className="etivi-chev">›</span>
          </div>
        )}
      </div>

      {/* Discreet Footer: Language pill + Version + Collapsible "More" for Logs / Profiles / Dev tools */}
      <div style={{ textAlign: 'center', fontSize: 11.5, color: 'var(--muted)', padding: '12px 10px 6px', lineHeight: 1.7 }}>
        <div className="row" style={{ justifyContent: 'center', gap: 8, marginBottom: 6 }}>
          {onSwitchLanguage && (
            <button
              type="button"
              className="sm ghost"
              style={{ fontSize: 11.5, padding: '3px 9px' }}
              onClick={() => onSwitchLanguage(lang === 'vi' ? 'en' : 'vi')}
            >
              🌐 {lang === 'vi' ? 'Tiếng Việt → EN' : 'English → VI'}
            </button>
          )}
          <button
            type="button"
            className="sm ghost"
            style={{ fontSize: 11.5, padding: '3px 9px' }}
            onClick={() => setShowMore((v) => !v)}
          >
            {showMore ? t('Thu gọn ▴', 'Less ▴') : t('Mở rộng & Nhật ký ▾', 'More & Logs ▾')}
          </button>
        </div>

        <div>
          <b>TV Guard</b>{' '}
          <span style={{ color: 'var(--cyan)', fontFamily: 'monospace' }}>
            v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '11.1.0'}
          </span>
          {tvState?.appVersionName && (
            <span>
              {' • '}{selectedTypeLabel}: <span style={{ fontFamily: 'monospace' }}>v{tvState.appVersionName}</span>
            </span>
          )}
        </div>
      </div>

      {/* Optional Secondary Drawer — Completely hidden until explicitly tapped */}
      {showMore && (
        <div className="etivi-group-card" style={{ marginTop: 8, marginBottom: 14 }}>
          <div className="etivi-drawer" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Event Log */}
            <div>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                <b style={{ fontSize: 13 }}>📜 {t('Nhật ký sự kiện', 'Event Log')} ({filteredEvents.length})</b>
                {events.length > 0 && <button className="sm ghost" onClick={onClearEvents}>{t('Xóa', 'Clear')}</button>}
              </div>
              <div className="chips" style={{ marginBottom: 6 }}>
                {[['all', t('Tất cả', 'All')], ['content', t('Lọc/Nhắc', 'Alerts')], ['tamper', t('Chống lách', 'Tamper')], ['request', t('Xin giờ', 'Requests')]].map(([k, lbl]) => (
                  <span key={k} className={`chip ${eventTypeFilter === k ? 'active' : ''}`} onClick={() => setEventTypeFilter(k)}>{lbl}</span>
                ))}
              </div>
              {filteredEvents.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{t('Chưa có sự kiện nào.', 'No events yet.')}</div>
              ) : (
                filteredEvents.slice(0, 8).map((ev) => (
                  <div key={ev.id} style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--border)', marginBottom: 4 }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <b style={{ fontSize: 12 }}>{ev.title}</b>
                      <span style={{ fontSize: 10.5, color: 'var(--cyan)' }}>
                        {ev.createdAt ? new Date(ev.createdAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : ''}
                      </span>
                    </div>
                    {ev.detail && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{ev.detail}</div>}
                  </div>
                ))
              )}
            </div>

            {/* Quick Profiles */}
            <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <b style={{ fontSize: 13, display: 'block', marginBottom: 6 }}>👨‍👩‍👧‍👦 {t('Hồ sơ luật nhanh', 'Quick Profiles')} ({profileEntries.length})</b>
              <div className="row" style={{ marginBottom: 6, gap: 6 }}>
                <select value={newProfileAvatar} onChange={(e) => setNewProfileAvatar(e.target.value)} style={{ width: 56, textAlign: 'center' }}>
                  {['👦', '👧', '🧒', '📚', '🎓'].map((em) => <option key={em} value={em}>{em}</option>)}
                </select>
                <input placeholder={t('Tên mẫu (vd: Ngày đi học)', 'Profile name')} value={newProfileName} onChange={(e) => setNewProfileName(e.target.value)} style={{ flex: 1, minWidth: 110 }} />
                <button className="sm primary" onClick={onSaveCurrentAsProfile}>{t('Lưu', 'Save')}</button>
              </div>
              {profileEntries.map((prof) => (
                <div key={prof.id} className="row" style={{ justifyContent: 'space-between', padding: '6px 8px', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--border)', marginBottom: 4 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <span>{prof.avatar || '👤'}</span>
                    <div>
                      <b style={{ fontSize: 12.5 }}>{prof.name}</b>
                      <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>
                        {prof.bedtime?.enabled ? `${minToTime(prof.bedtime.startMinutes)}→${minToTime(prof.bedtime.endMinutes)}` : t('Giờ ngủ: Tắt', 'Bedtime: Off')}
                      </div>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    <button className="sm cyan" onClick={() => onApplyProfile(prof)}>{t('Áp dụng', 'Apply')}</button>
                    <button className="sm danger" onClick={() => onDeleteProfile(prof)}>🗑️</button>
                  </div>
                </div>
              ))}
            </div>

            {/* Deep Technical / Developer Tools (Telegram / FCM / OTA) */}
            <div style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <button
                type="button"
                className="sm ghost"
                style={{ width: '100%' }}
                onClick={() => setShowTech((v) => !v)}
              >
                🛠️ {showTech ? t('Ẩn công cụ kỹ thuật ▴', 'Hide developer tools ▴') : t('Công cụ kỹ thuật (Telegram / FCM / OTA) ▾', 'Developer tools (Telegram / FCM / OTA) ▾')}
              </button>

              {showTech && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                  {/* Telegram Bot */}
                  <div className="schedule-box" style={{ marginBottom: 0 }}>
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                      <b style={{ fontSize: 12.5 }}>✈️ Telegram Bot</b>
                      <label className="switch sm"><input type="checkbox" checked={alertEnabled} onChange={(e) => setAlertEnabled(e.target.checked)} /><span className="slider" /></label>
                    </div>
                    <div className="row" style={{ gap: 6, marginBottom: 6 }}>
                      <label className="switch-wrap" style={{ fontSize: 11 }}><span className="switch sm"><input type="checkbox" checked={alertScreenOn} onChange={(e) => setAlertScreenOn(e.target.checked)} /><span className="slider" /></span>Bật máy</label>
                      <label className="switch-wrap" style={{ fontSize: 11 }}><span className="switch sm"><input type="checkbox" checked={alertMediaApp} onChange={(e) => setAlertMediaApp(e.target.checked)} /><span className="slider" /></span>Mở app</label>
                      <label className="switch-wrap" style={{ fontSize: 11 }}><span className="switch sm"><input type="checkbox" checked={alertTimeReq} onChange={(e) => setAlertTimeReq(e.target.checked)} /><span className="slider" /></span>Xin giờ</label>
                    </div>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <input placeholder="Bot Token" value={tgToken} onChange={(e) => setTgToken(e.target.value)} style={{ flex: 1, minWidth: 120, fontSize: 11.5 }} />
                      <input placeholder="Chat ID" value={tgChatId} onChange={(e) => setTgChatId(e.target.value)} style={{ width: 96, fontSize: 11.5 }} />
                    </div>
                    <div className="row">
                      <button className="sm primary" onClick={onSaveAlerts}>💾 Lưu</button>
                      <button className="sm cyan" onClick={() => { onSendCommand({ type: 'TEST_ALERT' }); notify('Đã gửi thử!'); }}>📨 Thử</button>
                    </div>
                  </div>

                  {/* FCM Web Push */}
                  <div className="schedule-box" style={{ marginBottom: 0 }}>
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                      <b style={{ fontSize: 12.5 }}>🚀 Web Push nền (FCM)</b>
                      <span className={`badge ${fcmToken ? 'green' : ''}`}>{fcmToken ? `✓ ${fcmTokenCount}` : 'Off'}</span>
                    </div>
                    <div className="row">
                      <input placeholder="VAPID Key..." value={fcmVapidKey} onChange={(e) => setFcmVapidKey(e.target.value)} style={{ flex: 1, minWidth: 120, fontFamily: 'monospace', fontSize: 11.5 }} />
                      <button className="sm primary" disabled={fcmBusy} onClick={onEnableFcm}>{fcmBusy ? '...' : 'Bật'}</button>
                      {fcmToken && <button className="sm danger" onClick={onDisableFcm}>Hủy</button>}
                    </div>
                  </div>

                  {/* OTA Release Manager */}
                  <div className="schedule-box" style={{ marginBottom: 0 }}>
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                      <b style={{ fontSize: 12.5 }}>⬆️ Phát hành OTA APK</b>
                      {otaLatest?.versionCode && <span className="badge live">v{otaLatest.versionName || otaLatest.versionCode}</span>}
                    </div>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <input type="number" min={1} value={otaVerCode} onChange={(e) => setOtaVerCode(e.target.value)} placeholder="Code" style={{ width: 68 }} />
                      <input value={otaVerName} onChange={(e) => setOtaVerName(e.target.value)} placeholder="10.1.0-smart-guard" style={{ flex: 1 }} />
                    </div>
                    <input value={otaApkUrl} onChange={(e) => setOtaApkUrl(e.target.value)} placeholder="https://github.com/.../TVGuard.apk" style={{ width: '100%', fontSize: 11.5, marginBottom: 6 }} />
                    <input value={otaSha256} onChange={(e) => setOtaSha256(e.target.value)} placeholder="SHA-256 (optional)" style={{ width: '100%', fontFamily: 'monospace', fontSize: 11, marginBottom: 6 }} />
                    <textarea rows={2} value={otaChangelog} onChange={(e) => setOtaChangelog(e.target.value)} placeholder="Changelog..." style={{ width: '100%', fontSize: 11.5, marginBottom: 6 }} />
                    <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
                      <label className="switch-wrap" style={{ fontSize: 11 }}>
                        <span className="switch sm"><input type="checkbox" checked={otaForce} onChange={(e) => setOtaForce(e.target.checked)} /><span className="slider" /></span>
                        Bắt buộc
                      </label>
                      <div className="row" style={{ gap: 5 }}>
                        <button className="sm primary" onClick={onPublishOta}>🚀 Phát hành</button>
                        <button className="sm ok" onClick={() => { onSendCommand({ type: 'INSTALL_UPDATE' }); notify(`⬆️ Đã đẩy OTA xuống ${selectedTypeLabel}!`); }}>⬆️ Đẩy cài</button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
