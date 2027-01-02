import React, { useEffect, useMemo, useState } from 'react';
import ExtraStudyPanel from './ExtraStudyPanel';
import {
  AZURE_F0_GUIDE,
  AZURE_SPEECH_REGIONS,
  getOfflinePhonemeEnabled,
  testAzureSpeechConnection
} from '../utils/pronunciationEngine';
import {
  addDaysYmd,
  AI_PROVIDER_GUIDES,
  buildScheduledItemsFromList,
  CHILD_AVATARS,
  CHILD_COLORS,
  collectEffectiveAiKeys,
  computeDefaultSchoolValidUntil,
  createChildProfile,
  detectAiProvider,
  EXTRA_CLASS_PRESETS,
  formatYmd,
  getExtraClassesForDay,
  getItemLifecycleBadge,
  getPackItemsForDay,
  getProviderLabel,
  getRelativeDays,
  getSavedPersonalAiKeys,
  isItemActiveOnDate,
  isItemArchivedRecent,
  isTimePassedToday,
  parseZaloHomeworkText,
  QUICK_SUBJECT_CHIPS,
  savePersonalAiKeysLocal,
  scanTimetablePhotoWithAI,
  scanZaloHomeworkPhotoWithAI,
  shortVnDateLabel,
  STUDY_DAYS,
  testAiKeyLive,
  TIMETABLE_TEMPLATES
} from '../utils/studyHelper';
import { useI18n } from '../i18n';

export default function StudyTab({
  subTab = 'extra',
  setSubTab,
  studyBoard,
  onSaveStudyBoard,
  extraStudy,
  onSaveExtraStudy,
  kidDoneMap = {},
  tutorProgress = null,
  onRecordTutorAttempt,
  incomingSharedPhoto = null,
  onClearIncomingSharedPhoto,
  onOpenKidMode,
  onEnsureKidShareLink,
  kidShareUrl = '',
  firebaseDbUrl,
  firebaseApiKey = '',
  userEmail = '',
  familyUid,
  ntfyTopic,
  onCastMediaToTv,
  personalAiKeys = [],
  sharedAiKeys = [],
  azureSpeechConfig = { key: '', region: 'southeastasia' },
  onSaveAzureSpeechConfig,
  isStudyExtensionActive = true,
  onToggleStudyExtension,
  isAdminOwner = false,
  onSavePersonalAiKeys,
  onSaveSharedAiKeys,
  onSendCommand,
  selectedTypeLabel,
  notify
}) {
  const { t } = useI18n();
  const children = studyBoard.children || [];
  const tvCfg = studyBoard.tvDisplay || {};
  const rules = studyBoard.subjectPackRules || [];

  const [selectedChildId, setSelectedChildId] = useState(() => children[0]?.id || '');
  const [openSection, setOpenSection] = useState(''); // collapsed by default
  const [showArchive, setShowArchive] = useState(false);

  // Manual item add
  const [newTaskText, setNewTaskText] = useState('');
  const [newTaskTime, setNewTaskTime] = useState('19:30');
  const [newTaskExpiryMode, setNewTaskExpiryMode] = useState('auto'); // 'auto' | '3days' | 'custom'
  const [newTaskCustomUntil, setNewTaskCustomUntil] = useState(() => computeDefaultSchoolValidUntil());

  const [newTomorrowNote, setNewTomorrowNote] = useState('');
  const [newDayAfterText, setNewDayAfterText] = useState('');
  const [newChildName, setNewChildName] = useState('');
  const [newChildGrade, setNewChildGrade] = useState('');
  const [newChildAvatar, setNewChildAvatar] = useState('👦');
  const [newRuleSubject, setNewRuleSubject] = useState('');
  const [newRuleItems, setNewRuleItems] = useState('');

  // Extra Classes
  const [ecName, setEcName] = useState('');
  const [ecDays, setEcDays] = useState(['mon', 'wed']);
  const [ecStart, setEcStart] = useState('17:30');
  const [ecEnd, setEcEnd] = useState('19:00');
  const [ecNote, setEcNote] = useState('');

  // Multi-Provider AI Keys & Quota Notice
  const [key1, setKey1] = useState(() => personalAiKeys[0] || getSavedPersonalAiKeys()[0] || '');
  const [key2, setKey2] = useState(() => personalAiKeys[1] || getSavedPersonalAiKeys()[1] || '');
  const [sharedKeyInput1, setSharedKeyInput1] = useState(() => sharedAiKeys[0] || '');
  const [sharedKeyInput2, setSharedKeyInput2] = useState(() => sharedAiKeys[1] || '');
  const [sharedKeyInput3, setSharedKeyInput3] = useState(() => sharedAiKeys[2] || '');
  const [showAiKeyPanel, setShowAiKeyPanel] = useState(false);
  const [showGuideProvider, setShowGuideProvider] = useState('groq');
  const [quotaBannerMsg, setQuotaBannerMsg] = useState('');
  const [testingKey, setTestingKey] = useState(false);
  const [azureKeyDraft, setAzureKeyDraft] = useState(() => azureSpeechConfig?.key || '');
  const [azureRegionDraft, setAzureRegionDraft] = useState(() => azureSpeechConfig?.region || 'southeastasia');
  const [testingAzure, setTestingAzure] = useState(false);
  const [showAzureGuide, setShowAzureGuide] = useState(false);

  useEffect(() => {
    setAzureKeyDraft(azureSpeechConfig?.key || '');
    setAzureRegionDraft(azureSpeechConfig?.region || 'southeastasia');
  }, [azureSpeechConfig?.key, azureSpeechConfig?.region]);

  // TKB Scan state
  const [scanningTkb, setScanningTkb] = useState(false);
  const [scanStatusText, setScanStatusText] = useState('');
  const [scanDraft, setScanDraft] = useState(null);
  const [scanPreviewUrl, setScanPreviewUrl] = useState('');
  const [activeDraftSlot, setActiveDraftSlot] = useState({ dayKey: 'mon', part: 'morning' });

  // Zalo HW (Text + Photo) state
  const [zaloRaw, setZaloRaw] = useState('');
  const [zaloParsed, setZaloParsed] = useState([]); // [{ text, time, validUntil }]
  const [zaloExpiryMode, setZaloExpiryMode] = useState('auto'); // 'auto' | '3days' | 'custom'
  const [zaloCustomUntil, setZaloCustomUntil] = useState(() => computeDefaultSchoolValidUntil());
  const [zaloDistribute, setZaloDistribute] = useState(false);
  const [scanningZalo, setScanningZalo] = useState(false);
  const [zaloStatusText, setZaloStatusText] = useState('');

  useEffect(() => {
    if (personalAiKeys[0] && !key1) setKey1(personalAiKeys[0]);
    if (personalAiKeys[1] && !key2) setKey2(personalAiKeys[1]);
  }, [personalAiKeys]);

  useEffect(() => {
    if (sharedAiKeys[0] && !sharedKeyInput1) setSharedKeyInput1(sharedAiKeys[0]);
    if (sharedAiKeys[1] && !sharedKeyInput2) setSharedKeyInput2(sharedAiKeys[1]);
    if (sharedAiKeys[2] && !sharedKeyInput3) setSharedKeyInput3(sharedAiKeys[2]);
  }, [sharedAiKeys]);

  const effectiveKeyPool = useMemo(
    () => collectEffectiveAiKeys({ personalKeys: [key1, key2, ...personalAiKeys], sharedKeys: sharedAiKeys }),
    [key1, key2, personalAiKeys, sharedAiKeys]
  );

  const activeChild = useMemo(
    () => children.find((c) => c.id === selectedChildId) || children[0] || null,
    [children, selectedChildId]
  );

  const relDays = useMemo(() => getRelativeDays(), []);
  const todayYmd = formatYmd();
  const defaultUntilYmd = computeDefaultSchoolValidUntil();

  const commit = async (updater, toastMsg) => {
    const next = structuredClone(studyBoard);
    updater(next);
    next.updatedAt = Date.now();
    await onSaveStudyBoard(next);
    if (toastMsg) notify(toastMsg);
  };

  if (!activeChild) return null;

  const activeTodayItems = (activeChild.todayItems || []).filter((t) => isItemActiveOnDate(t, todayYmd));
  const archivedItems = (activeChild.todayItems || []).filter((t) => isItemArchivedRecent(t, todayYmd));
  const todayExtraClasses = getExtraClassesForDay(activeChild, relDays.today.key);
  const tomorrowExtraClasses = getExtraClassesForDay(activeChild, relDays.tomorrow.key);
  const dayAfterExtraClasses = getExtraClassesForDay(activeChild, relDays.dayAfter.key);

  const tomorrowDay = activeChild.weeklyTimetable?.[relDays.tomorrow.key] || { morning: [], afternoon: [] };
  const packItems = getPackItemsForDay(activeChild, relDays.tomorrow.key, rules);
  const overdueCount = activeTodayItems.filter((t) => isTimePassedToday(t.time)).length;

  const openDraftEditorForActiveChild = () => {
    setScanDraft({
      grade: activeChild.grade || '',
      uniformDays: [...(activeChild.uniformDays || [])],
      schoolRuleNote: activeChild.schoolRuleNote || '',
      timetable: structuredClone(activeChild.weeklyTimetable),
      uncertainDays: []
    });
  };

  const handleAiError = (err) => {
    const msg = err?.message || 'Không phân tích được ảnh';
    if (err?.code === 'QUOTA_EXCEEDED' || err?.code === 'NO_KEY' || msg.includes('429') || msg.includes('hạn mức')) {
      setQuotaBannerMsg(msg);
      setShowAiKeyPanel(true);
    }
    notify(`⚠️ ${msg}`);
  };

  const handleTkbPhotoSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setQuotaBannerMsg('');
    try {
      const preview = URL.createObjectURL(file);
      setScanPreviewUrl(preview);
    } catch {}

    if (effectiveKeyPool.length === 0) {
      openDraftEditorForActiveChild();
      setQuotaBannerMsg('Chưa có Key AI — bạn có thể chọn Mẫu chuẩn + Chạm môn 0đ ngay bên dưới, hoặc tự thêm Key miễn phí (Groq / Gemini / OpenRouter).');
      setShowAiKeyPanel(true);
      return;
    }

    setScanningTkb(true);
    setScanStatusText('Đang nén ảnh chụp an toàn...');
    try {
      const res = await scanTimetablePhotoWithAI(file, effectiveKeyPool, (m) => setScanStatusText(m));
      setScanDraft(res);
      notify(`✅ ${res.providerUsed} đã đọc xong TKB cho ${activeChild.name}!`);
    } catch (err) {
      handleAiError(err);
      openDraftEditorForActiveChild();
    } finally {
      setScanningTkb(false);
      setScanStatusText('');
    }
  };

  const handleZaloPhotoSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setQuotaBannerMsg('');
    if (effectiveKeyPool.length === 0) {
      setQuotaBannerMsg('Cần Key AI miễn phí (Groq / Gemini / OpenRouter) để đọc ảnh chụp tin nhắn Zalo — hoặc bạn copy & dán chữ Zalo sẽ chạy 0đ tức thì!');
      setShowAiKeyPanel(true);
      return;
    }

    setScanningZalo(true);
    setZaloStatusText('Đang nén ảnh tin nhắn Zalo...');
    try {
      const res = await scanZaloHomeworkPhotoWithAI(file, effectiveKeyPool, (m) => setZaloStatusText(m));
      setZaloParsed(res.items);
      notify(`✅ ${res.providerUsed} đã đọc ${res.items.length} nội dung cô giao từ ảnh Zalo!`);
    } catch (err) {
      handleAiError(err);
    } finally {
      setScanningZalo(false);
      setZaloStatusText('');
    }
  };

  const handleTestKey = async (rawKey) => {
    setTestingKey(true);
    try {
      const msg = await testAiKeyLive(rawKey);
      notify(msg);
    } catch (err) {
      notify(`❌ ${err?.message || 'Key không hợp lệ'}`);
    } finally {
      setTestingKey(false);
    }
  };

  const handleSavePersonalKeys = async () => {
    const list = [key1.trim(), key2.trim()].filter(Boolean);
    savePersonalAiKeysLocal(list);
    if (onSavePersonalAiKeys) await onSavePersonalAiKeys(list);
    setQuotaBannerMsg('');
    notify(list.length > 0 ? `🔑 Đã lưu ${list.length} Key AI cá nhân (đồng bộ 2 máy Bố & Mẹ)!` : 'Đã xóa Key AI cá nhân');
  };

  const handleSaveSharedKeys = async () => {
    const list = [sharedKeyInput1.trim(), sharedKeyInput2.trim(), sharedKeyInput3.trim()].filter(Boolean);
    if (onSaveSharedAiKeys) await onSaveSharedAiKeys(list);
    setQuotaBannerMsg('');
    notify(`🌐 Đã lưu ${list.length} Key AI dùng chung cho toàn bộ người dùng app!`);
  };

  const handleUpdateDraftDay = (dayKey, part, csvText) => {
    setScanDraft((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      next.timetable[dayKey][part] = csvText.split(',').map((s) => s.trim()).filter(Boolean);
      return next;
    });
  };

  const handleQuickAddSubjectChip = (subject) => {
    if (!scanDraft) return;
    const { dayKey, part } = activeDraftSlot;
    setScanDraft((prev) => {
      const next = structuredClone(prev);
      next.timetable[dayKey][part] = [...(next.timetable[dayKey][part] || []), subject];
      return next;
    });
  };

  const handleApplyTemplate = (tplKey) => {
    const tpl = TIMETABLE_TEMPLATES[tplKey];
    if (!tpl) return;
    setScanDraft((prev) => ({
      grade: prev?.grade || activeChild.grade || '',
      uniformDays: [...tpl.uniformDays],
      schoolRuleNote: prev?.schoolRuleNote || '',
      timetable: structuredClone(tpl.timetable),
      uncertainDays: []
    }));
    notify(`✨ Đã nạp ${tpl.label}`);
  };

  const handleApplyDraftTimetable = async () => {
    if (!scanDraft) return;
    const todayStamp = new Date().toLocaleDateString('vi-VN');
    await commit((b) => {
      const c = b.children.find((x) => x.id === activeChild.id);
      if (c) {
        c.weeklyTimetable = scanDraft.timetable;
        if (scanDraft.grade) c.grade = scanDraft.grade;
        c.uniformDays = scanDraft.uniformDays || [];
        c.schoolRuleNote = scanDraft.schoolRuleNote || '';
        c.lastTkbScan = `Cập nhật ${todayStamp}`;
      }
    }, `✅ Đã lưu TKB cho ${activeChild.name} & đồng bộ xuống TV!`);
    setScanDraft(null);
  };

  const handleAddManualTask = async () => {
    const txt = newTaskText.trim();
    if (!txt) return;
    const customUntil =
      newTaskExpiryMode === '3days'
        ? addDaysYmd(todayYmd, 3)
        : newTaskExpiryMode === 'custom'
          ? newTaskCustomUntil
          : '';
    const built = buildScheduledItemsFromList([txt], {
      mode: customUntil ? 'custom' : 'auto',
      customValidUntil: customUntil,
      source: 'manual',
      time: newTaskTime
    });
    setNewTaskText('');
    await commit((b) => {
      const c = b.children.find((x) => x.id === activeChild.id);
      if (c) c.todayItems.push(...built);
    }, `➕ Đã thêm cho ${activeChild.name} (giữ đến ${shortVnDateLabel(built[0].validUntil)})`);
  };

  const handleApplyZaloItems = async () => {
    if (zaloParsed.length === 0) return;
    const customUntil =
      zaloExpiryMode === '3days'
        ? addDaysYmd(todayYmd, 3)
        : zaloExpiryMode === 'custom'
          ? zaloCustomUntil
          : '';

    const built = buildScheduledItemsFromList(
      zaloParsed.map((x) => x.text),
      {
        mode: customUntil ? 'custom' : 'auto',
        customValidUntil: customUntil,
        distribute: zaloDistribute,
        source: 'zalo',
        time: '19:30'
      }
    );
    // Preserve explicit AI-detected per-item validUntil if parent chose 'auto'
    if (zaloExpiryMode === 'auto' && !zaloDistribute) {
      built.forEach((b, i) => {
        if (zaloParsed[i]?.validUntil) b.validUntil = zaloParsed[i].validUntil;
        if (zaloParsed[i]?.time) b.time = zaloParsed[i].time;
      });
    }

    await commit((b) => {
      const c = b.children.find((x) => x.id === activeChild.id);
      if (c) c.todayItems.push(...built);
    }, `✅ Đã thêm ${built.length} bài cô giao cho ${activeChild.name} lên TV!`);
    setZaloRaw('');
    setZaloParsed([]);
    setOpenSection('today');
  };

  const handleAddChild = async () => {
    const name = newChildName.trim();
    if (!name) return notify('Nhập tên bé trước nhé!');
    const created = createChildProfile({
      name,
      grade: newChildGrade.trim() || 'Tiểu học',
      avatar: newChildAvatar,
      color: CHILD_COLORS[children.length % CHILD_COLORS.length]
    });
    await commit((b) => {
      b.children.push(created);
    }, `🎉 Đã thêm ${name}!`);
    setSelectedChildId(created.id);
    setNewChildName('');
    setNewChildGrade('');
  };

  const handleDeleteChild = async (cid) => {
    if (children.length <= 1) return notify('Cần giữ lại ít nhất 1 hồ sơ bé.');
    const target = children.find((c) => c.id === cid);
    if (!window.confirm(`Xóa hồ sơ học tập của "${target?.name}"?`)) return;
    await commit((b) => {
      b.children = b.children.filter((x) => x.id !== cid);
    }, `Đã xóa hồ sơ ${target?.name}`);
    const remaining = children.filter((c) => c.id !== cid);
    if (remaining[0]) setSelectedChildId(remaining[0].id);
  };

  const handleAddExtraClass = async () => {
    const name = ecName.trim();
    if (!name) return notify('Nhập tên môn học thêm / CLB trước nhé!');
    if (ecDays.length === 0) return notify('Chọn ít nhất 1 thứ trong tuần!');
    await commit((b) => {
      const c = b.children.find((x) => x.id === activeChild.id);
      if (c) {
        c.extraClasses.push({
          id: `ec_${Date.now()}`,
          name,
          days: [...ecDays],
          startTime: ecStart,
          endTime: ecEnd,
          note: ecNote.trim()
        });
      }
    }, `🏫 Đã thêm "${name}" cho ${activeChild.name}!`);
    setEcName('');
    setEcNote('');
  };

  const toggleEcDay = (dk) => setEcDays((prev) => (prev.includes(dk) ? prev.filter((x) => x !== dk) : [...prev, dk]));

  const renderChildAssignBar = (label = 'Đang chỉnh lịch của bé:') => (
    <div className="assign-child-bar">
      <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--muted)' }}>{label}</span>
      <div className="row" style={{ gap: 5, marginTop: 4 }}>
        {children.map((c) => {
          const act = c.id === activeChild.id;
          return (
            <button
              key={c.id}
              type="button"
              className="sm"
              style={{
                padding: '4px 9px',
                fontSize: 11.5,
                borderRadius: 999,
                background: act ? c.color : 'var(--card)',
                borderColor: act ? c.color : 'var(--border)',
                color: act ? '#fff' : 'var(--text)'
              }}
              onClick={() => {
                setSelectedChildId(c.id);
                if (scanDraft) {
                  setScanDraft({
                    grade: c.grade || '',
                    uniformDays: [...(c.uniformDays || [])],
                    schoolRuleNote: c.schoolRuleNote || '',
                    timetable: structuredClone(c.weeklyTimetable),
                    uncertainDays: []
                  });
                }
              }}
            >
              {c.avatar} {c.name}
            </button>
          );
        })}
        <button type="button" className="sm ghost" style={{ padding: '4px 8px', fontSize: 11.5, borderRadius: 999 }} onClick={() => setOpenSection('children')}>
          ＋ Thêm bé
        </button>
      </div>
    </div>
  );

  // Shared Multi-Provider AI Key Panel (Personal + Guided Registration + Owner Shared Pool)
  const renderAiKeyManager = () => (
    <div className="schedule-box" style={{ marginTop: 8, marginBottom: 8 }}>
      {quotaBannerMsg && (
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 9,
            background: 'rgba(245,158,11,.15)',
            border: '1px solid rgba(245,158,11,.45)',
            fontSize: 12,
            marginBottom: 10,
            lineHeight: 1.45
          }}
        >
          <b>⏳ Thông báo hạn mức AI:</b> {quotaBannerMsg}
          <div style={{ marginTop: 4, color: 'var(--muted)' }}>
            Bạn có thể <b>chờ ngày mai</b> lượt dùng chung tự mở lại, dùng <b>Mẫu + Chạm môn 0đ</b>, hoặc <b>tự thêm Key miễn phí riêng</b> theo 3 bước bên dưới:
          </div>
        </div>
      )}

      <b style={{ fontSize: 13, display: 'block', marginBottom: 6 }}>
        🔑 Thêm Key AI miễn phí (Hỗ trợ Groq · Gemini · OpenRouter)
      </b>

      {/* Quick registration links & 3-step guide */}
      <div className="chips" style={{ marginBottom: 6 }}>
        {AI_PROVIDER_GUIDES.map((g) => (
          <span
            key={g.id}
            className={`chip ${showGuideProvider === g.id ? 'active' : ''}`}
            style={{ padding: '4px 9px', fontSize: 11.5 }}
            onClick={() => setShowGuideProvider(g.id)}
          >
            {g.id === 'groq' ? '⚡ Groq (1–2s)' : g.id === 'gemini' ? '✨ Gemini' : '🌐 OpenRouter'}
          </span>
        ))}
      </div>

      {(() => {
        const g = AI_PROVIDER_GUIDES.find((x) => x.id === showGuideProvider) || AI_PROVIDER_GUIDES[0];
        return (
          <div style={{ padding: '8px 10px', borderRadius: 9, background: 'var(--card)', border: '1px solid var(--border)', marginBottom: 10, fontSize: 11.5, lineHeight: 1.5 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <b>{g.name}</b>
              <a href={g.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--cyan)', fontWeight: 700, textDecoration: 'none' }}>
                Lấy Key miễn phí ↗
              </a>
            </div>
            <div style={{ color: 'var(--green)', fontWeight: 600, marginBottom: 4 }}>{g.freeQuota}</div>
            {g.steps.map((st, idx) => (
              <div key={idx} style={{ color: 'var(--muted)' }}>{idx + 1}. {st}</div>
            ))}
          </div>
        );
      })()}

      {/* Personal Primary + Backup Key */}
      <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}>
        Key cá nhân (tự nhận diện Groq `gsk_` / Gemini `AIza` / OpenRouter `sk-or-`):
      </div>
      <div className="row" style={{ gap: 5, marginBottom: 6 }}>
        <input
          type="password"
          placeholder="Key chính (gsk_... / AIza... / sk-or-...)"
          value={key1}
          onChange={(e) => setKey1(e.target.value)}
          style={{ flex: 1, fontFamily: 'monospace', fontSize: 12 }}
        />
        <button className="sm cyan" disabled={testingKey || !key1.trim()} onClick={() => handleTestKey(key1)}>
          {testingKey ? '...' : '🧪 Thử'}
        </button>
      </div>
      <div className="row" style={{ gap: 5, marginBottom: 8 }}>
        <input
          type="password"
          placeholder="Key dự phòng (tùy chọn — tự chuyển khi Key 1 hết lượt)"
          value={key2}
          onChange={(e) => setKey2(e.target.value)}
          style={{ flex: 1, fontFamily: 'monospace', fontSize: 12 }}
        />
        <button className="sm cyan" disabled={testingKey || !key2.trim()} onClick={() => handleTestKey(key2)}>
          🧪 Thử
        </button>
      </div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>
          {effectiveKeyPool.length > 0
            ? `✓ Sẵn sàng ${effectiveKeyPool.length} Key (${effectiveKeyPool.map((e) => getProviderLabel(e.provider)).join(' → ')})`
            : 'Chưa có Key nào'}
        </span>
        <button className="sm primary" onClick={handleSavePersonalKeys}>💾 Lưu Key gia đình</button>
      </div>

      {/* Azure Speech F0 Pronunciation Assessment (Optional — 5 free audio hours/month) */}
      <div style={{ paddingTop: 10, borderTop: '1px dashed var(--border)', marginBottom: isAdminOwner ? 12 : 0 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
          <b style={{ fontSize: 12.5, color: 'var(--cyan)' }}>🎯 Chấm phát âm chuẩn IPA (Azure Speech F0 — 0đ)</b>
          <button type="button" className="link-btn" style={{ fontSize: 11, padding: 0 }} onClick={() => setShowAzureGuide((v) => !v)}>
            {showAzureGuide ? 'Ẩn hướng dẫn' : 'Cách lấy Key F0 ↗'}
          </button>
        </div>
        {showAzureGuide && (
          <div style={{ padding: '8px 10px', borderRadius: 9, background: 'var(--card)', border: '1px solid var(--border)', marginBottom: 8, fontSize: 11.5, lineHeight: 1.5 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 3 }}>
              <b>{AZURE_F0_GUIDE.name}</b>
              <a href={AZURE_F0_GUIDE.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--cyan)', fontWeight: 700, textDecoration: 'none' }}>
                Mở Azure ↗
              </a>
            </div>
            <div style={{ color: 'var(--green)', fontWeight: 600, marginBottom: 3 }}>{AZURE_F0_GUIDE.freeQuota}</div>
            {AZURE_F0_GUIDE.steps.map((st, idx) => (
              <div key={idx} style={{ color: 'var(--muted)' }}>{idx + 1}. {st}</div>
            ))}
          </div>
        )}
        <div className="row" style={{ gap: 5, marginBottom: 6 }}>
          <input
            type="password"
            placeholder="Azure Speech Key 1 (tùy chọn — bỏ trống sẽ dùng Gemini Audio)"
            value={azureKeyDraft}
            onChange={(e) => setAzureKeyDraft(e.target.value)}
            style={{ flex: 1, fontFamily: 'monospace', fontSize: 12 }}
          />
          <button
            type="button"
            className="sm cyan"
            disabled={testingAzure || !azureKeyDraft.trim()}
            onClick={async () => {
              setTestingAzure(true);
              try {
                await testAzureSpeechConnection({ key: azureKeyDraft, region: azureRegionDraft });
                notify?.(`✅ Kết nối Azure Speech F0 (${azureRegionDraft}) thành công!`);
              } catch (err) {
                notify?.(`⚠️ ${err?.message || 'Chưa kết nối được Azure Speech'}`);
              } finally {
                setTestingAzure(false);
              }
            }}
          >
            {testingAzure ? '...' : '🧪 Thử'}
          </button>
        </div>
        <div className="row" style={{ gap: 6, justifyContent: 'space-between' }}>
          <select
            value={azureRegionDraft}
            onChange={(e) => setAzureRegionDraft(e.target.value)}
            style={{ flex: 1, fontSize: 11.5 }}
          >
            {AZURE_SPEECH_REGIONS.map((r) => (
              <option key={r.id} value={r.id}>{r.label} ({r.id})</option>
            ))}
          </select>
          <button
            type="button"
            className="sm ok"
            onClick={async () => {
              if (!onSaveAzureSpeechConfig) return;
              await onSaveAzureSpeechConfig({ key: azureKeyDraft.trim(), region: azureRegionDraft });
              notify?.(
                azureKeyDraft.trim()
                  ? `✅ Đã lưu Azure Speech F0 (${azureRegionDraft}) cho gia đình!`
                  : 'Đã gỡ Azure Speech Key — quay về Gemini Audio / Offline.'
              );
            }}
          >
            💾 Lưu Azure F0
          </button>
        </div>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
          {azureSpeechConfig?.key
            ? `✓ Đang bật Azure F0 (${azureSpeechConfig.region}) — chấm tới từng âm vị IPA`
            : 'Chưa cài Azure F0 — hệ thống tự dùng Wav2Vec2 Offline (nếu bật) hoặc Gemini Audio.'}
        </div>
      </div>

      {/* Admin/Owner Shared Community Key Pool */}
      {isAdminOwner && (
        <div style={{ paddingTop: 10, borderTop: '1px dashed var(--border)' }}>
          <b style={{ fontSize: 12.5, color: 'var(--cyan)', display: 'block', marginBottom: 4 }}>
            🌐 Kho Key AI dùng chung cho mọi người (Chỉ Chủ app thấy)
          </b>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
            Nhập 1–3 Key miễn phí (Groq + Gemini + OpenRouter) tại đây để mọi phụ huynh mở app là dùng AI đọc ảnh được ngay không cần cấu hình!
          </div>
          <input
            type="password"
            placeholder="Key dùng chung 1 (Khuyên Groq gsk_...)"
            value={sharedKeyInput1}
            onChange={(e) => setSharedKeyInput1(e.target.value)}
            style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 5 }}
          />
          <input
            type="password"
            placeholder="Key dùng chung 2 (Dự phòng Gemini AIza...)"
            value={sharedKeyInput2}
            onChange={(e) => setSharedKeyInput2(e.target.value)}
            style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 5 }}
          />
          <input
            type="password"
            placeholder="Key dùng chung 3 (Dự phòng OpenRouter sk-or-...)"
            value={sharedKeyInput3}
            onChange={(e) => setSharedKeyInput3(e.target.value)}
            style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, marginBottom: 6 }}
          />
          <button className="sm ok" style={{ width: '100%' }} onClick={handleSaveSharedKeys}>
            🌐 Lưu Key dùng chung cho toàn app
          </button>
        </div>
      )}
    </div>
  );

  const displayedPreviewChildren =
    tvCfg.layoutMode === 'all_grid'
      ? children
      : tvCfg.layoutMode === 'single'
        ? [children.find((c) => c.id === tvCfg.singleChildId) || activeChild]
        : [activeChild];

  const gridPreviewCols =
    displayedPreviewChildren.length <= 1 ? 1 : displayedPreviewChildren.length === 2 ? 2 : displayedPreviewChildren.length === 3 ? 3 : 2;

  const [localSubTab, setLocalSubTab] = useState('extra');
  const [showExtManager, setShowExtManager] = useState(false);
  const activeSubTab = setSubTab ? subTab : localSubTab;
  const changeSubTab = setSubTab || setLocalSubTab;

  if (!isStudyExtensionActive) {
    return (
      <div className="ext-showcase-card">
        <span className="badge live" style={{ fontSize: 11.5, marginBottom: 10 }}>
          🧩 Tiện ích mở rộng tùy chọn • 0 VNĐ/tháng
        </span>
        <h2 style={{ margin: '6px 0 6px', fontSize: 21, fontWeight: 800 }}>
          🎓 Góc Học Tập &amp; Gia sư AI cho Con
        </h2>
        <div style={{ fontSize: 13, color: 'var(--muted)', maxWidth: 520, margin: '0 auto', lineHeight: 1.5 }}>
          Phần này tách riêng khỏi chức năng khóa TV/Tablet. Nếu gia đình chỉ cần quản lý thiết bị &amp; lọc YouTube thì có thể bỏ qua; ai muốn dùng mới kích hoạt.
        </div>

        <div className="ext-feature-grid">
          <div className="ext-feature-tile">
            <b style={{ fontSize: 13.5, display: 'block', marginBottom: 4 }}>📋 Lời dặn &amp; Lịch học</b>
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
              Tổng hợp bài cô giáo từ Zalo, Google Sheet/Doc và thời khóa biểu chiếu TV.
            </div>
          </div>
          <div className="ext-feature-tile">
            <b style={{ fontSize: 13.5, display: 'block', marginBottom: 4 }}>🎓 Góc Học Tập Tablet</b>
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
              Trang riêng an toàn cho con xem lịch, video bài học (không Shorts/quảng cáo).
            </div>
          </div>
          <div className="ext-feature-tile">
            <b style={{ fontSize: 13.5, display: 'block', marginBottom: 4 }}>🧠 Gia sư AI &amp; Phát âm</b>
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>
              Chấm ảnh vở làm bài, tạo trắc nghiệm &amp; luyện Nghe–Nói 3 tầng tùy chọn.
            </div>
          </div>
        </div>

        <button
          type="button"
          className="primary"
          style={{ padding: '12px 22px', fontSize: 14.5, fontWeight: 800 }}
          onClick={() => onToggleStudyExtension?.(true)}
        >
          ✨ Cài &amp; Kích hoạt Tiện ích Học tập
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="row" style={{ gap: 6, marginBottom: 10, alignItems: 'stretch' }}>
        <div className="sub-tabs" style={{ flex: 1, marginBottom: 0 }}>
          <button
            type="button"
            className={`sub-tab-btn ${activeSubTab === 'extra' ? 'active' : ''}`}
            onClick={() => changeSubTab('extra')}
          >
            📝 {t('Lời dặn & Học tập', 'Homework & Study')}
          </button>
          <button
            type="button"
            className={`sub-tab-btn ${activeSubTab === 'tkb' ? 'active' : ''}`}
            onClick={() => changeSubTab('tkb')}
          >
            🗓️ {t('TKB & Bảng TV', 'Timetable & TV')}
          </button>
        </div>
        <button
          type="button"
          className={`sm ${showExtManager ? 'primary' : 'ghost'}`}
          style={{ padding: '8px 11px', fontSize: 12, whiteSpace: 'nowrap' }}
          title="Quản lý các tiện ích mở rộng tùy chọn"
          onClick={() => setShowExtManager((v) => !v)}
        >
          🧩 Tiện ích
        </button>
      </div>

      {showExtManager && (
        <div className="card compact-card" style={{ borderColor: 'rgba(56,189,248,.45)', marginBottom: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <b style={{ fontSize: 13.5 }}>🧩 Tiện ích mở rộng tùy chọn (Ai cần mới cài)</b>
            <button type="button" className="sm ghost" onClick={() => setShowExtManager(false)}>✕</button>
          </div>
          <div className="ext-item-row">
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ fontSize: 13 }}>🎓 Góc Học Tập &amp; Lời dặn</b>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>Đang bật • Tạm ẩn không làm mất dữ liệu gia đình</div>
            </div>
            <button type="button" className="sm ghost" onClick={() => { setShowExtManager(false); onToggleStudyExtension?.(false); }}>
              Tạm ẩn
            </button>
          </div>
          <div className="ext-item-row">
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ fontSize: 13 }}>🎯 Chấm phát âm IPA (Azure Speech F0 — 0đ)</b>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                {azureSpeechConfig?.key ? `✓ Đã cài (${azureSpeechConfig.region})` : 'Chưa cài (Tùy chọn) • 5 giờ/tháng miễn phí kiểu ELSA'}
              </div>
            </div>
            <button
              type="button"
              className="sm cyan"
              onClick={() => {
                setShowExtManager(false);
                changeSubTab('tkb');
                setOpenSection('tkb');
                setShowAiKeyPanel(true);
              }}
            >
              {azureSpeechConfig?.key ? 'Cấu hình' : 'Cài đặt'}
            </button>
          </div>
          <div className="ext-item-row" style={{ marginBottom: 0 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ fontSize: 13 }}>🧩 Âm vị Offline (Wav2Vec2 ONNX)</b>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                {getOfflinePhonemeEnabled() ? '✓ Đang bật trong Nghe & Nói' : 'Chưa cài (Tùy chọn) • Chỉ tải model khi bấm tải trong Nghe & Nói'}
              </div>
            </div>
            <span className="badge" style={{ fontSize: 10.5 }}>
              {getOfflinePhonemeEnabled() ? 'Đã bật' : 'Tùy chọn'}
            </span>
          </div>
        </div>
      )}

      {activeSubTab === 'extra' ? (
        <ExtraStudyPanel
          extraStudy={extraStudy}
          onSaveExtraStudy={onSaveExtraStudy}
          studyBoard={studyBoard}
          onSaveStudyBoard={onSaveStudyBoard}
          studyChildren={children}
          kidDoneMap={kidDoneMap}
          tutorProgress={tutorProgress}
          onRecordTutorAttempt={onRecordTutorAttempt}
          incomingSharedPhoto={incomingSharedPhoto}
          onClearIncomingSharedPhoto={onClearIncomingSharedPhoto}
          effectiveKeyPool={effectiveKeyPool}
          azureSpeechConfig={azureSpeechConfig}
          onOpenAiKeySettings={() => {
            changeSubTab('tkb');
            setOpenSection('tkb');
            setShowAiKeyPanel(true);
          }}
          onOpenKidMode={onOpenKidMode}
          onEnsureKidShareLink={onEnsureKidShareLink}
          kidShareUrl={kidShareUrl}
          firebaseDbUrl={firebaseDbUrl}
          firebaseApiKey={firebaseApiKey}
          userEmail={userEmail}
          familyUid={familyUid}
          ntfyTopic={ntfyTopic}
          onCastMediaToTv={onCastMediaToTv}
          onSendCommand={onSendCommand}
          selectedTypeLabel={selectedTypeLabel}
          notify={notify}
        />
      ) : (
        <>
      {/* 1. Sticky Child Switcher Pills */}
      <div className="study-child-pills">
        {children.map((c) => {
          const isAct = c.id === activeChild.id;
          const cnt =
            (c.todayItems || []).filter((t) => isItemActiveOnDate(t, todayYmd)).length +
            getExtraClassesForDay(c, relDays.today.key).length;
          return (
            <button
              key={c.id}
              type="button"
              className={`study-pill ${isAct ? 'active' : ''}`}
              style={isAct ? { background: c.color, borderColor: c.color, color: '#fff' } : undefined}
              onClick={() => setSelectedChildId(c.id)}
            >
              <span>{c.avatar}</span>
              <span>{c.name}</span>
              <span className="study-pill-count">{cnt}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`study-pill ${openSection === 'children' ? 'active' : ''}`}
          onClick={() => setOpenSection(openSection === 'children' ? '' : 'children')}
        >
          ＋ Con ({children.length})
        </button>
      </div>

      {/* 2. Active Child Banner + 3 TV Display Modes */}
      <div className="card compact-card" style={{ borderLeft: `4px solid ${activeChild.color}` }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <div>
            <b style={{ fontSize: 15 }}>
              {activeChild.avatar} {activeChild.name}
              {activeChild.grade && <span style={{ fontWeight: 500, fontSize: 12.5, color: 'var(--muted)' }}> • {activeChild.grade}</span>}
            </b>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
              Đang hiện: <b>{activeTodayItems.length} bài cô giao</b>
              {todayExtraClasses.length > 0 && <span> • <b>{todayExtraClasses.length} lớp học thêm</b></span>}
              {overdueCount > 0 && <span style={{ color: 'var(--amber)', fontWeight: 700 }}> • {overdueCount} quá giờ</span>}
            </div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button
              className="sm primary"
              onClick={() => {
                onSendCommand({
                  type: 'SHOW_STUDY_BOARD',
                  layoutMode: tvCfg.layoutMode || 'all_grid',
                  focusChildId: tvCfg.layoutMode === 'single' ? (tvCfg.singleChildId || activeChild.id) : activeChild.id
                });
                notify(`📺 Đã chiếu bảng lịch học lên ${selectedTypeLabel}!`);
              }}
            >
              📺 Chiếu TV
            </button>
            <button className="sm ghost" onClick={() => { onSendCommand({ type: 'DISMISS_STUDY_BOARD' }); notify('Đã tắt bảng học trên TV'); }}>
              ✕
            </button>
          </div>
        </div>

        <div className="seg-3">
          <button
            type="button"
            className={`seg-btn ${tvCfg.layoutMode === 'all_grid' ? 'active' : ''}`}
            onClick={() => commit((b) => { b.tvDisplay.layoutMode = 'all_grid'; }, `📺 TV hiện tất cả ${children.length} bé`)}
          >
            👥 Cả {children.length} bé
          </button>
          <button
            type="button"
            className={`seg-btn ${tvCfg.layoutMode === 'single' ? 'active' : ''}`}
            onClick={() => commit((b) => { b.tvDisplay.layoutMode = 'single'; b.tvDisplay.singleChildId = activeChild.id; }, `🎯 TV chỉ hiện ${activeChild.name}`)}
          >
            🎯 Chỉ {activeChild.name}
          </button>
          <button
            type="button"
            className={`seg-btn ${tvCfg.layoutMode === 'spotlight' ? 'active' : ''}`}
            onClick={() => commit((b) => { b.tvDisplay.layoutMode = 'spotlight'; }, '🔄 TV xoay vòng từng bé')}
          >
            🔄 Xoay vòng
          </button>
        </div>
      </div>

      {/* Manage Household Children */}
      {openSection === 'children' && (
        <div className="card compact-card">
          <b style={{ fontSize: 14, display: 'block', marginBottom: 8 }}>👶 Các con trong nhà ({children.length} bé)</b>
          {children.map((c) => (
            <div
              key={c.id}
              className="row"
              style={{
                justifyContent: 'space-between',
                padding: '7px 10px',
                borderRadius: 10,
                background: 'var(--card)',
                border: `1px solid ${c.id === activeChild.id ? c.color : 'var(--border)'}`,
                marginBottom: 6
              }}
              onClick={() => setSelectedChildId(c.id)}
            >
              <div className="row" style={{ gap: 8 }}>
                <span style={{ width: 28, height: 28, borderRadius: '50%', background: c.color, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{c.avatar}</span>
                <div>
                  <b style={{ fontSize: 13 }}>{c.name}</b>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>{c.grade || 'Học sinh'} • {(c.extraClasses || []).length} lớp học thêm</div>
                </div>
              </div>
              <button className="sm danger" disabled={children.length <= 1} onClick={(e) => { e.stopPropagation(); handleDeleteChild(c.id); }}>🗑️</button>
            </div>
          ))}
          <div className="row" style={{ marginTop: 8, gap: 6 }}>
            <select value={newChildAvatar} onChange={(e) => setNewChildAvatar(e.target.value)} style={{ width: 58, textAlign: 'center' }}>
              {CHILD_AVATARS.map((em) => <option key={em} value={em}>{em}</option>)}
            </select>
            <input placeholder="Tên bé" value={newChildName} onChange={(e) => setNewChildName(e.target.value)} style={{ flex: 1, minWidth: 100 }} />
            <input placeholder="Lớp" value={newChildGrade} onChange={(e) => setNewChildGrade(e.target.value)} style={{ width: 82 }} />
            <button className="sm primary" onClick={handleAddChild}>+ Thêm</button>
          </div>
        </div>
      )}

      {/* 3. GROUPED CARD 1: Lộ trình 3 mốc + Bài Zalo tự động theo ngày */}
      <div className="etivi-section-title">Lịch của {activeChild.avatar} {activeChild.name}</div>
      <div className="etivi-group-card">
        {/* HÔM NAY & BÀI CÔ GIAO */}
        <div className="etivi-row" onClick={() => setOpenSection(openSection === 'today' ? '' : 'today')}>
          <div className="etivi-ic ic-green">📢</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">
              Bài cô giao &amp; Việc hôm nay
              <span className="badge">{activeTodayItems.length + todayExtraClasses.length}</span>
            </div>
            <div className="etivi-row-sub">
              {activeTodayItems.length === 0 && todayExtraClasses.length === 0
                ? `Tự động dọn khi hết hạn (mặc định giữ đến ${shortVnDateLabel(defaultUntilYmd)})`
                : activeTodayItems.slice(0, 2).map((t) => t.text).join(' • ') || todayExtraClasses.map((e) => `🏫 ${e.name}`).join(', ')}
            </div>
          </div>
          <span className="etivi-chev">{openSection === 'today' ? '▾' : '›'}</span>
        </div>

        {openSection === 'today' && (
          <div className="etivi-drawer">
            {renderChildAssignBar('Bài cô giao & Việc hôm nay của:')}

            {todayExtraClasses.map((ec) => (
              <div key={ec.id} className="study-item-row" style={{ borderColor: 'rgba(56,189,248,.45)' }}>
                <span>🏫</span>
                <div style={{ flex: 1, fontSize: 12.5 }}>
                  <b>Học thêm: {ec.name}</b> ({ec.startTime}–{ec.endTime})
                  {ec.note && <div style={{ fontSize: 11, color: 'var(--muted)' }}>🎒 {ec.note}</div>}
                </div>
              </div>
            ))}

            <div className="row" style={{ gap: 5, marginBottom: 6 }}>
              <input placeholder={`Thêm việc cho ${activeChild.name}...`} value={newTaskText} onChange={(e) => setNewTaskText(e.target.value)} style={{ flex: 1, minWidth: 140 }} />
              <input type="time" value={newTaskTime} onChange={(e) => setNewTaskTime(e.target.value)} style={{ width: 88 }} />
            </div>
            <div className="row" style={{ gap: 5, marginBottom: 8 }}>
              <select value={newTaskExpiryMode} onChange={(e) => setNewTaskExpiryMode(e.target.value)} style={{ flex: 1, fontSize: 12, padding: '6px 8px' }}>
                <option value="auto">🗓️ Tự động ({relDays.today.jsDay === 5 || relDays.today.jsDay === 6 || relDays.today.jsDay === 0 ? 'Cuối tuần → giữ đến T2' : `Giữ hết ${shortVnDateLabel(defaultUntilYmd)}`})</option>
                <option value="3days">⏳ Giao nhiều ngày (3 ngày)</option>
                <option value="custom">📅 Chọn ngày hết hạn...</option>
              </select>
              {newTaskExpiryMode === 'custom' && (
                <input type="date" value={newTaskCustomUntil} onChange={(e) => setNewTaskCustomUntil(e.target.value)} style={{ width: 132, fontSize: 11.5, padding: '5px' }} />
              )}
              <button className="sm primary" onClick={handleAddManualTask}>+ Thêm</button>
            </div>

            {activeTodayItems.map((t) => {
              const over = isTimePassedToday(t.time);
              const life = getItemLifecycleBadge(t, todayYmd);
              return (
                <div key={t.id} className={`study-item-row ${over ? 'overdue' : ''}`}>
                  <button
                    className={`sm ${t.done ? 'ok' : 'ghost'}`}
                    style={{ padding: '3px 7px', fontSize: 11.5 }}
                    onClick={() => commit((b) => {
                      const c = b.children.find((x) => x.id === activeChild.id);
                      const item = c?.todayItems.find((x) => x.id === t.id);
                      if (item) item.done = !item.done;
                    })}
                  >
                    {t.done ? '✅' : '☐'}
                  </button>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.35, textDecoration: t.done ? 'line-through' : 'none', opacity: t.done ? 0.65 : 1 }}>{t.text}</div>
                    <div className="row" style={{ gap: 5, marginTop: 3 }}>
                      {t.time && <span style={{ fontSize: 11, color: over ? 'var(--amber)' : 'var(--muted)' }}>⏰ {t.time}{over ? ' (quá giờ)' : ''}</span>}
                      {life && <span className={`badge ${life.urgent ? 'amber' : 'live'}`} style={{ fontSize: 10 }}>{life.text}</span>}
                      {t.dayLabel && <span className="badge purple" style={{ fontSize: 10 }}>{t.dayLabel}</span>}
                    </div>
                  </div>
                  <button
                    className="sm ghost"
                    onClick={() => commit((b) => { const c = b.children.find((x) => x.id === activeChild.id); if (c) c.todayItems = c.todayItems.filter((x) => x.id !== t.id); })}
                  >
                    ✕
                  </button>
                </div>
              );
            })}

            {/* 7-Day Archived Safety Net */}
            {archivedItems.length > 0 && (
              <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px dashed var(--border)' }}>
                <button className="sm ghost" style={{ width: '100%', justifyContent: 'space-between' }} onClick={() => setShowArchive(!showArchive)}>
                  <span>🗂️ Bài cũ đã tự động ẩn ({archivedItems.length} mục trong 7 ngày)</span>
                  <span>{showArchive ? '▾' : '›'}</span>
                </button>
                {showArchive && (
                  <div style={{ marginTop: 6 }}>
                    {archivedItems.map((t) => (
                      <div key={t.id} className="study-item-row" style={{ opacity: 0.78 }}>
                        <div style={{ flex: 1, fontSize: 12 }}>
                          <div>{t.text}</div>
                          <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>Hết hạn: {shortVnDateLabel(t.validUntil)}</div>
                        </div>
                        <button
                          className="sm cyan"
                          onClick={() =>
                            commit((b) => {
                              const c = b.children.find((x) => x.id === activeChild.id);
                              const item = c?.todayItems.find((x) => x.id === t.id);
                              if (item) item.validUntil = addDaysYmd(todayYmd, 1);
                            }, '↻ Đã gia hạn thêm 1 ngày lên TV!')
                          }
                        >
                          ↻ +1 ngày
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* LỊCH HỌC THÊM */}
        <div className="etivi-row" onClick={() => setOpenSection(openSection === 'extraclass' ? '' : 'extraclass')}>
          <div className="etivi-ic ic-amber">🏫</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">Lịch học thêm &amp; Ngoại khóa <span className="badge amber">{(activeChild.extraClasses || []).length}</span></div>
            <div className="etivi-row-sub">
              {(activeChild.extraClasses || []).length === 0
                ? 'Chạm để thêm lịch học thêm cố định theo thứ'
                : activeChild.extraClasses.slice(0, 2).map((ec) => `${ec.name} (${ec.days.map((dk) => STUDY_DAYS.find((d) => d.key === dk)?.short).join('/')})`).join(' • ')}
            </div>
          </div>
          <span className="etivi-chev">{openSection === 'extraclass' ? '▾' : '›'}</span>
        </div>

        {openSection === 'extraclass' && (
          <div className="etivi-drawer">
            {renderChildAssignBar('Lịch học thêm của bé:')}
            {(activeChild.extraClasses || []).map((ec) => (
              <div key={ec.id} className="study-item-row">
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>🏫 {ec.name} <span style={{ color: 'var(--cyan)', fontSize: 11.5 }}>({ec.startTime}–{ec.endTime})</span></div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>{ec.days.map((dk) => STUDY_DAYS.find((d) => d.key === dk)?.short).join(', ')}{ec.note ? ` • 🎒 ${ec.note}` : ''}</div>
                </div>
                <button className="sm ghost" onClick={() => commit((b) => { const c = b.children.find((x) => x.id === activeChild.id); if (c) c.extraClasses = c.extraClasses.filter((x) => x.id !== ec.id); })}>✕</button>
              </div>
            ))}
            <div className="chips" style={{ margin: '8px 0' }}>
              {EXTRA_CLASS_PRESETS.map((p) => (
                <span key={p.name} className="chip" style={{ padding: '4px 9px', fontSize: 11 }} onClick={() => { setEcName(p.name); setEcStart(p.startTime); setEcEnd(p.endTime); setEcNote(p.note); }}>+ {p.name}</span>
              ))}
            </div>
            <div className="row" style={{ gap: 4, marginBottom: 8 }}>
              {STUDY_DAYS.map((d) => (
                <button key={d.key} type="button" className={`sm ${ecDays.includes(d.key) ? 'primary' : 'ghost'}`} style={{ flex: 1, padding: '5px 2px', fontSize: 11 }} onClick={() => toggleEcDay(d.key)}>{d.short}</button>
              ))}
            </div>
            <div className="row" style={{ gap: 5, marginBottom: 6 }}>
              <input placeholder="Tên lớp (VD: Tiếng Anh cô Lan)" value={ecName} onChange={(e) => setEcName(e.target.value)} style={{ flex: 1, minWidth: 130 }} />
              <input type="time" value={ecStart} onChange={(e) => setEcStart(e.target.value)} style={{ width: 82, padding: '6px' }} />
              <input type="time" value={ecEnd} onChange={(e) => setEcEnd(e.target.value)} style={{ width: 82, padding: '6px' }} />
            </div>
            <div className="row" style={{ gap: 5 }}>
              <input placeholder="Đồ mang theo (tùy chọn)" value={ecNote} onChange={(e) => setEcNote(e.target.value)} style={{ flex: 1 }} />
              <button className="sm primary" onClick={handleAddExtraClass}>+ Lưu</button>
            </div>
          </div>
        )}

        {/* NGÀY MAI */}
        <div className="etivi-row" onClick={() => setOpenSection(openSection === 'tomorrow' ? '' : 'tomorrow')}>
          <div className="etivi-ic ic-blue">📘</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">Ngày mai ({relDays.tomorrow.label})</div>
            <div className="etivi-row-sub">
              {tomorrowDay.morning.length > 0 ? tomorrowDay.morning.join(', ') : 'Chưa có TKB'}
              {packItems.length > 0 && ` • 🎒 ${packItems.map((p) => p.items).join(', ')}`}
            </div>
          </div>
          <span className="etivi-chev">{openSection === 'tomorrow' ? '▾' : '›'}</span>
        </div>

        {openSection === 'tomorrow' && (
          <div className="etivi-drawer">
            <div style={{ fontSize: 12.5, marginBottom: 5 }}><b>Sáng:</b> {tomorrowDay.morning.join(' · ') || '—'}</div>
            <div style={{ fontSize: 12.5, marginBottom: 6 }}><b>Chiều:</b> {tomorrowDay.afternoon.join(' · ') || 'Trống'}</div>
            {tomorrowExtraClasses.length > 0 && (
              <div style={{ fontSize: 12.5, marginBottom: 6 }}><b>🏫 Học thêm:</b> {tomorrowExtraClasses.map((ec) => `${ec.startTime} ${ec.name}`).join(' • ')}</div>
            )}
            {packItems.length > 0 && (
              <div style={{ padding: '7px 9px', borderRadius: 9, background: 'rgba(245,158,11,.14)', border: '1px solid rgba(245,158,11,.4)', fontSize: 12, marginBottom: 8 }}>
                <b>🎒 Tối nay cần chuẩn bị:</b> {packItems.map((p) => `${p.items} (${p.subject})`).join(' • ')}
              </div>
            )}
            <div className="row" style={{ gap: 5 }}>
              <input placeholder="Ghi chú riêng ngày mai..." value={newTomorrowNote} onChange={(e) => setNewTomorrowNote(e.target.value)} style={{ flex: 1 }} />
              <button className="sm primary" onClick={() => { if (!newTomorrowNote.trim()) return; const txt = newTomorrowNote.trim(); setNewTomorrowNote(''); commit((b) => { b.children.find((x) => x.id === activeChild.id)?.tomorrowNotes.push(txt); }); }}>+ Thêm</button>
            </div>
            {(activeChild.tomorrowNotes || []).map((n, idx) => (
              <div key={idx} className="study-item-row" style={{ marginTop: 6 }}>
                <span style={{ flex: 1, fontSize: 12.5 }}>📝 {n}</span>
                <button className="sm ghost" onClick={() => commit((b) => { b.children.find((x) => x.id === activeChild.id)?.tomorrowNotes.splice(idx, 1); })}>✕</button>
              </div>
            ))}
          </div>
        )}

        {/* NGÀY KIA */}
        <div className="etivi-row" onClick={() => setOpenSection(openSection === 'dayafter' ? '' : 'dayafter')}>
          <div className="etivi-ic ic-purple">📅</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">Ngày kia ({relDays.dayAfter.label}) &amp; Sắp tới</div>
            <div className="etivi-row-sub">
              {dayAfterExtraClasses.length > 0 && `🏫 ${dayAfterExtraClasses.map((e) => e.name).join(', ')} • `}
              {(activeChild.dayAfterItems || [])[0]?.text || 'Lịch kiểm tra, nộp bài, sự kiện sắp tới'}
            </div>
          </div>
          <span className="etivi-chev">{openSection === 'dayafter' ? '▾' : '›'}</span>
        </div>

        {openSection === 'dayafter' && (
          <div className="etivi-drawer">
            {dayAfterExtraClasses.map((ec) => (
              <div key={ec.id} className="study-item-row"><span style={{ fontSize: 12.5 }}>🏫 Học thêm: <b>{ec.name}</b> ({ec.startTime}–{ec.endTime})</span></div>
            ))}
            <div className="row" style={{ gap: 5, marginBottom: 8 }}>
              <input placeholder="VD: Kiểm tra 15p Sử..." value={newDayAfterText} onChange={(e) => setNewDayAfterText(e.target.value)} style={{ flex: 1 }} />
              <button className="sm primary" onClick={() => { if (!newDayAfterText.trim()) return; const txt = newDayAfterText.trim(); setNewDayAfterText(''); commit((b) => { b.children.find((x) => x.id === activeChild.id)?.dayAfterItems.push({ id: `da_${Date.now()}`, text: txt }); }); }}>+ Thêm</button>
            </div>
            {(activeChild.dayAfterItems || []).map((d) => (
              <div key={d.id} className="study-item-row">
                <span style={{ flex: 1, fontSize: 12.5 }}>📅 {d.text}</span>
                <button className="sm ghost" onClick={() => commit((b) => { const c = b.children.find((x) => x.id === activeChild.id); if (c) c.dayAfterItems = c.dayAfterItems.filter((x) => x.id !== d.id); })}>✕</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. GROUPED CARD 2: Zalo (Chữ + Ảnh) & Thời khóa biểu (0đ + Multi-Provider AI) */}
      <div className="etivi-section-title">Nhập bài Zalo &amp; Thời khóa biểu</div>
      <div className="etivi-group-card">
        {/* NHẬP BÀI ZALO (CHỮ + ẢNH + PHÂN BỔ THEO NGÀY) */}
        <div className="etivi-row" onClick={() => setOpenSection(openSection === 'zalo' ? '' : 'zalo')}>
          <div className="etivi-ic ic-blue">💬</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">
              Nhập bài cô giao qua Zalo (Chữ / Ảnh)
              <span className="badge green">Tự dọn ngày</span>
            </div>
            <div className="etivi-row-sub">
              T2–T5 giữ hết hôm sau • T6/T7/CN giữ đến T2 • Hỗ trợ phân bổ nhiều ngày
            </div>
          </div>
          <span className="etivi-chev">{openSection === 'zalo' ? '▾' : '›'}</span>
        </div>

        {openSection === 'zalo' && (
          <div className="etivi-drawer">
            {renderChildAssignBar('Nhập bài Zalo cho bé:')}

            <div className="row" style={{ gap: 6, marginBottom: 8 }}>
              <label className="btn-upload-chip primary">
                📷 Chụp / Chọn ảnh Zalo
                <input type="file" accept="image/*" onChange={handleZaloPhotoSelected} style={{ display: 'none' }} />
              </label>
              <button className="sm ghost" onClick={() => setShowAiKeyPanel(!showAiKeyPanel)}>
                🔑 {effectiveKeyPool.length > 0 ? `AI sẵn sàng (${effectiveKeyPool.length})` : 'Cài Key AI (0đ)'}
              </button>
            </div>

            {scanningZalo && (
              <div style={{ padding: 10, textAlign: 'center', color: 'var(--cyan)', fontWeight: 700, fontSize: 12.5 }}>
                🤖 {zaloStatusText || 'AI đang đọc ảnh tin nhắn Zalo...'}
              </div>
            )}

            {showAiKeyPanel && renderAiKeyManager()}

            <textarea
              rows={3}
              placeholder="Hoặc copy & dán trực tiếp tin nhắn cô giáo từ Zalo vào đây (0đ không cần Key)..."
              value={zaloRaw}
              onChange={(e) => setZaloRaw(e.target.value)}
              style={{ width: '100%', marginBottom: 8 }}
            />

            <div className="row" style={{ gap: 6, marginBottom: 8 }}>
              <button
                className="sm primary"
                onClick={() => {
                  const lines = parseZaloHomeworkText(zaloRaw);
                  setZaloParsed(lines.map((txt) => ({ text: txt, time: '19:30', validUntil: '' })));
                }}
              >
                ✨ Tách toàn bộ nội dung cô giao
              </button>
            </div>

            {zaloParsed.length > 0 && (
              <div className="schedule-box" style={{ marginBottom: 0 }}>
                <b style={{ fontSize: 12.5, color: 'var(--green)', display: 'block', marginBottom: 6 }}>
                  ✅ Sẽ hiện đầy đủ {zaloParsed.length} mục lên TV cho {activeChild.name}:
                </b>
                {zaloParsed.map((item, i) => (
                  <div key={i} className="study-item-row">
                    <span style={{ flex: 1, fontSize: 12.5 }}>💬 {item.text}</span>
                    <button className="sm ghost" onClick={() => setZaloParsed(zaloParsed.filter((_, idx) => idx !== i))}>✕</button>
                  </div>
                ))}

                <div className="row" style={{ gap: 6, marginTop: 8, marginBottom: 8 }}>
                  <select value={zaloExpiryMode} onChange={(e) => setZaloExpiryMode(e.target.value)} style={{ flex: 1, fontSize: 12, padding: '6px 8px' }}>
                    <option value="auto">🗓️ Tự động ({relDays.today.jsDay === 5 || relDays.today.jsDay === 6 || relDays.today.jsDay === 0 ? 'Cuối tuần → giữ đến hết T2' : `Tự nhận hạn / giữ hết ${shortVnDateLabel(defaultUntilYmd)}`})</option>
                    <option value="3days">⏳ Giao nhiều ngày (giữ 3 ngày)</option>
                    <option value="custom">📅 Tự chọn ngày hết hạn...</option>
                  </select>
                  {zaloExpiryMode === 'custom' && (
                    <input type="date" value={zaloCustomUntil} onChange={(e) => setZaloCustomUntil(e.target.value)} style={{ width: 132, fontSize: 11.5, padding: '5px' }} />
                  )}
                </div>

                {zaloParsed.length >= 2 && (
                  <label className="switch-wrap" style={{ fontSize: 12, marginBottom: 8 }}>
                    <span className="switch sm">
                      <input type="checkbox" checked={zaloDistribute} onChange={(e) => setZaloDistribute(e.target.checked)} />
                      <span className="slider" />
                    </span>
                    Tự động phân bổ chia đều các mục qua từng ngày đến hạn
                  </label>
                )}

                <button className="ok" style={{ width: '100%', padding: 9 }} onClick={handleApplyZaloItems}>
                  📺 Đẩy tất cả vào lịch {activeChild.name} &amp; Hiển thị lên TV
                </button>
              </div>
            )}
          </div>
        )}

        {/* THỜI KHÓA BIỂU TRÊN TRƯỜNG */}
        <div className="etivi-row" onClick={() => setOpenSection(openSection === 'tkb' ? '' : 'tkb')}>
          <div className="etivi-ic ic-indigo">📷</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">
              Thời khóa biểu trên trường
              <span className="badge live">{effectiveKeyPool.length > 0 ? 'AI sẵn sàng' : 'Mẫu 0đ'}</span>
            </div>
            <div className="etivi-row-sub">
              Của {activeChild.name} • Chụp ảnh AI (Groq/Gemini/OpenRouter) hoặc chọn Mẫu 1 chạm
            </div>
          </div>
          <span className="etivi-chev">{openSection === 'tkb' ? '▾' : '›'}</span>
        </div>

        {openSection === 'tkb' && (
          <div className="etivi-drawer">
            {renderChildAssignBar('Gán Thời khóa biểu này cho bé:')}

            <div className="chips" style={{ marginBottom: 8 }}>
              {Object.entries(TIMETABLE_TEMPLATES).map(([k, tpl]) => (
                <span key={k} className="chip" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => handleApplyTemplate(k)}>✨ {tpl.label}</span>
              ))}
            </div>

            <div className="row" style={{ gap: 6, marginBottom: 8 }}>
              <label className="btn-upload-chip primary">
                📷 Chụp / Chọn ảnh TKB
                <input type="file" accept="image/*" onChange={handleTkbPhotoSelected} style={{ display: 'none' }} />
              </label>
              <button className="sm ghost" onClick={openDraftEditorForActiveChild}>✏️ Sửa bảng</button>
              <button className="sm ghost" onClick={() => setShowAiKeyPanel(!showAiKeyPanel)}>
                🔑 {effectiveKeyPool.length > 0 ? `Key AI (${effectiveKeyPool.length})` : 'Thêm Key AI'}
              </button>
            </div>

            {showAiKeyPanel && renderAiKeyManager()}

            {scanningTkb && (
              <div style={{ padding: 10, textAlign: 'center', color: 'var(--cyan)', fontWeight: 700, fontSize: 12.5 }}>
                🤖 {scanStatusText || 'AI đang đọc Thời khóa biểu...'}
              </div>
            )}

            {scanPreviewUrl && (
              <img src={scanPreviewUrl} alt="Ảnh TKB" style={{ width: '100%', maxHeight: 165, objectFit: 'contain', borderRadius: 10, marginBottom: 8, background: 'rgba(0,0,0,.25)' }} />
            )}

            {scanDraft && (
              <div style={{ marginTop: 4 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}>👔 Ngày mặc đồng phục ({activeChild.name}):</div>
                <div className="row" style={{ gap: 4, marginBottom: 8 }}>
                  {STUDY_DAYS.slice(0, 6).map((d) => {
                    const on = (scanDraft.uniformDays || []).includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        className={`sm ${on ? 'primary' : 'ghost'}`}
                        style={{ flex: 1, padding: '4px 2px', fontSize: 11 }}
                        onClick={() =>
                          setScanDraft((prev) => {
                            const next = structuredClone(prev);
                            const arr = next.uniformDays || [];
                            next.uniformDays = arr.includes(d.key) ? arr.filter((x) => x !== d.key) : [...arr, d.key];
                            return next;
                          })
                        }
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>

                <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 4, color: 'var(--cyan)' }}>
                  👆 Chạm chọn nhanh môn vào <b>{STUDY_DAYS.find((d) => d.key === activeDraftSlot.dayKey)?.label} ({activeDraftSlot.part === 'morning' ? 'Sáng' : 'Chiều'})</b>:
                </div>
                <div className="chips" style={{ marginBottom: 8 }}>
                  {QUICK_SUBJECT_CHIPS.map((sub) => (
                    <span key={sub} className="chip" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => handleQuickAddSubjectChip(sub)}>+ {sub}</span>
                  ))}
                </div>

                {STUDY_DAYS.slice(0, 6).map((d) => {
                  const row = scanDraft.timetable[d.key] || { morning: [], afternoon: [] };
                  return (
                    <div key={d.key} style={{ padding: 7, borderRadius: 10, marginBottom: 6, background: 'var(--card)', border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, marginBottom: 4 }}>{d.label}</div>
                      <div className="row" style={{ gap: 5 }}>
                        <input
                          placeholder="Buổi sáng..."
                          value={(row.morning || []).join(', ')}
                          onFocus={() => setActiveDraftSlot({ dayKey: d.key, part: 'morning' })}
                          onChange={(e) => handleUpdateDraftDay(d.key, 'morning', e.target.value)}
                          style={{ flex: 1, minWidth: 120, fontSize: 11.5, padding: '5px 7px' }}
                        />
                        <input
                          placeholder="Buổi chiều..."
                          value={(row.afternoon || []).join(', ')}
                          onFocus={() => setActiveDraftSlot({ dayKey: d.key, part: 'afternoon' })}
                          onChange={(e) => handleUpdateDraftDay(d.key, 'afternoon', e.target.value)}
                          style={{ flex: 1, minWidth: 110, fontSize: 11.5, padding: '5px 7px' }}
                        />
                      </div>
                    </div>
                  );
                })}
                <button className="primary" style={{ width: '100%', marginTop: 4 }} onClick={handleApplyDraftTimetable}>
                  💾 Lưu TKB cho {activeChild.avatar} {activeChild.name} &amp; Đồng bộ TV
                </button>
              </div>
            )}
          </div>
        )}

        {/* QUY TẮC NHẮC ĐỒ DÙNG */}
        <div className="etivi-row" onClick={() => setOpenSection(openSection === 'rules' ? '' : 'rules')}>
          <div className="etivi-ic ic-amber">🎒</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">Quy tắc tự nhắc đồ dùng theo môn</div>
            <div className="etivi-row-sub">Đang bật {rules.length} môn: {rules.slice(0, 3).map((r) => r.subject).join(', ')}...</div>
          </div>
          <span className="etivi-chev">{openSection === 'rules' ? '▾' : '›'}</span>
        </div>

        {openSection === 'rules' && (
          <div className="etivi-drawer">
            {rules.map((r, idx) => (
              <div key={idx} className="study-item-row">
                <div style={{ flex: 1, fontSize: 12.5 }}><b>{r.subject}</b> → <span style={{ color: 'var(--muted)' }}>{r.items}</span></div>
                <button className="sm ghost" onClick={() => commit((b) => { b.subjectPackRules.splice(idx, 1); })}>✕</button>
              </div>
            ))}
            <div className="row" style={{ gap: 5, marginTop: 8 }}>
              <input placeholder="Môn" value={newRuleSubject} onChange={(e) => setNewRuleSubject(e.target.value)} style={{ width: 100 }} />
              <input placeholder="Đồ mang" value={newRuleItems} onChange={(e) => setNewRuleItems(e.target.value)} style={{ flex: 1 }} />
              <button className="sm primary" onClick={() => { if (!newRuleSubject.trim() || !newRuleItems.trim()) return; const s = newRuleSubject.trim(), it = newRuleItems.trim(); setNewRuleSubject(''); setNewRuleItems(''); commit((b) => { b.subjectPackRules.push({ subject: s, items: it }); }); }}>+ Thêm</button>
            </div>
          </div>
        )}

        {/* QUẢN LÝ KEY AI DÙNG CHUNG / CÁ NHÂN */}
        <div className="etivi-row" onClick={() => setOpenSection(openSection === 'aikeys' ? '' : 'aikeys')}>
          <div className="etivi-ic ic-purple">🔑</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">
              Cài đặt Key AI miễn phí
              <span className={`badge ${effectiveKeyPool.length > 0 ? 'green' : 'amber'}`}>
                {effectiveKeyPool.length > 0 ? `${effectiveKeyPool.length} Key` : 'Tùy chọn'}
              </span>
            </div>
            <div className="etivi-row-sub">Groq · Gemini · OpenRouter • Tự chuyển Key khi hết hạn mức</div>
          </div>
          <span className="etivi-chev">{openSection === 'aikeys' ? '▾' : '›'}</span>
        </div>

        {openSection === 'aikeys' && <div className="etivi-drawer">{renderAiKeyManager()}</div>}
      </div>

      {/* 5. GROUPED CARD 3: Cấu hình hiển thị TV */}
      <div className="etivi-section-title">{t('Nhắc lịch học trên TV', 'TV Study Board Display')}</div>
      <div className="etivi-group-card">
        <div className="etivi-row" onClick={() => setOpenSection(openSection === 'tv' ? '' : 'tv')}>
          <div className="etivi-ic ic-green">📺</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">{t('Tần suất nhắc & Lời nhắn chân trang TV', 'Reminder Frequency & TV Footer Banner')}</div>
            <div className="etivi-row-sub">
              {tvCfg.intervalMinutes > 0
                ? t(`Mỗi ${tvCfg.intervalMinutes}p xem • Fit tĩnh không chạy chữ`, `Every ${tvCfg.intervalMinutes}m • Static auto-fit (no scroll)`)
                : t('Chiếu theo yêu cầu hoặc buổi tối • Fit tĩnh', 'On demand or evening • Static auto-fit')}
            </div>
          </div>
          <span className="etivi-chev">{openSection === 'tv' ? '▾' : '›'}</span>
        </div>

        {openSection === 'tv' && (
          <div className="etivi-drawer">
            <div className="row" style={{ gap: 6, marginBottom: 10 }}>
              {[0, 15, 30, 45, 60].map((m) => (
                <button key={m} className={`sm ${Number(tvCfg.intervalMinutes) === m ? 'primary' : 'ghost'}`} style={{ flex: 1 }} onClick={() => commit((b) => { b.tvDisplay.intervalMinutes = m; })}>
                  {m === 0 ? t('Tắt', 'Off') : `${m}${t('p', 'm')}`}
                </button>
              ))}
            </div>
            <input value={tvCfg.bannerMessage || ''} onChange={(e) => { const v = e.target.value; commit((b) => { b.tvDisplay.bannerMessage = v; }); }} style={{ width: '100%' }} placeholder={t('Lời nhắn chân trang TV...', 'Footer banner message on TV...')} />
          </div>
        )}

        {/* TV Content Scope: School + Timetable Only vs Include Extra Classes */}
        <div className="etivi-row" style={{ cursor: 'default', flexWrap: 'wrap', gap: 8 }}>
          <div className="etivi-ic ic-indigo">📋</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">{t('Nội dung hiển thị trên TV', 'TV Study Board Content Scope')}</div>
            <div className="etivi-row-sub">
              {tvCfg.contentScope === 'school_and_extra'
                ? t('Đang hiện: Lời nhắc cô trên trường + TKB + Dặn dò Học thêm', 'Showing: School notes + Timetable + Extra Classes')
                : t('Đang hiện: Chỉ lời nhắc cô trên trường & Thời khóa biểu', 'Showing: School notes & Timetable only')}
            </div>
          </div>
          <div className="seg-2" style={{ width: '100%' }}>
            <button
              type="button"
              className={`seg-btn ${tvCfg.contentScope !== 'school_and_extra' ? 'active' : ''}`}
              onClick={() => commit((b) => { b.tvDisplay.contentScope = 'school_only'; }, '🏫 TV chỉ hiện lời nhắc trên trường & TKB!')}
            >
              🏫 {t('Chỉ trường & TKB', 'School & TKB only')}
            </button>
            <button
              type="button"
              className={`seg-btn ${tvCfg.contentScope === 'school_and_extra' ? 'active' : ''}`}
              onClick={() => commit((b) => { b.tvDisplay.contentScope = 'school_and_extra'; }, '📚 TV hiện cả trường, TKB & Dặn dò Học thêm!')}
            >
              📚 {t('Thêm cả Học thêm', '+ Extra Classes')}
            </button>
          </div>
        </div>

        <div className="etivi-row" style={{ cursor: 'default' }}>
          <div className="etivi-ic ic-amber">🌙</div>
          <div className="etivi-row-main">
            <div className="etivi-row-title">{t(`Tự bật bảng học tập lúc ${tvCfg.autoEveningTime || '20:00'}`, `Auto-show Study Board at ${tvCfg.autoEveningTime || '20:00'}`)}</div>
            <div className="etivi-row-sub">{t('Hiện nổi bật bài cô giao & đồ soạn cặp tối nay', 'Highlights homework & tomorrow packing list')}</div>
          </div>
          <label className="switch sm">
            <input type="checkbox" checked={!!tvCfg.autoEveningEnabled} onChange={(e) => commit((b) => { b.tvDisplay.autoEveningEnabled = e.target.checked; })} />
            <span className="slider" />
          </label>
        </div>
      </div>

      {/* 6. Compact High-Contrast Live TV Preview */}
      <div className="card compact-card" style={{ background: '#07122b', color: '#f8fafc', borderColor: '#38bdf8' }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <b style={{ fontSize: 12.5, color: '#fde047' }}>
            📺 Xem trước trên TV (Fit tĩnh 100% — Đứng yên, không chạy chữ)
          </b>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${gridPreviewCols}, minmax(0, 1fr))`, gap: 8 }}>
          {displayedPreviewChildren.map((c) => {
            const cActive = (c.todayItems || []).filter((t) => isItemActiveOnDate(t, todayYmd));
            const cPack = getPackItemsForDay(c, relDays.tomorrow.key, rules);
            const cTom = c.weeklyTimetable?.[relDays.tomorrow.key] || { morning: [] };
            const cTodayEc = getExtraClassesForDay(c, relDays.today.key);
            return (
              <div key={c.id} style={{ background: '#0f1c3a', border: `2px solid ${c.color}`, borderRadius: 12, padding: 9, fontSize: 11.5 }}>
                <div style={{ fontWeight: 900, fontSize: 13, marginBottom: 6, color: '#fff' }}>
                  {c.avatar} {c.name} <span style={{ opacity: 0.75, fontWeight: 600, fontSize: 11 }}>{c.grade}</span>
                </div>
                {cTodayEc.map((ec) => (
                  <div key={ec.id} style={{ padding: '4px 6px', borderRadius: 7, marginBottom: 4, background: 'rgba(14,165,233,.25)', color: '#bae6fd', fontWeight: 700 }}>
                    🏫 {ec.startTime} {ec.name}
                  </div>
                ))}
                {cActive.map((t) => {
                  const life = getItemLifecycleBadge(t, todayYmd);
                  const over = isTimePassedToday(t.time);
                  return (
                    <div
                      key={t.id}
                      style={{
                        padding: '5px 7px',
                        borderRadius: 7,
                        marginBottom: 4,
                        background: over ? 'rgba(245,158,11,.26)' : 'rgba(255,255,255,.1)',
                        borderLeft: `3px solid ${life?.urgent ? '#f43f5e' : over ? '#facc15' : '#38bdf8'}`,
                        color: '#fff',
                        lineHeight: 1.35
                      }}
                    >
                      <b>{t.source === 'zalo' ? '💬 ' : '• '}{t.text}</b>
                      {life && <div style={{ fontSize: 10, color: '#fde047', marginTop: 2 }}>{life.text}</div>}
                    </div>
                  );
                })}
                <div style={{ color: '#7dd3fc', marginTop: 6, fontSize: 11, fontWeight: 700 }}>
                  📘 Mai: {cTom.morning.join(' · ') || '—'}
                </div>
                {cPack.length > 0 && (
                  <div style={{ marginTop: 4, padding: '4px 6px', borderRadius: 7, background: 'rgba(250,204,21,.2)', color: '#fef08a', fontWeight: 800, fontSize: 11 }}>
                    🎒 {cPack.map((p) => p.items).join(' • ')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
        </>
      )}
    </>
  );
}
