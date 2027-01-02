import React, { useEffect, useMemo, useRef, useState } from 'react';
import KidTutorPanel from './KidTutorPanel';
import { getChildRecentAttempts } from '../utils/studyTutorHelper';
import {
  buildUnifiedStudyTasks,
  extractChildComment,
  findLinkedStudyChild,
  generatePersonalAppsScript,
  getRecentClassComments,
  mergeSyncedLessons,
  parseGoogleSheetUrl,
  parsePastedSheetOrDoc,
  resolveEmbedUrl,
  splitTextByChildKeyword,
  syncClassFromGoogleUrl
} from '../utils/extraStudyHelper';
import {
  addDaysYmd,
  buildScheduledItemsFromList,
  CHILD_AVATARS,
  CHILD_COLORS,
  formatYmd,
  getItemLifecycleBadge,
  isItemActiveOnDate,
  isItemArchivedRecent,
  parseZaloHomeworkText,
  shortVnDateLabel
} from '../utils/studyHelper';

function getSourceBadge(sourceType, sheetUrl) {
  const t = sourceType || parseGoogleSheetUrl(sheetUrl).type;
  if (t === 'doc') return '📄 Doc';
  if (t === 'drive') return '📁 Drive';
  if (t === 'sheet') return '📊 Sheet';
  return '🔗 Link';
}

function renderHighlightedComment(text, keyword) {
  const segments = splitTextByChildKeyword(text, keyword);
  if (segments.length === 0) return text;
  return segments.map((seg, idx) =>
    seg.highlight ? (
      <mark
        key={idx}
        style={{
          background: 'rgba(245,158,11,.35)',
          color: '#fef08a',
          padding: '0 3px',
          borderRadius: 4,
          fontWeight: 700
        }}
      >
        {seg.text}
      </mark>
    ) : (
      <React.Fragment key={idx}>{seg.text}</React.Fragment>
    )
  );
}

export default function ExtraStudyPanel({
  extraStudy,
  onSaveExtraStudy,
  studyBoard,
  onSaveStudyBoard,
  studyChildren = [],
  kidDoneMap = {},
  tutorProgress = null,
  onRecordTutorAttempt,
  incomingSharedPhoto = null,
  onClearIncomingSharedPhoto,
  effectiveKeyPool = [],
  azureSpeechConfig = { key: '', region: 'southeastasia' },
  onOpenAiKeySettings,
  onOpenKidMode,
  onEnsureKidShareLink,
  kidShareUrl = '',
  firebaseDbUrl,
  firebaseApiKey = '',
  userEmail = '',
  familyUid,
  ntfyTopic,
  onCastMediaToTv,
  onSendCommand,
  selectedTypeLabel,
  notify
}) {
  const children = extraStudy?.children || [];
  const [selectedChildId, setSelectedChildId] = useState(() => children[0]?.id || '');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [scopeFilter, setScopeFilter] = useState('all'); // 'all' | 'school' | 'extra'
  const [viewMode, setViewMode] = useState('latest'); // 'latest' | 'library'
  const [libFilter, setLibFilter] = useState('all'); // 'all' | 'video' | 'image'
  const [showEnMap, setShowEnMap] = useState({});
  const [commentWindowDays, setCommentWindowDays] = useState(14);
  const [lightboxItem, setLightboxItem] = useState(null);

  // Drawers: '' | 'manage' | 'add_lesson' | 'paste' | 'script' | 'zalo_quick' | 'note_quick' | 'kid_hub'
  const [openDrawer, setOpenDrawer] = useState('');
  const [quickZaloText, setQuickZaloText] = useState('');
  const [quickNoteText, setQuickNoteText] = useState('');
  const [quickNoteTarget, setQuickNoteTarget] = useState('school'); // 'school' | 'extra'
  const [kidPinDraft, setKidPinDraft] = useState(() => extraStudy?.kidExitPin || '');
  const [kidLinkBusy, setKidLinkBusy] = useState(false);

  // Sync status
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState(null); // { kind: 'ok'|'warn', message }
  const autoSyncedRef = useRef(new Set());

  // Child & Class form states
  const [newChildName, setNewChildName] = useState('');
  const [newChildKeyword, setNewChildKeyword] = useState('');
  const [newChildAvatar, setNewChildAvatar] = useState('👧');
  const [newClassName, setNewClassName] = useState('');
  const [newClassUrl, setNewClassUrl] = useState('');
  const [newClassSheetName, setNewClassSheetName] = useState('');
  const [editingClassId, setEditingClassId] = useState('');
  const [editClassName, setEditClassName] = useState('');
  const [editClassUrl, setEditClassUrl] = useState('');
  const [editClassSheetName, setEditClassSheetName] = useState('');
  const [editKeywordDraft, setEditKeywordDraft] = useState('');

  // Web App URL draft for private 1-tap sync via Apps Script doGet()
  const [webAppUrlDraft, setWebAppUrlDraft] = useState(() => extraStudy?.appsScriptWebAppUrl || '');

  // Manual lesson add / edit form
  const [editingLessonId, setEditingLessonId] = useState('');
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

  // Smart Paste / File Import states
  const [pasteHtml, setPasteHtml] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [pasteSourceHint, setPasteSourceHint] = useState('');

  const activeChild = useMemo(
    () => children.find((c) => c.id === selectedChildId) || children[0] || null,
    [children, selectedChildId]
  );

  const linkedStudyChild = useMemo(
    () => findLinkedStudyChild(activeChild, studyChildren),
    [activeChild, studyChildren]
  );

  const todayYmd = formatYmd();
  const classes = activeChild?.classes || [];
  const activeClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || classes[0] || null,
    [classes, selectedClassId]
  );

  // Auto-open AI Tutor drawer when user shares a photo from Zalo / Gallery
  useEffect(() => {
    if (incomingSharedPhoto?.file) {
      setOpenDrawer('tutor');
    }
  }, [incomingSharedPhoto]);

  const unifiedTasks = useMemo(
    () =>
      buildUnifiedStudyTasks({
        studyChild: linkedStudyChild,
        extraChild: activeChild,
        todayYmd,
        maxExtraLessons: 2
      }),
    [linkedStudyChild, activeChild, todayYmd]
  );

  const schoolArchivedItems = useMemo(
    () => (linkedStudyChild?.todayItems || []).filter((it) => isItemArchivedRecent(it, todayYmd)),
    [linkedStudyChild, todayYmd]
  );

  const commit = async (updater, toastMsg) => {
    const next = structuredClone(extraStudy);
    updater(next);
    next.updatedAt = Date.now();
    await onSaveExtraStudy(next);
    if (toastMsg) notify(toastMsg);
  };

  const commitStudyBoard = async (updater, toastMsg) => {
    if (!studyBoard || !onSaveStudyBoard) return notify('Chưa kết nối dữ liệu lớp trên trường.');
    const next = structuredClone(studyBoard);
    updater(next);
    next.updatedAt = Date.now();
    await onSaveStudyBoard(next);
    if (toastMsg) notify(toastMsg);
  };

  const handleToggleSchoolItemDone = async (itemId) => {
    if (!linkedStudyChild) return;
    await commitStudyBoard((b) => {
      const sc = b.children.find((x) => x.id === linkedStudyChild.id);
      const target = sc?.todayItems.find((x) => x.id === itemId);
      if (target) target.done = !target.done;
    });
  };

  const handleToggleExtraLessonDone = async (clsId, lessonId) => {
    await commit((st) => {
      const ch = st.children.find((x) => x.id === activeChild.id);
      const cls = ch?.classes.find((x) => x.id === clsId);
      const target = cls?.lessons.find((x) => x.id === lessonId);
      if (target) target.done = !target.done;
    });
  };

  const handleSaveQuickZalo = async () => {
    if (!linkedStudyChild) return notify('Hãy liên kết hồ sơ TKB trên lớp trong ⚙️ Lớp & Link trước nhé!');
    const lines = parseZaloHomeworkText(quickZaloText);
    if (lines.length === 0) return notify('Dán tin nhắn cô giáo trước nhé!');
    const built = buildScheduledItemsFromList(lines, { mode: 'auto', source: 'zalo', time: '19:30' });
    await commitStudyBoard((b) => {
      const sc = b.children.find((x) => x.id === linkedStudyChild.id);
      if (sc) sc.todayItems.push(...built);
    }, `✅ Đã thêm ${built.length} bài Zalo trên lớp cho ${linkedStudyChild.name}!`);
    setQuickZaloText('');
    setOpenDrawer('');
  };

  const handleSaveQuickNote = async () => {
    const txt = quickNoteText.trim();
    if (!txt) return notify('Nhập nội dung ghi chú trước nhé!');
    if (quickNoteTarget === 'school') {
      if (!linkedStudyChild) return notify('Hãy liên kết hồ sơ TKB trên lớp trong ⚙️ Lớp & Link trước nhé!');
      const built = buildScheduledItemsFromList([txt], { mode: 'auto', source: 'manual', time: '19:30' });
      await commitStudyBoard((b) => {
        const sc = b.children.find((x) => x.id === linkedStudyChild.id);
        if (sc) sc.todayItems.push(...built);
      }, `🏫 Đã thêm ghi chú trên lớp cho ${linkedStudyChild.name}!`);
    } else {
      if (!activeClass) return notify('Thêm ít nhất 1 lớp học thêm trước nhé!');
      await commit((st) => {
        const ch = st.children.find((x) => x.id === activeChild.id);
        const cls = ch?.classes.find((x) => x.id === activeClass.id);
        if (!cls) return;
        const d = new Date();
        cls.lessons.unshift({
          id: `les_${Date.now()}`,
          date: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`,
          unit: 'Ghi chú học thêm',
          teacherCommentFull: '',
          childComment: '',
          viSummary: '',
          viHomework: txt,
          enContent: '',
          done: false,
          source: 'manual',
          createdAt: Date.now(),
          materials: []
        });
      }, `📚 Đã thêm ghi chú học thêm cho ${activeChild.name}!`);
    }
    setQuickNoteText('');
    setOpenDrawer('');
  };

  const resetLessonForm = () => {
    const d = new Date();
    setEditingLessonId('');
    setLesDate(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`);
    setLesUnit('');
    setLesComment('');
    setLesViSummary('');
    setLesViHomework('');
    setLesEnContent('');
    setLesMatTitle('');
    setLesMatUrl('');
    setLesMatType('video');
  };

  if (!activeChild) return null;

  const lessons = activeClass?.lessons || [];
  const recentComments = useMemo(
    () =>
      getRecentClassComments(lessons, {
        days: commentWindowDays,
        minCount: commentWindowDays === 7 ? 2 : 4
      }),
    [lessons, commentWindowDays]
  );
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

  const pastedPreview = useMemo(() => {
    if (!pasteHtml.trim() && !pasteText.trim()) return [];
    return parsePastedSheetOrDoc({
      html: pasteHtml,
      text: pasteText,
      childKeyword: activeChild.commentKeyword || activeChild.name,
      sourceHint: pasteSourceHint
    });
  }, [pasteHtml, pasteText, pasteSourceHint, activeChild.commentKeyword, activeChild.name]);

  const missingStudyChildren = useMemo(() => {
    const existingNames = new Set(children.map((c) => String(c.name || '').trim().toLowerCase()));
    const existingIds = new Set(children.map((c) => c.id));
    return (studyChildren || []).filter(
      (sc) => sc && !existingIds.has(sc.id) && !existingNames.has(String(sc.name || '').trim().toLowerCase())
    );
  }, [children, studyChildren]);

  const totalLinkedClasses = useMemo(
    () => children.reduce((acc, ch) => acc + (ch.classes || []).filter((cl) => cl.sheetUrl).length, 0),
    [children]
  );

  // Silent auto-sync once per class per session when stale (> 15 min)
  useEffect(() => {
    if (!activeClass?.id || !activeClass?.sheetUrl || syncing) return;
    if (autoSyncedRef.current.has(activeClass.id)) return;
    const isStale = !activeClass.lastSyncAt || Date.now() - activeClass.lastSyncAt > 15 * 60_000;
    if (!isStale) return;
    autoSyncedRef.current.add(activeClass.id);
    (async () => {
      try {
        const res = await syncClassFromGoogleUrl(activeClass, activeChild.commentKeyword || activeChild.name, {
          appsScriptWebAppUrl: extraStudy?.appsScriptWebAppUrl || ''
        });
        if (res.ok && res.lessons?.length > 0) {
          const merged = mergeSyncedLessons(activeClass.lessons || [], res.lessons);
          await commit((st) => {
            const ch = st.children.find((x) => x.id === activeChild.id);
            const cls = ch?.classes.find((x) => x.id === activeClass.id);
            if (cls) {
              cls.lessons = merged.lessons;
              cls.lastSyncAt = Date.now();
            }
          });
          if (merged.addedCount > 0 || merged.updatedCount > 0) {
            notify(`🔄 Tự động cập nhật ${activeClass.name}: +${merged.addedCount} mới, ${merged.updatedCount} cập nhật!`);
          }
        }
      } catch {
        // Silent background fail — user can still tap manual sync/paste
      }
    })();
  }, [activeClass?.id, activeClass?.sheetUrl]);

  const handleSyncAllClasses = async () => {
    if (totalLinkedClasses === 0) return;
    setSyncing(true);
    setSyncNotice(null);
    try {
      const next = structuredClone(extraStudy);
      let totalAdded = 0;
      let totalUpdated = 0;
      let okCount = 0;
      let failCount = 0;
      for (const ch of next.children || []) {
        for (const cls of ch.classes || []) {
          if (!cls.sheetUrl) continue;
          const res = await syncClassFromGoogleUrl(cls, ch.commentKeyword || ch.name, {
            appsScriptWebAppUrl: next.appsScriptWebAppUrl || ''
          });
          if (res.ok && res.lessons?.length > 0) {
            const merged = mergeSyncedLessons(cls.lessons || [], res.lessons);
            cls.lessons = merged.lessons;
            cls.lastSyncAt = Date.now();
            totalAdded += merged.addedCount;
            totalUpdated += merged.updatedCount;
            okCount += 1;
          } else {
            failCount += 1;
          }
        }
      }
      next.updatedAt = Date.now();
      await onSaveExtraStudy(next);
      const msg = failCount > 0
        ? `✅ Đã cập nhật ${okCount} lớp (+${totalAdded} mới, ${totalUpdated} sửa) • ${failCount} lớp cần Dán nhanh / Apps Script.`
        : `✅ Đã tự động cập nhật cả ${okCount} lớp (+${totalAdded} buổi mới, ${totalUpdated} cập nhật)!`;
      setSyncNotice({ kind: failCount > 0 && okCount === 0 ? 'warn' : 'ok', message: msg });
      notify(msg);
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncActiveClassNow = async () => {
    if (!activeClass?.sheetUrl) return;
    setSyncing(true);
    setSyncNotice(null);
    try {
      const res = await syncClassFromGoogleUrl(activeClass, activeChild.commentKeyword || activeChild.name, {
        appsScriptWebAppUrl: extraStudy?.appsScriptWebAppUrl || ''
      });
      if (!res.ok) {
        setSyncNotice({ kind: 'warn', message: res.message });
        notify('⚠️ Không đọc trực tiếp được file riêng tư — hãy dùng Dán nhanh hoặc Auto Sheet!');
        return;
      }
      if (!res.lessons || res.lessons.length === 0) {
        setSyncNotice({ kind: 'warn', message: 'Đã kết nối nhưng chưa thấy dòng bài học hợp lệ trong file.' });
        return;
      }
      const merged = mergeSyncedLessons(activeClass.lessons || [], res.lessons);
      await commit((st) => {
        const ch = st.children.find((x) => x.id === activeChild.id);
        const cls = ch?.classes.find((x) => x.id === activeClass.id);
        if (cls) {
          cls.lessons = merged.lessons;
          cls.lastSyncAt = Date.now();
        }
      });
      const modeLabel = res.mode === 'apps_script' ? 'Apps Script' : res.mode.includes('doc') ? 'Google Doc' : 'Google Sheet';
      const msg = `✅ Đã cập nhật từ ${modeLabel}: +${merged.addedCount} buổi mới, ${merged.updatedCount} cập nhật!`;
      setSyncNotice({ kind: 'ok', message: msg });
      notify(msg);
    } finally {
      setSyncing(false);
    }
  };

  const handleApplyPastedLessons = async () => {
    if (!activeClass) return notify('Thêm ít nhất 1 lớp học thêm trước nhé!');
    if (pastedPreview.length === 0) return notify('Chưa nhận diện được bài học nào — hãy dán bảng hoặc nội dung có ngày/bài!');
    const merged = mergeSyncedLessons(activeClass.lessons || [], pastedPreview);
    await commit((st) => {
      const ch = st.children.find((x) => x.id === activeChild.id);
      const cls = ch?.classes.find((x) => x.id === activeClass.id);
      if (cls) {
        cls.lessons = merged.lessons;
        cls.lastSyncAt = Date.now();
      }
    }, `✅ Đã nhập ${pastedPreview.length} buổi (+${merged.addedCount} mới, ${merged.updatedCount} cập nhật)!`);
    setPasteHtml('');
    setPasteText('');
    setPasteSourceHint('');
    setSyncNotice(null);
    setOpenDrawer('');
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const name = String(file.name || '').toLowerCase();
      if (name.endsWith('.html') || name.endsWith('.htm')) {
        setPasteHtml(content);
        setPasteText('');
        setPasteSourceHint('');
      } else if (name.endsWith('.csv')) {
        setPasteHtml('');
        setPasteText(content);
        setPasteSourceHint('csv');
      } else {
        setPasteHtml('');
        setPasteText(content);
        setPasteSourceHint('');
      }
      notify(`📂 Đã đọc file "${file.name}" — kiểm tra xem trước bên dưới rồi bấm Cập nhật!`);
    } catch {
      notify('⚠️ Không đọc được file này.');
    } finally {
      e.target.value = '';
    }
  };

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

  const handleSyncChildrenFromTkb = async () => {
    if (missingStudyChildren.length === 0) return;
    await commit((st) => {
      for (const sc of missingStudyChildren) {
        st.children.push({
          id: sc.id,
          name: sc.name,
          avatar: sc.avatar || '👧',
          color: sc.color || CHILD_COLORS[st.children.length % CHILD_COLORS.length],
          commentKeyword: sc.name,
          classes: []
        });
      }
    }, `✅ Đã đồng bộ thêm ${missingStudyChildren.length} bé từ TKB!`);
  };

  const handleAddClassForChild = async () => {
    const name = newClassName.trim();
    const url = newClassUrl.trim();
    if (!name) return notify('Nhập tên lớp học thêm (vd: Tiếng Anh Lớp 2A)');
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
          sheetName: newClassSheetName.trim(),
          sourceType: parsed.type || 'sheet',
          lastSyncAt: 0,
          lessons: []
        });
      }
    }, `✅ Đã thêm lớp "${name}" cho ${activeChild.name}!`);
    setSelectedClassId(id);
    setNewClassName('');
    setNewClassUrl('');
    setNewClassSheetName('');
  };

  const handleSaveEditClass = async (clsId) => {
    const name = editClassName.trim();
    if (!name) return notify('Tên lớp không được để trống!');
    const parsed = parseGoogleSheetUrl(editClassUrl.trim());
    await commit((st) => {
      const ch = st.children.find((x) => x.id === activeChild.id);
      const cls = ch?.classes.find((x) => x.id === clsId);
      if (cls) {
        cls.name = name;
        cls.sheetUrl = parsed.cleanUrl;
        cls.sheetGid = parsed.gid || '';
        cls.sheetName = editClassSheetName.trim();
        cls.sourceType = parsed.type || 'sheet';
      }
    }, '✅ Đã cập nhật thông tin lớp & link!');
    setEditingClassId('');
    setEditClassSheetName('');
  };

  const handleOpenEditLesson = (lesson) => {
    setEditingLessonId(lesson.id);
    setLesDate(lesson.date || '');
    setLesUnit(lesson.unit || '');
    setLesComment(lesson.teacherCommentFull || lesson.childComment || '');
    setLesViSummary(lesson.viSummary || '');
    setLesViHomework(lesson.viHomework || '');
    setLesEnContent(lesson.enContent || '');
    const firstMat = (lesson.materials || [])[0];
    setLesMatTitle(firstMat?.title || '');
    setLesMatUrl(firstMat?.url || '');
    setLesMatType(firstMat?.type || 'video');
    setOpenDrawer('add_lesson');
  };

  const handleSaveLessonManual = async () => {
    if (!activeClass) return notify('Thêm ít nhất 1 lớp học thêm trước nhé!');
    if (!lesViHomework.trim() && !lesViSummary.trim() && !lesComment.trim() && !lesMatUrl.trim()) {
      return notify('Nhập nội dung dặn dò hoặc link video/tài liệu!');
    }
    const childCmt = extractChildComment(lesComment.trim(), activeChild.commentKeyword || activeChild.name);
    await commit((st) => {
      const ch = st.children.find((x) => x.id === activeChild.id);
      const cls = ch?.classes.find((x) => x.id === activeClass.id);
      if (!cls) return;

      if (editingLessonId) {
        const target = cls.lessons.find((x) => x.id === editingLessonId);
        if (target) {
          target.date = lesDate.trim() || target.date;
          target.unit = lesUnit.trim() || 'Buổi học';
          target.teacherCommentFull = lesComment.trim();
          target.childComment = childCmt;
          target.viSummary = lesViSummary.trim();
          target.viHomework = lesViHomework.trim();
          target.enContent = lesEnContent.trim();
          if (lesMatUrl.trim()) {
            const restMats = (target.materials || []).slice(1);
            target.materials = [
              {
                id: target.materials?.[0]?.id || `m_${Date.now()}`,
                type: lesMatType,
                title: lesMatTitle.trim() || (lesMatType === 'video' ? 'Video bài học' : 'Tài liệu đính kèm'),
                url: lesMatUrl.trim(),
                desc: lesUnit.trim()
              },
              ...restMats
            ];
          }
        }
      } else {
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
          source: 'manual',
          createdAt: Date.now(),
          materials: mats
        });
      }
    }, editingLessonId ? '✅ Đã cập nhật buổi học!' : `📝 Đã thêm dặn dò mới cho ${activeChild.name}!`);
    resetLessonForm();
    setOpenDrawer('');
  };

  const generatedScript = useMemo(
    () =>
      generatePersonalAppsScript({
        firebaseDbUrl,
        firebaseApiKey,
        userEmail,
        familyUid,
        ntfyTopic,
        children
      }),
    [firebaseDbUrl, firebaseApiKey, userEmail, familyUid, ntfyTopic, children]
  );

  return (
    <>
      {/* 1. Per-child Switcher Pills */}
      <div className="study-child-pills">
        {children.map((c) => {
          const act = c.id === activeChild.id;
          const sc = findLinkedStudyChild(c, studyChildren);
          const scCount = sc ? (sc.todayItems || []).filter((it) => isItemActiveOnDate(it, todayYmd)).length : 0;
          const totalLes = (c.classes || []).reduce((acc, cl) => acc + (cl.lessons || []).length, 0);
          const badgeNum = scCount > 0 ? scCount : totalLes;
          return (
            <button
              key={c.id}
              type="button"
              className={`study-pill ${act ? 'active' : ''}`}
              style={act ? { background: c.color, borderColor: c.color, color: '#fff' } : undefined}
              onClick={() => {
                setSelectedChildId(c.id);
                setSelectedClassId('');
                setSyncNotice(null);
                setEditKeywordDraft(c.commentKeyword || c.name || '');
              }}
            >
              <span>{c.avatar}</span>
              <span>{c.name}{sc && sc.name.toLowerCase() !== c.name.toLowerCase() ? ` (${sc.name})` : ''}</span>
              <span className="study-pill-count">{badgeNum}</span>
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
          ⚙️ Lớp &amp; Link
        </button>
      </div>

      {/* 2. Per-Child Class Selector + Refined Hero Card + Action Toolbar */}
      <div className="study-hero-card" style={{ borderLeft: `4px solid ${activeChild.color}` }}>
        <div className="study-hero-top">
          <div className="study-avatar-badge" style={{ background: activeChild.color || '#0284c7' }}>
            {activeChild.avatar}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b style={{ fontSize: 16, display: 'block', lineHeight: 1.2 }}>
              {activeChild.name}
              {linkedStudyChild?.grade ? <span className="badge" style={{ marginLeft: 6, fontSize: 10.5 }}>{linkedStudyChild.grade}</span> : null}
            </b>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
              Tô sáng tên: <b style={{ color: 'var(--amber)' }}>"{activeChild.commentKeyword || activeChild.name}"</b>
              {activeClass?.lastSyncAt > 0 && (
                <span> • Đồng bộ {new Date(activeClass.lastSyncAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</span>
              )}
            </div>
          </div>
        </div>

        {/* 3 Compact Parent KPI Pills */}
        {(() => {
          const allToday = unifiedTasks.all || [];
          const doneToday = allToday.filter((t) => {
            const k = t.sourceKind === 'school' ? `school_${t.id}` : `extra_${t.classId}_${t.lessonId}`;
            return Boolean(t.done || kidDoneMap?.[k]);
          }).length;
          const latestAtt = getChildRecentAttempts(tutorProgress, activeChild.id, 1)[0] || null;
          return (
            <div className="study-kpi-row">
              <div className="study-kpi-pill">
                <small>✅ Hôm nay</small>
                <b>{doneToday}/{allToday.length} bài</b>
              </div>
              <div className="study-kpi-pill">
                <small>🧠 Điểm AI mới</small>
                <b style={{ color: latestAtt ? (latestAtt.score10 >= 7.5 ? 'var(--green)' : 'var(--amber)') : 'var(--muted)' }}>
                  {latestAtt ? `${latestAtt.score10}/10` : 'Chưa chấm'}
                </b>
              </div>
              <div className="study-kpi-pill">
                <small>📚 Lớp liên kết</small>
                <b>{classes.length} lớp</b>
              </div>
            </div>
          );
        })()}

        {/* Decluttered 4-button primary toolbar */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 5, marginBottom: 8 }}>
          <button
            type="button"
            className="sm cyan"
            style={{ padding: '8px 4px', fontSize: 12, justifyContent: 'center', whiteSpace: 'nowrap' }}
            disabled={syncing || (!activeClass?.sheetUrl && totalLinkedClasses === 0)}
            onClick={() => (totalLinkedClasses > 1 ? handleSyncAllClasses() : handleSyncActiveClassNow())}
          >
            {syncing ? '⏳ Tải...' : '🔄 Cập nhật'}
          </button>
          <button
            type="button"
            className={`sm ${openDrawer === 'tutor' ? 'primary' : 'cyan'}`}
            style={{ padding: '8px 4px', fontSize: 12, justifyContent: 'center', whiteSpace: 'nowrap' }}
            title="AI ra bài, chấm bài viết, chụp/chọn ảnh vở & luyện nghe nói"
            onClick={() => setOpenDrawer(openDrawer === 'tutor' ? '' : 'tutor')}
          >
            🧠 Chấm AI
          </button>
          <button
            type="button"
            className={`sm ${['add_hub', 'zalo_quick', 'note_quick', 'paste', 'add_lesson'].includes(openDrawer) ? 'primary' : 'amber'}`}
            style={{ padding: '8px 4px', fontSize: 12, justifyContent: 'center', whiteSpace: 'nowrap' }}
            onClick={() => setOpenDrawer(openDrawer === 'add_hub' ? '' : 'add_hub')}
          >
            ＋ Thêm bài ▾
          </button>
          <button
            type="button"
            className={`sm ${['more_menu', 'kid_hub', 'manage', 'script'].includes(openDrawer) ? 'primary' : 'ghost'}`}
            style={{ padding: '8px 4px', fontSize: 12, justifyContent: 'center', whiteSpace: 'nowrap' }}
            onClick={() => setOpenDrawer(openDrawer === 'more_menu' ? '' : 'more_menu')}
          >
            ⋯ Khác ▾
          </button>
        </div>

        {/* Compact Add Hub Drawer */}
        {openDrawer === 'add_hub' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8, padding: 8, borderRadius: 10, background: 'rgba(245,158,11,.08)', border: '1px solid rgba(245,158,11,.35)' }}>
            <button type="button" className="sm ok" style={{ justifyContent: 'flex-start', padding: '9px 10px' }} onClick={() => setOpenDrawer('zalo_quick')}>
              💬 Dán Zalo cô
            </button>
            <button type="button" className="sm ghost" style={{ justifyContent: 'flex-start', padding: '9px 10px' }} onClick={() => setOpenDrawer('note_quick')}>
              ＋ Ghi chú nhanh
            </button>
            <button type="button" className="sm amber" style={{ justifyContent: 'flex-start', padding: '9px 10px' }} onClick={() => setOpenDrawer('paste')}>
              📋 Dán Sheet / Doc
            </button>
            <button type="button" className="sm cyan" style={{ justifyContent: 'flex-start', padding: '9px 10px' }} onClick={() => setOpenDrawer('add_lesson')}>
              📝 Tạo buổi mới
            </button>
          </div>
        )}

        {/* Compact Overflow Menu Drawer */}
        {openDrawer === 'more_menu' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8, padding: 8, borderRadius: 10, background: 'rgba(56,189,248,.07)', border: '1px solid rgba(56,189,248,.3)' }}>
            <button
              type="button"
              className="sm cyan"
              style={{ justifyContent: 'flex-start', padding: '9px 10px' }}
              onClick={() => {
                setKidPinDraft(extraStudy?.kidExitPin || '');
                setOpenDrawer('kid_hub');
              }}
            >
              🎓 Trang trẻ (Tablet)
            </button>
            {onSendCommand && (
              <button
                type="button"
                className="sm ok"
                style={{ justifyContent: 'flex-start', padding: '9px 10px' }}
                onClick={() => {
                  onSendCommand({ type: 'SHOW_STUDY_BOARD' });
                  setOpenDrawer('');
                  notify(`📺 Đang chiếu bảng học tập lên ${selectedTypeLabel}!`);
                }}
              >
                📺 Chiếu TV
              </button>
            )}
            <button type="button" className="sm ghost" style={{ justifyContent: 'flex-start', padding: '9px 10px' }} onClick={() => setOpenDrawer('manage')}>
              ⚙️ Lớp &amp; Link Sheet
            </button>
            <button
              type="button"
              className="sm ghost"
              style={{ justifyContent: 'flex-start', padding: '9px 10px' }}
              onClick={() => {
                setWebAppUrlDraft(extraStudy?.appsScriptWebAppUrl || '');
                setOpenDrawer('script');
              }}
            >
              🔗 Auto Sheet 24/7
            </button>
          </div>
        )}

        {/* Live sync feedback banner */}
        {syncNotice && (
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 10,
              marginBottom: 8,
              fontSize: 12,
              lineHeight: 1.45,
              background: syncNotice.kind === 'ok' ? 'rgba(34,197,94,.12)' : 'rgba(245,158,11,.14)',
              border: `1px solid ${syncNotice.kind === 'ok' ? 'rgba(34,197,94,.45)' : 'rgba(245,158,11,.45)'}`,
              color: syncNotice.kind === 'ok' ? 'var(--accent-green-text)' : 'var(--accent-amber-text)'
            }}
          >
            <div>{syncNotice.message}</div>
            {syncNotice.kind === 'warn' && (
              <div className="row" style={{ gap: 6, marginTop: 6 }}>
                <button className="sm amber" style={{ padding: '4px 8px', fontSize: 11.5 }} onClick={() => setOpenDrawer('paste')}>
                  📋 Dán nhanh (5s)
                </button>
                <button className="sm cyan" style={{ padding: '4px 8px', fontSize: 11.5 }} onClick={() => setOpenDrawer('script')}>
                  🔗 Cài Auto 24/7
                </button>
                <button className="sm ghost" style={{ padding: '4px 8px', fontSize: 11.5 }} onClick={() => setSyncNotice(null)}>
                  Đóng
                </button>
              </div>
            )}
          </div>
        )}

        {/* 3-mode Scope Switch: All (Unified) | School | Extra */}
        <div className="seg-3" style={{ marginBottom: 8 }}>
          <button
            type="button"
            className={`seg-btn ${scopeFilter === 'all' ? 'active' : ''}`}
            onClick={() => setScopeFilter('all')}
          >
            📋 Tất cả ({unifiedTasks.all.length})
          </button>
          <button
            type="button"
            className={`seg-btn ${scopeFilter === 'school' ? 'active' : ''}`}
            onClick={() => setScopeFilter('school')}
          >
            🏫 Trên lớp ({unifiedTasks.school.length})
          </button>
          <button
            type="button"
            className={`seg-btn ${scopeFilter === 'extra' ? 'active' : ''}`}
            onClick={() => setScopeFilter('extra')}
          >
            📚 Học thêm ({lessons.length})
          </button>
        </div>

        {/* Classes pills for this child (shown in All & Extra modes) */}
        {scopeFilter !== 'school' && (classes.length > 0 ? (
          <div className="chips" style={{ marginBottom: 8 }}>
            {classes.map((cls) => (
              <span
                key={cls.id}
                className={`chip ${activeClass?.id === cls.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedClassId(cls.id);
                  setSyncNotice(null);
                }}
              >
                {getSourceBadge(cls.sourceType, cls.sheetUrl).split(' ')[0]} {cls.name} ({(cls.lessons || []).length})
              </span>
            ))}
          </div>
        ) : (
          <div style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(56,189,248,.1)', border: '1px dashed rgba(56,189,248,.45)', fontSize: 12, marginBottom: 8 }}>
            Chưa gắn lớp học thêm nào cho <b>{activeChild.name}</b>. Bấm <b>⚙️ Lớp &amp; Link</b> để dán link Google Sheet hoặc Google Doc riêng của lớp.
          </div>
        ))}

        {/* Latest vs Library View Switch (Extra mode) */}
        {scopeFilter === 'extra' && activeClass && (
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

      {/* DRAWER: AI Study Tutor & Grading */}
      {openDrawer === 'tutor' && (
        <div className="card compact-card" style={{ borderColor: 'rgba(139,92,246,.55)' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <b style={{ fontSize: 14 }}>🧠 Luyện tập &amp; Chấm bài AI — {activeChild.name}</b>
            <button className="sm ghost" onClick={() => setOpenDrawer('')}>✕</button>
          </div>
          <KidTutorPanel
            extraChild={activeChild}
            studyChild={linkedStudyChild}
            allExtraChildren={children}
            allStudyChildren={studyChildren}
            incomingSharedPhoto={incomingSharedPhoto}
            onClearIncomingSharedPhoto={onClearIncomingSharedPhoto}
            tutorProgress={tutorProgress}
            onRecordAttempt={onRecordTutorAttempt}
            effectiveKeyPool={effectiveKeyPool}
            azureSpeechConfig={azureSpeechConfig}
            isKidView={false}
            onOpenAiKeySettings={onOpenAiKeySettings}
            notify={notify}
          />
        </div>
      )}

      {/* DRAWER: Quick Zalo Paste (School Homework) */}
      {openDrawer === 'zalo_quick' && (
        <div className="card compact-card" style={{ borderColor: 'rgba(34,197,94,.55)' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <b style={{ fontSize: 14, color: 'var(--accent-green-text)' }}>
              💬 Dán Zalo cô trên lớp ({linkedStudyChild ? `${linkedStudyChild.name} • ${linkedStudyChild.grade || 'Chính khóa'}` : 'Chưa liên kết'})
            </b>
            <button className="sm ghost" onClick={() => setOpenDrawer('')}>✕</button>
          </div>
          {!linkedStudyChild ? (
            <div style={{ fontSize: 12, color: 'var(--amber)' }}>
              Vào <b>⚙️ Lớp &amp; Link</b> để liên kết <b>{activeChild.name}</b> với hồ sơ TKB trên lớp trước nhé.
            </div>
          ) : (
            <>
              <textarea
                rows={3}
                placeholder="Dán tin nhắn cô giáo chủ nhiệm từ Zalo (mỗi dòng 1 bài, tự hẹn ngày giữ bài)..."
                value={quickZaloText}
                onChange={(e) => setQuickZaloText(e.target.value)}
                style={{ width: '100%', marginBottom: 8, fontSize: 12.5 }}
              />
              <button className="ok" style={{ width: '100%' }} onClick={handleSaveQuickZalo}>
                ✅ Thêm vào lời dặn trên lớp của {linkedStudyChild.name}
              </button>
            </>
          )}
        </div>
      )}

      {/* DRAWER: Quick 1-line Note (School or Extra) */}
      {openDrawer === 'note_quick' && (
        <div className="card compact-card" style={{ borderColor: 'rgba(56,189,248,.55)' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <b style={{ fontSize: 14 }}>＋ Ghi chú nhanh cho {activeChild.name}</b>
            <button className="sm ghost" onClick={() => setOpenDrawer('')}>✕</button>
          </div>
          <div className="seg-2" style={{ marginBottom: 8 }}>
            <button type="button" className={`seg-btn ${quickNoteTarget === 'school' ? 'active' : ''}`} onClick={() => setQuickNoteTarget('school')}>
              🏫 Trên lớp {linkedStudyChild ? `(${linkedStudyChild.name})` : ''}
            </button>
            <button type="button" className={`seg-btn ${quickNoteTarget === 'extra' ? 'active' : ''}`} onClick={() => setQuickNoteTarget('extra')}>
              📚 Học thêm {activeClass ? `(${activeClass.name})` : ''}
            </button>
          </div>
          <input
            placeholder="VD: Ôn lại bảng chữ cái, mang bút màu..."
            value={quickNoteText}
            onChange={(e) => setQuickNoteText(e.target.value)}
            style={{ width: '100%', marginBottom: 8, fontSize: 13 }}
          />
          <button className="primary" style={{ width: '100%' }} onClick={handleSaveQuickNote}>
            💾 Lưu ghi chú
          </button>
        </div>
      )}

      {/* DRAWER: Kid Study Hub (Independent Tablet / iPad Learning Page) */}
      {openDrawer === 'kid_hub' && (
        <div className="card compact-card" style={{ borderColor: 'rgba(56,189,248,.65)', background: 'rgba(14,165,233,.07)' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <b style={{ fontSize: 14, color: 'var(--cyan)' }}>🎓 Góc Học Tập độc lập cho Trẻ (Tablet / iPad)</b>
            <button className="sm ghost" onClick={() => setOpenDrawer('')}>✕</button>
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5, marginBottom: 8 }}>
            Trang học tập <b>chỉ gồm Lịch + Lời dặn + Tích xong + Video nghe/nói (Sandbox)</b> — không có mật khẩu bố mẹ, không có nút mở khóa TV hay cài đặt.
          </div>
          <div className="row" style={{ gap: 6, marginBottom: 8 }}>
            <button
              className="sm primary"
              style={{ flex: 1 }}
              disabled={kidLinkBusy}
              onClick={async () => {
                if (!onEnsureKidShareLink) return;
                setKidLinkBusy(true);
                try {
                  const url = await onEnsureKidShareLink();
                  if (url) {
                    try {
                      await navigator.clipboard.writeText(url);
                      notify('✅ Đã tạo & copy link Góc Học Tập cho Tablet/iPad!');
                    } catch {
                      notify('✅ Đã tạo link — copy từ ô bên dưới nhé!');
                    }
                  }
                } finally {
                  setKidLinkBusy(false);
                }
              }}
            >
              {kidLinkBusy ? '⏳ Đang tạo...' : '🔗 Tạo & Copy link Tablet/iPad'}
            </button>
            {onOpenKidMode && (
              <button className="sm ok" onClick={onOpenKidMode}>
                🎓 Mở ngay
              </button>
            )}
          </div>
          {kidShareUrl && (
            <input
              readOnly
              value={kidShareUrl}
              onClick={(e) => e.currentTarget.select()}
              style={{ width: '100%', fontSize: 11, fontFamily: 'monospace', marginBottom: 8 }}
            />
          )}
          <div className="row" style={{ gap: 6 }}>
            <input
              placeholder="PIN 4 số thoát về Bố/Mẹ (tùy chọn)"
              value={kidPinDraft}
              onChange={(e) => setKidPinDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
              style={{ flex: 1, fontSize: 12 }}
            />
            <button
              className="sm ghost"
              onClick={() =>
                commit((st) => {
                  st.kidExitPin = kidPinDraft.trim();
                }, kidPinDraft.trim() ? '🔒 Đã lưu PIN thoát Góc Học Tập!' : 'Đã gỡ PIN thoát Góc Học Tập')
              }
            >
              Lưu PIN
            </button>
          </div>
        </div>
      )}

      {/* DRAWER: Smart Paste / File Import from Google Sheet or Google Doc */}
      {openDrawer === 'paste' && (
        <div className="card compact-card" style={{ borderColor: 'rgba(245,158,11,.55)' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <b style={{ fontSize: 14, color: 'var(--accent-amber-text)' }}>
              📋 Cập nhật nhanh từ Google Sheet / Google Doc ({activeClass?.name || activeChild.name})
            </b>
            <button className="sm ghost" onClick={() => setOpenDrawer('')}>✕</button>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.45, marginBottom: 8 }}>
            Dùng tốt nhất cho cả file <b>Chỉ xem / chia sẻ riêng email</b>: Mở Sheet hoặc Doc của cô → <b>Ctrl+A / Ctrl+C</b> rồi dán vào ô dưới (giữ nguyên đủ link video/tài liệu &amp; không làm mất dấu ✅ Đã xong!):
          </div>

          <div
            contentEditable
            suppressContentEditableWarning
            onPaste={(e) => {
              e.preventDefault();
              const html = e.clipboardData.getData('text/html') || '';
              const text = e.clipboardData.getData('text/plain') || '';
              setPasteHtml(html);
              setPasteText(text);
              setPasteSourceHint('');
            }}
            style={{
              minHeight: 74,
              maxHeight: 130,
              overflowY: 'auto',
              padding: '9px 10px',
              borderRadius: 10,
              border: '1.5px dashed rgba(245,158,11,.55)',
              background: 'rgba(15,23,42,.45)',
              fontSize: 12,
              color: 'var(--muted)',
              marginBottom: 8
            }}
          >
            {pasteHtml || pasteText
              ? `✓ Đã nhận nội dung dán (${pasteHtml ? 'giữ nguyên định dạng & hyperlink' : 'văn bản thuần'}) — xem trước ${pastedPreview.length} buổi bên dưới.`
              : '👆 Chạm vào đây và bấm Dán (Ctrl+V) bảng Google Sheet hoặc nội dung Google Doc...'}
          </div>

          <textarea
            rows={3}
            placeholder="Hoặc dán trực tiếp văn bản/CSV/TSV vào đây..."
            value={pasteText}
            onChange={(e) => {
              setPasteHtml('');
              setPasteText(e.target.value);
              setPasteSourceHint('');
            }}
            style={{ width: '100%', marginBottom: 8, fontSize: 12 }}
          />

          <div className="row" style={{ gap: 6, marginBottom: 8, justifyContent: 'space-between' }}>
            <label className="chip active" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              📂 Nhập file .csv / .html / .txt
              <input type="file" accept=".csv,.tsv,.html,.htm,.txt" onChange={handleImportFile} style={{ display: 'none' }} />
            </label>
            {(pasteHtml || pasteText) && (
              <button
                className="sm ghost"
                onClick={() => {
                  setPasteHtml('');
                  setPasteText('');
                  setPasteSourceHint('');
                }}
              >
                Xóa nội dung dán
              </button>
            )}
          </div>

          {pastedPreview.length > 0 && (
            <div className="schedule-box" style={{ marginBottom: 8 }}>
              <b style={{ fontSize: 12.5, display: 'block', marginBottom: 6, color: 'var(--accent-green-text)' }}>
                ✨ Xem trước nhận diện ({pastedPreview.length} buổi học — mới nhất lên đầu):
              </b>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 200, overflowY: 'auto' }}>
                {pastedPreview.slice(0, 6).map((l, i) => (
                  <div key={i} style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--border)', fontSize: 11.5 }}>
                    <div className="row" style={{ gap: 5 }}>
                      {l.date && <span className="badge live">{l.date}</span>}
                      <b>{l.unit}</b>
                      {l.childComment && <span className="badge amber">🌟 Có nhắc {activeChild.name}</span>}
                      {(l.materials || []).length > 0 && <span className="badge">{l.materials.length} link</span>}
                    </div>
                    {l.viHomework && <div style={{ marginTop: 3, color: 'var(--cyan)' }}>📌 BTVN: {l.viHomework.slice(0, 90)}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            className="primary"
            style={{ width: '100%' }}
            disabled={pastedPreview.length === 0 || !activeClass}
            onClick={handleApplyPastedLessons}
          >
            ✅ Cập nhật {pastedPreview.length > 0 ? `${pastedPreview.length} buổi` : ''} vào {activeClass?.name || 'lớp'}
          </button>
        </div>
      )}

      {/* DRAWER A: Manage Children & Per-Child Google Sheet / Doc Links */}
      {openDrawer === 'manage' && (
        <div className="card compact-card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <b style={{ fontSize: 14 }}>⚙️ Quản lý lớp &amp; link Google Sheet/Doc cho {activeChild.avatar} {activeChild.name}</b>
            <button className="sm ghost" onClick={() => setOpenDrawer('')}>✕</button>
          </div>

          <div className="row" style={{ gap: 6, marginBottom: 8 }}>
            <input
              value={editKeywordDraft}
              onChange={(e) => setEditKeywordDraft(e.target.value)}
              placeholder="Tên con, tên viết tắt (vd: Minh Khôi, Khôi)"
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

          {studyChildren.length > 0 && (
            <div className="row" style={{ gap: 6, marginBottom: 10 }}>
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>🔗 Gắn hồ sơ TKB trên lớp:</span>
              <select
                value={activeChild.linkedStudyChildId || linkedStudyChild?.id || ''}
                onChange={(e) =>
                  commit((st) => {
                    const ch = st.children.find((x) => x.id === activeChild.id);
                    if (ch) ch.linkedStudyChildId = e.target.value;
                  }, '✅ Đã liên kết hồ sơ Trên lớp & Học thêm!')
                }
                style={{ flex: 1, fontSize: 12 }}
              >
                <option value="">-- Chưa liên kết --</option>
                {studyChildren.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.avatar} {sc.name}{sc.grade ? ` (${sc.grade})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {classes.map((cls) => {
            const isEditing = editingClassId === cls.id;
            return (
              <div key={cls.id} className="study-item-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                {isEditing ? (
                  <>
                    <input
                      value={editClassName}
                      onChange={(e) => setEditClassName(e.target.value)}
                      placeholder="Tên lớp"
                      style={{ width: '100%', fontSize: 12.5 }}
                    />
                    <input
                      value={editClassUrl}
                      onChange={(e) => setEditClassUrl(e.target.value)}
                      placeholder="Link Google Sheet (#gid=...) hoặc Google Doc"
                      style={{ width: '100%', fontSize: 11.5, fontFamily: 'monospace' }}
                    />
                    <input
                      value={editClassSheetName}
                      onChange={(e) => setEditClassSheetName(e.target.value)}
                      placeholder="Tên tab Sheet (tùy chọn cho file .XLSX, vd: Lớp 2A)"
                      style={{ width: '100%', fontSize: 11.5 }}
                    />
                    <div className="row" style={{ gap: 5, justifyContent: 'flex-end' }}>
                      <button className="sm ghost" onClick={() => setEditingClassId('')}>Hủy</button>
                      <button className="sm primary" onClick={() => handleSaveEditClass(cls.id)}>💾 Lưu link</button>
                    </div>
                  </>
                ) : (
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', width: '100%' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="row" style={{ gap: 6 }}>
                        <b style={{ fontSize: 13 }}>{cls.name}</b>
                        <span className="badge">{getSourceBadge(cls.sourceType, cls.sheetUrl)}</span>
                      </div>
                      {cls.sheetUrl ? (
                        <div style={{ fontSize: 11, color: 'var(--cyan)', wordBreak: 'break-all', marginTop: 2 }}>
                          🔗 {cls.sheetUrl.slice(0, 72)}{cls.sheetUrl.length > 72 ? '...' : ''}
                          {cls.sheetName && <span> (tab: {cls.sheetName})</span>}
                          {!cls.sheetName && cls.sheetGid && <span> (gid={cls.sheetGid})</span>}
                        </div>
                      ) : (
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>Nhập thủ công (chưa dán link Sheet/Doc)</div>
                      )}
                    </div>
                    <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                      <button
                        className="sm ghost"
                        onClick={() => {
                          setEditingClassId(cls.id);
                          setEditClassName(cls.name);
                          setEditClassUrl(cls.sheetUrl || '');
                          setEditClassSheetName(cls.sheetName || '');
                        }}
                      >
                        ✏️
                      </button>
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
                  </div>
                )}
              </div>
            );
          })}

          <div className="schedule-box" style={{ marginTop: 8, marginBottom: 10 }}>
            <b style={{ fontSize: 12.5, display: 'block', marginBottom: 6 }}>➕ Gắn thêm lớp học thêm &amp; link Google Sheet / Doc</b>
            <input
              placeholder="Tên lớp (vd: Tiếng Anh Lớp 2A)"
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              style={{ width: '100%', marginBottom: 6, fontSize: 12.5 }}
            />
            <input
              placeholder="Dán link Google Sheet đúng tab (#gid=...) hoặc Google Doc"
              value={newClassUrl}
              onChange={(e) => setNewClassUrl(e.target.value)}
              style={{ width: '100%', marginBottom: 6, fontSize: 12, fontFamily: 'monospace' }}
            />
            <input
              placeholder="Tên tab Sheet (tùy chọn cho file .XLSX, vd: Lớp 2A)"
              value={newClassSheetName}
              onChange={(e) => setNewClassSheetName(e.target.value)}
              style={{ width: '100%', marginBottom: 6, fontSize: 12 }}
            />
            <button className="sm primary" style={{ width: '100%' }} onClick={handleAddClassForChild}>
              ＋ Thêm lớp cho {activeChild.name}
            </button>
          </div>

          <div style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
              <b style={{ fontSize: 12.5 }}>👶 Hồ sơ cháu khác</b>
              {missingStudyChildren.length > 0 && (
                <button className="sm cyan" style={{ padding: '3px 8px', fontSize: 11.5 }} onClick={handleSyncChildrenFromTkb}>
                  🔄 Đồng bộ {missingStudyChildren.length} bé từ TKB
                </button>
              )}
            </div>
            <div className="row" style={{ gap: 5 }}>
              <select value={newChildAvatar} onChange={(e) => setNewChildAvatar(e.target.value)} style={{ width: 54 }}>
                {CHILD_AVATARS.map((em) => <option key={em} value={em}>{em}</option>)}
              </select>
              <input placeholder="Tên cháu (vd: Khôi)" value={newChildName} onChange={(e) => setNewChildName(e.target.value)} style={{ flex: 1, minWidth: 90 }} />
              <input placeholder="Tên lọc nhận xét" value={newChildKeyword} onChange={(e) => setNewChildKeyword(e.target.value)} style={{ width: 110 }} />
              <button className="sm ok" onClick={handleAddChild}>+ Thêm</button>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER B: Add or Edit Lesson Manually */}
      {openDrawer === 'add_lesson' && (
        <div className="card compact-card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <b style={{ fontSize: 14 }}>
              {editingLessonId ? `✏️ Sửa buổi học (${activeClass?.name || activeChild.name})` : `📝 Thêm buổi học mới (${activeClass?.name || activeChild.name})`}
            </b>
            <button className="sm ghost" onClick={() => { resetLessonForm(); setOpenDrawer(''); }}>✕</button>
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
          <button className="primary" style={{ width: '100%' }} onClick={handleSaveLessonManual}>
            💾 {editingLessonId ? 'Lưu chỉnh sửa buổi học' : 'Lưu thông báo & Đồng bộ Bố/Mẹ'}
          </button>
        </div>
      )}

      {/* DRAWER C: 0 VND Google Apps Script Auto-Sync Kit (Sheet + .XLSX + Doc + Web App) */}
      {openDrawer === 'script' && (
        <div className="card compact-card" style={{ borderColor: 'rgba(56,189,248,.55)' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <b style={{ fontSize: 14, color: 'var(--cyan)' }}>🔗 Auto đồng bộ Sheet / .XLSX / Google Doc 24/7 (0 VNĐ)</b>
            <button className="sm ghost" onClick={() => setOpenDrawer('')}>✕</button>
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5, marginBottom: 8 }}>
            ✨ <b>Google Sheet mở quyền xem qua link</b> đã được TV Guard <b>tự động cập nhật thẳng trên Web (0 cần cài đặt!)</b> mỗi khi bạn mở tab Học tập.
            <br />Script bên dưới chỉ cần khi bạn muốn <b>báo sớm 24/7 qua điện thoại</b> hoặc <b>tự lấy link video ẩn trong file .XLSX/riêng tư</b> (đã điền sẵn API Key, Email &amp; danh sách lớp):
            <br />1. Bấm <b>📋 Copy Script</b> → dán vào <a href="https://script.google.com" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--cyan)' }}>script.google.com ↗</a>.
            <br />2. Bật <b>Dịch vụ → Drive API (v3)</b> → điền <code>FIREBASE_PASSWORD</code> → Chạy <b>`installTrigger`</b> 1 lần.
            <br />3. <i>(Tùy chọn)</i> Triển khai làm <b>Ứng dụng web</b> và dán URL <code>.../exec</code> bên dưới để bấm <b>🔄 Cập nhật</b> lấy đủ link video ngay trên điện thoại!
          </div>

          <div className="row" style={{ gap: 5, marginBottom: 8 }}>
            <input
              placeholder="URL Apps Script Web App (.../exec) để cập nhật tức thì"
              value={webAppUrlDraft}
              onChange={(e) => setWebAppUrlDraft(e.target.value)}
              style={{ flex: 1, fontSize: 11.5, fontFamily: 'monospace' }}
            />
            <button
              className="sm cyan"
              onClick={() =>
                commit((st) => {
                  st.appsScriptWebAppUrl = webAppUrlDraft.trim();
                }, '✅ Đã lưu URL Apps Script Web App!')
              }
            >
              Lưu URL
            </button>
          </div>

          <div className="row" style={{ gap: 6, marginBottom: 8 }}>
            <button
              className="sm primary"
              style={{ flex: 1 }}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(generatedScript);
                  notify('✅ Đã copy Google Apps Script (đã điền sẵn API Key, Email & lớp nhà bạn)!');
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

      {/* 3A. UNIFIED CHECKLIST (when scopeFilter === 'all') */}
      {scopeFilter === 'all' && (
        <div className="card compact-card" style={{ borderColor: 'rgba(34,197,94,.4)', marginBottom: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <b style={{ fontSize: 13.5 }}>
              ✅ Việc tối nay &amp; Lời dặn gộp ({unifiedTasks.all.length})
            </b>
            {activeClass && allMaterials.length > 0 && (
              <button
                className="link-btn"
                style={{ fontSize: 11.5, padding: 0 }}
                onClick={() => {
                  setScopeFilter('extra');
                  setViewMode('library');
                }}
              >
                🎬 Kho Video ({allMaterials.length}) →
              </button>
            )}
          </div>
          {unifiedTasks.all.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--muted)', padding: '6px 0' }}>
              Chưa có bài nào hôm nay. Bấm <b>💬 Dán Zalo</b> (cô trên lớp) hoặc <b>🔄 Cập nhật</b> (Sheet học thêm)!
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {unifiedTasks.all.map((task) => {
                const isSchool = task.sourceKind === 'school';
                const kidKey = isSchool ? `school_${task.id}` : `extra_${task.classId}_${task.lessonId}`;
                const kidChecked = kidDoneMap?.[kidKey] === true;
                const isDone = Boolean(task.done || kidChecked);
                return (
                  <div
                    key={task.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'var(--card)',
                      border: `1px solid ${isSchool ? 'rgba(34,197,94,.42)' : 'rgba(56,189,248,.42)'}`
                    }}
                  >
                    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="row" style={{ gap: 5, marginBottom: 3, flexWrap: 'wrap' }}>
                          <span className={`badge ${isSchool ? 'live' : 'amber'}`} style={{ fontSize: 10.5 }}>
                            {isSchool ? '🏫 Cô trên lớp' : `📚 ${task.sourceLabel}`}
                          </span>
                          {task.date && <span className="badge" style={{ fontSize: 10.5 }}>📅 {task.date}</span>}
                          {kidChecked && !task.done && <span className="badge live" style={{ fontSize: 10 }}>Con đã tích</span>}
                        </div>
                        <div style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.4, textDecoration: isDone ? 'line-through' : 'none', opacity: isDone ? 0.65 : 1 }}>
                          {task.text}
                        </div>
                        {!isSchool && (task.materials || []).length > 0 && (
                          <div className="row" style={{ gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                            {task.materials.map((m) => (
                              <button
                                key={m.id}
                                className="sm ghost"
                                style={{ fontSize: 11, padding: '3px 7px' }}
                                onClick={() => setLightboxItem({ ...m, unit: task.unit, date: task.date })}
                              >
                                {m.type === 'video' ? '🎬' : m.type === 'image' ? '🖼️' : '📄'} {m.title.slice(0, 28)}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        className={`sm ${isDone ? 'ok' : 'ghost'}`}
                        style={{ flexShrink: 0, padding: '4px 8px', fontSize: 11.5 }}
                        onClick={() =>
                          isSchool
                            ? handleToggleSchoolItemDone(task.id)
                            : handleToggleExtraLessonDone(task.classId, task.lessonId)
                        }
                      >
                        {isDone ? '✅ Xong' : '☐'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3B. SCHOOL-ONLY VIEW (when scopeFilter === 'school') */}
      {scopeFilter === 'school' && (
        <div className="card compact-card" style={{ borderColor: 'rgba(34,197,94,.45)' }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <b style={{ fontSize: 13.5 }}>
              🏫 Bài cô giao trên lớp {linkedStudyChild ? `— ${linkedStudyChild.name} (${linkedStudyChild.grade || 'Chính khóa'})` : ''}
            </b>
            <button className="sm ok" style={{ padding: '4px 8px', fontSize: 11.5 }} onClick={() => setOpenDrawer('zalo_quick')}>
              💬 Dán Zalo
            </button>
          </div>
          {!linkedStudyChild ? (
            <div style={{ fontSize: 12.5, color: 'var(--amber)' }}>
              Chưa liên kết hồ sơ TKB trên lớp. Bấm <b>⚙️ Lớp &amp; Link</b> để chọn bé tương ứng.
            </div>
          ) : unifiedTasks.school.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              Chưa có bài cô trên lớp hôm nay. Bấm <b>💬 Dán Zalo</b> hoặc <b>＋ Ghi chú</b> để thêm nhanh!
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {unifiedTasks.school.map((task) => {
                const life = getItemLifecycleBadge(task.rawItem, todayYmd);
                return (
                  <div key={task.id} className="study-item-row">
                    <button
                      className={`sm ${task.done ? 'ok' : 'ghost'}`}
                      style={{ padding: '3px 7px', fontSize: 11.5 }}
                      onClick={() => handleToggleSchoolItemDone(task.id)}
                    >
                      {task.done ? '✅' : '☐'}
                    </button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, textDecoration: task.done ? 'line-through' : 'none', opacity: task.done ? 0.65 : 1 }}>
                        {task.text}
                      </div>
                      <div className="row" style={{ gap: 5, marginTop: 3 }}>
                        {task.time && <span style={{ fontSize: 11, color: 'var(--muted)' }}>⏰ {task.time}</span>}
                        {life && <span className={`badge ${life.urgent ? 'amber' : 'live'}`} style={{ fontSize: 10 }}>{life.text}</span>}
                      </div>
                    </div>
                    <button
                      className="sm ghost"
                      onClick={() =>
                        commitStudyBoard((b) => {
                          const sc = b.children.find((x) => x.id === linkedStudyChild.id);
                          if (sc) sc.todayItems = sc.todayItems.filter((x) => x.id !== task.id);
                        })
                      }
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {schoolArchivedItems.length > 0 && (
            <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px dashed var(--border)', fontSize: 11.5, color: 'var(--muted)' }}>
              🗂️ Có {schoolArchivedItems.length} bài cũ đã tự động ẩn (bấm ↻ trong tab <b>TKB &amp; Bảng TV</b> nếu cần gia hạn).
            </div>
          )}
        </div>
      )}

      {/* 3C. MAIN CONTENT: LATEST LESSONS OR SCIENTIFIC VIDEO/MATERIAL LIBRARY */}
      {scopeFilter !== 'school' && activeClass && (scopeFilter === 'all' || viewMode === 'latest') && (
        <div>
          {recentComments.length > 0 && (
            <div
              className="card compact-card"
              style={{
                borderColor: 'rgba(245,158,11,.55)',
                background: 'rgba(245,158,11,.06)',
                marginBottom: 10
              }}
            >
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <b style={{ fontSize: 13.5, color: 'var(--accent-amber-text)' }}>
                  📌 Toàn bộ nhận xét {commentWindowDays === 7 ? '1 tuần' : commentWindowDays === 14 ? '2 tuần' : 'tất cả'} gần nhất (đầy đủ cả lớp)
                </b>
                <div className="chips" style={{ gap: 4 }}>
                  {[
                    [7, '1 tuần'],
                    [14, '2 tuần'],
                    [0, 'Tất cả']
                  ].map(([days, label]) => (
                    <span
                      key={days}
                      className={`chip ${commentWindowDays === days ? 'active' : ''}`}
                      style={{ fontSize: 11, padding: '3px 8px' }}
                      onClick={() => setCommentWindowDays(days)}
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, maxHeight: 380, overflowY: 'auto' }}>
                {recentComments.map((l) => {
                  const keyword = activeChild.commentKeyword || activeChild.name;
                  const childCmt = l.childComment || extractChildComment(l.teacherCommentFull, keyword);
                  return (
                    <div
                      key={`rc_${l.id}`}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 10,
                        background: childCmt ? 'rgba(245,158,11,.13)' : 'var(--card)',
                        border: `1px solid ${childCmt ? 'rgba(245,158,11,.48)' : 'var(--border)'}`,
                        fontSize: 12.5,
                        lineHeight: 1.5
                      }}
                    >
                      <div className="row" style={{ gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                        {l.date && <span className="badge live">📅 {l.date}</span>}
                        <b style={{ fontSize: 12 }}>{l.unit || 'Buổi học'}</b>
                        {childCmt && <span className="badge amber">🌟 Có nhắc {activeChild.name}</span>}
                      </div>
                      <div style={{ whiteSpace: 'pre-line' }}>
                        {renderHighlightedComment(l.teacherCommentFull, keyword)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {lessons.length === 0 ? (
            <div className="card compact-card" style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
              Chưa có buổi học nào trong lớp <b>{activeClass.name}</b>. Bấm <b>📋 Dán Sheet/Doc</b> để nhập trong 5 giây, <b>🔄 Cập nhật</b> nếu file công khai, hoặc <b>🔗 Auto</b> để tự chạy 24/7!
            </div>
          ) : (
            lessons.map((l, idx) => {
              const showEn = !!showEnMap[l.id];
              const keyword = activeChild.commentKeyword || activeChild.name;
              const childCmt = l.childComment || extractChildComment(l.teacherCommentFull, keyword);
              const fullComment = l.teacherCommentFull || childCmt;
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
                    <div className="row" style={{ gap: 4 }}>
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
                        title="Sửa buổi học"
                        onClick={() => handleOpenEditLesson(l)}
                      >
                        ✏️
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

                  {fullComment && (
                    <div
                      style={{
                        padding: '8px 10px',
                        borderRadius: 10,
                        marginBottom: 8,
                        background: childCmt ? 'rgba(245,158,11,.13)' : 'rgba(148,163,184,.08)',
                        border: `1px solid ${childCmt ? 'rgba(245,158,11,.45)' : 'var(--border)'}`,
                        fontSize: 12.5,
                        lineHeight: 1.5
                      }}
                    >
                      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 3 }}>
                        <b style={{ fontSize: 11.5, color: childCmt ? 'var(--amber)' : 'var(--muted)' }}>
                          {childCmt
                            ? `🌟 Nhận xét đầy đủ của lớp (có nhắc ${activeChild.name}):`
                            : '💬 Nhận xét đầy đủ của lớp:'}
                        </b>
                      </div>
                      <div style={{ whiteSpace: 'pre-line' }}>
                        {renderHighlightedComment(fullComment, keyword)}
                      </div>
                    </div>
                  )}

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

      {scopeFilter === 'extra' && activeClass && viewMode === 'library' && (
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

      {/* IN-APP LIGHTBOX MODAL */}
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
