import React, { useMemo, useState } from 'react';
import KidTutorPanel from './KidTutorPanel';
import {
  buildUnifiedStudyTasks,
  findLinkedStudyChild,
  resolveEmbedUrl
} from '../utils/extraStudyHelper';
import {
  formatYmd,
  getExtraClassesForDay,
  getPackItemsForDay,
  getRelativeDays
} from '../utils/studyHelper';
import { getChildRecentAttempts } from '../utils/studyTutorHelper';

export default function KidStudyPage({
  studyBoard,
  extraStudy,
  kidDoneMap = {},
  tutorProgress = null,
  onRecordTutorAttempt,
  effectiveKeyPool = [],
  azureSpeechConfig = { key: '', region: 'southeastasia' },
  onToggleSchoolDone,
  onToggleExtraDone,
  isSharedTokenMode = false,
  kidExitPin = '',
  onExitKidMode
}) {
  const extraChildren = extraStudy?.children || [];
  const studyChildren = studyBoard?.children || [];
  const rules = studyBoard?.subjectPackRules || [];

  const [selectedChildId, setSelectedChildId] = useState(() => extraChildren[0]?.id || studyChildren[0]?.id || '');
  const [activeTab, setActiveTab] = useState('tasks'); // 'tasks' | 'media' | 'schedule'
  const [playerItem, setPlayerItem] = useState(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [loopVideo, setLoopVideo] = useState(false);

  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const todayYmd = formatYmd();
  const relDays = useMemo(() => getRelativeDays(), []);

  const activeExtraChild = useMemo(
    () => extraChildren.find((c) => c.id === selectedChildId) || extraChildren[0] || null,
    [extraChildren, selectedChildId]
  );

  const activeStudyChild = useMemo(
    () =>
      findLinkedStudyChild(activeExtraChild, studyChildren) ||
      studyChildren.find((c) => c.id === selectedChildId) ||
      studyChildren[0] ||
      null,
    [activeExtraChild, studyChildren, selectedChildId]
  );

  const unified = useMemo(
    () =>
      buildUnifiedStudyTasks({
        studyChild: activeStudyChild,
        extraChild: activeExtraChild,
        todayYmd,
        maxExtraLessons: 3
      }),
    [activeStudyChild, activeExtraChild, todayYmd]
  );

  const allLessonsWithMedia = useMemo(() => {
    const groups = [];
    for (const cls of activeExtraChild?.classes || []) {
      for (const l of cls.lessons || []) {
        const mats = (l.materials || []).filter((m) => m && m.url);
        if (mats.length === 0) continue;
        groups.push({
          id: `${cls.id}_${l.id}`,
          className: cls.name,
          date: l.date,
          unit: l.unit,
          materials: mats
        });
      }
    }
    return groups;
  }, [activeExtraChild]);

  const handleExitClick = () => {
    if (!kidExitPin) {
      if (onExitKidMode) onExitKidMode();
      return;
    }
    setShowPinPrompt(true);
    setPinInput('');
    setPinError('');
  };

  const handleConfirmPin = (e) => {
    e.preventDefault();
    if (pinInput.trim() === String(kidExitPin).trim()) {
      setShowPinPrompt(false);
      if (onExitKidMode) onExitKidMode();
    } else {
      setPinError('Mã PIN chưa đúng — nhờ Bố/Mẹ nhập nhé!');
    }
  };

  const childDisplay = activeExtraChild || activeStudyChild;
  const todayDayObj = activeStudyChild?.weeklyTimetable?.[relDays.today.key] || { morning: [], afternoon: [] };
  const tomorrowDayObj = activeStudyChild?.weeklyTimetable?.[relDays.tomorrow.key] || { morning: [], afternoon: [] };
  const todayExtra = activeStudyChild ? getExtraClassesForDay(activeStudyChild, relDays.today.key) : [];
  const tomorrowExtra = activeStudyChild ? getExtraClassesForDay(activeStudyChild, relDays.tomorrow.key) : [];
  const tomorrowPack = activeStudyChild ? getPackItemsForDay(activeStudyChild, relDays.tomorrow.key, rules) : [];

  const doneCount = unified.all.filter((task) => {
    const isSchool = task.sourceKind === 'school';
    const kidKey = isSchool ? `school_${task.id}` : `extra_${task.classId}_${task.lessonId}`;
    return Boolean(task.done || kidDoneMap?.[kidKey]);
  }).length;
  const totalCount = unified.all.length;
  const donePct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  const childAttempts = getChildRecentAttempts(tutorProgress, childDisplay?.id || 'default', 5);
  const totalStars = childAttempts.reduce((acc, a) => acc + (Number(a.stars) || 0), 0);

  return (
    <div className="kid-shell">
      <div className="kid-layout">
        {/* LEFT SIDEBAR RAIL (stacks cleanly on top on mobile) */}
        <aside className="kid-rail">
          <div className="card compact-card" style={{ marginBottom: 0, borderColor: 'rgba(56,189,248,.48)' }}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 10 }}>
              <div>
                <div className="kid-brand-title">🎓 Góc Học Tập</div>
                <div className="kid-brand-sub">
                  {relDays.today.label} • An toàn, không quảng cáo
                </div>
              </div>
              {!isSharedTokenMode && onExitKidMode && (
                <button className="sm ghost" style={{ padding: '6px 10px', fontSize: 12 }} onClick={handleExitClick}>
                  🔒 Thoát
                </button>
              )}
            </div>

            {/* Large Child Switcher Pills */}
            <div className="row" style={{ gap: 7, flexWrap: 'wrap' }}>
              {(extraChildren.length > 0 ? extraChildren : studyChildren).map((c) => {
                const sc = extraChildren.length > 0 ? findLinkedStudyChild(c, studyChildren) : c;
                const act = c.id === childDisplay?.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className="sm"
                    style={{
                      padding: '9px 14px',
                      fontSize: 14,
                      fontWeight: 700,
                      borderRadius: 999,
                      background: act ? (c.color || '#0284c7') : 'var(--card)',
                      borderColor: act ? (c.color || '#0284c7') : 'var(--border)',
                      color: act ? '#fff' : 'var(--text)'
                    }}
                    onClick={() => setSelectedChildId(c.id)}
                  >
                    {c.avatar || '👧'} {c.name}{sc && sc.name.toLowerCase() !== c.name.toLowerCase() ? ` (${sc.name})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Today Progress + Stars Card */}
          <div className="kid-progress-card">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <b style={{ fontSize: 13.5 }}>Tiến độ hôm nay</b>
              <span className="badge live" style={{ fontSize: 11.5 }}>{doneCount}/{totalCount} bài</span>
            </div>
            <div className="kid-progress-bar">
              <div className="kid-progress-fill" style={{ width: `${donePct}%` }} />
            </div>
            <div className="row" style={{ justifyContent: 'space-between', marginTop: 7, fontSize: 12, color: 'var(--muted)' }}>
              <span>{donePct === 100 && totalCount > 0 ? '🎉 Hoàn thành xuất sắc!' : `${donePct}% đã xong`}</span>
              <span>⭐ {totalStars} sao AI</span>
            </div>
          </div>

          {/* 4 Big Tactile Nav Buttons */}
          <nav className="kid-nav-grid" aria-label="Menu Góc Học Tập">
            <button
              type="button"
              className={`kid-nav-btn ${activeTab === 'tasks' ? 'active' : ''}`}
              onClick={() => setActiveTab('tasks')}
            >
              <span className="kid-nav-ic">✅</span>
              <span>Bài tập ({totalCount})</span>
            </button>
            <button
              type="button"
              className={`kid-nav-btn ${activeTab === 'tutor' ? 'active' : ''}`}
              onClick={() => setActiveTab('tutor')}
            >
              <span className="kid-nav-ic">🧠</span>
              <span>Gia sư AI</span>
            </button>
            <button
              type="button"
              className={`kid-nav-btn ${activeTab === 'media' ? 'active' : ''}`}
              onClick={() => setActiveTab('media')}
            >
              <span className="kid-nav-ic">🎬</span>
              <span>Nghe &amp; Nói</span>
            </button>
            <button
              type="button"
              className={`kid-nav-btn ${activeTab === 'schedule' ? 'active' : ''}`}
              onClick={() => setActiveTab('schedule')}
            >
              <span className="kid-nav-ic">🗓️</span>
              <span>Lịch học</span>
            </button>
          </nav>
        </aside>

        {/* RIGHT MAIN WORKSPACE */}
        <main className="kid-main">

      {/* TAB 1B: AI Study Tutor & Grading */}
      {activeTab === 'tutor' && (
        <KidTutorPanel
          extraChild={activeExtraChild}
          studyChild={activeStudyChild}
          allExtraChildren={extraChildren}
          allStudyChildren={studyChildren}
          tutorProgress={tutorProgress}
          onRecordAttempt={onRecordTutorAttempt}
          effectiveKeyPool={effectiveKeyPool}
          azureSpeechConfig={azureSpeechConfig}
          isKidView={true}
        />
      )}

      {/* TAB 1: Unified Today's Homework */}
      {activeTab === 'tasks' && (
        <div className="kid-task-grid">
          {unified.all.length === 0 ? (
            <div className="card compact-card" style={{ textAlign: 'center', fontSize: 15, padding: 26, gridColumn: '1 / -1' }}>
              🎉 Hôm nay chưa có bài tập mới. Con có thể qua mục <b>🧠 Gia sư AI</b> hoặc <b>🎬 Nghe &amp; Nói</b> để ôn bài nhé!
            </div>
          ) : (
            unified.all.map((task) => {
              const isSchool = task.sourceKind === 'school';
              const kidKey = isSchool ? `school_${task.id}` : `extra_${task.classId}_${task.lessonId}`;
              const isDone = Boolean(task.done || kidDoneMap?.[kidKey]);
              return (
                <div
                  key={task.id}
                  className="card compact-card"
                  style={{
                    marginBottom: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    borderColor: isDone ? 'rgba(34,197,94,.6)' : isSchool ? 'rgba(34,197,94,.38)' : 'rgba(56,189,248,.48)',
                    padding: 14
                  }}
                >
                  <div>
                    <div className="row" style={{ gap: 6, marginBottom: 6, flexWrap: 'wrap' }}>
                      <span className={`badge ${isSchool ? 'live' : 'amber'}`} style={{ fontSize: 11.5 }}>
                        {isSchool ? '🏫 Cô trên lớp' : `📚 ${task.sourceLabel}`}
                      </span>
                      {task.date && <span className="badge" style={{ fontSize: 11.5 }}>📅 {task.date}</span>}
                    </div>
                    <div style={{ fontSize: 15.5, fontWeight: 700, lineHeight: 1.45, marginBottom: 10, textDecoration: isDone ? 'line-through' : 'none', opacity: isDone ? 0.68 : 1 }}>
                      {task.text}
                    </div>
                    {!isSchool && (task.materials || []).length > 0 && (
                      <div className="row" style={{ gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                        {task.materials.map((m) => (
                          <button
                            key={m.id}
                            className="sm cyan"
                            style={{ padding: '8px 11px', fontSize: 12.5 }}
                            onClick={() => {
                              setPlaybackRate(1);
                              setLoopVideo(false);
                              setPlayerItem({ ...m, unit: task.unit, date: task.date });
                            }}
                          >
                            {m.type === 'video' ? '▶️ Nghe:' : m.type === 'image' ? '🖼️ Phiếu:' : '📄 Mở:'} {m.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    className={isDone ? 'ok' : 'primary'}
                    style={{ width: '100%', minHeight: 46, padding: '10px 14px', fontSize: 14.5, fontWeight: 700 }}
                    onClick={() =>
                      isSchool
                        ? onToggleSchoolDone && onToggleSchoolDone(activeStudyChild?.id, task.id, !isDone)
                        : onToggleExtraDone && onToggleExtraDone(activeExtraChild?.id, task.classId, task.lessonId, !isDone)
                    }
                  >
                    {isDone ? '✅ Con đã làm xong!' : '☐ Bấm khi con làm xong'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: Sandbox Listening & Speaking Media Library */}
      {activeTab === 'media' && (
        <div className="kid-task-grid">
          {allLessonsWithMedia.length === 0 ? (
            <div className="card compact-card" style={{ textAlign: 'center', padding: 26, fontSize: 14.5, gridColumn: '1 / -1' }}>
              Chưa có video hoặc phiếu bài tập đính kèm.
            </div>
          ) : (
            allLessonsWithMedia.map((grp) => (
              <div key={grp.id} className="card compact-card" style={{ marginBottom: 0 }}>
                <div className="row" style={{ gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                  {grp.date && <span className="badge live">📅 {grp.date}</span>}
                  <b style={{ fontSize: 14.5 }}>{grp.unit || grp.className}</b>
                  <span className="badge">{grp.className}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {grp.materials.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="sm ghost"
                      style={{
                        justifyContent: 'flex-start',
                        textAlign: 'left',
                        minHeight: 44,
                        padding: '10px 12px',
                        fontSize: 13.5,
                        fontWeight: 700,
                        borderRadius: 10,
                        background: 'var(--card)'
                      }}
                      onClick={() => {
                        setPlaybackRate(1);
                        setLoopVideo(false);
                        setPlayerItem({ ...m, unit: grp.unit, date: grp.date });
                      }}
                    >
                      <span style={{ marginRight: 8 }}>
                        {m.type === 'video' ? '🎬' : m.type === 'image' ? '🖼️' : '📄'}
                      </span>
                      <span>{m.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: Timetable & Packing Checklist */}
      {activeTab === 'schedule' && (
        <div className="kid-task-grid">
          {!activeStudyChild ? (
            <div className="card compact-card" style={{ fontSize: 14, gridColumn: '1 / -1' }}>
              Nhờ Bố/Mẹ gắn Thời khóa biểu trên lớp trong mục <b>⚙️ Lớp &amp; Link</b> để xem lịch học tại đây nhé.
            </div>
          ) : (
            <>
              <div className="card compact-card" style={{ marginBottom: 0 }}>
                <b style={{ fontSize: 16, display: 'block', marginBottom: 6 }}>
                  📅 Hôm nay ({relDays.today.label})
                </b>
                <div style={{ fontSize: 14.5, marginBottom: 4 }}>
                  <b>Sáng:</b> {(todayDayObj.morning || []).join(' · ') || '—'}
                </div>
                <div style={{ fontSize: 14.5, marginBottom: 6 }}>
                  <b>Chiều:</b> {(todayDayObj.afternoon || []).join(' · ') || 'Trống'}
                </div>
                {todayExtra.length > 0 && (
                  <div style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(245,158,11,.13)', border: '1px solid rgba(245,158,11,.4)', fontSize: 14 }}>
                    <b>🏫 Học thêm hôm nay:</b> {todayExtra.map((ec) => `${ec.name} (${ec.startTime}–${ec.endTime})`).join(' • ')}
                  </div>
                )}
              </div>

              <div className="card compact-card" style={{ marginBottom: 0, borderColor: 'rgba(56,189,248,.5)' }}>
                <b style={{ fontSize: 16, display: 'block', marginBottom: 6 }}>
                  🎒 Ngày mai ({relDays.tomorrow.label}) &amp; Đồ cần chuẩn bị
                </b>
                <div style={{ fontSize: 14.5, marginBottom: 4 }}>
                  <b>Sáng:</b> {(tomorrowDayObj.morning || []).join(' · ') || '—'}
                </div>
                <div style={{ fontSize: 14.5, marginBottom: 6 }}>
                  <b>Chiều:</b> {(tomorrowDayObj.afternoon || []).join(' · ') || 'Trống'}
                </div>
                {tomorrowExtra.length > 0 && (
                  <div style={{ fontSize: 14, marginBottom: 6 }}>
                    <b>🏫 Học thêm ngày mai:</b> {tomorrowExtra.map((ec) => `${ec.name} (${ec.startTime})`).join(' • ')}
                  </div>
                )}
                {tomorrowPack.length > 0 && (
                  <div style={{ padding: '9px 11px', borderRadius: 10, background: 'rgba(34,197,94,.12)', border: '1px solid rgba(34,197,94,.4)', fontSize: 14 }}>
                    <b>🎒 Tối nay con nhớ xếp vào cặp:</b>
                    <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
                      {tomorrowPack.map((p, idx) => (
                        <li key={idx}><b>{p.items}</b> ({p.subject})</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
        </main>
      </div>

      {/* SANDBOX MEDIA PLAYER MODAL — no YouTube navigation out! */}
      {playerItem && (() => {
        const res = resolveEmbedUrl(playerItem.url);
        const safeSrc = res.sandboxEmbedUrl || res.embedUrl;
        return (
          <div className="modal-backdrop" onClick={() => setPlayerItem(null)}>
            <div className="modal-card" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontSize: 15 }}>
                    {playerItem.type === 'video' ? '🎬' : '🖼️'} {playerItem.title}
                  </b>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {playerItem.unit}{playerItem.date ? ` • ${playerItem.date}` : ''} • Chế độ học an toàn
                  </div>
                </div>
                <button className="sm danger" onClick={() => setPlayerItem(null)}>✕ Đóng</button>
              </div>

              {res.kind === 'iframe' ? (
                <iframe
                  src={safeSrc}
                  title={playerItem.title}
                  sandbox="allow-scripts allow-same-origin allow-presentation"
                  allow="autoplay; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  style={{ width: '100%', height: 380, border: '1px solid var(--border)', borderRadius: 12, background: '#000' }}
                />
              ) : res.kind === 'image' ? (
                <img
                  src={res.embedUrl}
                  alt={playerItem.title}
                  style={{ width: '100%', maxHeight: 460, objectFit: 'contain', borderRadius: 12 }}
                />
              ) : res.kind === 'video' ? (
                <div>
                  <video
                    src={res.embedUrl}
                    controls
                    loop={loopVideo}
                    ref={(el) => { if (el) el.playbackRate = playbackRate; }}
                    style={{ width: '100%', maxHeight: 380, borderRadius: 12, background: '#000' }}
                  />
                  <div className="row" style={{ gap: 6, marginTop: 8 }}>
                    {[0.75, 1, 1.25].map((r) => (
                      <button key={r} className={`sm ${playbackRate === r ? 'primary' : 'ghost'}`} onClick={() => setPlaybackRate(r)}>
                        Tốc độ {r}x
                      </button>
                    ))}
                    <button className={`sm ${loopVideo ? 'ok' : 'ghost'}`} onClick={() => setLoopVideo((v) => !v)}>
                      🔁 {loopVideo ? 'Đang lặp lại' : 'Lặp lại'}
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--border)', fontSize: 13.5 }}>
                  Tài liệu này cần Bố/Mẹ mở giúp trên máy quản lý.
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* OPTIONAL PIN PROMPT TO EXIT KID MODE */}
      {showPinPrompt && (
        <div className="modal-backdrop" onClick={() => setShowPinPrompt(false)}>
          <form className="modal-card" style={{ maxWidth: 340 }} onClick={(e) => e.stopPropagation()} onSubmit={handleConfirmPin}>
            <b style={{ fontSize: 15, display: 'block', marginBottom: 8 }}>🔒 Nhập mã PIN của Bố/Mẹ</b>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="PIN"
              style={{ width: '100%', marginBottom: 8, fontSize: 18, textAlign: 'center', letterSpacing: 6 }}
            />
            {pinError && <div style={{ color: '#f87171', fontSize: 12.5, marginBottom: 8 }}>{pinError}</div>}
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="sm ghost" style={{ flex: 1 }} onClick={() => setShowPinPrompt(false)}>Ở lại học</button>
              <button type="submit" className="sm primary" style={{ flex: 1 }}>Mở khóa</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
