import React, { useMemo, useState } from 'react';
import DpadBuilder from './DpadBuilder';
import EcosystemCard from './EcosystemCard';
import { hasDonatedLocally, openDonatePopup } from './DonatePopup';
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
  // Master Auth
  masterMode, setMasterMode,
  masterDpad, setMasterDpad,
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
  // Profiles
  newProfileAvatar, setNewProfileAvatar,
  newProfileName, setNewProfileName,
  onSaveCurrentAsProfile,
  onApplyProfile,
  onDeleteProfile,
  // Notifications (Simple PWA)
  webPushEnabled,
  webPushSound, setWebPushSound,
  notifPerm,
  onToggleWebPush,
  onTestPwaNotif,
  // Advanced (collapsed by default)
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
  // All sections collapsed by default — tap any row to reveal its specific settings!
  const [openKey, setOpenKey] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('all');

  const toggle = (k) => setOpenKey((prev) => (prev === k ? '' : k));

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (eventTypeFilter === 'tamper') return ev.type === 'TAMPER_ATTEMPT';
      if (eventTypeFilter === 'content') return ev.type === 'CONTENT_BLOCKED' || ev.type === 'VIDEO_WARNING_COMPLIED' || ev.type === 'VIDEO_WARNING_SHOWN';
      if (eventTypeFilter === 'request') return ev.type === 'TIME_REQUEST';
      return true;
    }).slice(0, 30);
  }, [events, eventTypeFilter]);

  const activeDevName = deviceEntries.find((d) => d.deviceId === selectedDevId)?.name || selectedTypeLabel;
  const notifSummary = tvState?.alerts?.ntfyConfigured
    ? 'Báo khóa màn hình (ntfy) • Cả Bố & Mẹ'
    : webPushEnabled && notifPerm === 'granted'
      ? 'Đang bật chuông Web trên máy này'
      : 'Chạm để bật báo mở TV / Tablet';

  const pinModeLabel = {
    PIN_ONLY: 'Chỉ mã PIN',
    COMBINED: 'D-pad + PIN',
    EITHER: 'D-pad hoặc PIN',
    DPAD_ONLY: 'Chỉ phím mũi tên'
  }[masterMode] || 'Chỉ mã PIN';

  const donated = hasDonatedLocally();

  return (
    <>
      {/* GROUP 0: Ngôn ngữ & Điều khiển TV (Language & TV Remote) */}
      <div className="etivi-section-title">{t('Ngôn ngữ & Điều khiển TV', 'Language & TV Remote')}</div>
      <div className="etivi-group-card">
        <div className="etivi-row" style={{ cursor: 'default', gap: 8 }}>
          <div className="etivi-ic ic-blue">🌐</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">{t('Ngôn ngữ giao diện (Web & TV)', 'Language (Web & TV)')}</div>
            <div className="etivi-row-sub">{t('Hỗ trợ Tiếng Việt & English — tự đồng bộ xuống TV', 'Supports Vietnamese & English — auto-syncs to TV')}</div>
          </div>
          <div className="row" style={{ gap: 5, flexShrink: 0 }}>
            <button
              type="button"
              className={`sm ${lang === 'vi' ? 'primary' : 'ghost'}`}
              onClick={() => onSwitchLanguage && onSwitchLanguage('vi')}
            >
              🇻🇳 VI
            </button>
            <button
              type="button"
              className={`sm ${lang === 'en' ? 'primary' : 'ghost'}`}
              onClick={() => onSwitchLanguage && onSwitchLanguage('en')}
            >
              🇬🇧 EN
            </button>
          </div>
        </div>

        {onSetOverlayDismissMode && (
          <div className="etivi-row" style={{ cursor: 'default', flexWrap: 'wrap', gap: 8 }}>
            <div className="etivi-ic ic-indigo">🎮</div>
            <div className="etivi-row-main">
              <div className="etivi-row-title">{t('Tắt thông báo trên điều khiển TV', 'Dismiss Notifications on TV Remote')}</div>
              <div className="etivi-row-sub">
                {overlayDismissMode === 'REMOTE_DIRECT'
                  ? t('Tắt trực tiếp bằng BACK / OK trên Remote TV', 'Direct dismiss with BACK / OK on TV remote')
                  : t('Cần nhập mật khẩu phụ huynh (PIN) trên Remote TV', 'Require Parent PIN on TV remote to dismiss')}
              </div>
            </div>
            <div className="seg-2" style={{ width: '100%' }}>
              <button
                type="button"
                className={`seg-btn ${overlayDismissMode !== 'REMOTE_DIRECT' ? 'active' : ''}`}
                onClick={() => onSetOverlayDismissMode('PIN_REQUIRED')}
              >
                🔒 {t('Cần mã PIN', 'Require PIN')}
              </button>
              <button
                type="button"
                className={`seg-btn ${overlayDismissMode === 'REMOTE_DIRECT' ? 'active' : ''}`}
                onClick={() => onSetOverlayDismissMode('REMOTE_DIRECT')}
              >
                ▶ {t('Tắt trực tiếp', 'Direct Dismiss')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* GROUP 1: Thiết bị & Thông báo */}
      <div className="etivi-section-title">{t('Thiết bị & Thông báo', 'Devices & Notifications')}</div>
      <div className="etivi-group-card">
        {/* 1. Paired Devices */}
        <div className="etivi-row" onClick={() => toggle('devices')}>
          <div className="etivi-ic ic-blue">📱</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">
              Thiết bị trong gia đình
              <span className="badge">{deviceEntries.length}</span>
            </div>
            <div className="etivi-row-sub">Đang chọn: {activeDevName} • Ghép thêm bằng mã 6 ký tự</div>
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
                            notify(`⬆️ Đã đẩy cập nhật v${otaLatest.versionName || otaLatest.versionCode} xuống ${d.name}!`);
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
              <input placeholder="Tên máy mới" value={pairNameInput} onChange={(e) => setPairNameInput(e.target.value)} style={{ flex: 1, minWidth: 110 }} />
              <input placeholder="Mã 6 số" value={pairCodeInput} onChange={(e) => setPairCodeInput(e.target.value.toUpperCase())} maxLength={6} style={{ width: 96, letterSpacing: 2, fontWeight: 700 }} />
              <button className="sm primary" onClick={onPairTv}>+ Ghép</button>
            </div>
          </div>
        )}

        {/* 2. Phone & Locked-Screen Notifications */}
        <div className="etivi-row" onClick={() => toggle('notifs')}>
          <div className="etivi-ic ic-amber">🔔</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">Thông báo mở TV / Tablet (Bố &amp; Mẹ)</div>
            <div className="etivi-row-sub">{notifSummary}</div>
          </div>
          <span className="etivi-chev">{openKey === 'notifs' ? '▾' : '›'}</span>
        </div>

        {openKey === 'notifs' && (
          <div className="etivi-drawer">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>Chuông Web trên điện thoại này</span>
              <label className="switch sm">
                <input type="checkbox" checked={webPushEnabled && notifPerm === 'granted'} onChange={(e) => onToggleWebPush(e.target.checked)} />
                <span className="slider" />
              </label>
            </div>

            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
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
                Báo ngay mỗi khi con mở máy
              </label>
              <button className="sm cyan" onClick={onTestPwaNotif}>🔔 Thử</button>
            </div>

            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <label className="switch-wrap" style={{ fontSize: 12, color: 'var(--muted)' }}>
                <span className="switch sm"><input type="checkbox" checked={webPushSound} onChange={(e) => setWebPushSound(e.target.checked)} /><span className="slider" /></span>
                Âm thanh thông báo
              </label>
              <span className={`badge ${tvState?.alerts?.ntfyConfigured ? 'green' : ''}`}>
                {tvState?.alerts?.ntfyConfigured ? '✓ Đã bật ntfy' : 'Web trực tiếp'}
              </span>
            </div>

            <div className="schedule-box" style={{ marginBottom: 0 }}>
              <b style={{ fontSize: 12.5, color: 'var(--cyan)', display: 'block', marginBottom: 4 }}>
                📲 Báo kể cả khi khóa màn hình (app ntfy 0đ cho 2 máy)
              </b>
              <div className="row" style={{ gap: 6, marginBottom: 8 }}>
                <input
                  placeholder="Mã kênh (vd: tvguard-nha-8392)"
                  value={ntfyTopic}
                  onChange={(e) => setNtfyTopic(e.target.value)}
                  style={{ flex: 1, minWidth: 140, fontFamily: 'monospace', fontSize: 12 }}
                />
                <button
                  className="sm ghost"
                  onClick={() => setNtfyTopic(`tvguard-nha-${Math.random().toString(36).slice(2, 8)}`)}
                >
                  🎲
                </button>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button className="sm primary" onClick={() => onSaveAlerts({ enabled: true, onScreenOn: alertScreenOn, ntfyTopic })}>
                  💾 Lưu cả TV &amp; Tablet
                </button>
                <button
                  className="sm cyan"
                  onClick={() => {
                    onSendCommand({ type: 'TEST_ALERT' });
                    notify('📨 Đã gửi thông báo thử từ thiết bị!');
                  }}
                >
                  📨 Thử gửi
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* GROUP 2: Bảo mật & Hồ sơ */}
      <div className="etivi-section-title">Bảo mật &amp; Hồ sơ</div>
      <div className="etivi-group-card">
        {/* 3. Master Password */}
        <div className="etivi-row" onClick={() => toggle('security')}>
          <div className="etivi-ic ic-indigo">🔐</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">Mật khẩu phụ huynh ({selectedTypeLabel})</div>
            <div className="etivi-row-sub">{pinModeLabel} • Tạo nhanh PIN ngẫu nhiên &amp; chống nhìn lén</div>
          </div>
          <span className="etivi-chev">{openKey === 'security' ? '▾' : '›'}</span>
        </div>

        {openKey === 'security' && (
          <div className="etivi-drawer">
            <div className="mode-grid" style={{ marginBottom: 10 }}>
              {[
                ['PIN_ONLY', '🔢 Chỉ mã PIN', 'Nhanh gọn trên TV & Tablet'],
                ['COMBINED', '🔐 D-pad + PIN', '2 lớp cho TV Remote'],
                ['EITHER', '⚡ D-pad hoặc PIN', 'Linh hoạt 1 trong 2'],
                ['DPAD_ONLY', '🎮 Chỉ mũi tên', 'Bấm ↑ ↓ ← → trên Remote']
              ].map(([m, title, desc]) => (
                <div key={m} className={`mode-card ${masterMode === m ? 'selected' : ''}`} onClick={() => setMasterMode(m)}>
                  <b>{title}</b>
                  <span>{desc}</span>
                </div>
              ))}
            </div>

            <div className="row" style={{ justifyContent: 'space-between', padding: '8px 10px', borderRadius: 10, background: 'var(--card)', border: '1px solid var(--border)', marginBottom: 10 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                {selectedDeviceType === 'tablet' ? '🔀 Xáo trộn phím số chống nhìn lén' : '🎯 Nhập PIN kín vòng tròn Google TV'}
              </span>
              <label className="switch sm">
                <input
                  type="checkbox"
                  checked={selectedDeviceType === 'tablet' ? tvState?.shuffledPinEnabled !== false : tvState?.stealthPinEnabled !== false}
                  onChange={async (e) => {
                    await onUpdateGlobalConfig(selectedDeviceType === 'tablet' ? { shuffledPinEnabled: e.target.checked } : { stealthPinEnabled: e.target.checked });
                    notify('Đã cập nhật kiểu nhập PIN!');
                  }}
                />
                <span className="slider" />
              </label>
            </div>

            {masterMode !== 'PIN_ONLY' && (
              <div className="field" style={{ marginBottom: 10 }}>
                <label>Chuỗi D-pad mới (4–8 phím)</label>
                <DpadBuilder value={masterDpad} onChange={setMasterDpad} />
              </div>
            )}

            <div className="row" style={{ gap: 6, marginBottom: 8 }}>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={masterPin}
                onChange={(e) => setMasterPin(e.target.value)}
                placeholder="PIN mới (4–6 số)"
                style={{ flex: 1, textAlign: 'center', fontSize: 16, letterSpacing: 4 }}
              />
              <button
                type="button"
                className="sm amber"
                onClick={() => {
                  const rnd = String(1000 + Math.floor(Math.random() * 9000));
                  setMasterPin(rnd);
                  notify(`🎲 PIN mới: ${rnd} — bấm Lưu để áp dụng!`);
                }}
              >
                🎲 Ngẫu nhiên
              </button>
            </div>
            <button className="primary" style={{ width: '100%', padding: 10 }} onClick={onSaveMaster}>
              💾 Lưu mật khẩu
            </button>
          </div>
        )}

        {/* 4. Quick Law Profiles */}
        <div className="etivi-row" onClick={() => toggle('profiles')}>
          <div className="etivi-ic ic-green">👨‍👩‍👧‍👦</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">
              Hồ sơ luật nhanh
              <span className="badge">{profileEntries.length}</span>
            </div>
            <div className="etivi-row-sub">
              {tvState?.activeProfileName ? `Đang áp dụng: ${tvState.activeProfileName}` : 'Lưu mẫu luật giờ ngủ / chặn app để chuyển 1 chạm'}
            </div>
          </div>
          <span className="etivi-chev">{openKey === 'profiles' ? '▾' : '›'}</span>
        </div>

        {openKey === 'profiles' && (
          <div className="etivi-drawer">
            <div className="row" style={{ marginBottom: 8, gap: 6 }}>
              <select value={newProfileAvatar} onChange={(e) => setNewProfileAvatar(e.target.value)} style={{ width: 60, textAlign: 'center' }}>
                {['👦', '👧', '🧒', '📚', '🎓'].map((em) => <option key={em} value={em}>{em}</option>)}
              </select>
              <input placeholder="Tên mẫu (vd: Ngày đi học)" value={newProfileName} onChange={(e) => setNewProfileName(e.target.value)} style={{ flex: 1, minWidth: 120 }} />
              <button className="sm primary" onClick={onSaveCurrentAsProfile}>💾 Lưu</button>
            </div>
            {profileEntries.map((prof) => {
              const isCurrent = tvState?.activeProfileName === `${prof.avatar || '👤'} ${prof.name}`;
              return (
                <div key={prof.id} className="row" style={{ justifyContent: 'space-between', padding: '7px 9px', borderRadius: 9, background: 'var(--card)', border: `1px solid ${isCurrent ? 'var(--green)' : 'var(--border)'}`, marginBottom: 6 }}>
                  <div className="row" style={{ gap: 7 }}>
                    <span>{prof.avatar || '👤'}</span>
                    <div>
                      <b style={{ fontSize: 13 }}>{prof.name}</b>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                        Giờ ngủ: {prof.bedtime?.enabled ? `${minToTime(prof.bedtime.startMinutes)}→${minToTime(prof.bedtime.endMinutes)}` : 'Tắt'}
                      </div>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 5 }}>
                    <button className="sm cyan" onClick={() => onApplyProfile(prof)}>Áp dụng</button>
                    <button className="sm danger" onClick={() => onDeleteProfile(prof)}>🗑️</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* GROUP 3: Hệ sinh thái & Ủng hộ (Cleanly separated!) */}
      <div className="etivi-section-title">Tiện ích &amp; Ủng hộ</div>
      <div className="etivi-group-card">
        {/* 5. Ecosystem collapsed 1-row */}
        <div className="etivi-row" onClick={() => toggle('ecosystem')}>
          <div className="etivi-ic ic-purple">🧪</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">Tắt TV rồi chơi gì cùng con?</div>
            <div className="etivi-row-sub">Khoa Học Cùng Con · Thế Giới Game · Gia Phả OS</div>
          </div>
          <span className="etivi-chev">{openKey === 'ecosystem' ? '▾' : '›'}</span>
        </div>

        {openKey === 'ecosystem' && (
          <div className="etivi-drawer">
            <EcosystemCard inlineDrawer />
          </div>
        )}

        {/* 6. Separate Donate Section */}
        <div className="etivi-row" onClick={openDonatePopup}>
          <div className="etivi-ic ic-amber">☕</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">
              Ủng hộ tác giả
              {donated && <span className="badge green">❤️ Cảm ơn</span>}
            </div>
            <div className="etivi-row-sub">
              {donated ? 'Cảm ơn bạn đã đồng hành cùng dự án miễn phí 0đ!' : 'Mời ly cà phê tùy tâm (VietQR / Ko-fi / PayPal)'}
            </div>
          </div>
          <span className="etivi-chev">›</span>
        </div>
      </div>

      {/* GROUP 4: Nâng cao & Tài khoản */}
      <div className="etivi-section-title">Hệ thống &amp; Tài khoản</div>
      <div className="etivi-group-card">
        {/* 7. Collapsible Technical / Advanced */}
        <div className="etivi-row" onClick={() => toggle('advanced')}>
          <div className="etivi-ic ic-blue">🛠️</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">Cài đặt nâng cao &amp; Kỹ thuật</div>
            <div className="etivi-row-sub">Nhật ký sự kiện · Telegram · Web Push FCM · OTA APK</div>
          </div>
          <span className="etivi-chev">{openKey === 'advanced' ? '▾' : '›'}</span>
        </div>

        {openKey === 'advanced' && (
          <div className="etivi-drawer" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Event History */}
            <div className="schedule-box" style={{ marginBottom: 0 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 13.5 }}>📜 Nhật ký sự kiện ({filteredEvents.length})</b>
                {events.length > 0 && <button className="sm ghost" onClick={onClearEvents}>🗑️ Xóa</button>}
              </div>
              <div className="chips" style={{ marginBottom: 8 }}>
                {[['all', 'Tất cả'], ['content', 'Cảnh báo/Lọc'], ['tamper', 'Chống lách'], ['request', 'Xin giờ']].map(([k, lbl]) => (
                  <span key={k} className={`chip ${eventTypeFilter === k ? 'active' : ''}`} onClick={() => setEventTypeFilter(k)}>{lbl}</span>
                ))}
              </div>
              {filteredEvents.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Chưa có sự kiện nào.</div>
              ) : (
                filteredEvents.slice(0, 12).map((ev) => (
                  <div key={ev.id} style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--border)', marginBottom: 5 }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <b style={{ fontSize: 12.5 }}>{ev.title}</b>
                      <span style={{ fontSize: 10.5, color: 'var(--cyan)' }}>
                        {ev.createdAt ? new Date(ev.createdAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : ''}
                      </span>
                    </div>
                    {ev.detail && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{ev.detail}</div>}
                  </div>
                ))
              )}
            </div>

            {/* Telegram Bot */}
            <div className="schedule-box" style={{ marginBottom: 0 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 13.5 }}>✈️ Telegram Bot</b>
                <label className="switch sm"><input type="checkbox" checked={alertEnabled} onChange={(e) => setAlertEnabled(e.target.checked)} /><span className="slider" /></label>
              </div>
              <div className="row" style={{ gap: 8, marginBottom: 8 }}>
                <label className="switch-wrap" style={{ fontSize: 11.5 }}><span className="switch sm"><input type="checkbox" checked={alertScreenOn} onChange={(e) => setAlertScreenOn(e.target.checked)} /><span className="slider" /></span>Bật máy</label>
                <label className="switch-wrap" style={{ fontSize: 11.5 }}><span className="switch sm"><input type="checkbox" checked={alertMediaApp} onChange={(e) => setAlertMediaApp(e.target.checked)} /><span className="slider" /></span>Mở app</label>
                <label className="switch-wrap" style={{ fontSize: 11.5 }}><span className="switch sm"><input type="checkbox" checked={alertTimeReq} onChange={(e) => setAlertTimeReq(e.target.checked)} /><span className="slider" /></span>Xin giờ</label>
              </div>
              <div className="row" style={{ marginBottom: 8 }}>
                <input placeholder="Bot Token" value={tgToken} onChange={(e) => setTgToken(e.target.value)} style={{ flex: 1, minWidth: 140, fontSize: 12 }} />
                <input placeholder="Chat ID" value={tgChatId} onChange={(e) => setTgChatId(e.target.value)} style={{ width: 110, fontSize: 12 }} />
              </div>
              <div className="row">
                <button className="sm primary" onClick={onSaveAlerts}>💾 Lưu</button>
                <button className="sm cyan" onClick={() => { onSendCommand({ type: 'TEST_ALERT' }); notify('Đã gửi thử!'); }}>📨 Thử</button>
              </div>
            </div>

            {/* FCM Web Push */}
            <div className="schedule-box" style={{ marginBottom: 0 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                <b style={{ fontSize: 13.5 }}>🚀 Web Push nền (FCM)</b>
                <span className={`badge ${fcmToken ? 'green' : ''}`}>{fcmToken ? `✓ ${fcmTokenCount} máy` : 'Chưa bật'}</span>
              </div>
              <div className="row">
                <input placeholder="VAPID Key..." value={fcmVapidKey} onChange={(e) => setFcmVapidKey(e.target.value)} style={{ flex: 1, minWidth: 140, fontFamily: 'monospace', fontSize: 12 }} />
                <button className="sm primary" disabled={fcmBusy} onClick={onEnableFcm}>{fcmBusy ? '...' : 'Bật'}</button>
                {fcmToken && <button className="sm danger" onClick={onDisableFcm}>Hủy</button>}
              </div>
            </div>

            {/* OTA Release Manager */}
            <div className="schedule-box" style={{ marginBottom: 0 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 13.5 }}>⬆️ Phát hành OTA APK</b>
                {otaLatest?.versionCode && <span className="badge live">v{otaLatest.versionName || otaLatest.versionCode}</span>}
              </div>
              <div className="row" style={{ marginBottom: 6 }}>
                <input type="number" min={1} value={otaVerCode} onChange={(e) => setOtaVerCode(e.target.value)} placeholder="Code" style={{ width: 76 }} />
                <input value={otaVerName} onChange={(e) => setOtaVerName(e.target.value)} placeholder="9.8.0-smart-guard" style={{ flex: 1 }} />
              </div>
              <input value={otaApkUrl} onChange={(e) => setOtaApkUrl(e.target.value)} placeholder="https://github.com/.../TVGuard.apk" style={{ width: '100%', fontSize: 12, marginBottom: 6 }} />
              <input value={otaSha256} onChange={(e) => setOtaSha256(e.target.value)} placeholder="SHA-256 (tùy chọn)" style={{ width: '100%', fontFamily: 'monospace', fontSize: 11.5, marginBottom: 6 }} />
              <textarea rows={2} value={otaChangelog} onChange={(e) => setOtaChangelog(e.target.value)} placeholder="Ghi chú thay đổi..." style={{ width: '100%', fontSize: 12, marginBottom: 8 }} />
              <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
                <label className="switch-wrap" style={{ fontSize: 11.5 }}>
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

        {/* 8. Sign Out */}
        {onSignOut && (
          <div className="etivi-row" onClick={onSignOut}>
            <div className="etivi-ic ic-amber">🚪</div>
            <div className="etivi-row-main">
              <div className="etivi-row-title" style={{ color: 'var(--red)' }}>Đăng xuất tài khoản</div>
              <div className="etivi-row-sub">Thoát phiên quản lý trên trình duyệt này</div>
            </div>
            <span className="etivi-chev">›</span>
          </div>
        )}
      </div>

      {/* Compact Version & Build Timestamp Footer */}
      <div style={{ textAlign: 'center', fontSize: 11.5, color: 'var(--muted)', padding: '6px 10px 14px', lineHeight: 1.6 }}>
        <div>
          <b>TV Guard Web 4G</b>{' '}
          <span style={{ color: 'var(--cyan)', fontFamily: 'monospace' }}>
            v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '9.8.1'}
          </span>
          {' • '}Cập nhật:{' '}
          <b style={{ color: 'var(--text)' }}>
            {typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : ''}
          </b>
        </div>
        {tvState?.appVersionName && (
          <div>
            {selectedTypeLabel}: <span style={{ fontFamily: 'monospace' }}>v{tvState.appVersionName}</span>
            {tvState?.appVersionCode ? ` (build ${tvState.appVersionCode})` : ''}
          </div>
        )}
      </div>
    </>
  );
}
