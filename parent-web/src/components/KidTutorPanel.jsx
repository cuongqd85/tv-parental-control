import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  blobToBase64,
  buildLessonContextForTutor,
  evaluateSpeakingHybrid,
  generatePracticeQuizWithAI,
  generateSpeakingPromptsWithAI,
  getChildRecentAttempts,
  getChildWeakPointsSummary,
  gradeHomeworkPhotoWithAI,
  gradeLocalQuizDeterministic,
  gradeWrittenAnswersWithAI,
  speakEnglishText,
  TUTOR_SUBJECT_OPTIONS
} from '../utils/studyTutorHelper';
import {
  getOfflinePhonemeEnabled,
  isLocalWav2Vec2Ready,
  preloadLocalWav2Vec2,
  saveOfflinePhonemeEnabledLocal
} from '../utils/pronunciationEngine';
import { findLinkedStudyChild } from '../utils/extraStudyHelper';
import { formatYmd } from '../utils/studyHelper';

function renderStars(count) {
  const n = Math.max(1, Math.min(5, Math.round(Number(count) || 1)));
  return '⭐'.repeat(n);
}

function modeLabel(mode) {
  if (mode === 'photo') return '📷 Ảnh vở';
  if (mode === 'write') return '✍️ Viết';
  if (mode === 'speaking') return '🎙️ Nghe & Nói';
  return '📝 Trắc nghiệm';
}

export default function KidTutorPanel({
  extraChild = null,
  studyChild = null,
  allExtraChildren = [],
  allStudyChildren = [],
  incomingSharedPhoto = null,
  onClearIncomingSharedPhoto,
  tutorProgress = null,
  onRecordAttempt,
  effectiveKeyPool = [],
  azureSpeechConfig = { key: '', region: 'southeastasia' },
  isKidView = false,
  onOpenAiKeySettings,
  notify
}) {
  const childId = extraChild?.id || studyChild?.id || 'default';
  const childName = extraChild?.name || studyChild?.name || 'Con';
  const grade = studyChild?.grade || '';
  const todayYmd = formatYmd();

  // Dynamic family child list for AI auto-classification (ZERO hardcoded names)
  const childCandidates = useMemo(() => {
    const sourceExtra = Array.isArray(allExtraChildren) && allExtraChildren.length > 0
      ? allExtraChildren
      : (extraChild ? [extraChild] : []);
    if (sourceExtra.length > 0) {
      return sourceExtra.filter((c) => c && c.id).map((ec) => {
        const linked = findLinkedStudyChild(ec, allStudyChildren) || (ec.id === extraChild?.id ? studyChild : null);
        return {
          id: ec.id,
          name: ec.name || linked?.name || 'Bé',
          avatar: ec.avatar || linked?.avatar || '👶',
          grade: linked?.grade || '',
          keywords: ec.commentKeyword || ec.name || '',
          classNames: (ec.classes || []).map((cl) => cl.name).filter(Boolean)
        };
      });
    }
    const sourceStudy = Array.isArray(allStudyChildren) && allStudyChildren.length > 0
      ? allStudyChildren
      : (studyChild ? [studyChild] : []);
    return sourceStudy.filter((c) => c && c.id).map((sc) => ({
      id: sc.id,
      name: sc.name || 'Bé',
      avatar: sc.avatar || '👶',
      grade: sc.grade || '',
      keywords: sc.name || '',
      classNames: (sc.extraClasses || []).map((cl) => cl.name).filter(Boolean)
    }));
  }, [allExtraChildren, allStudyChildren, extraChild, studyChild]);

  const [selectedLessonKey, setSelectedLessonKey] = useState('');
  const [tutorMode, setTutorMode] = useState('quiz'); // 'quiz' | 'write' | 'photo' | 'speaking'
  const [focusMode, setFocusMode] = useState('lesson'); // 'lesson' | 'teacher_feedback' | 'vocab_spelling' | 'weak_points'

  // Loading & error
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Mode 1: Quiz state
  const [quizData, setQuizData] = useState(null);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [quizHintsOpen, setQuizHintsOpen] = useState({});
  const [quizResult, setQuizResult] = useState(null);

  // Mode 2: Write state
  const [writeTask, setWriteTask] = useState('');
  const [writeAnswer, setWriteAnswer] = useState('');
  const [writeResult, setWriteResult] = useState(null);

  // Mode 3: Photo state (Multi-page up to 6 pages + Camera + Gallery + Share Target + Paste + Auto-classify)
  const MAX_PHOTO_PAGES = 6;
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const [photoItems, setPhotoItems] = useState([]); // [{ id, file, previewUrl }]
  const [photoNote, setPhotoNote] = useState('');
  const [photoChildMode, setPhotoChildMode] = useState(() => (childCandidates.length > 1 ? 'auto' : childId));
  const [photoSubject, setPhotoSubject] = useState('auto');
  const [photoResult, setPhotoResult] = useState(null);
  const [speakingBusyText, setSpeakingBusyText] = useState(false);

  // Mode 4: Speaking & Real Audio Pronunciation state
  const [speakingSet, setSpeakingSet] = useState(null);
  const [activeSpeakIdx, setActiveSpeakIdx] = useState(0);
  const [customSpeakText, setCustomSpeakText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [speakingResult, setSpeakingResult] = useState(null);
  const [offlineWav2VecEnabled, setOfflineWav2VecEnabled] = useState(() => getOfflinePhonemeEnabled());
  const [workerProgress, setWorkerProgress] = useState(null);
  const [workerReady, setWorkerReady] = useState(() => isLocalWav2Vec2Ready());
  const [workerBusy, setWorkerBusy] = useState(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const streamRef = useRef(null);
  const speechRecRef = useRef(null);
  const recordTimerRef = useRef(null);

  // Reinforcement drill answers
  const [drillAnswers, setDrillAnswers] = useState({});
  const [drillChecked, setDrillChecked] = useState({});

  const lessonCtx = useMemo(
    () => buildLessonContextForTutor({ extraChild, studyChild, selectedLessonKey, todayYmd }),
    [extraChild, studyChild, selectedLessonKey, todayYmd]
  );

  const weakPointsList = useMemo(
    () => getChildWeakPointsSummary(tutorProgress, childId, 8),
    [tutorProgress, childId]
  );

  const recentAttempts = useMemo(
    () => getChildRecentAttempts(tutorProgress, childId, 5),
    [tutorProgress, childId]
  );

  // Cleanup audio streams & object URLs on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      try { speechRecRef.current?.stop(); } catch {}
      try { streamRef.current?.getTracks().forEach((t) => t.stop()); } catch {}
    };
  }, []);

  const photoItemsRef = useRef([]);
  useEffect(() => { photoItemsRef.current = photoItems; }, [photoItems]);

  useEffect(() => {
    return () => {
      for (const item of photoItemsRef.current) {
        if (item?.previewUrl && item.previewUrl.startsWith('blob:')) {
          try { URL.revokeObjectURL(item.previewUrl); } catch {}
        }
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioUrl && audioUrl.startsWith('blob:')) {
        try { URL.revokeObjectURL(audioUrl); } catch {}
      }
    };
  }, [audioUrl]);

  const appendPhotoFiles = (fileList) => {
    const incoming = Array.from(fileList || []).filter((f) => f && (!f.type || f.type.startsWith('image/')));
    if (incoming.length === 0) return;
    setPhotoResult(null);
    setErrorMsg('');
    setPhotoItems((prev) => {
      const remaining = Math.max(0, MAX_PHOTO_PAGES - prev.length);
      if (remaining === 0) {
        notify?.(`Đã đủ tối đa ${MAX_PHOTO_PAGES} trang — xóa bớt 1 ảnh để thêm nhé!`);
        return prev;
      }
      const added = incoming.slice(0, remaining).map((f) => {
        let previewUrl = '';
        try { previewUrl = URL.createObjectURL(f); } catch {}
        return {
          id: `pg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file: f,
          previewUrl
        };
      });
      if (incoming.length > remaining) {
        notify?.(`Chỉ nhận thêm ${remaining} trang (tối đa ${MAX_PHOTO_PAGES} trang/lượt chấm).`);
      }
      return [...prev, ...added];
    });
  };

  // Receive photo shared from Zalo / Gallery / Google Photos via Web Share Target
  useEffect(() => {
    if (!incomingSharedPhoto?.file) return;
    const f = incomingSharedPhoto.file;
    setTutorMode('photo');
    appendPhotoFiles([f]);
    if (incomingSharedPhoto.note) setPhotoNote(incomingSharedPhoto.note);
    setPhotoChildMode(childCandidates.length > 1 ? 'auto' : childId);
    setPhotoSubject('auto');
    onClearIncomingSharedPhoto?.();
  }, [incomingSharedPhoto, childCandidates.length, childId, onClearIncomingSharedPhoto]);

  const emitAttempt = async (attempt, targetChildId = childId) => {
    if (!onRecordAttempt) return;
    try {
      await onRecordAttempt(targetChildId || childId, attempt);
    } catch {
      // Keep UI smooth even if offline
    }
  };

  // ==================== MODE 1: QUIZ ====================
  const handleGenerateQuiz = async (overrideFocus) => {
    const modeToUse = overrideFocus || focusMode;
    if (overrideFocus) setFocusMode(overrideFocus);
    setTutorMode('quiz');
    setErrorMsg('');
    setBusy(true);
    setQuizResult(null);
    setQuizAnswers({});
    setQuizHintsOpen({});
    setStatusText('Đang tạo 5 câu luyện tập sát bài học...');
    try {
      const q = await generatePracticeQuizWithAI({
        childName,
        grade,
        contextPrompt: lessonCtx.contextPrompt,
        focusMode: modeToUse,
        weakPoints: weakPointsList.map((w) => w.tag),
        keyPool: effectiveKeyPool,
        onStatus: setStatusText
      });
      setQuizData(q);
      notify?.(`✨ Đã tạo ${q.questions.length} câu luyện tập cho ${childName}!`);
    } catch (err) {
      setErrorMsg(err?.message || 'Chưa tạo được bài luyện — thử lại sau.');
    } finally {
      setBusy(false);
      setStatusText('');
    }
  };

  const handleSubmitQuiz = async () => {
    if (!quizData?.questions?.length) return;
    const res = gradeLocalQuizDeterministic(quizData.questions, quizAnswers);
    setQuizResult(res);
    await emitAttempt({
      mode: 'quiz',
      subject: 'Tiếng Anh',
      title: quizData.title || lessonCtx.lessonTitle,
      score10: res.score10,
      stars: res.stars,
      weakPoints: res.weakPoints,
      summaryVi: `Đúng ${res.correctCount}/${res.total} câu.`,
      providerUsed: quizData.providerUsed || 'local-deterministic'
    });
    notify?.(`🎯 Điểm của ${childName}: ${res.score10}/10 (${renderStars(res.stars)})`);
  };

  const handleRetryWrongOnly = () => {
    if (!quizResult?.wrongQuestions?.length) return;
    setQuizData({
      title: `Làm lại ${quizResult.wrongQuestions.length} câu sai`,
      topicSummary: 'Luyện kỹ lại các câu vừa nhầm để nhớ chắc hơn!',
      questions: quizResult.wrongQuestions,
      providerUsed: quizData?.providerUsed || ''
    });
    setQuizAnswers({});
    setQuizHintsOpen({});
    setQuizResult(null);
  };

  // ==================== MODE 2: WRITE ====================
  const handleGradeWriting = async () => {
    setErrorMsg('');
    setBusy(true);
    setWriteResult(null);
    setDrillAnswers({});
    setDrillChecked({});
    setStatusText('AI đang đọc & chấm bài viết...');
    try {
      const res = await gradeWrittenAnswersWithAI({
        childName,
        childId,
        grade,
        contextPrompt: lessonCtx.contextPrompt,
        taskPrompt: writeTask.trim() || lessonCtx.selectedLesson?.viHomework || 'Viết câu theo bài học',
        studentAnswer: writeAnswer,
        childCandidates,
        selectedChildMode: childId,
        selectedSubject: 'auto',
        keyPool: effectiveKeyPool,
        onStatus: setStatusText
      });
      setWriteResult(res);
      await emitAttempt({
        mode: 'write',
        subject: res.detectedSubject || 'Tiếng Anh',
        title: (writeTask.trim() || lessonCtx.lessonTitle).slice(0, 70),
        score10: res.score10,
        stars: res.stars,
        weakPoints: res.weakPoints,
        summaryVi: res.summaryVi,
        providerUsed: res.providerUsed
      });
      notify?.(`✅ Đã chấm xong: ${res.score10}/10 (${renderStars(res.stars)})`);
    } catch (err) {
      setErrorMsg(err?.message || 'Chấm bài viết chưa thành công.');
    } finally {
      setBusy(false);
      setStatusText('');
    }
  };

  // ==================== MODE 3: PHOTO (MULTI-PAGE UP TO 6) ====================
  const handleRemovePhotoPage = (id) => {
    setPhotoItems((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target?.previewUrl && target.previewUrl.startsWith('blob:')) {
        try { URL.revokeObjectURL(target.previewUrl); } catch {}
      }
      return prev.filter((x) => x.id !== id);
    });
    setPhotoResult(null);
  };

  const handleClearAllPhotos = () => {
    for (const item of photoItems) {
      if (item?.previewUrl && item.previewUrl.startsWith('blob:')) {
        try { URL.revokeObjectURL(item.previewUrl); } catch {}
      }
    }
    setPhotoItems([]);
    setPhotoResult(null);
  };

  const handlePhotoSelected = (e) => {
    const list = e.target.files;
    if (list && list.length > 0) appendPhotoFiles(list);
    e.target.value = '';
  };

  const handlePhotoPaste = (e) => {
    const items = e.clipboardData?.items || [];
    const imgs = [];
    for (const it of items) {
      if (it.type && it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) imgs.push(f);
      }
    }
    if (imgs.length > 0) {
      e.preventDefault();
      appendPhotoFiles(imgs);
      notify?.(`📋 Đã thêm ${imgs.length} ảnh bài làm từ khay nhớ tạm!`);
    }
  };

  const handleGradePhoto = async () => {
    if (photoItems.length === 0) {
      setErrorMsg('Hãy chụp ảnh mới hoặc chọn ảnh bài làm có sẵn trước nhé!');
      return;
    }
    setErrorMsg('');
    setBusy(true);
    setPhotoResult(null);
    setDrillAnswers({});
    setDrillChecked({});
    setStatusText(
      photoItems.length > 1
        ? `AI đang đọc & chấm gộp ${photoItems.length} trang bài làm...`
        : 'AI đang đọc chữ viết tay & phân loại bài làm...'
    );
    try {
      const selectedTarget = photoChildMode === 'auto'
        ? null
        : childCandidates.find((c) => c.id === photoChildMode);
      const res = await gradeHomeworkPhotoWithAI({
        files: photoItems.map((x) => x.file),
        childName: selectedTarget?.name || childName,
        childId: selectedTarget?.id || childId,
        grade: selectedTarget?.grade || grade,
        contextPrompt: lessonCtx.contextPrompt,
        extraNote: photoNote.trim(),
        childCandidates,
        selectedChildMode: photoChildMode,
        selectedSubject: photoSubject,
        keyPool: effectiveKeyPool,
        onStatus: setStatusText
      });
      setPhotoResult(res);
      const saveChildId = res.detectedChildId || selectedTarget?.id || childId;
      const saveChildName = res.detectedChildName || selectedTarget?.name || childName;
      await emitAttempt(
        {
          mode: 'photo',
          subject: res.detectedSubject || 'Khác',
          title:
            photoNote.trim() ||
            `${res.detectedSubject || 'Bài vở'} • ${saveChildName}${photoItems.length > 1 ? ` (${photoItems.length} trang)` : ''}`,
          score10: res.score10,
          stars: res.stars,
          weakPoints: res.weakPoints,
          summaryVi: res.summaryVi,
          providerUsed: res.providerUsed
        },
        saveChildId
      );
      notify?.(`📷 Đã chấm ${photoItems.length} trang cho ${saveChildName} (${res.detectedSubject}): ${res.score10}/10`);
    } catch (err) {
      setErrorMsg(err?.message || 'Không chấm được ảnh bài làm.');
    } finally {
      setBusy(false);
      setStatusText('');
    }
  };

  const handlePlaySample = async (txt, rate = 1.0) => {
    setSpeakingBusyText(true);
    try {
      await speakEnglishText(txt, {
        rate,
        keyPool: effectiveKeyPool,
        azureConfig: azureSpeechConfig,
        onError: (msg) => notify?.(msg)
      });
    } finally {
      setSpeakingBusyText(false);
    }
  };

  // ==================== MODE 4: SPEAKING & PRONUNCIATION ====================
  const activeSpeakPrompt = useMemo(() => {
    if (customSpeakText.trim()) {
      return {
        id: 'custom',
        englishText: customSpeakText.trim(),
        ipa: '',
        vietnameseMeaning: 'Câu tự chọn để luyện phát âm',
        focusSound: '',
        tipVi: ''
      };
    }
    const list = speakingSet?.prompts || [];
    return list[activeSpeakIdx] || list[0] || null;
  }, [customSpeakText, speakingSet, activeSpeakIdx]);

  const handleGenerateSpeaking = async () => {
    setErrorMsg('');
    setBusy(true);
    setSpeakingResult(null);
    setCustomSpeakText('');
    setActiveSpeakIdx(0);
    setStatusText('AI đang soạn 4 câu luyện nói sát bài học...');
    try {
      const data = await generateSpeakingPromptsWithAI({
        childName,
        grade,
        contextPrompt: lessonCtx.contextPrompt,
        weakPoints: weakPointsList.map((w) => w.tag),
        keyPool: effectiveKeyPool,
        onStatus: setStatusText
      });
      setSpeakingSet(data);
      notify?.(`🎙️ Đã tạo ${data.prompts.length} câu luyện nói cho ${childName}!`);
    } catch (err) {
      setErrorMsg(err?.message || 'Chưa tạo được câu luyện nói.');
    } finally {
      setBusy(false);
      setStatusText('');
    }
  };

  const stopRecordingHardware = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    try { speechRecRef.current?.stop(); } catch {}
    speechRecRef.current = null;
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {}
    streamRef.current = null;
  };

  const handleStartRecording = async () => {
    setErrorMsg('');
    setSpeakingResult(null);
    setLiveTranscript('');
    setAudioBlob(null);
    setAudioUrl('');
    audioChunksRef.current = [];

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Thiết bị này chưa hỗ trợ ghi âm trong trình duyệt (hãy dùng Chrome hoặc ứng dụng TV Guard mới nhất).');
      return;
    }

    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true }
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      streamRef.current = stream;

      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
      const chosenMime = typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported
        ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || ''
        : '';
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      let transcriptCaptured = '';
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stopRecordingHardware();
        setIsRecording(false);
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || chosenMime || 'audio/webm' });
        if (blob.size < 400) {
          setErrorMsg('Đoạn ghi âm hơi ngắn hoặc chưa có tiếng — con bấm lại và nói rõ hơn nhé!');
          return;
        }
        setAudioBlob(blob);
        try {
          setAudioUrl(URL.createObjectURL(blob));
        } catch {}
        await evaluateSpeakingBlob(blob, transcriptCaptured);
      };

      // Avoid concurrent SpeechRecognition mic contention inside Android WebView;
      // Groq Whisper & Gemini Audio transcribe the recorded MediaRecorder blob directly!
      const isAndroidWebView = /;\s*wv\)/i.test(navigator.userAgent || '');
      const SpeechRec = !isAndroidWebView
        ? (window.SpeechRecognition || window.webkitSpeechRecognition)
        : null;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.lang = 'en-US';
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (event) => {
            let finalText = '';
            for (let i = 0; i < event.results.length; i += 1) {
              finalText += `${event.results[i][0]?.transcript || ''} `;
            }
            const clean = finalText.trim();
            transcriptCaptured = clean;
            setLiveTranscript(clean);
          };
          rec.onerror = () => {};
          rec.start();
          speechRecRef.current = rec;
        } catch {}
      }

      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => {
          if (s >= 29) {
            try { recorder.stop(); } catch {}
            return 30;
          }
          return s + 1;
        });
      }, 1000);
    } catch (err) {
      stopRecordingHardware();
      setIsRecording(false);
      setErrorMsg(
        err?.name === 'NotAllowedError'
          ? 'Chưa được cấp quyền Micro. Hãy bấm "Cho phép" khi thiết bị hỏi quyền ghi âm nhé!'
          : `Không mở được Micro: ${err?.message || 'kiểm tra quyền ghi âm'}`
      );
    }
  };

  const handleStopAndGradeRecording = () => {
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {
      stopRecordingHardware();
      setIsRecording(false);
    }
  };

  const handleWorkerProgress = (msg) => {
    if (!msg) return;
    if (msg.type === 'ready' || msg.status === 'ready') {
      setWorkerReady(true);
      setWorkerProgress({ status: 'ready', pct: 100, file: '' });
      return;
    }
    if (msg.type === 'error') {
      setWorkerProgress(null);
      return;
    }
    if (typeof msg.progress === 'number') {
      setWorkerProgress({
        status: msg.status || 'loading',
        pct: Math.max(0, Math.min(100, Math.round(msg.progress))),
        file: String(msg.file || '').split('/').pop() || ''
      });
    }
  };

  const handleToggleOfflineWav2Vec = () => {
    const next = !offlineWav2VecEnabled;
    saveOfflinePhonemeEnabledLocal(next);
    setOfflineWav2VecEnabled(next);
    if (next && !workerReady) {
      notify?.('🧩 Đã bật chế độ Wav2Vec2 Offline — bấm nút "Tải model" khi đang dùng Wi-Fi nhé!');
    }
  };

  const handlePreloadWav2Vec = async () => {
    setWorkerBusy(true);
    setErrorMsg('');
    setWorkerProgress({ status: 'loading', pct: 5, file: 'ONNX q8' });
    try {
      await preloadLocalWav2Vec2(handleWorkerProgress);
      setWorkerReady(true);
      notify?.('✅ Đã tải & lưu sẵn mô hình Wav2Vec2 ONNX trên máy (dùng offline 0đ)!');
    } catch (err) {
      setErrorMsg(err?.message || 'Chưa tải được mô hình Wav2Vec2 ONNX.');
      setWorkerProgress(null);
    } finally {
      setWorkerBusy(false);
    }
  };

  const evaluateSpeakingBlob = async (blob, fallbackText) => {
    setBusy(true);
    setErrorMsg('');
    setStatusText('Đang phân tích phát âm bằng động cơ lai...');
    try {
      let base64 = '';
      let mimeType = 'audio/webm';
      try {
        const enc = await blobToBase64(blob);
        base64 = enc.base64;
        mimeType = enc.mimeType;
      } catch {}
      const res = await evaluateSpeakingHybrid({
        audioBlob: blob,
        audioBase64: base64,
        audioMimeType: mimeType,
        transcriptFallback: fallbackText || liveTranscript,
        targetText: activeSpeakPrompt?.englishText || '',
        targetIpa: activeSpeakPrompt?.ipa || '',
        azureConfig: azureSpeechConfig,
        offlineWav2VecEnabled,
        childName,
        grade,
        contextPrompt: lessonCtx.contextPrompt,
        keyPool: effectiveKeyPool,
        onStatus: setStatusText,
        onWorkerProgress: handleWorkerProgress
      });
      setSpeakingResult(res);
      await emitAttempt({
        mode: 'speaking',
        subject: 'Tiếng Anh',
        title: (activeSpeakPrompt?.englishText || 'Luyện nói tiếng Anh').slice(0, 70),
        score10: res.score10,
        stars: res.stars,
        weakPoints: res.weakPoints,
        summaryVi: res.summaryVi,
        providerUsed: res.providerUsed
      });
      notify?.(`🎙️ Điểm nói của ${childName}: ${res.score10}/10 (${renderStars(res.stars)})`);
    } catch (err) {
      setErrorMsg(err?.message || 'Chưa chấm được phát âm — thử lại nhé!');
    } finally {
      setBusy(false);
      setStatusText('');
    }
  };

  const renderGradingCard = (res, prefix) => {
    if (!res) return null;
    return (
      <div className="card compact-card" style={{ borderColor: 'rgba(56,189,248,.6)', marginTop: 10 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div>
            <div style={{ fontSize: 22, fontWeight: 800, color: res.score10 >= 7.5 ? '#4ade80' : '#fbbf24' }}>
              {res.score10}/10 <span style={{ fontSize: 16 }}>{renderStars(res.stars)}</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>Chấm bởi {res.providerUsed}</div>
          </div>
          <span className="badge live" style={{ fontSize: 11.5 }}>Đã lưu sổ điểm</span>
        </div>

        {(res.detectedChildName || res.detectedSubject) && (
          <div style={{ marginBottom: 8, padding: '6px 9px', borderRadius: 9, background: 'rgba(139,92,246,.14)', border: '1px solid rgba(139,92,246,.4)', fontSize: 12 }}>
            <b>🏷️ Phân loại:</b> {res.detectedChildName || childName} • <b>{res.detectedSubject || 'Tiếng Anh'}</b>
            {res.detectionReasonVi && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{res.detectionReasonVi}</div>}
          </div>
        )}

        {res.transcribedText && (
          <div style={{ padding: '7px 9px', borderRadius: 9, background: 'rgba(148,163,184,.09)', fontSize: 12.5, marginBottom: 8 }}>
            <b>📖 Chữ đọc được trong ảnh:</b>
            <div style={{ whiteSpace: 'pre-line', marginTop: 2 }}>{res.transcribedText}</div>
          </div>
        )}

        <div style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(34,197,94,.12)', border: '1px solid rgba(34,197,94,.4)', fontSize: 13, marginBottom: 8 }}>
          <b>🌟 Lời khen:</b> {res.praiseVi}
          {res.summaryVi && <div style={{ marginTop: 4, color: 'var(--text)' }}>{res.summaryVi}</div>}
        </div>

        {(res.mistakes || []).length > 0 ? (
          <div style={{ marginBottom: 10 }}>
            <b style={{ fontSize: 13, display: 'block', marginBottom: 5 }}>🛠️ Các chỗ cần sửa ({res.mistakes.length}):</b>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {res.mistakes.map((m, idx) => (
                <div key={idx} style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--card)', border: '1px solid var(--border)', fontSize: 12.5 }}>
                  <div>
                    <span style={{ textDecoration: 'line-through', color: '#f87171', fontWeight: 700 }}>{m.wrong}</span>
                    <span style={{ margin: '0 6px' }}>→</span>
                    <span style={{ color: '#4ade80', fontWeight: 700 }}>{m.correction}</span>
                  </div>
                  {m.ruleVi && <div style={{ marginTop: 3, color: 'var(--muted)' }}>💡 {m.ruleVi}</div>}
                  {m.ipaHint && <div style={{ marginTop: 2, color: 'var(--cyan)', fontSize: 12 }}>🔊 {m.ipaHint}</div>}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--accent-green-text)', fontWeight: 700, marginBottom: 8 }}>
            🎉 Tuyệt vời! Không phát hiện lỗi đáng kể.
          </div>
        )}

        {(res.drills || []).length > 0 && (
          <div style={{ paddingTop: 8, borderTop: '1px dashed var(--border)' }}>
            <b style={{ fontSize: 13, display: 'block', marginBottom: 6 }}>💪 Luyện tăng cường ngay ({res.drills.length} câu):</b>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              {res.drills.map((d, di) => {
                const key = `${prefix}_${di}`;
                const checked = drillChecked[key];
                const ans = drillAnswers[key] || '';
                const norm = (x) => String(x || '').toLowerCase().replace(/[.!?,;:]+$/g, '').replace(/\s+/g, ' ').trim();
                const ok = checked && norm(ans) === norm(d.answer);
                return (
                  <div key={key} style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--card)', border: '1px solid var(--border)', fontSize: 12.5 }}>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>{di + 1}. {d.question}</div>
                    {d.hint && <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 4 }}>Gợi ý: {d.hint}</div>}
                    <div className="row" style={{ gap: 5 }}>
                      <input
                        placeholder="Gõ đáp án..."
                        value={ans}
                        onChange={(e) => setDrillAnswers((p) => ({ ...p, [key]: e.target.value }))}
                        style={{ flex: 1, fontSize: 12.5 }}
                      />
                      <button
                        type="button"
                        className="sm cyan"
                        onClick={() => setDrillChecked((p) => ({ ...p, [key]: true }))}
                      >
                        Kiểm tra
                      </button>
                    </div>
                    {checked && (
                      <div style={{ marginTop: 4, fontSize: 12, color: ok ? '#4ade80' : '#fbbf24', fontWeight: 700 }}>
                        {ok ? '✅ Chính xác!' : `💡 Đáp án chuẩn: ${d.answer}`}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Context Selector Card */}
      <div className="card compact-card" style={{ borderColor: 'rgba(139,92,246,.5)' }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <b style={{ fontSize: isKidView ? 16 : 14 }}>🧠 Gia sư &amp; Chấm bài AI — {childName}</b>
          <span className="badge" style={{ fontSize: 10.5 }}>
            {effectiveKeyPool.length > 0 ? `✓ ${effectiveKeyPool.length} Key AI (0đ)` : 'Chưa có Key AI'}
          </span>
        </div>

        {lessonCtx.recentLessons.length > 0 && (
          <select
            value={selectedLessonKey || lessonCtx.selectedLesson?.key || ''}
            onChange={(e) => setSelectedLessonKey(e.target.value)}
            style={{ width: '100%', fontSize: 12.5, marginBottom: 6 }}
          >
            {lessonCtx.recentLessons.map((l) => (
              <option key={l.key} value={l.key}>
                [{l.date}] {l.unit} — {l.className}
              </option>
            ))}
          </select>
        )}

        {lessonCtx.selectedLesson && (
          <div style={{ fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.45 }}>
            {lessonCtx.selectedLesson.viHomework && <div>📌 <b>BTVN:</b> {lessonCtx.selectedLesson.viHomework}</div>}
            {lessonCtx.selectedLesson.childComment && (
              <div style={{ color: 'var(--accent-amber-text)' }}>🌟 <b>Cô nhắc:</b> {lessonCtx.selectedLesson.childComment}</div>
            )}
          </div>
        )}

        {effectiveKeyPool.length === 0 && (
          <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 10, background: 'rgba(245,158,11,.13)', border: '1px solid rgba(245,158,11,.45)', fontSize: 12 }}>
            {isKidView
              ? 'Nhờ Bố/Mẹ thêm 1 Key AI miễn phí (Google Gemini / Groq) trong trang Quản lý để bật chấm bài nhé!'
              : (
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span>Chưa có Key AI miễn phí (khuyên Groq <code>gsk_...</code> hoặc Google Gemini <code>AQ....</code> để chấm ảnh &amp; nghe phát âm thật).</span>
                  {onOpenAiKeySettings && (
                    <button type="button" className="sm amber" onClick={onOpenAiKeySettings}>🔑 Cài Key</button>
                  )}
                </div>
              )}
          </div>
        )}
      </div>

      {/* 4 Mode Switch */}
      <div className="tutor-mode-grid">
        {[
          ['quiz', '📝', 'Trắc nghiệm'],
          ['write', '✍️', 'Viết'],
          ['photo', '📷', 'Ảnh vở'],
          ['speaking', '🎙️', 'Nghe & Nói']
        ].map(([key, icon, lbl]) => (
          <button
            key={key}
            type="button"
            className={`tutor-mode-btn ${tutorMode === key ? 'active' : ''}`}
            onClick={() => { setTutorMode(key); setErrorMsg(''); }}
          >
            <div style={{ fontSize: 18 }}>{icon}</div>
            <div>{lbl}</div>
          </button>
        ))}
      </div>

      {busy && (
        <div className="card compact-card" style={{ textAlign: 'center', color: 'var(--cyan)', fontWeight: 700, fontSize: 13.5 }}>
          🤖 {statusText || 'Đang xử lý...'}
        </div>
      )}

      {errorMsg && (
        <div className="card compact-card tutor-error-card">
          ⚠️ {errorMsg}
        </div>
      )}

      {/* MODE 1: INTERACTIVE QUIZ */}
      {tutorMode === 'quiz' && (
        <div className="card compact-card">
          <div className="chips" style={{ gap: 5, marginBottom: 8 }}>
            {[
              ['lesson', '📚 Cả buổi học'],
              ['teacher_feedback', '🌟 Lỗi cô nhắc'],
              ['vocab_spelling', '🔤 Từ vựng & Chính tả'],
              ['weak_points', '🎯 Điểm yếu tích lũy']
            ].map(([k, lbl]) => (
              <span
                key={k}
                className={`chip ${focusMode === k ? 'active' : ''}`}
                style={{ fontSize: 11.5, padding: '4px 9px' }}
                onClick={() => setFocusMode(k)}
              >
                {lbl}
              </span>
            ))}
          </div>
          <button
            type="button"
            className="primary"
            style={{ width: '100%', padding: '11px 14px', fontSize: 14, fontWeight: 700 }}
            disabled={busy}
            onClick={() => handleGenerateQuiz()}
          >
            ✨ Tạo 5 câu luyện tập sát bài học
          </button>

          {quizData && (
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <b style={{ fontSize: 15 }}>{quizData.title}</b>
                {quizData.topicSummary && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{quizData.topicSummary}</div>}
              </div>

              {quizData.questions.map((q, idx) => {
                const resItem = quizResult?.results?.find((r) => r.id === q.id);
                const hintOpen = !!quizHintsOpen[q.id];
                return (
                  <div
                    key={q.id}
                    style={{
                      padding: 11,
                      borderRadius: 12,
                      background: 'var(--card)',
                      border: `1.5px solid ${resItem ? (resItem.isCorrect ? 'rgba(34,197,94,.65)' : 'rgba(244,63,94,.65)') : 'var(--border)'}`
                    }}
                  >
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                      <span className="badge" style={{ fontSize: 10.5 }}>Câu {idx + 1} • {q.skillTag}</span>
                      {q.hint && (
                        <button
                          type="button"
                          className="link-btn"
                          style={{ fontSize: 11.5, padding: 0 }}
                          onClick={() => setQuizHintsOpen((m) => ({ ...m, [q.id]: !m[q.id] }))}
                        >
                          💡 {hintOpen ? 'Ẩn gợi ý' : 'Gợi ý'}
                        </button>
                      )}
                    </div>
                    <div style={{ fontSize: isKidView ? 15.5 : 14, fontWeight: 700, marginBottom: 3 }}>{q.prompt}</div>
                    {q.promptVi && <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>{q.promptVi}</div>}
                    {hintOpen && <div style={{ fontSize: 12, color: 'var(--accent-amber-text)', marginBottom: 6 }}>💡 {q.hint}</div>}

                    {q.type === 'mcq' && q.options.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {q.options.map((opt, oi) => {
                          const selected = quizAnswers[q.id] === opt;
                          return (
                            <button
                              key={oi}
                              type="button"
                              className={`sm ${selected ? 'primary' : 'ghost'}`}
                              disabled={Boolean(quizResult)}
                              style={{ justifyContent: 'flex-start', textAlign: 'left', padding: '9px 11px', fontSize: isKidView ? 14 : 13 }}
                              onClick={() => setQuizAnswers((p) => ({ ...p, [q.id]: opt }))}
                            >
                              <b>{String.fromCharCode(65 + oi)}.</b>&nbsp;{opt}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <input
                        placeholder={q.type === 'fix' ? 'Viết lại câu đúng...' : 'Nhập đáp án của con...'}
                        disabled={Boolean(quizResult)}
                        value={quizAnswers[q.id] || ''}
                        onChange={(e) => setQuizAnswers((p) => ({ ...p, [q.id]: e.target.value }))}
                        style={{ width: '100%', fontSize: isKidView ? 15 : 13.5, padding: 9 }}
                      />
                    )}

                    {resItem && (
                      <div style={{ marginTop: 7, fontSize: 12.5, lineHeight: 1.45, color: resItem.isCorrect ? 'var(--accent-green-text)' : 'var(--accent-red-text)' }}>
                        <b>{resItem.isCorrect ? '✅ Đúng rồi!' : `❌ Chưa đúng — Đáp án: ${resItem.correctAnswer}`}</b>
                        {resItem.explanationVi && <div style={{ color: 'var(--text)', marginTop: 2 }}>💡 {resItem.explanationVi}</div>}
                      </div>
                    )}
                  </div>
                );
              })}

              {!quizResult ? (
                <button type="button" className="ok" style={{ width: '100%', padding: '12px 14px', fontSize: 15, fontWeight: 700 }} onClick={handleSubmitQuiz}>
                  ✅ Nộp bài &amp; Chấm điểm
                </button>
              ) : (
                <div className="card compact-card" style={{ borderColor: 'rgba(56,189,248,.6)' }}>
                  <div style={{ fontSize: 22, fontWeight: 800, color: quizResult.score10 >= 7.5 ? '#4ade80' : '#fbbf24' }}>
                    {quizResult.score10}/10 {renderStars(quizResult.stars)}
                  </div>
                  <div style={{ fontSize: 13, marginBottom: 8 }}>
                    Đúng <b>{quizResult.correctCount}/{quizResult.total}</b> câu.
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    {quizResult.wrongQuestions.length > 0 && (
                      <button type="button" className="sm amber" style={{ flex: 1 }} onClick={handleRetryWrongOnly}>
                        🔁 Làm lại {quizResult.wrongQuestions.length} câu sai
                      </button>
                    )}
                    <button type="button" className="sm primary" style={{ flex: 1 }} onClick={() => handleGenerateQuiz()}>
                      ✨ Tạo đề mới
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODE 2: WRITE & GRADE */}
      {tutorMode === 'write' && (
        <div className="card compact-card">
          <input
            placeholder="Đề bài (bỏ trống sẽ dùng BTVN buổi đang chọn)"
            value={writeTask}
            onChange={(e) => setWriteTask(e.target.value)}
            style={{ width: '100%', marginBottom: 8, fontSize: 13 }}
          />
          <textarea
            rows={5}
            placeholder="Con viết câu trả lời / đoạn văn tiếng Anh vào đây..."
            value={writeAnswer}
            onChange={(e) => setWriteAnswer(e.target.value)}
            style={{ width: '100%', marginBottom: 8, fontSize: isKidView ? 15.5 : 13.5, lineHeight: 1.5 }}
          />
          <button
            type="button"
            className="primary"
            style={{ width: '100%', padding: '11px 14px', fontSize: 14, fontWeight: 700 }}
            disabled={busy || !writeAnswer.trim()}
            onClick={handleGradeWriting}
          >
            🤖 Chấm điểm &amp; Phân tích lỗi
          </button>
          {renderGradingCard(writeResult, 'write')}
        </div>
      )}

      {/* MODE 3: PHOTO HOMEWORK GRADING (Multi-page up to 6 + Camera + Gallery + Share Target + Auto-classify) */}
      {tutorMode === 'photo' && (
        <div className="card compact-card" onPaste={handlePhotoPaste}>
          <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={handlePhotoSelected} style={{ display: 'none' }} />
          <input ref={galleryInputRef} type="file" accept="image/*" multiple onChange={handlePhotoSelected} style={{ display: 'none' }} />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
            <button
              type="button"
              className="primary"
              style={{ padding: '11px 10px', fontSize: 13.5, fontWeight: 700 }}
              disabled={photoItems.length >= MAX_PHOTO_PAGES}
              onClick={() => cameraInputRef.current?.click()}
            >
              {photoItems.length > 0 ? `📷 Chụp thêm trang (${photoItems.length}/${MAX_PHOTO_PAGES})` : '📷 Chụp ảnh mới'}
            </button>
            <button
              type="button"
              className="cyan"
              style={{ padding: '11px 10px', fontSize: 13.5, fontWeight: 700 }}
              disabled={photoItems.length >= MAX_PHOTO_PAGES}
              onClick={() => galleryInputRef.current?.click()}
            >
              🖼️ Chọn ảnh có sẵn
            </button>
          </div>

          <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 8, lineHeight: 1.4 }}>
            💡 Hỗ trợ chấm gộp tối đa <b>{MAX_PHOTO_PAGES} trang</b> một lượt. Có thể bấm <b>Chia sẻ ảnh</b> từ Zalo / Thư viện → chọn <b>TV Guard</b> hoặc dán <code>Ctrl+V</code>.
          </div>

          {/* Child selector (Dynamic from family profile — zero hardcoded names) */}
          {(childCandidates.length > 1 || !isKidView) && (
            <div style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 4 }}><b>👧👦 Bài của bé nào?</b></div>
              <div className="chips" style={{ gap: 5 }}>
                <span
                  className={`chip ${photoChildMode === 'auto' ? 'active' : ''}`}
                  style={{ fontSize: 11.5, padding: '4px 9px' }}
                  onClick={() => setPhotoChildMode('auto')}
                >
                  🤖 AI tự nhận
                </span>
                {childCandidates.map((c) => (
                  <span
                    key={c.id}
                    className={`chip ${photoChildMode === c.id ? 'active' : ''}`}
                    style={{ fontSize: 11.5, padding: '4px 9px' }}
                    onClick={() => setPhotoChildMode(c.id)}
                  >
                    {c.avatar} {c.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Subject selector */}
          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 4 }}><b>📚 Môn học?</b></div>
            <div className="chips" style={{ gap: 5 }}>
              {TUTOR_SUBJECT_OPTIONS.map((opt) => (
                <span
                  key={opt.id}
                  className={`chip ${photoSubject === opt.id ? 'active' : ''}`}
                  style={{ fontSize: 11.5, padding: '4px 9px' }}
                  onClick={() => setPhotoSubject(opt.id)}
                >
                  {opt.label}
                </span>
              ))}
            </div>
          </div>

          {photoItems.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <b style={{ fontSize: 12.5 }}>📄 Đã chọn {photoItems.length}/{MAX_PHOTO_PAGES} trang bài làm</b>
                {photoItems.length >= 2 && (
                  <button type="button" className="sm danger" style={{ padding: '3px 8px', fontSize: 11 }} onClick={handleClearAllPhotos}>
                    🗑️ Xóa hết
                  </button>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: photoItems.length === 1 ? '1fr' : 'repeat(auto-fill, minmax(110px, 1fr))', gap: 8 }}>
                {photoItems.map((it, idx) => (
                  <div key={it.id} style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border)', background: '#0b1120' }}>
                    <img
                      src={it.previewUrl}
                      alt={`Trang ${idx + 1}`}
                      style={{ width: '100%', height: photoItems.length === 1 ? 240 : 120, objectFit: photoItems.length === 1 ? 'contain' : 'cover', display: 'block' }}
                    />
                    <span className="badge live" style={{ position: 'absolute', bottom: 5, left: 5, fontSize: 10 }}>
                      Trang {idx + 1}
                    </span>
                    <button
                      type="button"
                      className="sm danger-solid"
                      style={{ position: 'absolute', top: 4, right: 4, padding: '2px 6px', fontSize: 10.5, minWidth: 0 }}
                      onClick={() => handleRemovePhotoPage(it.id)}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <input
            placeholder="Ghi chú thêm (tùy chọn, vd: Chấm bài tập trang 12–13)"
            value={photoNote}
            onChange={(e) => setPhotoNote(e.target.value)}
            style={{ width: '100%', marginBottom: 8, fontSize: 13 }}
          />
          <button
            type="button"
            className="ok"
            style={{ width: '100%', padding: '11px 14px', fontSize: 14, fontWeight: 700 }}
            disabled={busy || photoItems.length === 0}
            onClick={handleGradePhoto}
          >
            {photoItems.length > 1
              ? `🤖 Chấm gộp ${photoItems.length} trang & Phân loại ngay`
              : '🤖 Chấm bài & Phân loại ngay'}
          </button>
          {renderGradingCard(photoResult, 'photo')}
        </div>
      )}

      {/* MODE 4: SPEAKING & HYBRID 3-TIER PRONUNCIATION (Azure F0 + Wav2Vec2 ONNX + Gemini Audio) */}
      {tutorMode === 'speaking' && (
        <div className="card compact-card">
          {/* Active Acoustic Engine Priority Bar */}
          <div className="tutor-engine-bar">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                <b>Động cơ chấm:</b>{' '}
                {azureSpeechConfig?.key
                  ? '🎯 Azure F0 (IPA)'
                  : offlineWav2VecEnabled && workerReady
                    ? '🧩 Wav2Vec2 Offline (✓ sẵn sàng)'
                    : effectiveKeyPool.some((k) => k?.provider === 'groq')
                      ? '⚡ Groq Whisper + AI'
                      : '🎧 Gemini Audio'}
              </span>
              <div className="row" style={{ gap: 4 }}>
                <span className={`chip ${azureSpeechConfig?.key ? 'active' : ''}`} style={{ fontSize: 10.5, padding: '2px 7px', cursor: onOpenAiKeySettings ? 'pointer' : 'default' }} onClick={() => !isKidView && onOpenAiKeySettings?.()}>
                  {azureSpeechConfig?.key ? '✓ Azure F0' : '＋ Azure F0'}
                </span>
                <span
                  className={`chip ${offlineWav2VecEnabled ? 'active' : ''}`}
                  style={{ fontSize: 10.5, padding: '2px 7px' }}
                  onClick={handleToggleOfflineWav2Vec}
                >
                  {offlineWav2VecEnabled ? '✓ Wav2Vec2 Offline' : '🧩 Wav2Vec2 Offline'}
                </span>
              </div>
            </div>
            {!azureSpeechConfig?.key && !offlineWav2VecEnabled && (
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                Mặc định dùng Gemini Audio (0đ). Muốn chấm tới từng âm vị IPA? Bật tiện ích mở rộng Azure F0 hoặc Wav2Vec2 Offline.
              </div>
            )}

            {offlineWav2VecEnabled && !workerReady && (
              <div style={{ marginTop: 6 }}>
                <button
                  type="button"
                  className="sm cyan"
                  style={{ width: '100%', fontSize: 11.5 }}
                  disabled={workerBusy}
                  onClick={handlePreloadWav2Vec}
                >
                  {workerBusy
                    ? `⏳ Đang tải Wav2Vec2 ONNX... ${workerProgress?.pct ?? 0}%`
                    : '⬇️ Tải model Wav2Vec2 Offline (~300MB, chỉ tải 1 lần bằng Wi-Fi)'}
                </button>
                {workerProgress && workerProgress.pct > 0 && workerProgress.pct < 100 && (
                  <div style={{ height: 5, borderRadius: 99, background: 'rgba(148,163,184,.25)', marginTop: 4, overflow: 'hidden' }}>
                    <div style={{ width: `${workerProgress.pct}%`, height: '100%', background: 'var(--cyan)', transition: 'width .25s' }} />
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className="primary"
            style={{ width: '100%', padding: '11px 14px', fontSize: 14, fontWeight: 700, marginBottom: 8 }}
            disabled={busy || isRecording}
            onClick={handleGenerateSpeaking}
          >
            ✨ Tạo 4 câu luyện nói theo bài học
          </button>

          <input
            placeholder="Hoặc gõ câu tiếng Anh bất kỳ con muốn tập nói..."
            value={customSpeakText}
            onChange={(e) => setCustomSpeakText(e.target.value)}
            style={{ width: '100%', marginBottom: 8, fontSize: 13 }}
          />

          {(speakingSet?.prompts || []).length > 0 && !customSpeakText.trim() && (
            <div className="chips" style={{ gap: 5, marginBottom: 8 }}>
              {speakingSet.prompts.map((p, idx) => (
                <span
                  key={p.id}
                  className={`chip ${activeSpeakIdx === idx ? 'active' : ''}`}
                  style={{ fontSize: 11.5, padding: '4px 10px' }}
                  onClick={() => { setActiveSpeakIdx(idx); setSpeakingResult(null); setAudioUrl(''); setLiveTranscript(''); }}
                >
                  Câu {idx + 1}
                </span>
              ))}
            </div>
          )}

          {activeSpeakPrompt && (
            <div className="tutor-prompt-card">
              <div className="tutor-prompt-en" style={{ fontSize: isKidView ? 20 : 17.5 }}>
                “{activeSpeakPrompt.englishText}”
              </div>
              {activeSpeakPrompt.ipa && (
                <div className="tutor-prompt-ipa">{activeSpeakPrompt.ipa}</div>
              )}
              {activeSpeakPrompt.vietnameseMeaning && (
                <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 4 }}>{activeSpeakPrompt.vietnameseMeaning}</div>
              )}
              {activeSpeakPrompt.focusSound && (
                <div style={{ fontSize: 12, color: 'var(--amber)', marginBottom: 8 }}>
                  🎯 Trọng tâm: <b>{activeSpeakPrompt.focusSound}</b>
                  {activeSpeakPrompt.tipVi ? ` — ${activeSpeakPrompt.tipVi}` : ''}
                </div>
              )}
              <div className="row" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="sm cyan"
                  style={{ flex: 1, minHeight: 42 }}
                  disabled={speakingBusyText}
                  onClick={() => handlePlaySample(activeSpeakPrompt.englishText, 1.0)}
                >
                  {speakingBusyText ? '🔊 Đang phát...' : '🔊 Nghe mẫu (1x)'}
                </button>
                <button
                  type="button"
                  className="sm ghost"
                  style={{ flex: 1, minHeight: 42 }}
                  disabled={speakingBusyText}
                  onClick={() => handlePlaySample(activeSpeakPrompt.englishText, 0.75)}
                >
                  🐢 Nghe chậm (0.75x)
                </button>
              </div>
            </div>
          )}

          {!isRecording ? (
            <button
              type="button"
              className="ok"
              style={{ width: '100%', minHeight: 48, padding: '12px 14px', fontSize: 14.5, fontWeight: 700 }}
              disabled={busy}
              onClick={handleStartRecording}
            >
              🎙️ Bấm để nói (Ghi âm &amp; Chấm phát âm)
            </button>
          ) : (
            <button
              type="button"
              className="danger-solid mic-btn-live"
              style={{ width: '100%', minHeight: 48, padding: '12px 14px', fontSize: 14.5, fontWeight: 700 }}
              onClick={handleStopAndGradeRecording}
            >
              ⏹️ Dừng &amp; Chấm phát âm ({recordSeconds}s / 30s)
            </button>
          )}

          {isRecording && (
            <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--accent-amber-text)', textAlign: 'center' }}>
              🔴 Đang lắng nghe giọng nói... {liveTranscript ? <i>“{liveTranscript}”</i> : '(nói to và rõ nhé!)'}
            </div>
          )}

          {audioUrl && !isRecording && (
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 4 }}>🔁 Nghe lại giọng của con:</div>
              <audio controls src={audioUrl} style={{ width: '100%', height: 36 }} />
              {audioBlob && !speakingResult && !busy && (
                <button
                  type="button"
                  className="sm cyan"
                  style={{ width: '100%', marginTop: 6 }}
                  onClick={() => evaluateSpeakingBlob(audioBlob, liveTranscript)}
                >
                  🔄 Chấm lại đoạn ghi âm này
                </button>
              )}
            </div>
          )}

          {speakingResult && (
            <div className="card compact-card" style={{ borderColor: 'rgba(56,189,248,.6)', marginTop: 10 }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: speakingResult.score10 >= 7.5 ? '#4ade80' : '#fbbf24' }}>
                    {speakingResult.score10}/10 <span style={{ fontSize: 16 }}>{renderStars(speakingResult.stars)}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                    {speakingResult.usedRealAudio ? '🎧 Nghe âm thanh thật' : '📝 Chấm qua nhận dạng chữ'} • {speakingResult.providerUsed}
                  </div>
                </div>
                <span className="badge live" style={{ fontSize: 11 }}>Đã lưu</span>
              </div>

              <div className="row" style={{ gap: 6, marginBottom: 8 }}>
                <span className="badge cyan" style={{ flex: 1, justifyContent: 'center', padding: '5px 8px' }}>
                  🗣️ Phát âm: {speakingResult.pronunciationScore}/10
                </span>
                <span className="badge amber" style={{ flex: 1, justifyContent: 'center', padding: '5px 8px' }}>
                  📘 {speakingResult.acousticReport?.engine === 'azure_f0' ? 'Đủ từ' : 'Ngữ pháp'}: {speakingResult.grammarScore}/10
                </span>
              </div>

              {/* Azure Speech F0 — 4 Metrics + ELSA-style Word & Phoneme Color Map */}
              {speakingResult.acousticReport?.engine === 'azure_f0' && (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 4, marginBottom: 8 }}>
                    {[
                      ['🎯 Chính xác', speakingResult.acousticReport.accuracyScore],
                      ['🌊 Trôi chảy', speakingResult.acousticReport.fluencyScore],
                      ['📋 Đủ từ', speakingResult.acousticReport.completenessScore],
                      ['🎵 Ngữ điệu', speakingResult.acousticReport.prosodyScore]
                    ].map(([lbl, val]) => (
                      <div key={lbl} style={{ textAlign: 'center', padding: '6px 4px', borderRadius: 9, background: 'var(--card)', border: '1px solid var(--border)', fontSize: 10.5 }}>
                        <div style={{ color: 'var(--muted)' }}>{lbl}</div>
                        <b style={{ fontSize: 14, color: val >= 80 ? '#4ade80' : val >= 60 ? '#fbbf24' : '#f87171' }}>{val}%</b>
                      </div>
                    ))}
                  </div>

                  {(speakingResult.acousticReport.words || []).length > 0 && (
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 5 }}>
                        🎨 Bản đồ phát âm từng từ &amp; âm vị IPA (bấm từ để nghe chậm):
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {speakingResult.acousticReport.words.map((w, wi) => {
                          const tierCls = w.tier === 'good' ? 'good' : w.tier === 'warn' ? 'warn' : 'bad';
                          return (
                            <button
                              key={`${w.word}_${wi}`}
                              type="button"
                              className={`phoneme-word-chip ${tierCls}`}
                              style={{
                                textDecoration: w.errorType === 'Omission' ? 'line-through' : 'none'
                              }}
                              onClick={() => handlePlaySample(w.word, 0.75)}
                            >
                              <div style={{ fontWeight: 800, fontSize: 13.5 }}>{w.word} <span style={{ fontSize: 10.5, opacity: 0.85 }}>{w.accuracyScore}</span></div>
                              {(w.phonemes || []).length > 0 && (
                                <div style={{ fontSize: 10, display: 'flex', gap: 3, justifyContent: 'center', flexWrap: 'wrap', marginTop: 2 }}>
                                  {w.phonemes.map((ph, pi) => (
                                    <span key={pi} style={{ opacity: 0.92 }}>
                                      {ph.phoneme}:{ph.accuracyScore}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(speakingResult.acousticReport.problemWords || []).length > 0 && (
                    <div style={{ padding: '7px 9px', borderRadius: 9, background: 'rgba(244,63,94,.1)', border: '1px solid rgba(244,63,94,.35)' }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}>🔥 Luyện riêng các từ cần sửa (Word Drill):</div>
                      <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
                        {speakingResult.acousticReport.problemWords.slice(0, 6).map((pw, idx) => (
                          <button
                            key={idx}
                            type="button"
                            className="sm amber"
                            style={{ fontSize: 11.5, padding: '4px 8px' }}
                            onClick={() => {
                              setCustomSpeakText(pw.word);
                              setSpeakingResult(null);
                              setAudioUrl('');
                              handlePlaySample(pw.word, 0.75);
                            }}
                          >
                            🔁 {pw.word} ({pw.accuracyScore}%)
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Wav2Vec2 ONNX Offline — Side-by-side IPA Comparison */}
              {speakingResult.acousticReport?.engine === 'wav2vec2_onnx' && (
                <div style={{ padding: '8px 10px', borderRadius: 9, background: 'rgba(56,189,248,.1)', border: '1px solid rgba(56,189,248,.4)', fontSize: 12, marginBottom: 8 }}>
                  <div><b>🧩 Wav2Vec2 ONNX Offline (độ tương đồng IPA: {speakingResult.acousticReport.accuracyScore}%)</b></div>
                  {speakingResult.acousticReport.targetIpa && (
                    <div style={{ marginTop: 3 }}>🎯 IPA chuẩn: <span style={{ color: 'var(--accent-green-text)' }}>{speakingResult.acousticReport.targetIpa}</span></div>
                  )}
                  <div style={{ marginTop: 2 }}>
                    👂 Thực tế nghe được: <span style={{ color: 'var(--accent-amber-text)' }}>/{speakingResult.acousticReport.rawIpaHeard || '—'}/</span>
                  </div>
                </div>
              )}

              {speakingResult.heardText && (
                <div style={{ padding: '7px 9px', borderRadius: 9, background: 'rgba(148,163,184,.09)', fontSize: 12.5, marginBottom: 8 }}>
                  <b>👂 AI nghe được:</b> “{speakingResult.heardText}”
                </div>
              )}

              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(34,197,94,.12)', border: '1px solid rgba(34,197,94,.4)', fontSize: 13, marginBottom: 8 }}>
                <b>🌟 Lời khen:</b> {speakingResult.praiseVi}
                {speakingResult.summaryVi && <div style={{ marginTop: 4 }}>{speakingResult.summaryVi}</div>}
              </div>

              {(speakingResult.soundFeedback || []).length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <b style={{ fontSize: 13, display: 'block', marginBottom: 5 }}>🔤 Phân tích từng từ &amp; phiên âm IPA:</b>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {speakingResult.soundFeedback.map((sf, idx) => {
                      const isGood = sf.status !== 'fix';
                      return (
                        <div
                          key={idx}
                          style={{
                            padding: '7px 10px',
                            borderRadius: 10,
                            background: isGood ? 'rgba(34,197,94,.08)' : 'rgba(245,158,11,.12)',
                            border: `1px solid ${isGood ? 'rgba(34,197,94,.35)' : 'rgba(245,158,11,.45)'}`,
                            fontSize: 12.5
                          }}
                        >
                          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                            <div>
                              <b>{isGood ? '✅' : '🔧'} {sf.word}</b>{' '}
                              {sf.ipa && <span style={{ color: 'var(--cyan)' }}>{sf.ipa}</span>}
                            </div>
                            <button
                              type="button"
                              className="sm ghost"
                              style={{ padding: '2px 7px', fontSize: 11 }}
                              onClick={() => handlePlaySample(sf.word, 0.75)}
                            >
                              🔊 Nghe
                            </button>
                          </div>
                          {!isGood && sf.issueVi && <div style={{ color: 'var(--accent-amber-text)', marginTop: 2 }}>⚠️ {sf.issueVi}</div>}
                          {!isGood && sf.howToSayVi && <div style={{ color: 'var(--text)', marginTop: 2 }}>💡 {sf.howToSayVi}</div>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {(speakingResult.grammarMistakes || []).length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <b style={{ fontSize: 13, display: 'block', marginBottom: 4 }}>📘 Góp ý ngữ pháp:</b>
                  {speakingResult.grammarMistakes.map((gm, idx) => (
                    <div key={idx} style={{ fontSize: 12, padding: '6px 9px', borderRadius: 8, background: 'var(--card)', border: '1px solid var(--border)', marginBottom: 4 }}>
                      <span style={{ textDecoration: 'line-through', color: '#f87171' }}>{gm.wrong}</span> →{' '}
                      <span style={{ color: '#4ade80', fontWeight: 700 }}>{gm.correction}</span>
                      {gm.ruleVi && <div style={{ color: 'var(--muted)', marginTop: 2 }}>💡 {gm.ruleVi}</div>}
                    </div>
                  ))}
                </div>
              )}

              {speakingResult.nextPracticeSentence && (
                <div style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(14,165,233,.12)', border: '1px solid rgba(56,189,248,.45)' }}>
                  <div style={{ fontSize: 12, marginBottom: 4 }}>
                    <b>🎯 Câu luyện tiếp theo:</b> “{speakingResult.nextPracticeSentence}”
                  </div>
                  <button
                    type="button"
                    className="sm cyan"
                    style={{ width: '100%' }}
                    onClick={() => {
                      setCustomSpeakText(speakingResult.nextPracticeSentence);
                      setSpeakingResult(null);
                      setAudioUrl('');
                    }}
                  >
                    ▶️ Luyện câu này ngay
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Weak Points & Recent Scores Tracker */}
      {(weakPointsList.length > 0 || recentAttempts.length > 0) && (
        <div className="card compact-card">
          {weakPointsList.length > 0 && (
            <div style={{ marginBottom: recentAttempts.length > 0 ? 10 : 0 }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <b style={{ fontSize: 13 }}>🎯 Điểm cần ôn tăng cường</b>
                <button
                  type="button"
                  className="sm amber"
                  style={{ fontSize: 11, padding: '4px 8px' }}
                  disabled={busy}
                  onClick={() => handleGenerateQuiz('weak_points')}
                >
                  Ôn ngay
                </button>
              </div>
              <div className="chips" style={{ gap: 5 }}>
                {weakPointsList.map((w) => (
                  <span key={w.tag} className="chip" style={{ fontSize: 11.5, padding: '3px 8px' }}>
                    {w.tag} <b>×{w.count}</b>
                  </span>
                ))}
              </div>
            </div>
          )}

          {recentAttempts.length > 0 && (
            <div>
              <b style={{ fontSize: 13, display: 'block', marginBottom: 5 }}>📊 Lịch sử chấm gần đây</b>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {recentAttempts.map((a) => (
                  <div
                    key={a.id}
                    className="row"
                    style={{
                      justifyContent: 'space-between',
                      padding: '6px 9px',
                      borderRadius: 9,
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                      fontSize: 12
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {modeLabel(a.mode)}{a.subject ? ` • ${a.subject}` : ''} • {a.title}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {new Date(a.createdAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                    <b style={{ color: a.score10 >= 7.5 ? '#4ade80' : '#fbbf24', flexShrink: 0, marginLeft: 8 }}>
                      {a.score10}/10
                    </b>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
