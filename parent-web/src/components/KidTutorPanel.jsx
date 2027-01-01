import React, { useMemo, useState } from 'react';
import {
  buildLessonContextForTutor,
  generatePracticeQuizWithAI,
  getChildRecentAttempts,
  getChildWeakPointsSummary,
  gradeHomeworkPhotoWithAI,
  gradeLocalQuizDeterministic,
  gradeWrittenAnswersWithAI
} from '../utils/studyTutorHelper';
import { formatYmd } from '../utils/studyHelper';

function renderStars(count) {
  const n = Math.max(1, Math.min(5, Math.round(Number(count) || 1)));
  return '⭐'.repeat(n);
}

function modeLabel(mode) {
  if (mode === 'photo') return '📷 Chụp vở';
  if (mode === 'write') return '✍️ Viết';
  return '📝 Trắc nghiệm';
}

export default function KidTutorPanel({
  extraChild = null,
  studyChild = null,
  tutorProgress = null,
  onRecordAttempt,
  effectiveKeyPool = [],
  isKidView = false,
  onOpenAiKeySettings,
  notify
}) {
  const childId = extraChild?.id || studyChild?.id || 'default';
  const childName = extraChild?.name || studyChild?.name || 'Con';
  const grade = studyChild?.grade || '';
  const todayYmd = formatYmd();

  const [selectedLessonKey, setSelectedLessonKey] = useState('');
  const [tutorMode, setTutorMode] = useState('quiz'); // 'quiz' | 'write' | 'photo'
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

  // Mode 3: Photo state
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoNote, setPhotoNote] = useState('');
  const [photoResult, setPhotoResult] = useState(null);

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

  const emitAttempt = async (attempt) => {
    if (!onRecordAttempt) return;
    try {
      await onRecordAttempt(childId, attempt);
    } catch {
      // Keep UI smooth even if offline
    }
  };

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
        grade,
        contextPrompt: lessonCtx.contextPrompt,
        taskPrompt: writeTask.trim() || lessonCtx.selectedLesson?.viHomework || 'Viết câu theo bài học',
        studentAnswer: writeAnswer,
        keyPool: effectiveKeyPool,
        onStatus: setStatusText
      });
      setWriteResult(res);
      await emitAttempt({
        mode: 'write',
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

  const handlePhotoSelected = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setPhotoFile(f);
    setPhotoResult(null);
    setErrorMsg('');
    try {
      setPhotoPreview(URL.createObjectURL(f));
    } catch {
      setPhotoPreview('');
    }
  };

  const handleGradePhoto = async () => {
    if (!photoFile) {
      setErrorMsg('Hãy chụp hoặc chọn ảnh bài làm trong vở trước nhé!');
      return;
    }
    setErrorMsg('');
    setBusy(true);
    setPhotoResult(null);
    setDrillAnswers({});
    setDrillChecked({});
    setStatusText('AI đang đọc chữ viết tay & chấm bài...');
    try {
      const res = await gradeHomeworkPhotoWithAI({
        file: photoFile,
        childName,
        grade,
        contextPrompt: lessonCtx.contextPrompt,
        extraNote: photoNote.trim(),
        keyPool: effectiveKeyPool,
        onStatus: setStatusText
      });
      setPhotoResult(res);
      await emitAttempt({
        mode: 'photo',
        title: photoNote.trim() || `Chấm vở • ${lessonCtx.lessonTitle}`,
        score10: res.score10,
        stars: res.stars,
        weakPoints: res.weakPoints,
        summaryVi: res.summaryVi,
        providerUsed: res.providerUsed
      });
      notify?.(`📷 Đã chấm bài chụp: ${res.score10}/10 (${renderStars(res.stars)})`);
    } catch (err) {
      setErrorMsg(err?.message || 'Không chấm được ảnh bài làm.');
    } finally {
      setBusy(false);
      setStatusText('');
    }
  };

  const renderGradingCard = (res, prefix) => {
    if (!res) return null;
    return (
      <div className="card compact-card" style={{ borderColor: 'rgba(56,189,248,.6)', marginTop: 10 }}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 22, fontWeight: 800, color: res.score10 >= 7.5 ? '#4ade80' : '#fbbf24' }}>
              {res.score10}/10 <span style={{ fontSize: 16 }}>{renderStars(res.stars)}</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>Chấm bởi {res.providerUsed}</div>
          </div>
          <span className="badge live" style={{ fontSize: 11.5 }}>Đã lưu sổ điểm</span>
        </div>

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
          <div style={{ fontSize: 13, color: '#86efac', fontWeight: 700, marginBottom: 8 }}>
            🎉 Tuyệt vời! Không phát hiện lỗi chính tả hay ngữ pháp đáng kể.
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
              <div style={{ color: '#fcd34d' }}>🌟 <b>Cô nhắc:</b> {lessonCtx.selectedLesson.childComment}</div>
            )}
          </div>
        )}

        {effectiveKeyPool.length === 0 && (
          <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 10, background: 'rgba(245,158,11,.13)', border: '1px solid rgba(245,158,11,.45)', fontSize: 12 }}>
            {isKidView
              ? 'Nhờ Bố/Mẹ thêm 1 Key AI miễn phí (Google Gemini / Groq) trong trang Quản lý để bật chấm bài nhé!'
              : (
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span>Chưa có Key AI miễn phí (khuyên Google AI Studio <code>AIza...</code> để chấm ảnh &amp; viết mượt nhất).</span>
                  {onOpenAiKeySettings && (
                    <button type="button" className="sm amber" onClick={onOpenAiKeySettings}>🔑 Cài Key</button>
                  )}
                </div>
              )}
          </div>
        )}
      </div>

      {/* 3 Mode Switch */}
      <div className="seg-3">
        <button type="button" className={`seg-btn ${tutorMode === 'quiz' ? 'active' : ''}`} style={{ fontSize: isKidView ? 13.5 : 12.5, padding: '10px 6px' }} onClick={() => { setTutorMode('quiz'); setErrorMsg(''); }}>
          📝 Làm bài AI
        </button>
        <button type="button" className={`seg-btn ${tutorMode === 'write' ? 'active' : ''}`} style={{ fontSize: isKidView ? 13.5 : 12.5, padding: '10px 6px' }} onClick={() => { setTutorMode('write'); setErrorMsg(''); }}>
          ✍️ Viết &amp; Chấm
        </button>
        <button type="button" className={`seg-btn ${tutorMode === 'photo' ? 'active' : ''}`} style={{ fontSize: isKidView ? 13.5 : 12.5, padding: '10px 6px' }} onClick={() => { setTutorMode('photo'); setErrorMsg(''); }}>
          📷 Chụp ảnh vở
        </button>
      </div>

      {busy && (
        <div className="card compact-card" style={{ textAlign: 'center', color: 'var(--cyan)', fontWeight: 700, fontSize: 13.5 }}>
          🤖 {statusText || 'Đang xử lý...'}
        </div>
      )}

      {errorMsg && (
        <div className="card compact-card" style={{ borderColor: 'rgba(244,63,94,.6)', background: 'rgba(244,63,94,.1)', color: '#fda4af', fontSize: 12.5 }}>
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
                    {hintOpen && <div style={{ fontSize: 12, color: '#fcd34d', marginBottom: 6 }}>💡 {q.hint}</div>}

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
                      <div style={{ marginTop: 7, fontSize: 12.5, lineHeight: 1.45, color: resItem.isCorrect ? '#86efac' : '#fda4af' }}>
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

      {/* MODE 3: PHOTO HOMEWORK GRADING */}
      {tutorMode === 'photo' && (
        <div className="card compact-card">
          <label
            className="btn-upload-chip primary"
            style={{ width: '100%', justifyContent: 'center', padding: '12px 14px', fontSize: 14.5, marginBottom: 8, cursor: 'pointer' }}
          >
            📷 Chụp ảnh vở / Chọn ảnh bài làm
            <input type="file" accept="image/*" capture="environment" onChange={handlePhotoSelected} style={{ display: 'none' }} />
          </label>
          {photoPreview && (
            <img
              src={photoPreview}
              alt="Bài làm chụp"
              style={{ width: '100%', maxHeight: 280, objectFit: 'contain', borderRadius: 12, marginBottom: 8, background: '#000' }}
            />
          )}
          <input
            placeholder="Ghi chú thêm (tùy chọn, vd: Chấm bài tập trang 12)"
            value={photoNote}
            onChange={(e) => setPhotoNote(e.target.value)}
            style={{ width: '100%', marginBottom: 8, fontSize: 13 }}
          />
          <button
            type="button"
            className="ok"
            style={{ width: '100%', padding: '11px 14px', fontSize: 14, fontWeight: 700 }}
            disabled={busy || !photoFile}
            onClick={handleGradePhoto}
          >
            🤖 Chấm bài chụp ngay
          </button>
          {renderGradingCard(photoResult, 'photo')}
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
                        {modeLabel(a.mode)} • {a.title}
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
