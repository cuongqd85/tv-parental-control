import React, { useEffect, useState } from 'react';
import { hashSecret } from '../crypto';

export default function AppDetailModal({ app, onClose, onSave, onSendCommand, notify }) {
  const [limit, setLimit] = useState(0);
  const [weekendOn, setWeekendOn] = useState(false);
  const [weekendLimit, setWeekendLimit] = useState(0);
  const [learningApp, setLearningApp] = useState(false);
  const [customOn, setCustomOn] = useState(false);
  const [customPin, setCustomPin] = useState('');

  useEffect(() => {
    if (!app) return;
    setLimit(app.dailyLimitMinutes || 0);
    setWeekendOn(!!app.weekendScheduleEnabled);
    setWeekendLimit(app.weekendLimitMinutes || 0);
    setLearningApp(!!app.isLearningApp);
    setCustomOn(!!app.customAuthEnabled);
    setCustomPin('');
  }, [app]);

  useEffect(() => {
    if (!app) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [app, onClose]);

  if (!app) return null;

  const handleSave = async () => {
    if (customOn && customPin && !/^\d{4,6}$/.test(customPin)) {
      notify('Mã PIN riêng phải gồm 4–6 chữ số');
      return;
    }
    const patch = {
      dailyLimitMinutes: Math.max(0, Math.min(1440, Number(limit) || 0)),
      weekendScheduleEnabled: weekendOn,
      weekendLimitMinutes: Math.max(0, Math.min(1440, Number(weekendLimit) || 0)),
      isLearningApp: learningApp,
      customAuthEnabled: customOn,
      customAuthMode: 'PIN_ONLY'
    };
    if (customPin) patch.customPinHash = await hashSecret(customPin);
    await onSave(app, patch);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="app-modal-title">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <h3 id="app-modal-title" style={{ margin: 0 }}>{app.appName}</h3>
            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{app.packageName}</div>
          </div>
          <button className="sm ghost" onClick={onClose} aria-label="Đóng hộp thoại">✕ Đóng</button>
        </div>

        <div className="field">
          <label>{weekendOn ? '📘 Giới hạn Ngày thường T2–T6 (phút/ngày, 0 = tự do)' : 'Giới hạn phút/ngày (0 = không giới hạn)'}</label>
          <div className="row">
            <input type="number" min={0} max={1440} value={limit} onChange={(e) => setLimit(e.target.value)} style={{ width: 96, fontWeight: 700 }} />
            {[0, 15, 30, 45, 60].map((m) => (
              <button key={m} className="sm ghost" onClick={() => setLimit(m)}>{m === 0 ? 'Tự do' : `${m}p`}</button>
            ))}
          </div>
        </div>

        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <div>
            <b style={{ fontSize: 13.5 }}>🌟 Giới hạn riêng Cuối tuần (T7–CN)</b>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Cho phép xem nhiều/ít hơn vào T7–CN</div>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={weekendOn}
              onChange={(e) => {
                const checked = e.target.checked;
                setWeekendOn(checked);
                if (checked && Number(weekendLimit) === 0 && Number(limit) > 0) {
                  setWeekendLimit(Math.min(180, Number(limit) * 2));
                }
              }}
            />
            <span className="slider" />
          </label>
        </div>

        {weekendOn && (
          <div className="schedule-box weekend">
            <div className="field" style={{ marginBottom: 0 }}>
              <label style={{ color: 'var(--accent-amber-text)' }}>Giới hạn T7–CN (phút/ngày, 0 = tự do)</label>
              <div className="row">
                <input type="number" min={0} max={1440} value={weekendLimit} onChange={(e) => setWeekendLimit(e.target.value)} style={{ width: 96, fontWeight: 700 }} />
                {[0, 30, 60, 90, 120].map((m) => (
                  <button key={m} className="sm ghost" onClick={() => setWeekendLimit(m)}>{m === 0 ? 'Tự do' : `${m}p`}</button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12, padding: '10px 12px', background: 'rgba(34,197,94,.08)', border: '1px solid rgba(34,197,94,.3)', borderRadius: 11 }}>
          <div>
            <b style={{ fontSize: 13.5, color: 'var(--accent-green-text)' }}>📚 Ứng dụng học tập (Miễn trừ)</b>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Luôn mở trong Giờ học & không tính vào giờ xem chung</div>
          </div>
          <label className="switch">
            <input type="checkbox" checked={learningApp} onChange={(e) => setLearningApp(e.target.checked)} />
            <span className="slider" />
          </label>
        </div>

        <div className="field">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <label style={{ margin: 0 }}>Thưởng giờ hôm nay</label>
            <div className="row">
              <button className="sm ok" onClick={() => { onSendCommand({ type: 'BONUS', packageName: app.packageName, minutes: 15 }); notify('+15p'); }}>+15p</button>
              <button className="sm ok" onClick={() => { onSendCommand({ type: 'BONUS', packageName: app.packageName, minutes: 30 }); notify('+30p'); }}>+30p</button>
              <button className="sm amber" onClick={() => { onSendCommand({ type: 'RESET_USAGE', packageName: app.packageName }); notify('Đã reset 0p'); }}>Reset 0p</button>
            </div>
          </div>
        </div>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '12px 0' }} />

        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <div>
            <b style={{ fontSize: 14 }}>Mật khẩu riêng cho app này</b>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>Tắt để dùng mật khẩu chung</div>
          </div>
          <label className="switch">
            <input type="checkbox" checked={customOn} onChange={(e) => setCustomOn(e.target.checked)} />
            <span className="slider" />
          </label>
        </div>

        {customOn && (
          <div className="field">
            <label>Mã PIN riêng (4–6 số, để trống nếu giữ PIN cũ)</label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={customPin}
              onChange={(e) => setCustomPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Ví dụ: 2580"
              style={{ width: '100%', textAlign: 'center', letterSpacing: 4 }}
            />
          </div>
        )}

        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button className="ghost" onClick={onClose}>Hủy</button>
          <button className="primary" onClick={handleSave}>💾 Lưu cài đặt</button>
        </div>
      </div>
    </div>
  );
}
