import React, { useMemo, useState } from 'react';
import WeeklyStatsPanel from './WeeklyStatsPanel';
import {
  fmtShortDuration,
  getVideoAppLabel,
  INSTANT_NOTICE_PRESETS,
  minToTime,
  timeToMin,
  VW_DAD_TEMPLATES,
  VW_MOM_TEMPLATES
} from '../utils/helpers';
import { useI18n } from '../i18n';

export default function WarningFilterTab({
  subTab,
  setSubTab,
  tvState,
  deviceCount,
  selectedDeviceType,
  selectedIcon,
  selectedTypeLabel,
  // v11.0: AI Contextual Auto-Pilot
  autoContext,
  setAutoContext,
  onSaveAutoContext,
  // Video / Whole-Device Warning state
  vwEnabled, setVwEnabled,
  vwScope, setVwScope,
  vwExemptLearning, setVwExemptLearning,
  vwInterval, setVwInterval,
  vwSpeakerMode, setVwSpeakerMode,
  vwThemeMode, setVwThemeMode,
  vwDadTitle, setVwDadTitle,
  vwDadMessage, setVwDadMessage,
  vwMomTitle, setVwMomTitle,
  vwMomMessage, setVwMomMessage,
  vwCountdown, setVwCountdown,
  vwAutoLockSec, setVwAutoLockSec,
  vwPauseVideo, setVwPauseVideo,
  vwPlaySound, setVwPlaySound,
  vwIncludeBrowsers, setVwIncludeBrowsers,
  vwDadPhoto, setVwDadPhoto, setVwDadPhotoCleared, setVwDadPhotoDirty,
  vwMomPhoto, setVwMomPhoto, setVwMomPhotoCleared, setVwMomPhotoDirty,
  vwSaving,
  onParentPhotoUpload,
  onSaveVideoWarning,
  onTestWarning,
  onDismissWarning,
  // Content Filter state
  cfEnabled, setCfEnabled,
  cfBlockShorts, setCfBlockShorts,
  cfShortMaxSec, setCfShortMaxSec,
  cfChannelMode, setCfChannelMode,
  cfBlockedChannels, setCfBlockedChannels,
  cfAllowedChannels, setCfAllowedChannels,
  cfBlockedKeywords, setCfBlockedKeywords,
  onSaveContentFilter,
  onLockStockYoutubeTv,
  // Watch History
  watchHistory,
  onQuickBlockChannel,
  onQuickUnblockChannel,
  onQuickAllowChannel,
  onClearWatchHistory
}) {
  const { t } = useI18n();
  // Single speaker tab editor ('DAD' | 'MOM') cuts vertical scrolling in half!
  const [editSpeaker, setEditSpeaker] = useState('DAD');
  const [vwPreviewEscalated, setVwPreviewEscalated] = useState(false);
  const [newChannelInput, setNewChannelInput] = useState('');
  const [newKeywordInput, setNewKeywordInput] = useState('');
  const [whSearch, setWhSearch] = useState('');
  const [whFilter, setWhFilter] = useState('all');

  const topWatchedChannels = useMemo(() => {
    const counts = new Map();
    for (const item of watchHistory) {
      const ch = (item.channel || '').trim();
      if (!ch) continue;
      const key = ch.toLowerCase();
      const prev = counts.get(key) || { channel: ch, count: 0 };
      prev.count += 1;
      counts.set(key, prev);
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count).slice(0, 8);
  }, [watchHistory]);

  const filteredWatchHistory = useMemo(() => {
    const q = whSearch.trim().toLowerCase();
    return watchHistory.filter((item) => {
      if (whFilter === 'watched' && item.blocked) return false;
      if (whFilter === 'blocked' && !item.blocked) return false;
      if (whFilter === 'short' && !(item.durationSec > 0 && item.durationSec <= 65) && !(item.title || '').toLowerCase().includes('#short')) {
        return false;
      }
      if (q) {
        const hay = `${item.title || ''} ${item.channel || ''} ${getVideoAppLabel(item.packageName)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [watchHistory, whSearch, whFilter]);

  const addChannel = () => {
    const val = newChannelInput.trim();
    if (!val) return;
    if (cfChannelMode === 'BLACKLIST') {
      if (!cfBlockedChannels.includes(val)) setCfBlockedChannels([...cfBlockedChannels, val]);
    } else {
      if (!cfAllowedChannels.includes(val)) setCfAllowedChannels([...cfAllowedChannels, val]);
    }
    setNewChannelInput('');
  };

  const addKeyword = () => {
    const kw = newKeywordInput.trim();
    if (!kw) return;
    if (!cfBlockedKeywords.includes(kw)) setCfBlockedKeywords([...cfBlockedKeywords, kw]);
    setNewKeywordInput('');
  };

  const isMom = editSpeaker === 'MOM';
  const curPhoto = isMom ? vwMomPhoto : vwDadPhoto;
  const curTitle = isMom ? vwMomTitle : vwDadTitle;
  const curMsg = isMom ? vwMomMessage : vwDadMessage;
  const curTemplates = isMom ? VW_MOM_TEMPLATES : VW_DAD_TEMPLATES;

  return (
    <>
      <div className="sub-tabs" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
        <button className={`sub-tab-btn ${subTab === 'ai' ? 'active' : ''}`} onClick={() => setSubTab('ai')}>
          🤖 {t('AI Ngữ cảnh', 'AI Auto')}
        </button>
        <button className={`sub-tab-btn ${subTab === 'warning' ? 'active' : ''}`} onClick={() => setSubTab('warning')}>
          👨👩 {t('Ảnh/Lời', 'Parents')}
        </button>
        <button className={`sub-tab-btn ${subTab === 'filter' ? 'active' : ''}`} onClick={() => setSubTab('filter')}>
          🛡️ {t('Lọc YT', 'Filter')}
        </button>
        <button className={`sub-tab-btn ${subTab === 'stats' ? 'active' : ''}`} onClick={() => setSubTab('stats')}>
          📊 {t('7 ngày', 'Stats')}
        </button>
      </div>

      {subTab === 'ai' && autoContext && setAutoContext && (
        <div className="card compact-card" style={{ borderColor: autoContext.enabled ? 'rgba(56,189,248,.55)' : 'var(--border)' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <div>
              <b style={{ fontSize: 15 }}>🤖 AI Tự động cảnh báo theo hoàn cảnh</b>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                Tự đổi lời nhắc theo buổi Sáng/Chiều/Tối • Miễn trừ TV &amp; Thể thao
              </div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={!!autoContext.enabled}
                onChange={(e) => setAutoContext({ ...autoContext, enabled: e.target.checked })}
              />
              <span className="slider" />
            </label>
          </div>

          <div className="schedule-box" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div style={{ flex: 1, minWidth: 160 }}>
                <b style={{ fontSize: 13, color: '#86efac' }}>⚽ Miễn trừ App Truyền hình &amp; Thể thao</b>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  Không tự tắt khi mở Live TV, VTV Go, FPT Play, VieON, TV360, MyTV, K+, Thể thao hoặc Thời sự trên YouTube
                </div>
              </div>
              <label className="switch sm" style={{ flexShrink: 0 }}>
                <input
                  type="checkbox"
                  checked={autoContext.exemptTvSports !== false}
                  onChange={(e) => setAutoContext({ ...autoContext, exemptTvSports: e.target.checked })}
                />
                <span className="slider" />
              </label>
            </div>

            <div className="row" style={{ justifyContent: 'space-between', paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <div style={{ flex: 1, minWidth: 160 }}>
                <b style={{ fontSize: 13, color: 'var(--cyan)' }}>🧒 Chỉ tự tắt YouTube &amp; Giải trí trẻ em</b>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  Chỉ áp dụng nhắc &amp; tự tắt khi đang mở YouTube/TikTok/Game trẻ em
                </div>
              </div>
              <label className="switch sm" style={{ flexShrink: 0 }}>
                <input
                  type="checkbox"
                  checked={autoContext.kidsYoutubeOnlyAutoLock !== false}
                  onChange={(e) => setAutoContext({ ...autoContext, kidsYoutubeOnlyAutoLock: e.target.checked })}
                />
                <span className="slider" />
              </label>
            </div>
          </div>

          <b style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>🕒 Lời nhắc tự động theo từng thời điểm trong ngày:</b>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
            {(autoContext.slots || []).map((slot, idx) => (
              <div key={slot.key || idx} style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--card)', border: '1px solid var(--border)', opacity: slot.enabled ? 1 : 0.6 }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                  <label className="switch-wrap" style={{ fontSize: 13, fontWeight: 700, gap: 6 }}>
                    <span className="switch sm">
                      <input
                        type="checkbox"
                        checked={slot.enabled !== false}
                        onChange={(e) => {
                          const nextSlots = [...autoContext.slots];
                          nextSlots[idx] = { ...slot, enabled: e.target.checked };
                          setAutoContext({ ...autoContext, slots: nextSlots });
                        }}
                      />
                      <span className="slider" />
                    </span>
                    <span>{slot.label}</span>
                  </label>
                  <div className="row" style={{ gap: 4 }}>
                    <input
                      type="time"
                      value={minToTime(slot.startMinutes)}
                      onChange={(e) => {
                        const nextSlots = [...autoContext.slots];
                        nextSlots[idx] = { ...slot, startMinutes: timeToMin(e.target.value) };
                        setAutoContext({ ...autoContext, slots: nextSlots });
                      }}
                      style={{ width: 82, padding: 4, fontSize: 11.5 }}
                    />
                    <span>→</span>
                    <input
                      type="time"
                      value={minToTime(slot.endMinutes)}
                      onChange={(e) => {
                        const nextSlots = [...autoContext.slots];
                        nextSlots[idx] = { ...slot, endMinutes: timeToMin(e.target.value) };
                        setAutoContext({ ...autoContext, slots: nextSlots });
                      }}
                      style={{ width: 82, padding: 4, fontSize: 11.5 }}
                    />
                  </div>
                </div>
                <input
                  value={slot.title}
                  onChange={(e) => {
                    const nextSlots = [...autoContext.slots];
                    nextSlots[idx] = { ...slot, title: e.target.value };
                    setAutoContext({ ...autoContext, slots: nextSlots });
                  }}
                  placeholder="Tiêu đề lời nhắc..."
                  style={{ width: '100%', marginBottom: 5, fontSize: 12, fontWeight: 700 }}
                />
                <textarea
                  rows={2}
                  value={slot.message}
                  onChange={(e) => {
                    const nextSlots = [...autoContext.slots];
                    nextSlots[idx] = { ...slot, message: e.target.value };
                    setAutoContext({ ...autoContext, slots: nextSlots });
                  }}
                  placeholder="Nội dung nhắc nhở theo hoàn cảnh..."
                  style={{ width: '100%', fontSize: 12 }}
                />
              </div>
            ))}
          </div>

          <button
            className="primary"
            style={{ width: '100%', padding: 11 }}
            onClick={() => onSaveAutoContext && onSaveAutoContext(autoContext, deviceCount > 1)}
          >
            💾 {deviceCount > 1 ? `Lưu AI Ngữ cảnh cho CẢ ${deviceCount} thiết bị` : `Lưu AI Ngữ cảnh xuống ${selectedTypeLabel}`}
          </button>
        </div>
      )}

      {subTab === 'warning' && (
        <>
          {/* Card 1: Scope, Interval & Behavior (Super Clean) */}
          <div className="card compact-card" style={{ borderColor: vwEnabled ? 'rgba(245,158,11,.45)' : 'var(--border)' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <div>
                <b style={{ fontSize: 15 }}>⏱️ Tự động nhắc định kỳ</b>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Cấu hình chung cho nút 1 chạm ở trang Điều khiển &amp; nhắc định kỳ
                </div>
              </div>
              <label className="switch">
                <input type="checkbox" checked={vwEnabled} onChange={(e) => setVwEnabled(e.target.checked)} />
                <span className="slider" />
              </label>
            </div>

            {/* Compact 3-segment Scope */}
            <div className="field" style={{ marginBottom: 10 }}>
              <label>Phạm vi áp dụng</label>
              <div className="seg-3">
                {[
                  ['ALL_DEVICE', '🌐 Toàn máy ★'],
                  ['ENTERTAINMENT', '🎮 Giải trí'],
                  ['VIDEO_ONLY', '🎬 Chỉ Video']
                ].map(([k, lbl]) => (
                  <button key={k} className={`seg-btn ${vwScope === k ? 'active' : ''}`} onClick={() => setVwScope(k)}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="field" style={{ marginBottom: 10 }}>
              <label>Chu kỳ nhắc lại</label>
              <div className="row">
                {[1, 5, 10, 15, 20, 30].map((m) => (
                  <button key={m} className={`sm ${Number(vwInterval) === m ? 'primary' : 'ghost'}`} onClick={() => setVwInterval(m)}>
                    {m === 1 ? '1p (Test)' : m === 15 ? '15p ★' : `${m}p`}
                  </button>
                ))}
              </div>
            </div>

            <div className="field" style={{ marginBottom: 10 }}>
              <label>Người hiện khi nhắc tự động</label>
              <div className="seg-3">
                {[
                  ['ALTERNATE', '🔄 Bố ↔ Mẹ'],
                  ['DAD', '👨 Chỉ Bố'],
                  ['MOM', '👩 Chỉ Mẹ']
                ].map(([k, lbl]) => (
                  <button key={k} className={`seg-btn ${vwSpeakerMode === k ? 'active' : ''}`} onClick={() => setVwSpeakerMode(k)}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="field" style={{ marginBottom: 10 }}>
              <label>🔒 {t('Tự khóa máy sau khi hiện cảnh báo (Tùy chọn riêng)', 'Auto-lock after reminder (Optional)')}</label>
              <div className="row">
                {[[0, 'Chỉ nhắc ★'], [30, '30 giây'], [60, '1 phút'], [120, '2 phút'], [300, '5 phút']].map(([sec, lbl]) => (
                  <button key={sec} className={`sm ${Number(vwAutoLockSec) === sec ? (sec === 0 ? 'primary' : 'danger-solid') : 'ghost'}`} onClick={() => setVwAutoLockSec(sec)}>
                    {lbl}
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>
                {Number(vwAutoLockSec) > 0
                  ? `Nếu bé không thao tác sau ${vwAutoLockSec >= 60 ? `${Math.round(vwAutoLockSec / 60)} phút` : `${vwAutoLockSec} giây`} sẽ tự chuyển sang màn hình khóa PIN (tắt cảnh báo sẽ hủy khóa).`
                  : 'Mặc định: Chỉ hiện ảnh & lời nhắc Bố/Mẹ — tách biệt hoàn toàn với Khóa app, tắt đi vẫn tiếp tục chạy app bình thường.'}
              </div>
            </div>

            <div className="row" style={{ gap: 12, paddingTop: 4 }}>
              <label className="switch-wrap" style={{ fontSize: 12.5 }}>
                <span className="switch sm"><input type="checkbox" checked={vwExemptLearning} onChange={(e) => setVwExemptLearning(e.target.checked)} /><span className="slider" /></span>
                📚 Trừ app Học
              </label>
              <label className="switch-wrap" style={{ fontSize: 12.5 }}>
                <span className="switch sm"><input type="checkbox" checked={vwPauseVideo} onChange={(e) => setVwPauseVideo(e.target.checked)} /><span className="slider" /></span>
                ⏸️ Tạm dừng
              </label>
              <label className="switch-wrap" style={{ fontSize: 12.5 }}>
                <span className="switch sm"><input type="checkbox" checked={vwPlaySound} onChange={(e) => setVwPlaySound(e.target.checked)} /><span className="slider" /></span>
                🔔 Chuông
              </label>
              {vwScope === 'VIDEO_ONLY' && (
                <label className="switch-wrap" style={{ fontSize: 12.5 }}>
                  <span className="switch sm"><input type="checkbox" checked={vwIncludeBrowsers} onChange={(e) => setVwIncludeBrowsers(e.target.checked)} /><span className="slider" /></span>
                  🌐 Web YT
                </label>
              )}
            </div>
          </div>

          {/* Card 2: Tabbed Dad / Mom Portrait & Speech Editor + Live Preview */}
          <div className="card compact-card">
            <div className="sub-tabs" style={{ marginBottom: 12 }}>
              <button className={`sub-tab-btn ${!isMom ? 'active' : ''}`} onClick={() => setEditSpeaker('DAD')}>
                👨 Ảnh &amp; Lời Bố
              </button>
              <button className={`sub-tab-btn ${isMom ? 'active' : ''}`} onClick={() => setEditSpeaker('MOM')}>
                👩 Ảnh &amp; Lời Mẹ
              </button>
            </div>

            <div className="upload-zone" style={{ marginTop: 0, marginBottom: 12 }}>
              <img src={curPhoto || (isMom ? '/default-mom.jpg' : '/default-dad.jpg')} alt="Ảnh phụ huynh" className="upload-thumb" />
              <div style={{ flex: 1, minWidth: 150 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                  {curPhoto ? `✓ Ảnh ${isMom ? 'Mẹ' : 'Bố'} tùy chỉnh (dùng chung cả nhà)` : `✓ Đang dùng ảnh ${isMom ? 'Mẹ' : 'Bố'} mặc định`}
                </div>
                <div className="row">
                  <label className="chip active" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    📁 Chọn ảnh
                    <input type="file" accept="image/*" onChange={(e) => onParentPhotoUpload(editSpeaker, e)} style={{ display: 'none' }} />
                  </label>
                  <label className="chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    🤳 Chụp
                    <input type="file" accept="image/*" capture="user" onChange={(e) => onParentPhotoUpload(editSpeaker, e)} style={{ display: 'none' }} />
                  </label>
                  {curPhoto && (
                    <button
                      className="sm danger"
                      onClick={() => {
                        if (isMom) { setVwMomPhoto(''); setVwMomPhotoCleared(true); setVwMomPhotoDirty(false); }
                        else { setVwDadPhoto(''); setVwDadPhotoCleared(true); setVwDadPhotoDirty(false); }
                      }}
                    >🗑️</button>
                  )}
                </div>
              </div>
            </div>

            <div className="field" style={{ marginBottom: 8 }}>
              <label>Tiêu đề khi {isMom ? 'Mẹ' : 'Bố'} hiện lên</label>
              <input
                value={curTitle}
                onChange={(e) => (isMom ? setVwMomTitle(e.target.value) : setVwDadTitle(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>

            <div className="field" style={{ marginBottom: 8 }}>
              <label>Lời {isMom ? 'Mẹ' : 'Bố'} nói</label>
              <textarea
                rows={2}
                value={curMsg}
                onChange={(e) => (isMom ? setVwMomMessage(e.target.value) : setVwDadMessage(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>

            <div className="chips" style={{ marginBottom: 12 }}>
              {curTemplates.map((tpl, i) => (
                <span key={i} className="chip" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => (isMom ? setVwMomMessage(tpl) : setVwDadMessage(tpl))}>
                  Mẫu {i + 1}
                </span>
              ))}
              {INSTANT_NOTICE_PRESETS.map((p) => (
                <span
                  key={p.label}
                  className="chip"
                  style={{ padding: '4px 9px', fontSize: 11.5 }}
                  onClick={() => {
                    if (isMom) { setVwMomTitle(p.title); setVwMomMessage(p.msg); }
                    else { setVwDadTitle(p.title); setVwDadMessage(p.msg); }
                  }}
                >
                  {p.label}
                </span>
              ))}
            </div>

            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <div className="row" style={{ gap: 5 }}>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>Màu:</span>
                {[['AUTO_ESCALATE', '🔥 Tự động'], ['WARM_DARK', '🌙 Tối'], ['DAYLIGHT_IVORY', '☀️ Sáng'], ['CRIMSON_STRICT', '🚨 Đỏ']].map(([k, lbl]) => (
                  <button key={k} className={`sm ${vwThemeMode === k ? 'cyan' : 'ghost'}`} style={{ padding: '4px 7px', fontSize: 11.5 }} onClick={() => setVwThemeMode(k)}>
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="row" style={{ gap: 5 }}>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>Đọc:</span>
                {[0, 3, 5, 8, 12].map((sec) => (
                  <button key={sec} className={`sm ${Number(vwCountdown) === sec ? 'cyan' : 'ghost'}`} style={{ padding: '4px 7px', fontSize: 11.5 }} onClick={() => setVwCountdown(sec)}>
                    {sec === 0 ? 'Ngay' : `${sec}s`}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Compact Preview */}
            {(() => {
              const activeThemeKey = vwThemeMode === 'AUTO_ESCALATE' ? (vwPreviewEscalated ? 'CRIMSON_STRICT' : 'WARM_DARK') : vwThemeMode;
              const themeCls = activeThemeKey === 'DAYLIGHT_IVORY' ? 'theme-ivory' : activeThemeKey === 'CRIMSON_STRICT' ? 'theme-crimson' : 'theme-warm';
              const activeImg = curPhoto || (isMom ? '/default-mom.jpg' : '/default-dad.jpg');
              const parentWord = isMom ? 'Mẹ' : 'Bố';
              return (
                <div className={`vw-cinema-stage ${themeCls}`} style={{ marginBottom: 12 }}>
                  <div className="vw-portrait-frame">
                    <img src={activeImg} alt={`Ảnh ${parentWord}`} />
                    <div className="vw-portrait-caption">{parentWord.toUpperCase()} ĐANG NHẮC CON</div>
                  </div>
                  <div>
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                      <span className="vw-cinema-pill" style={{ marginBottom: 0 }}>ĐÃ DÙNG {vwInterval}P</span>
                      {vwThemeMode === 'AUTO_ESCALATE' && (
                        <button className="link-btn" style={{ fontSize: 10.5 }} onClick={() => setVwPreviewEscalated(!vwPreviewEscalated)}>
                          {vwPreviewEscalated ? 'Xem Lần 1' : 'Xem Lần 2'}
                        </button>
                      )}
                    </div>
                    <div className="vw-cinema-title">{curTitle}</div>
                    <div className="vw-cinema-msg">{curMsg}</div>
                    <div className="vw-preview-btns">
                      <span className="vw-preview-btn-study">Tắt {selectedDeviceType === 'tablet' ? 'máy' : 'TV'} đi học</span>
                      <span className="vw-preview-btn-wait">Đọc ({vwCountdown}s)...</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Save + Live Test + Remote Dismiss */}
            <button className="primary" style={{ width: '100%', padding: 12, marginBottom: 8 }} disabled={vwSaving} onClick={() => onSaveVideoWarning(deviceCount > 1)}>
              {vwSaving ? 'Đang đồng bộ...' : deviceCount > 1 ? '💾 Lưu & Đồng bộ cho CẢ NHÀ (TV + Tablet)' : `💾 Lưu xuống ${selectedTypeLabel}`}
            </button>
            <div className="row">
              <button className="sm amber" style={{ flex: 1 }} disabled={vwSaving} onClick={() => onTestWarning(editSpeaker, vwPreviewEscalated ? 2 : 1)}>
                {isMom ? '👩 Thử hiện Mẹ' : '👨 Thử hiện Bố'}
              </button>
              <button className="sm ok" style={{ flex: 1 }} onClick={onDismissWarning}>
                ▶ Tắt lời nhắc &amp; tiếp tục app
              </button>
            </div>
          </div>
        </>
      )}

      {subTab === 'filter' && (
        <>
          <div className="card compact-card" style={{ borderColor: cfEnabled ? 'rgba(56,189,248,.5)' : 'var(--border)' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <div>
                <b style={{ fontSize: 15 }}>🛡️ Lọc YouTube Shorts, Kênh &amp; Từ khóa</b>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Quyền đọc video: <b style={{ color: tvState?.notificationListenerEnabled ? '#86efac' : '#fcd34d' }}>{tvState?.notificationListenerEnabled ? '✓ ĐÃ BẬT' : '⚠️ Chưa bật'}</b>
                </div>
              </div>
              <label className="switch">
                <input type="checkbox" checked={cfEnabled} onChange={(e) => setCfEnabled(e.target.checked)} />
                <span className="slider" />
              </label>
            </div>

            <div className="schedule-box">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 13.5, color: 'var(--cyan)' }}>🎬 Chặn Video ngắn / Shorts &amp; TikTok</b>
                <label className="switch sm">
                  <input type="checkbox" checked={cfBlockShorts} onChange={(e) => setCfBlockShorts(e.target.checked)} />
                  <span className="slider" />
                </label>
              </div>
              {cfBlockShorts && (
                <div className="row" style={{ gap: 6 }}>
                  {[[0, 'Chỉ #shorts'], [65, '≤ 65s ★'], [90, '≤ 90s'], [120, '≤ 2p']].map(([sec, lbl]) => (
                    <button key={sec} className={`sm ${Number(cfShortMaxSec) === sec ? 'primary' : 'ghost'}`} onClick={() => setCfShortMaxSec(sec)}>
                      {lbl}
                    </button>
                  ))}
                  {selectedDeviceType === 'tv' && (
                    <button className="sm amber" onClick={onLockStockYoutubeTv}>🔐 Khóa YT gốc</button>
                  )}
                </div>
              )}
            </div>

            <div className="schedule-box">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <b style={{ fontSize: 13.5, color: '#fcd34d' }}>📺 Lọc Kênh YouTube</b>
                <div className="row">
                  <button className={`sm ${cfChannelMode === 'BLACKLIST' ? 'danger' : 'ghost'}`} onClick={() => setCfChannelMode('BLACKLIST')}>🚫 Chặn</button>
                  <button className={`sm ${cfChannelMode === 'WHITELIST' ? 'ok' : 'ghost'}`} onClick={() => setCfChannelMode('WHITELIST')}>✅ Chỉ duyệt</button>
                </div>
              </div>
              <div className="row">
                <input
                  placeholder={cfChannelMode === 'BLACKLIST' ? 'Tên kênh cần chặn...' : 'Tên kênh được phép...'}
                  value={newChannelInput}
                  onChange={(e) => setNewChannelInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') addChannel(); }}
                  style={{ flex: 1, minWidth: 160 }}
                />
                <button className="sm cyan" onClick={addChannel}>+ Thêm</button>
              </div>
              <div className="tag-list">
                {(cfChannelMode === 'BLACKLIST' ? cfBlockedChannels : cfAllowedChannels).map((ch) => (
                  <span key={ch} className={`tag-pill ${cfChannelMode === 'WHITELIST' ? 'allow' : ''}`}>
                    {cfChannelMode === 'WHITELIST' ? '✓' : '🚫'} {ch}
                    <button
                      type="button"
                      className="tag-x"
                      onClick={() => cfChannelMode === 'BLACKLIST'
                        ? setCfBlockedChannels(cfBlockedChannels.filter((x) => x !== ch))
                        : setCfAllowedChannels(cfAllowedChannels.filter((x) => x !== ch))}
                    >×</button>
                  </span>
                ))}
              </div>
            </div>

            <div className="schedule-box">
              <b style={{ fontSize: 13.5, display: 'block', marginBottom: 8 }}>🔤 Từ khóa bị cấm</b>
              <div className="row" style={{ marginBottom: 8 }}>
                <input
                  placeholder="vd: skibidi, prank..."
                  value={newKeywordInput}
                  onChange={(e) => setNewKeywordInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') addKeyword(); }}
                  style={{ flex: 1, minWidth: 160 }}
                />
                <button className="sm cyan" onClick={addKeyword}>+ Thêm</button>
              </div>
              <div className="row" style={{ gap: 6, marginBottom: 6 }}>
                {['#shorts', 'skibidi', 'prank', 'troll', 'scary'].map((preset) => (
                  <button key={preset} className="sm ghost" style={{ padding: '3px 8px', fontSize: 11.5 }} onClick={() => { if (!cfBlockedKeywords.includes(preset)) setCfBlockedKeywords([...cfBlockedKeywords, preset]); }}>
                    + {preset}
                  </button>
                ))}
              </div>
              <div className="tag-list">
                {cfBlockedKeywords.map((kw) => (
                  <span key={kw} className="tag-pill kw">
                    🔤 {kw}
                    <button type="button" className="tag-x" onClick={() => setCfBlockedKeywords(cfBlockedKeywords.filter((x) => x !== kw))}>×</button>
                  </span>
                ))}
              </div>
            </div>

            <button className="primary" style={{ width: '100%', padding: 11 }} onClick={() => onSaveContentFilter()}>
              💾 Lưu bộ lọc xuống {selectedTypeLabel}
            </button>
          </div>

          {/* Watch History */}
          <div className="card compact-card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <b style={{ fontSize: 15 }}>🎬 Video &amp; Kênh đã xem ({filteredWatchHistory.length})</b>
              {watchHistory.length > 0 && <button className="sm ghost" onClick={onClearWatchHistory}>🗑️ Xóa</button>}
            </div>

            {topWatchedChannels.length > 0 && (
              <div className="row" style={{ gap: 6, marginBottom: 10 }}>
                {topWatchedChannels.map((item) => {
                  const isBlocked = cfBlockedChannels.some((c) => c.toLowerCase() === item.channel.toLowerCase());
                  return (
                    <span
                      key={item.channel}
                      className={`tag-pill ${isBlocked ? '' : 'allow'}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setWhSearch(whSearch === item.channel ? '' : item.channel)}
                    >
                      📺 {item.channel} ({item.count}){isBlocked ? ' 🚫' : ''}
                    </span>
                  );
                })}
              </div>
            )}

            <div className="toolbar" style={{ marginBottom: 10 }}>
              <input className="search-input" placeholder="Tìm video hoặc kênh..." value={whSearch} onChange={(e) => setWhSearch(e.target.value)} />
              <div className="chips">
                {[['all', 'Tất cả'], ['watched', 'Đã xem'], ['blocked', 'Đã chặn'], ['short', 'Shorts']].map(([k, lbl]) => (
                  <span key={k} className={`chip ${whFilter === k ? 'active' : ''}`} onClick={() => setWhFilter(k)}>{lbl}</span>
                ))}
              </div>
            </div>

            {filteredWatchHistory.length === 0 ? (
              <div style={{ color: 'var(--muted)', fontSize: 13 }}>Chưa có lịch sử video.</div>
            ) : (
              filteredWatchHistory.map((item, idx) => {
                const ch = (item.channel || '').trim();
                const isBlockedCh = ch && cfBlockedChannels.some((c) => c.toLowerCase() === ch.toLowerCase());
                const isAllowedCh = ch && cfAllowedChannels.some((c) => c.toLowerCase() === ch.toLowerCase());
                return (
                  <div
                    key={`${item.id || idx}-${item.watchedAt}`}
                    style={{
                      padding: '9px 11px',
                      background: item.blocked ? 'rgba(239,68,68,.1)' : 'var(--card)',
                      border: `1px solid ${item.blocked ? 'rgba(239,68,68,.45)' : 'var(--border)'}`,
                      borderRadius: 11,
                      marginBottom: 8
                    }}
                  >
                    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ flex: 1, minWidth: 150 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{item.title || '(Không rõ tiêu đề)'}</div>
                        <div className="row" style={{ gap: 5, marginTop: 4 }}>
                          {ch && <span className={`badge ${isBlockedCh ? 'red' : 'amber'}`}>📺 {ch}</span>}
                          <span className="badge">{getVideoAppLabel(item.packageName)}</span>
                          {item.durationSec > 0 && <span className="badge">{fmtShortDuration(item.durationSec)}</span>}
                        </div>
                      </div>
                      {ch && (
                        <div className="row" style={{ gap: 5 }}>
                          {isBlockedCh ? (
                            <button className="sm ok" onClick={() => onQuickUnblockChannel(ch)}>✅ Bỏ</button>
                          ) : (
                            <button className="sm danger" onClick={() => onQuickBlockChannel(ch)}>🚫 Chặn</button>
                          )}
                          {cfChannelMode === 'WHITELIST' && !isAllowedCh && (
                            <button className="sm cyan" onClick={() => onQuickAllowChannel(ch)}>+ Duyệt</button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {subTab === 'stats' && (
        <WeeklyStatsPanel tvState={tvState} deviceIcon={selectedIcon} deviceTypeLabel={selectedTypeLabel} />
      )}
    </>
  );
}
