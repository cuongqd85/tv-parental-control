import React, { useEffect, useState } from 'react';
import { hashSecret, normalizeDpad } from '../crypto';
import DpadBuilder from './DpadBuilder';

export default function AppDetailModal({ app, onClose, onSave, onSendCommand, notify }) {
  const [limit, setLimit] = useState(0);
  const [weekendOn, setWeekendOn] = useState(false);
  const [weekendLimit, setWeekendLimit] = useState(0);
  const [learningApp, setLearningApp] = useState(false);
  const [customOn, setCustomOn] = useState(false);
  const [customMode, setCustomMode] = useState('COMBINED');
  const [customDpad, setCustomDpad] = useState([]);
  const [customPin, setCustomPin] = useState('');

  useEffect(() => {
    if (!app) return;
    setLimit(app.dailyLimitMinutes || 0);
    setWeekendOn(!!app.weekendScheduleEnabled);
    setWeekendLimit(app.weekendLimitMinutes || 0);
    setLearningApp(!!app.isLearningApp);
    setCustomOn(!!app.customAuthEnabled);
    setCustomMode(app.customAuthMode || 'COMBINED');
    setCustomDpad([]);
    setCustomPin('');
  }, [app]);

  if (!app) return null;

  const handleSave = async () => {
    if (customOn && customPin && !/^\d{4,6}$/.test(customPin)) {
      notify('Mã PIN riêng phải gồm 4–6 chữ số');
      return;
    }
    if (customOn && customDpad.length > 0 && customDpad.length < 4) {
      notify('Chuỗi phím mũi tên riêng phải từ 4–8 phím');
      return;
    }
    const patch = {
      dailyLimitMinutes: Math.max(0, Math.min(1440, Number(limit) || 0)),
      weekendScheduleEnabled: weekendOn,
      weekendLimitMinutes: Math.max(0, Math.min(1440, Number(weekendLimit) || 0)),
      isLearningApp: learningApp,
      customAuthEnabled: customOn,
      customAuthMode: customMode
    };
    if (customPin) patch.customPinHash = await hashSecret(customPin);
    if (customDpad.length >= 4) patch.customDpadHash = await hashSecret(normalizeDpad(customDpad));
    await onSave(app, patch);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0 }}>{app.appName}</h3>
            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{app.packageName}</div>
          </div>
          <button className="sm ghost" onClick={onClose}>✕ Đóng</button>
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
              <label style={{ color: '#fcd34d' }}>Giới hạn T7–CN (phút/ngày, 0 = tự do)</label>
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
            <b style={{ fontSize: 13.5, color: '#86efac' }}>📚 Ứng dụng học tập (Miễn trừ)</b>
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
          <>
            <div className="field">
              <label>Chế độ mật khẩu riêng</label>
              <select value={customMode} onChange={(e) => setCustomMode(e.target.value)} style={{ width: '100%' }}>
                <option value="COMBINED">Kết hợp D-pad + PIN</option>
                <option value="EITHER">D-pad hoặc PIN</option>
                <option value="DPAD_ONLY">Chỉ D-pad</option>
                <option value="PIN_ONLY">Chỉ PIN</option>
              </select>
            </div>
            <div className="field">
              <label>Chuỗi D-pad riêng (để trống giữ cũ)</label>
              <DpadBuilder value={customDpad} onChange={setCustomDpad} />
            </div>
            <div className="field">
              <label>Mã PIN riêng (4–6 số, để trống giữ cũ)</label>
              <input type="password" inputMode="numeric" maxLength={6} value={customPin} onChange={(e) => setCustomPin(e.target.value)} style={{ width: '100%', textAlign: 'center', letterSpacing: 4 }} />
            </div>
          </>
        )}

        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button className="ghost" onClick={onClose}>Hủy</button>
          <button className="primary" onClick={handleSave}>💾 Lưu cài đặt</button>
        </div>
      </div>
    </div>
  );
}
