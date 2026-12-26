import React, { useMemo, useState } from 'react';
import DpadBuilder from './DpadBuilder';
import EcosystemCard from './EcosystemCard';
import { getDeviceIcon, getDeviceTypeLabel, minToTime } from '../utils/helpers';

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
  notify
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [eventTypeFilter, setEventTypeFilter] = useState('all');

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (eventTypeFilter === 'tamper') return ev.type === 'TAMPER_ATTEMPT';
      if (eventTypeFilter === 'content') return ev.type === 'CONTENT_BLOCKED' || ev.type === 'VIDEO_WARNING_COMPLIED' || ev.type === 'VIDEO_WARNING_SHOWN';
      if (eventTypeFilter === 'request') return ev.type === 'TIME_REQUEST';
      return true;
    }).slice(0, 30);
  }, [events, eventTypeFilter]);

  return (
    <>
      {/* 1. Paired Devices & Add Device */}
      <div className="card">
        <b style={{ fontSize: 15.5, display: 'block', marginBottom: 10 }}>📱 Thiết bị trong gia đình ({deviceEntries.length})</b>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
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
                  padding: '10px 12px',
                  borderRadius: 10,
                  cursor: 'pointer',
                  background: isActive ? 'rgba(56,189,248,.12)' : 'var(--card)',
                  border: `1px solid ${isActive ? 'var(--cyan)' : 'var(--border)'}`
                }}
              >
                <div className="row" style={{ gap: 10 }}>
                  <span style={{ fontSize: 22 }}>{getDeviceIcon(dType)}</span>
                  <div>
                    <b style={{ fontSize: 14 }}>{d.name}</b>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {getDeviceTypeLabel(dType)}{devVerName ? ` • v${devVerName}` : ''}
                    </div>
                  </div>
                </div>
                <div className="row" style={{ gap: 6 }} onClick={(e) => e.stopPropagation()}>
                  {isOutdated && isActive && (
                    <button
                      className="sm cyan"
                      style={{ padding: '4px 8px' }}
                      onClick={() => {
                        onSendCommand({ type: 'INSTALL_UPDATE' });
                        notify(`⬆️ Đã đẩy cập nhật v${otaLatest.versionName || otaLatest.versionCode} xuống ${d.name}!`);
                      }}
                    >
                      ⬆️ Cập nhật
                    </button>
                  )}
                  {isOutdated && !isActive && <span className="badge amber">⬆️ Bản mới</span>}
                  <button className="sm ghost" style={{ padding: '4px 8px' }} onClick={() => onRenameDevice(d)}>✏️</button>
                  <button className="sm danger" style={{ padding: '4px 8px' }} onClick={() => onUnpairDevice(d)}>🗑️</button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="row">
          <input placeholder="Tên máy mới (vd: Tablet của bé)" value={pairNameInput} onChange={(e) => setPairNameInput(e.target.value)} style={{ flex: 1, minWidth: 140 }} />
          <input placeholder="Mã 6 ký tự" value={pairCodeInput} onChange={(e) => setPairCodeInput(e.target.value.toUpperCase())} maxLength={6} style={{ width: 120, letterSpacing: 2, fontWeight: 700 }} />
          <button className="cyan" onClick={onPairTv}>+ Ghép máy</button>
        </div>
      </div>

      {/* 2. Phone & Locked-Screen Notifications for BOTH Dad & Mom */}
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <div>
            <b style={{ fontSize: 15.5 }}>🔔 Thông báo mở TV / Tablet (Bố &amp; Mẹ)</b>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Bố &amp; Mẹ đăng nhập chung 1 tài khoản trên 2 điện thoại đều nhận báo song song
            </div>
          </div>
          <label className="switch">
            <input type="checkbox" checked={webPushEnabled && notifPerm === 'granted'} onChange={(e) => onToggleWebPush(e.target.checked)} />
            <span className="slider" />
          </label>
        </div>

        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <label className="switch-wrap" style={{ fontSize: 13 }}>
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
            📺📱 Báo ngay mỗi khi mở TV / Tablet
          </label>
          <button className="sm cyan" onClick={onTestPwaNotif}>🔔 Thử chuông</button>
        </div>

        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <label className="switch-wrap" style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            <span className="switch sm"><input type="checkbox" checked={webPushSound} onChange={(e) => setWebPushSound(e.target.checked)} /><span className="slider" /></span>
            🔊 Chuông báo trên điện thoại này
          </label>
          <span className={`badge ${tvState?.alerts?.ntfyConfigured || tvState?.alerts?.telegramConfigured ? 'green' : ''}`}>
            {tvState?.alerts?.ntfyConfigured ? '✓ Đã bật báo khóa màn hình' : tvState?.alerts?.telegramConfigured ? '✓ Telegram đã bật' : 'Web trực tiếp'}
          </span>
        </div>

        {/* Zero-cost Locked-Screen Push for BOTH Dad & Mom via ntfy app */}
        <div className="schedule-box" style={{ marginBottom: 0 }}>
          <b style={{ fontSize: 13.5, color: 'var(--cyan)', display: 'block', marginBottom: 4 }}>
            📲 Báo kể cả khi tắt trình duyệt / khóa màn hình (0đ cho cả 2 máy)
          </b>
          <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 8, lineHeight: 1.45 }}>
            Cài app miễn phí <b>ntfy</b> (CH Play / App Store) trên cả điện thoại Bố và Mẹ → bấm <b>+</b> nhập đúng <b>Mã kênh gia đình</b> bên dưới là 2 máy tự đổ chuông ngay khi con mở TV/Tablet.
          </div>
          <div className="row" style={{ gap: 6, marginBottom: 8 }}>
            <input
              placeholder="Ví dụ: tvguard-nha-8392"
              value={ntfyTopic}
              onChange={(e) => setNtfyTopic(e.target.value)}
              style={{ flex: 1, minWidth: 150, fontFamily: 'monospace', fontSize: 12.5 }}
            />
            <button
              className="sm ghost"
              onClick={() => {
                const rand = Math.random().toString(36).slice(2, 8);
                setNtfyTopic(`tvguard-nha-${rand}`);
              }}
            >
              🎲 Tạo mã
            </button>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button className="sm primary" onClick={() => onSaveAlerts({ enabled: true, onScreenOn: alertScreenOn, ntfyTopic })}>
              💾 Lưu cho cả TV &amp; Tablet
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

      {/* 3. Master Password */}
      <div className="card">
        <b style={{ fontSize: 15.5, display: 'block', marginBottom: 10 }}>🔐 Mật khẩu phụ huynh ({selectedTypeLabel})</b>
        <div className="mode-grid">
          {[
            ['PIN_ONLY', '🔢 Chỉ mã PIN (Khuyên dùng)', 'Gọn nhẹ, nhập nhanh trên cả TV & Tablet.'],
            ['COMBINED', '🔐 D-pad + PIN (2 lớp)', 'Tăng cường bảo mật cho TV Remote.'],
            ['EITHER', '⚡ D-pad hoặc PIN', 'Nhập 1 trong 2 kiểu đều mở được.'],
            ['DPAD_ONLY', '🎮 Chỉ phím mũi tên', 'Bấm ↑ ↓ ← → trực tiếp trên Remote.']
          ].map(([m, title, desc]) => (
            <div key={m} className={`mode-card ${masterMode === m ? 'selected' : ''}`} onClick={() => setMasterMode(m)}>
              <b>{title}</b>
              <span>{desc}</span>
            </div>
          ))}
        </div>

        <div className="row" style={{ justifyContent: 'space-between', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 12px', marginBottom: 12 }}>
          <div style={{ flex: 1 }}>
            <b style={{ fontSize: 13.5, color: 'var(--cyan)' }}>
              {selectedDeviceType === 'tablet' ? '🔀 Xáo trộn phím số chống nhìn lén' : '🎯 Nhập PIN kín kiểu vòng tròn Google TV'}
            </b>
          </div>
          <label className="switch">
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

        <div className="row" style={{ alignItems: 'stretch' }}>
          {masterMode !== 'PIN_ONLY' && (
            <div className="field" style={{ flex: 1, minWidth: 200 }}>
              <label>Chuỗi D-pad mới (4–8 phím)</label>
              <DpadBuilder value={masterDpad} onChange={setMasterDpad} />
            </div>
          )}
          <div className="field" style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div>
              <label>Mã PIN mới (4–6 số, để trống giữ cũ)</label>
              <input type="password" inputMode="numeric" maxLength={6} value={masterPin} onChange={(e) => setMasterPin(e.target.value)} placeholder="Ví dụ: 2580" style={{ width: '100%', textAlign: 'center', fontSize: 18, letterSpacing: 4 }} />
            </div>
            <button className="primary" style={{ width: '100%', marginTop: 12, padding: 11 }} onClick={onSaveMaster}>
              💾 Lưu mật khẩu
            </button>
            <button
              type="button"
              className="sm amber"
              style={{ width: '100%', marginTop: 8, padding: 9 }}
              onClick={() => {
                const rnd = String(1000 + Math.floor(Math.random() * 9000));
                setMasterPin(rnd);
                notify(`🎲 Đã tạo PIN mới: ${rnd} — bấm "💾 Lưu mật khẩu" để áp dụng!`);
              }}
            >
              🎲 Tạo nhanh PIN ngẫu nhiên (Đổi sau khi cho con mở)
            </button>
          </div>
        </div>
      </div>

      {/* 4. Child Profiles */}
      <div className="card">
        <b style={{ fontSize: 15.5, display: 'block', marginBottom: 8 }}>👨‍👩‍👧‍👦 Hồ sơ các bé (Chuyển luật 1 chạm)</b>
        <div className="row" style={{ marginBottom: 10 }}>
          <select value={newProfileAvatar} onChange={(e) => setNewProfileAvatar(e.target.value)} style={{ width: 64, textAlign: 'center', fontSize: 18 }}>
            {['👦', '👧', '🧒', '📚', '🎓'].map((em) => <option key={em} value={em}>{em}</option>)}
          </select>
          <input placeholder="Tên hồ sơ (vd: Bé lớn 8 tuổi)" value={newProfileName} onChange={(e) => setNewProfileName(e.target.value)} style={{ flex: 1, minWidth: 150 }} />
          <button className="sm primary" onClick={onSaveCurrentAsProfile}>💾 Lưu mẫu</button>
        </div>
        {profileEntries.map((prof) => {
          const isCurrent = tvState?.activeProfileName === `${prof.avatar || '👤'} ${prof.name}`;
          return (
            <div key={prof.id} className="row" style={{ justifyContent: 'space-between', padding: '9px 11px', borderRadius: 10, background: 'var(--card)', border: `1px solid ${isCurrent ? 'var(--green)' : 'var(--border)'}`, marginBottom: 6 }}>
              <div className="row" style={{ gap: 8 }}>
                <span style={{ fontSize: 20 }}>{prof.avatar || '👤'}</span>
                <div>
                  <b style={{ fontSize: 13.5 }}>{prof.name}</b>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                    Giờ ngủ: {prof.bedtime?.enabled ? `${minToTime(prof.bedtime.startMinutes)}→${minToTime(prof.bedtime.endMinutes)}` : 'Tắt'}
                  </div>
                </div>
              </div>
              <div className="row">
                <button className="sm cyan" onClick={() => onApplyProfile(prof)}>Áp dụng</button>
                <button className="sm danger" onClick={() => onDeleteProfile(prof)}>🗑️</button>
              </div>
            </div>
          );
        })}
      </div>

      {/* 4b. Family Ecosystem Cross-Sync Card */}
      <EcosystemCard />

      {/* 5. Collapsible Technical / Advanced Accordion (CLOSED BY DEFAULT) */}
      <div className="card" style={{ borderStyle: 'dashed' }}>
        <div className="row" style={{ justifyContent: 'space-between', cursor: 'pointer' }} onClick={() => setShowAdvanced(!showAdvanced)}>
          <div>
            <b style={{ fontSize: 14.5, color: 'var(--muted)' }}>🛠️ Cài đặt nâng cao &amp; Kỹ thuật</b>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Nhật ký sự kiện, Telegram Bot, Web Push FCM, Phát hành OTA</div>
          </div>
          <button className="sm ghost">{showAdvanced ? '▴ Thu gọn' : '▸ Mở rộng'}</button>
        </div>

        {showAdvanced && (
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Event History */}
            <div className="schedule-box" style={{ marginBottom: 0 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 14 }}>📜 Nhật ký sự kiện ({filteredEvents.length})</b>
                {events.length > 0 && <button className="sm ghost" onClick={onClearEvents}>🗑️ Xóa</button>}
              </div>
              <div className="chips" style={{ marginBottom: 10 }}>
                {[['all', 'Tất cả'], ['content', 'Cảnh báo/Lọc'], ['tamper', 'Chống lách'], ['request', 'Xin giờ']].map(([k, lbl]) => (
                  <span key={k} className={`chip ${eventTypeFilter === k ? 'active' : ''}`} onClick={() => setEventTypeFilter(k)}>{lbl}</span>
                ))}
              </div>
              {filteredEvents.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Chưa có sự kiện nào.</div>
              ) : (
                filteredEvents.slice(0, 15).map((ev) => (
                  <div key={ev.id} style={{ padding: '7px 10px', borderRadius: 8, background: 'rgba(9,14,26,.45)', border: '1px solid var(--border)', marginBottom: 6 }}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <b style={{ fontSize: 13 }}>{ev.title}</b>
                      <span style={{ fontSize: 11, color: 'var(--cyan)' }}>
                        {ev.createdAt ? new Date(ev.createdAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : ''}
                      </span>
                    </div>
                    {ev.detail && <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>{ev.detail}</div>}
                  </div>
                ))
              )}
            </div>

            {/* Telegram Bot */}
            <div className="schedule-box" style={{ marginBottom: 0 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 14 }}>✈️ Telegram Bot (Tùy chọn)</b>
                <label className="switch sm"><input type="checkbox" checked={alertEnabled} onChange={(e) => setAlertEnabled(e.target.checked)} /><span className="slider" /></label>
              </div>
              <div className="row" style={{ gap: 10, marginBottom: 10 }}>
                <label className="switch-wrap" style={{ fontSize: 12 }}><span className="switch sm"><input type="checkbox" checked={alertScreenOn} onChange={(e) => setAlertScreenOn(e.target.checked)} /><span className="slider" /></span>Bật máy</label>
                <label className="switch-wrap" style={{ fontSize: 12 }}><span className="switch sm"><input type="checkbox" checked={alertMediaApp} onChange={(e) => setAlertMediaApp(e.target.checked)} /><span className="slider" /></span>Mở app</label>
                <label className="switch-wrap" style={{ fontSize: 12 }}><span className="switch sm"><input type="checkbox" checked={alertTimeReq} onChange={(e) => setAlertTimeReq(e.target.checked)} /><span className="slider" /></span>Xin giờ</label>
              </div>
              <div className="row" style={{ marginBottom: 8 }}>
                <input placeholder="Bot Token (để trống giữ cũ)" value={tgToken} onChange={(e) => setTgToken(e.target.value)} style={{ flex: 1, minWidth: 160, fontSize: 12.5 }} />
                <input placeholder="Chat ID" value={tgChatId} onChange={(e) => setTgChatId(e.target.value)} style={{ width: 130, fontSize: 12.5 }} />
              </div>
              <div className="row">
                <button className="sm primary" onClick={onSaveAlerts}>💾 Lưu Telegram</button>
                <button className="sm cyan" onClick={() => { onSendCommand({ type: 'TEST_ALERT' }); notify('Đã gửi thử cảnh báo!'); }}>📨 Thử gửi</button>
                {tvState?.alerts?.telegramConfigured && <span className="badge green">✓ Đã kết nối</span>}
              </div>
            </div>

            {/* FCM Web Push */}
            <div className="schedule-box" style={{ marginBottom: 0 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                <b style={{ fontSize: 14 }}>🚀 Web Push nền (FCM)</b>
                <span className={`badge ${fcmToken ? 'green' : ''}`}>{fcmToken ? `✓ ${fcmTokenCount} máy` : 'Chưa bật'}</span>
              </div>
              <div className="row">
                <input placeholder="Web Push VAPID Key..." value={fcmVapidKey} onChange={(e) => setFcmVapidKey(e.target.value)} style={{ flex: 1, minWidth: 160, fontFamily: 'monospace', fontSize: 12 }} />
                <button className="sm primary" disabled={fcmBusy} onClick={onEnableFcm}>{fcmBusy ? '...' : 'Kích hoạt'}</button>
                {fcmToken && <button className="sm danger" onClick={onDisableFcm}>Hủy</button>}
              </div>
            </div>

            {/* OTA Release Manager */}
            <div className="schedule-box" style={{ marginBottom: 0 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 14 }}>⬆️ Phát hành OTA APK</b>
                {otaLatest?.versionCode && <span className="badge live">v{otaLatest.versionName || otaLatest.versionCode}</span>}
              </div>
              <div className="row" style={{ marginBottom: 8 }}>
                <input type="number" min={1} value={otaVerCode} onChange={(e) => setOtaVerCode(e.target.value)} placeholder="Code" style={{ width: 84 }} />
                <input value={otaVerName} onChange={(e) => setOtaVerName(e.target.value)} placeholder="9.4.0-smart-guard" style={{ flex: 1 }} />
              </div>
              <div className="field" style={{ marginBottom: 8 }}>
                <input value={otaApkUrl} onChange={(e) => setOtaApkUrl(e.target.value)} placeholder="https://github.com/.../releases/download/.../TVGuard-v9.3.0-release.apk" style={{ width: '100%', fontSize: 12.5 }} />
              </div>
              <div className="field" style={{ marginBottom: 8 }}>
                <input value={otaSha256} onChange={(e) => setOtaSha256(e.target.value)} placeholder="SHA-256 (tùy chọn)" style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} />
              </div>
              <div className="field" style={{ marginBottom: 8 }}>
                <textarea rows={2} value={otaChangelog} onChange={(e) => setOtaChangelog(e.target.value)} placeholder="Ghi chú thay đổi..." style={{ width: '100%', fontSize: 12.5 }} />
              </div>
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <label className="switch-wrap" style={{ fontSize: 12 }}>
                  <span className="switch sm"><input type="checkbox" checked={otaForce} onChange={(e) => setOtaForce(e.target.checked)} /><span className="slider" /></span>
                  Bắt buộc
                </label>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button className="sm primary" onClick={onPublishOta}>🚀 Phát hành</button>
                  <button className="sm ok" onClick={() => { onSendCommand({ type: 'INSTALL_UPDATE' }); notify(`⬆️ Đã đẩy lệnh tải & cài OTA xuống ${selectedTypeLabel}!`); }}>⬆️ Đẩy cài ngay</button>
                  <button className="sm ghost" onClick={() => { onSendCommand({ type: 'CHECK_UPDATE' }); notify('Đã đẩy kiểm tra OTA!'); }}>🔎 Kiểm tra</button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 6. Version & Exact Build Timestamp Footer */}
      <div
        style={{
          textAlign: 'center',
          fontSize: 11.5,
          color: 'var(--muted)',
          padding: '6px 10px 14px',
          lineHeight: 1.6
        }}
      >
        <div>
          <b>TV Guard Web 4G</b>{' '}
          <span style={{ color: 'var(--cyan)', fontFamily: 'monospace' }}>
            v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '9.7.0'}
          </span>
          {' • '}Cập nhật:{' '}
          <b style={{ color: 'var(--text)' }}>
            {typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : '26/12/2026'}
          </b>
        </div>
        {tvState?.appVersionName && (
          <div>
            Ứng dụng trên {selectedTypeLabel}:{' '}
            <span style={{ fontFamily: 'monospace' }}>v{tvState.appVersionName}</span>
            {tvState?.appVersionCode ? ` (build ${tvState.appVersionCode})` : ''}
          </div>
        )}
      </div>
    </>
  );
}
