import React, { useMemo, useState } from 'react';
import {
  extractChildComment,
  generatePersonalAppsScript,
  parseGoogleSheetUrl,
  resolveEmbedUrl
} from '../utils/extraStudyHelper';
import { CHILD_AVATARS, CHILD_COLORS } from '../utils/studyHelper';

export default function ExtraStudyPanel({
  extraStudy,
  onSaveExtraStudy,
  studyChildren = [],
  firebaseDbUrl,
  familyUid,
  ntfyTopic,
  onCastMediaToTv,
  selectedTypeLabel,
  notify
}) {
  const children = extraStudy?.children || [];
  const [selectedChildId, setSelectedChildId] = useState(() => children[0]?.id || '');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [viewMode, setViewMode] = useState('latest'); // 'latest' | 'library'
  const [libFilter, setLibFilter] = useState('all'); // 'all' | 'video' | 'image'
  const [showEnMap, setShowEnMap] = useState({});
  const [showAllCmtMap, setShowAllCmtMap] = useState({});
  const [lightboxItem, setLightboxItem] = useState(null);

  // Drawers
  const [openDrawer, setOpenDrawer] = useState(''); // '' | 'manage' | 'add_lesson' | 'script'

  // Child & Class form states
  const [newChildName, setNewChildName] = useState('');
  const [newChildKeyword, setNewChildKeyword] = useState('');
  const [newChildAvatar, setNewChildAvatar] = useState('👧');
  const [newClassName, setNewClassName] = useState('');
  const [newClassUrl, setNewClassUrl] = useState('');
  const [editKeywordDraft, setEditKeywordDraft] = useState('');

  // Manual lesson add form
  const [lesDate, setLesDate] = useState(() => {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`;
  });
  const [lesUnit, setLesUnit] = useState('');
  const [lesComment, setLesComment] = useState('');
  const [lesViSummary, setLesViSummary] = useState('');
  const [lesViHomework, setLesViHomework] = useState('');
  const [lesEnContent, setLesEnContent] = useState('');
  const [lesMatTitle, setLesMatTitle] = useState('');
  const [lesMatUrl, setLesMatUrl] = useState('');
  const [lesMatType, setLesMatType] = useState('video');

  const activeChild = useMemo(
    () => children.find((c) => c.id === selectedChildId) || children[0] || null,
    [children, selectedChildId]
  );

  const classes = activeChild?.classes || [];
  const activeClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || classes[0] || null,
    [classes, selectedClassId]
  );

  const commit = async (updater, toastMsg) => {
    const next = structuredClone(extraStudy);
    updater(next);
    next.updatedAt = Date.now();
    await onSaveExtraStudy(next);
    if (toastMsg) notify(toastMsg);
  };

  if (!activeChild) return null;

  const lessons = activeClass?.lessons || [];
  const allMaterials = useMemo(() => {
    const out = [];
    for (const l of lessons) {
      for (const m of l.materials || []) {
        if (libFilter === 'video' && m.type !== 'video') continue;
        if (libFilter === 'image' && m.type === 'video') continue;
        out.push({ ...m, unit: l.unit, date: l.date, lessonId: l.id });
      }
    }
    return out;
  }, [lessons, libFilter]);

  const handleAddChild = async () => {
    const name = newChildName.trim();
    if (!name) return notify('Nhập tên con trước nhé!');
    const id = `child_${Date.now()}`;
    await commit((st) => {
      st.children.push({
        id,
        name,
        avatar: newChildAvatar,
        color: CHILD_COLORS[st.children.length % CHILD_COLORS.length],
        commentKeyword: newChildKeyword.trim() || name,
        classes: []
      });
    }, `🎉 Đã thêm hồ sơ học thêm cho ${name}!`);
    setSelectedChildId(id);
    setNewChildName('');
    setNewChildKeyword('');
  };

  const handleAddClassForChild = async () => {
    const name = newClassName.trim();
    const url = newClassUrl.trim();
    if (!name) return notify('Nhập tên lớp học thêm (vd: Tiếng Anh Coral 2-6)');
    const parsed = parseGoogleSheetUrl(url);
    const id = `cls_${Date.now()}`;
    await commit((st) => {
      const ch = st.children.find((x) => x.id === activeChild.id);
      if (ch) {
        ch.classes.push({
          id,
          name,
          sheetUrl: parsed.cleanUrl,
          sheetGid: parsed.gid || '',
          lastSyncAt: 0,
          lessons: []
        });
      }
    }, `✅ Đã thêm lớp "${name}" cho ${activeChild.name}!`);
    setSelectedClassId(id);
    setNewClassName('');
    setNewClassUrl('');
  };

  const handleAddLessonManual = async () => {
    if (!activeClass) return notify('Thêm ít nhất 1 lớp học thêm trước nhé!');
    if (!lesViHomework.trim() && !lesViSummary.trim() && !lesComment.trim() && !lesMatUrl.trim()) {
      return notify('Nhập nội dung dặn dò hoặc link video/tài liệu!');
    }
    const mats = [];
    if (lesMatUrl.trim()) {
      mats.push({
        id: `m_${Date.now()}`,
        type: lesMatType,
        title: lesMatTitle.trim() || (lesMatType === 'video' ? 'Video bài học' : 'Tài liệu đính kèm'),
        url: lesMatUrl.trim(),
        desc: lesUnit.trim()
      });
    }
    const childCmt = extractChildComment(lesComment.trim(), activeChild.commentKeyword || activeChild.name);
    await commit((st) => {
      const ch = st.children.find((x) => x.id === activeChild.id);
      const cls = ch?.classes.find((x) => x.id === activeClass.id);
      if (cls) {
        cls.lessons.unshift({
          id: `les_${Date.now()}`,
          date: lesDate.trim() || new Date().toLocaleDateString('vi-VN'),
          unit: lesUnit.trim() || 'Buổi học mới',
          teacherCommentFull: lesComment.trim(),
          childComment: childCmt,
          viSummary: lesViSummary.trim(),
          viHomework: lesViHomework.trim(),
          enContent: lesEnContent.trim(),
          done: false,
          createdAt: Date.now(),
          materials: mats
        });
      }
    }, `📝 Đã thêm dặn dò mới cho ${activeChild.name}!`);
    setLesUnit('');
    setLesComment('');
    setLesViSummary('');
    setLesViHomework('');
    setLesEnContent('');
    setLesMatTitle('');
    setLesMatUrl('');
    setOpenDrawer('');
  };

  const generatedScript = useMemo(
    () =>
      generatePersonalAppsScript({
        firebaseDbUrl,
        familyUid,
        ntfyTopic,
        children
      }),
    [firebaseDbUrl, familyUid, ntfyTopic, children]
  );

  return (
    <>
      {/* 1. Per-child Switcher Pills */}
      <div className="study-child-pills">
        {children.map((c) => {
          const act = c.id === activeChild.id;
          const totalLes = (c.classes || []).reduce((acc, cl) => acc + (cl.lessons || []).length, 0);
          return (
            <button
              key={c.id}
              type="button"
              className={`study-pill ${act ? 'active' : ''}`}
              style={act ? { background: c.color, borderColor: c.color, color: '#fff' } : undefined}
              onClick={() => {
                setSelectedChildId(c.id);
                setSelectedClassId('');
                setEditKeywordDraft(c.commentKeyword || c.name || '');
              }}
            >
              <span>{c.avatar}</span>
              <span>{c.name}</span>
              <span className="study-pill-count">{totalLes}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`study-pill ${openDrawer === 'manage' ? 'active' : ''}`}
          onClick={() => {
            setEditKeywordDraft(activeChild.commentKeyword || activeChild.name || '');
            setOpenDrawer(openDrawer === 'manage' ? '' : 'manage');
          }}
        >
          ⚙️ Lớp &amp; Link Sheet
        </button>
      </div>

      {/* 2. Per-Child Class Selector + Action Toolbar */}
      <div className="card compact-card" style={{ borderLeft: `4px solid ${activeChild.color}` }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <div style={{ flex: 1, minWidth: 150 }}>
            <b style={{ fontSize: 14.5 }}>
              {activeChild.avatar} Dặn dò học thêm — {activeChild.name}
            </b>
            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              Tự lọc nhận xét tên: <b style={{ color: 'var(--amber)' }}>"{activeChild.commentKeyword || activeChild.name}"</b>
              {activeClass?.lastSyncAt > 0 && (
                <span> • Đồng bộ {new Date(activeClass.lastSyncAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</span>
              )}
            </div>
          </div>
          <div className="row" style={{ gap: 5 }}>
            <button
              className="sm primary"
              onClick={() => setOpenDrawer(openDrawer === 'add_lesson' ? '' : 'add_lesson')}
            >
              ＋ Bài mới
            </button>
            <button
              className="sm ghost"
              title="Cài đồng bộ tự động Google Sheet 0đ"
              onClick={() => setOpenDrawer(openDrawer === 'script' ? '' : 'script')}
            >
              🔗 Auto Sheet
            </button>
          </div>
        </div>

        {/* Classes pills for this child */}
        {classes.length > 0 ? (
          <div className="chips" style={{ marginBottom: 8 }}>
            {classes.map((cls) => (
              <span
                key={cls.id}
                className={`chip ${activeClass?.id === cls.id ? 'active' : ''}`}
                onClick={() => setSelectedClassId(cls.id)}
              >
                📘 {cls.name} ({(cls.lessons || []).length})
              </span>
            ))}
          </div>
        ) : (
          <div style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(56,189,248,.1)', border: '1px dashed rgba(56,189,248,.45)', fontSize: 12, marginBottom: 8 }}>
            Chưa gắn lớp học thêm nào cho <b>{activeChild.name}</b>. Bấm <b>⚙️ Lớp &amp; Link Sheet</b> để dán link Google Sheet / Doc riêng của lớp (như <i>Coral 2-6.XLSX</i>).
          </div>
        )}

        {/* Latest vs Library View Switch */}
        {activeClass && (
          <div className="seg-2">
            <button
              type="button"
              className={`seg-btn ${viewMode === 'latest' ? 'active' : ''}`}
              onClick={() => setViewMode('latest')}
            >
              📰 Mới nhất lên đầu ({lessons.length})
            </button>
            <button
              type="button"
              className={`seg-btn ${viewMode === 'library' ? 'active' : ''}`}
              onClick={() => setViewMode('library')}
            >
              🎬 Kho Video &amp; File ({allMaterials.length})
            </button>
          </div>
        )}
      </div>

      {/* DRAWER A: Manage Children & Per-Child Google Sheet Links */}
      {openDrawer === 'manage' && (
        <div className="card compact-card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <b style={{ fontSize: 14 }}>⚙️ Quản lý lớp &amp; link Google Sheet cho {activeChild.avatar} {activeChild.name}</b>
            <button className="sm ghost" onClick={() => setOpenDrawer('')}>✕</button>
          </div>

          {/* Child name keyword for auto-highlight */}
          <div className="row" style={{ gap: 6, marginBottom: 10 }}>
            <input
              value={editKeywordDraft}
              onChange={(e) => setEditKeywordDraft(e.target.value)}
              placeholder="Tên con trong nhận xét cô (vd: Thái Hà)"
              style={{ flex: 1, fontSize: 12 }}
            />
            <button
              className="sm cyan"
              onClick={() =>
                commit((st) => {
                  const ch = st.children.find((x) => x.id === activeChild.id);
                  if (ch) ch.commentKeyword = editKeywordDraft.trim() || ch.name;
                }, '✅ Đã lưu từ khóa lọc nhận xét riêng của con!')
              }
            >
              Lưu tên lọc
            </button>
          </div>

          {/* Existing classes for active child */}
          {classes.map((cls) => (
            <div key={cls.id} className="study-item-row" style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontSize: 13 }}>📘 {cls.name}</b>
                {cls.sheetUrl ? (
                  <div style={{ fontSize: 11, color: 'var(--cyan)', wordBreak: 'break-all', marginTop: 2 }}>
                    🔗 {cls.sheetUrl.slice(0, 72)}{cls.sheetUrl.length > 72 ? '...' : ''}
                    {cls.sheetGid && <span> (gid={cls.sheetGid})</span>}
                  </div>
                ) : (
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>Nhập thủ công (chưa dán link Sheet)</div>
                )}
              </div>
              <button
                className="sm danger"
                onClick={() => {
                  if (!window.confirm(`Xóa lớp "${cls.name}" của ${activeChild.name}?`)) return;
                  commit((st) => {
                    const ch = st.children.find((x) => x.id === activeChild.id);
                    if (ch) ch.classes = ch.classes.filter((x) => x.id !== cls.id);
                  }, `Đã xóa lớp ${cls.name}`);
                }}
              >
                🗑️
              </button>
            </div>
          ))}

          {/* Add new class with Google Sheet / Doc URL */}
          <div className="schedule-box" style={{ marginTop: 8, marginBottom: 10 }}>
            <b style={{ fontSize: 12.5, display: 'block', marginBottom: 6 }}>➕ Gắn thêm lớp học thêm &amp; link Google Sheet/Doc</b>
            <input
              placeholder="Tên lớp (vd: Tiếng Anh Coral 2-6)"
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              style={{ width: '100%', marginBottom: 6, fontSize: 12.5 }}
            />
            <input
              placeholder="Dán link Google Sheet đúng tab lớp (có #gid=...) hoặc Google Doc"
              value={newClassUrl}
              onChange={(e) => setNewClassUrl(e.target.value)}
              style={{ width: '100%', marginBottom: 6, fontSize: 12, fontFamily: 'monospace' }}
            />
            <button className="sm primary" style={{ width: '100%' }} onClick={handleAddClassForChild}>
              ＋ Thêm lớp cho {activeChild.name}
            </button>
          </div>

          {/* Add another child profile */}
          <div style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            <b style={{ fontSize: 12.5, display: 'block', marginBottom: 6 }}>👶 Thêm hồ sơ cháu khác</b>
            <div className="row" style={{ gap: 5 }}>
              <select value={newChildAvatar} onChange={(e) => setNewChildAvatar(e.target.value)} style={{ width: 54 }}>
                {CHILD_AVATARS.map((em) => <option key={em} value={em}>{em}</option>)}
              </select>
              <input placeholder="Tên cháu (vd: Khôi)" value={newChildName} onChange={(e) => setNewChildName(e.target.value)} style={{ flex: 1, minWidth: 90 }} />
              <input placeholder="Tên lọc nhận xét" value={newChildKeyword} onChange={(e) => setNewChildKeyword(e.target.value)} style={{ width: 110 }} />
              <button className="sm ok" onClick={handleAddChild}>+ Thêm</button>
            </div>
            {studyChildren.length > 0 && (
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>
                💡 Mẹo: Đặt tên cháu trùng với tab TKB để Bảng TV tự ghép bài học thêm đúng từng bạn!
              </div>
            )}
          </div>
        </div>
      )}

      {/* DRAWER B: Add Lesson / Paste Homework Manually */}
      {openDrawer === 'add_lesson' && (
        <div className="card compact-card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <b style={{ fontSize: 14 }}>📝 Thêm thông báo buổi học mới ({activeClass?.name || activeChild.name})</b>
            <button className="sm ghost" onClick={() => setOpenDrawer('')}>✕</button>
          </div>
          <div className="row" style={{ gap: 6, marginBottom: 6 }}>
            <input placeholder="Ngày (vd: 28/12/26)" value={lesDate} onChange={(e) => setLesDate(e.target.value)} style={{ width: 110 }} />
            <input placeholder="Unit / Buổi (vd: Unit 8 Week 3 Lesson 2)" value={lesUnit} onChange={(e) => setLesUnit(e.target.value)} style={{ flex: 1 }} />
          </div>
          <textarea
            rows={2}
            placeholder="Nhận xét của cô về học sinh (tự lọc & tô sáng câu có tên con)..."
            value={lesComment}
            onChange={(e) => setLesComment(e.target.value)}
            style={{ width: '100%', marginBottom: 6, fontSize: 12.5 }}
          />
          <textarea
            rows={2}
            placeholder="Nội dung buổi học (Tiếng Việt)..."
            value={lesViSummary}
            onChange={(e) => setLesViSummary(e.target.value)}
            style={{ width: '100%', marginBottom: 6, fontSize: 12.5 }}
          />
          <input
            placeholder="BTVN cần hoàn thành..."
            value={lesViHomework}
            onChange={(e) => setLesViHomework(e.target.value)}
            style={{ width: '100%', marginBottom: 6, fontSize: 12.5 }}
          />
          <textarea
            rows={2}
            placeholder="Nội dung Tiếng Anh gốc (tùy chọn)..."
            value={lesEnContent}
            onChange={(e) => setLesEnContent(e.target.value)}
            style={{ width: '100%', marginBottom: 6, fontSize: 12 }}
          />
          <div className="row" style={{ gap: 5, marginBottom: 8 }}>
            <select value={lesMatType} onChange={(e) => setLesMatType(e.target.value)} style={{ width: 92 }}>
              <option value="video">🎬 Video</option>
              <option value="image">🖼️ Ảnh</option>
              <option value="link">🔗 File</option>
            </select>
            <input placeholder="Tên video/file" value={lesMatTitle} onChange={(e) => setLesMatTitle(e.target.value)} style={{ flex: 1, minWidth: 100 }} />
            <input placeholder="Dán link YouTube / Drive..." value={lesMatUrl} onChange={(e) => setLesMatUrl(e.target.value)} style={{ flex: 1.3, minWidth: 130 }} />
          </div>
          <button className="primary" style={{ width: '100%' }} onClick={handleAddLessonManual}>
            💾 Lưu thông báo &amp; Đồng bộ Bố/Mẹ
          </button>
        </div>
      )}

      {/* DRAWER C: 0 VND Google Apps Script Auto-Sync Kit */}
      {openDrawer === 'script' && (
        <div className="card compact-card" style={{ borderColor: 'rgba(56,189,248,.55)' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <b style={{ fontSize: 14, color: 'var(--cyan)' }}>🔗 Tự động đọc Google Sheet / .XLSX 24/7 (0 VNĐ)</b>
            <button className="sm ghost" onClick={() => setOpenDrawer('')}>✕</button>
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5, marginBottom: 8 }}>
            Script chạy bằng chính tài khoản Google của bố/mẹ (đọc được cả file <b>Chỉ xem / chia sẻ riêng email</b> như <i>Coral 2-6.XLSX</i>, giữ đủ link ảnh &amp; video, tự báo sớm khi có bài mới):
            <br />1. Gắn link Google Sheet các lớp cho từng cháu ở mục <b>⚙️ Lớp &amp; Link Sheet</b>.
            <br />2. Bấm <b>📋 Copy Script đã điền sẵn</b> → dán vào <a href="https://script.google.com" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--cyan)' }}>script.google.com ↗</a>.
            <br />3. Bật <b>Dịch vụ → Drive API (v3)</b>, điền Email/MK TV Guard vào đầu file, rồi bấm <b>Chạy `installTrigger`</b> 1 lần duy nhất!
          </div>
          <div className="row" style={{ gap: 6, marginBottom: 8 }}>
            <button
              className="sm primary"
              style={{ flex: 1 }}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(generatedScript);
                  notify('✅ Đã copy Google Apps Script (đã điền sẵn danh sách lớp nhà bạn)!');
                } catch {
                  notify('⚠️ Không tự copy được — hãy bôi đen khung code bên dưới.');
                }
              }}
            >
              📋 Copy Script đã điền sẵn
            </button>
            <a
              href="https://script.google.com"
              target="_blank"
              rel="noopener noreferrer"
              className="sm ghost"
              style={{ textDecoration: 'none', padding: '6px 10px', borderRadius: 9, border: '1px solid var(--border)', fontSize: 12 }}
            >
              Mở Apps Script ↗
            </a>
          </div>
          <textarea
            readOnly
            rows={6}
            value={generatedScript}
            style={{ width: '100%', fontFamily: 'monospace', fontSize: 11, opacity: 0.9 }}
          />
        </div>
      )}

      {/* 3. MAIN CONTENT: LATEST LESSONS OR SCIENTIFIC VIDEO/MATERIAL LIBRARY */}
      {activeClass && viewMode === 'latest' && (
        <div>
          {lessons.length === 0 ? (
            <div className="card compact-card" style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
              Chưa có buổi học nào trong lớp <b>{activeClass.name}</b>. Bấm <b>＋ Bài mới</b> để nhập tay hoặc <b>🔗 Auto Sheet</b> để tự động lấy từ Google Sheet của cô!
            </div>
          ) : (
            lessons.map((l, idx) => {
              const showEn = !!showEnMap[l.id];
              const showAllCmt = !!showAllCmtMap[l.id];
              const childCmt = l.childComment || extractChildComment(l.teacherCommentFull, activeChild.commentKeyword || activeChild.name);
              const isNewest = idx === 0;
              return (
                <div
                  key={l.id}
                  className="card compact-card"
                  style={isNewest ? { borderColor: 'rgba(56,189,248,.6)' } : undefined}
                >
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <div className="row" style={{ gap: 6 }}>
                      {l.date && <span className="badge live">📅 {l.date}</span>}
                      <b style={{ fontSize: 13.5 }}>{l.unit || 'Buổi học'}</b>
                      {isNewest && <span className="badge red">MỚI</span>}
                    </div>
                    <div className="row" style={{ gap: 5 }}>
                      <button
                        className={`sm ${l.done ? 'ok' : 'ghost'}`}
                        style={{ padding: '4px 8px', fontSize: 11.5 }}
                        onClick={() =>
                          commit((st) => {
                            const ch = st.children.find((x) => x.id === activeChild.id);
                            const cls = ch?.classes.find((x) => x.id === activeClass.id);
                            const target = cls?.lessons.find((x) => x.id === l.id);
                            if (target) target.done = !target.done;
                          })
                        }
                      >
                        {l.done ? '✅ Đã xong' : '☐ Chưa xong'}
                      </button>
                      <button
                        className="sm ghost"
                        style={{ padding: '4px 7px', fontSize: 11 }}
                        onClick={() =>
                          commit((st) => {
                            const ch = st.children.find((x) => x.id === activeChild.id);
                            const cls = ch?.classes.find((x) => x.id === activeClass.id);
                            if (cls) cls.lessons = cls.lessons.filter((x) => x.id !== l.id);
                          }, 'Đã xóa buổi học')
                        }
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Highlighted Child-Specific Teacher Comment */}
                  {(childCmt || l.teacherCommentFull) && (
                    <div
                      style={{
                        padding: '8px 10px',
                        borderRadius: 10,
                        marginBottom: 8,
                        background: childCmt ? 'rgba(245,158,11,.13)' : 'rgba(148,163,184,.08)',
                        border: `1px solid ${childCmt ? 'rgba(245,158,11,.45)' : 'var(--border)'}`,
                        fontSize: 12.5,
                        lineHeight: 1.45
                      }}
                    >
                      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 3 }}>
                        <b style={{ fontSize: 11.5, color: childCmt ? 'var(--amber)' : 'var(--muted)' }}>
                          {childCmt ? `🌟 Cô nhận xét riêng về ${activeChild.name}:` : '💬 Nhận xét chung của lớp:'}
                        </b>
                        {childCmt && l.teacherCommentFull && l.teacherCommentFull !== childCmt && (
                          <button
                            className="link-btn"
                            style={{ fontSize: 11, padding: 0 }}
                            onClick={() => setShowAllCmtMap((m) => ({ ...m, [l.id]: !m[l.id] }))}
                          >
                            {showAllCmt ? 'Thu gọn' : 'Xem cả lớp'}
                          </button>
                        )}
                      </div>
                      <div>{showAllCmt || !childCmt ? l.teacherCommentFull : childCmt}</div>
                    </div>
                  )}

                  {/* Vietnamese Lesson & Homework */}
                  {l.viSummary && (
                    <div style={{ fontSize: 12.5, lineHeight: 1.5, marginBottom: 6 }}>
                      <b>Nội dung:</b> {l.viSummary}
                    </div>
                  )}
                  {l.viHomework && (
                    <div
                      style={{
                        padding: '7px 10px',
                        borderRadius: 9,
                        background: 'rgba(56,189,248,.08)',
                        border: '1px solid rgba(56,189,248,.3)',
                        fontSize: 12.5,
                        fontWeight: 700,
                        marginBottom: 6
                      }}
                    >
                      📌 BTVN: {l.viHomework}
                    </div>
                  )}
                  {l.enContent && (
                    <div style={{ marginBottom: 6 }}>
                      <button
                        className="link-btn"
                        style={{ fontSize: 11.5, padding: 0 }}
                        onClick={() => setShowEnMap((m) => ({ ...m, [l.id]: !m[l.id] }))}
                      >
                        {showEn ? '▴ Ẩn bản Tiếng Anh gốc' : '▾ Xem bản Tiếng Anh gốc'}
                      </button>
                      {showEn && (
                        <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4, lineHeight: 1.45 }}>
                          {l.enContent}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Inline Attachments (Open in Lightbox without losing scroll!) */}
                  {(l.materials || []).length > 0 && (
                    <div style={{ paddingTop: 6, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {(l.materials || []).map((m) => (
                        <div
                          key={m.id}
                          className="row"
                          style={{
                            justifyContent: 'space-between',
                            padding: '7px 9px',
                            borderRadius: 10,
                            background: 'var(--card)',
                            border: '1px solid var(--border)'
                          }}
                        >
                          <div
                            style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
                            onClick={() => setLightboxItem({ ...m, unit: l.unit, date: l.date })}
                          >
                            <div style={{ fontSize: 12.5, fontWeight: 700 }}>
                              {m.type === 'video' ? '🎬' : m.type === 'image' ? '🖼️' : '📄'} {m.title}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--muted)' }}>Chạm để xem ngay (không rời trang)</div>
                          </div>
                          {m.url && onCastMediaToTv && (
                            <button
                              className="sm cyan"
                              style={{ flexShrink: 0 }}
                              onClick={() => onCastMediaToTv(m.url, m.title)}
                            >
                              📺 {selectedTypeLabel}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {activeClass && viewMode === 'library' && (
        <div className="card compact-card">
          <div className="chips" style={{ marginBottom: 10 }}>
            {[
              ['all', 'Tất cả'],
              ['video', '🎬 Video bài học'],
              ['image', '🖼️ Ảnh & Phiếu']
            ].map(([k, lbl]) => (
              <span key={k} className={`chip ${libFilter === k ? 'active' : ''}`} onClick={() => setLibFilter(k)}>
                {lbl}
              </span>
            ))}
          </div>
          {allMaterials.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--muted)', textAlign: 'center', padding: 12 }}>
              Chưa có video / tài liệu đính kèm trong lớp này.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {allMaterials.map((m) => (
                <div
                  key={`${m.lessonId}_${m.id}`}
                  className="row"
                  style={{
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'var(--card)',
                    border: '1px solid var(--border)'
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => setLightboxItem(m)}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>
                      {m.type === 'video' ? '🎬' : m.type === 'image' ? '🖼️' : '📄'} {m.title}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                      {m.unit || 'Bài học'}{m.date ? ` • ${m.date}` : ''}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 5, flexShrink: 0 }}>
                    <button className="sm ghost" onClick={() => setLightboxItem(m)}>👁️ Xem</button>
                    {m.url && onCastMediaToTv && (
                      <button className="sm primary" onClick={() => onCastMediaToTv(m.url, m.title)}>📺 TV</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* IN-APP LIGHTBOX MODAL (View Video / Drive Image without losing scroll position!) */}
      {lightboxItem && (() => {
        const res = resolveEmbedUrl(lightboxItem.url);
        return (
          <div className="modal-backdrop" onClick={() => setLightboxItem(null)}>
            <div className="modal-card" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontSize: 14 }}>
                    {lightboxItem.type === 'video' ? '🎬' : '🖼️'} {lightboxItem.title}
                  </b>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                    {lightboxItem.unit}{lightboxItem.date ? ` • ${lightboxItem.date}` : ''}
                  </div>
                </div>
                <button className="sm ghost" onClick={() => setLightboxItem(null)}>✕ Đóng</button>
              </div>

              {res.kind === 'iframe' ? (
                <iframe
                  src={res.embedUrl}
                  title={lightboxItem.title}
                  allow="autoplay; fullscreen"
                  style={{ width: '100%', height: 320, border: '1px solid var(--border)', borderRadius: 12, background: '#000' }}
                />
              ) : res.kind === 'image' ? (
                <img src={res.embedUrl} alt={lightboxItem.title} style={{ width: '100%', maxHeight: 360, objectFit: 'contain', borderRadius: 12 }} />
              ) : res.kind === 'video' ? (
                <video src={res.embedUrl} controls style={{ width: '100%', maxHeight: 340, borderRadius: 12 }} />
              ) : (
                <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--border)', fontSize: 12.5 }}>
                  Tài liệu ngoài: <a href={lightboxItem.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--cyan)' }}>{lightboxItem.url}</a>
                </div>
              )}

              <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}>
                {lightboxItem.url ? (
                  <a
                    href={lightboxItem.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sm ghost"
                    style={{ textDecoration: 'none', padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', fontSize: 12 }}
                  >
                    Mở tab gốc ↗
                  </a>
                ) : <span />}
                {lightboxItem.url && onCastMediaToTv && (
                  <button
                    className="sm primary"
                    onClick={() => {
                      onCastMediaToTv(lightboxItem.url, lightboxItem.title);
                      setLightboxItem(null);
                    }}
                  >
                    📺 Phát lên {selectedTypeLabel}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}
