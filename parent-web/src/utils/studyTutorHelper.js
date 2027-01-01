// Standalone AI Study Tutor & Grading Engine (Phase 1 — v11.2.1)
// Fully isolated module so existing TV Guard features stay untouched.
// Supports:
//   1. Context-aware quiz generation from Google Sheet/Doc lessons + teacher comments + Zalo tasks
//   2. Deterministic local quiz grading (NEVER lets LLM guess math scores!)
//   3. Written answer grading (grammar, spelling, IPA hints, weak points & reinforcement drills)
//   4. Handwritten notebook/worksheet photo grading via multi-provider free Vision AI
//   5. Per-child progress & weak-point accumulation tracker

import { compressImageToBase64, getProviderLabel } from './studyHelper.js';

export function extractJsonFromAiText(rawText) {
  const s = String(rawText || '').trim();
  if (!s) throw new Error('AI không trả về nội dung.');

  // Strip ```json ... ``` markdown fence if present
  const fenceMatch = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : s;

  try {
    return JSON.parse(candidate);
  } catch {
    const first = candidate.indexOf('{');
    const last = candidate.lastIndexOf('}');
    if (first >= 0 && last > first) {
      return JSON.parse(candidate.slice(first, last + 1));
    }
    throw new Error('Không đọc được định dạng JSON từ phản hồi AI.');
  }
}

function normalizeAnswerForCompare(val) {
  return String(val ?? '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[“”"'`]/g, '')
    .replace(/[.!?,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function gradeLocalQuizDeterministic(questions = [], userAnswers = {}) {
  const list = Array.isArray(questions) ? questions : [];
  const total = list.length;
  let correctCount = 0;
  const results = [];
  const wrongQuestions = [];
  const weakSet = new Set();

  for (const q of list) {
    const userRaw = String(userAnswers?.[q.id] ?? '').trim();
    const expectedRaw = String(q.correctAnswer ?? '').trim();
    let isCorrect = false;

    if (userRaw && expectedRaw) {
      if (q.type === 'mcq' && Array.isArray(q.options) && q.options.length > 0) {
        const uNorm = normalizeAnswerForCompare(userRaw);
        const eNorm = normalizeAnswerForCompare(expectedRaw);
        isCorrect = uNorm === eNorm;
        // Also accept option letter like "A" / "B" if correctAnswer matches option text
        if (!isCorrect && /^[a-d]$/i.test(eNorm)) {
          const letterIdx = eNorm.charCodeAt(0) - 97;
          const optText = q.options[letterIdx];
          if (optText && uNorm === normalizeAnswerForCompare(optText)) isCorrect = true;
        }
      } else {
        isCorrect = normalizeAnswerForCompare(userRaw) === normalizeAnswerForCompare(expectedRaw);
      }
    }

    if (isCorrect) {
      correctCount += 1;
    } else {
      wrongQuestions.push(q);
      if (q.skillTag && String(q.skillTag).trim()) {
        weakSet.add(String(q.skillTag).trim());
      }
    }

    results.push({
      id: q.id,
      isCorrect,
      userAnswer: userRaw,
      correctAnswer: expectedRaw,
      explanationVi: q.explanationVi || '',
      skillTag: q.skillTag || 'Tổng hợp'
    });
  }

  const score10 = total > 0 ? Math.round((correctCount / total) * 100) / 10 : 0;
  const stars =
    score10 >= 9 ? 5 : score10 >= 7.5 ? 4 : score10 >= 5.5 ? 3 : score10 >= 3.5 ? 2 : 1;

  return {
    total,
    correctCount,
    score10,
    stars,
    results,
    wrongQuestions,
    weakPoints: Array.from(weakSet)
  };
}

export function buildLessonContextForTutor({
  extraChild = null,
  studyChild = null,
  selectedLessonKey = '',
  todayYmd = ''
} = {}) {
  const recentLessons = [];
  for (const cls of extraChild?.classes || []) {
    for (const l of (cls.lessons || []).slice(0, 6)) {
      if (!l) continue;
      recentLessons.push({
        key: `${cls.id}::${l.id}`,
        classId: cls.id,
        className: cls.name || 'Học thêm',
        lessonId: l.id,
        date: l.date || '',
        unit: l.unit || 'Buổi học',
        viSummary: l.viSummary || '',
        viHomework: l.viHomework || '',
        enContent: l.enContent || '',
        teacherCommentFull: l.teacherCommentFull || '',
        childComment: l.childComment || ''
      });
    }
  }

  const cappedLessons = recentLessons.slice(0, 8);
  const selected =
    cappedLessons.find((x) => x.key === selectedLessonKey) || cappedLessons[0] || null;

  const teacherComments = [];
  if (selected?.childComment) teacherComments.push(`[${selected.date}] ${selected.childComment}`);
  else if (selected?.teacherCommentFull) {
    teacherComments.push(`[${selected.date}] ${selected.teacherCommentFull}`);
  }
  for (const l of cappedLessons) {
    if (selected && l.key === selected.key) continue;
    const c = l.childComment || l.teacherCommentFull;
    if (c && teacherComments.length < 4) {
      teacherComments.push(`[${l.date}] ${c}`);
    }
  }

  const schoolTasks = [];
  for (const it of studyChild?.todayItems || []) {
    if (!it?.text) continue;
    if (todayYmd && it.startDate && todayYmd < it.startDate) continue;
    if (todayYmd && it.validUntil && todayYmd > it.validUntil) continue;
    schoolTasks.push(it.text);
    if (schoolTasks.length >= 5) break;
  }

  const parts = [];
  if (selected) {
    parts.push(`Lớp: ${selected.className}`);
    parts.push(`Buổi học: [${selected.date}] ${selected.unit}`);
    if (selected.viHomework) parts.push(`BTVN: ${selected.viHomework}`);
    if (selected.viSummary) parts.push(`Nội dung tiếng Việt: ${selected.viSummary}`);
    if (selected.enContent) parts.push(`Nội dung tiếng Anh gốc: ${selected.enContent.slice(0, 700)}`);
  }
  if (teacherComments.length > 0) {
    parts.push(`Nhận xét cô giáo gần đây:\n- ${teacherComments.join('\n- ')}`);
  }
  if (schoolTasks.length > 0) {
    parts.push(`Bài cô giao trên trường:\n- ${schoolTasks.join('\n- ')}`);
  }

  return {
    recentLessons: cappedLessons,
    selectedLesson: selected,
    lessonTitle: selected ? `[${selected.date}] ${selected.unit} — ${selected.className}` : 'Ôn tập tự do',
    teacherComments,
    schoolTasks,
    contextPrompt: parts.join('\n\n') || 'Học sinh tiểu học ôn tập tiếng Anh cơ bản.'
  };
}

// ==================== MULTI-PROVIDER FREE AI RUNNER ====================
const tutorGeminiModelCache = new Map();

async function discoverTutorGeminiModels(apiKey) {
  if (tutorGeminiModelCache.has(apiKey)) return tutorGeminiModelCache.get(apiKey);
  const fallback = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-3.1-flash-lite'];
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!resp.ok) return fallback;
    const data = await resp.json();
    const list = (data.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter(
        (id) =>
          id &&
          !id.includes('embedding') &&
          !id.includes('aqa') &&
          !id.includes('tts') &&
          !id.includes('imagen') &&
          !id.includes('-image') &&
          !id.includes('robotics') &&
          !id.includes('customtools')
      );
    const score = (id) => {
      let s = 0;
      if (id === 'gemini-2.5-flash') s += 130;
      if (id === 'gemini-2.5-flash-lite') s += 120;
      if (id === 'gemini-3.1-flash-lite') s += 115;
      if (id.includes('flash')) s += 45;
      if (id.includes('preview') || id.includes('exp')) s -= 12;
      if (id.includes('latest')) s -= 8;
      return s;
    };
    const sorted = list.sort((a, b) => score(b) - score(a)).slice(0, 4);
    const finalList = sorted.length > 0 ? sorted : fallback;
    tutorGeminiModelCache.set(apiKey, finalList);
    return finalList;
  } catch {
    return fallback;
  }
}

async function callGeminiTutor(apiKey, prompt, imgObj, onStatus) {
  const models = await discoverTutorGeminiModels(apiKey);
  let lastErr = null;
  let quotaHit = false;
  for (const modelId of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 28_000);
    try {
      onStatus?.(`Google Gemini (${modelId}) đang chấm & phân tích...`);
      const parts = [{ text: prompt }];
      if (imgObj?.base64) {
        parts.push({ inline_data: { mime_type: imgObj.mimeType || 'image/jpeg', data: imgObj.base64 } });
      }
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.25,
            responseMimeType: 'application/json'
          }
        })
      });
      clearTimeout(timer);
      if (resp.status === 429) {
        quotaHit = true;
        lastErr = new Error('QUOTA_EXCEEDED: Google Gemini tạm hết lượt miễn phí.');
        continue;
      }
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        lastErr = new Error(`Gemini (${resp.status}): ${errTxt.slice(0, 120)}`);
        continue;
      }
      const data = await resp.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (text.trim()) return { text, providerUsed: `Gemini (${modelId})` };
    } catch (e) {
      clearTimeout(timer);
      lastErr = e?.name === 'AbortError' ? new Error('Gemini phản hồi quá chậm (>28s).') : e;
    }
  }
  const err = lastErr || new Error('Gemini không trả về dữ liệu.');
  if (quotaHit) err.code = 'QUOTA_EXCEEDED';
  throw err;
}

async function callGroqTutor(apiKey, prompt, imgObj, onStatus) {
  let models = imgObj?.dataUrl ? [] : ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
  if (imgObj?.dataUrl) {
    try {
      const mResp = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` }
      });
      if (mResp.ok) {
        const mData = await mResp.json();
        models = (mData.data || [])
          .map((m) => m.id)
          .filter((id) => id && (id.includes('llama-4') || id.includes('vision')));
      }
    } catch {}
    if (models.length === 0) {
      throw new Error('Groq hiện không mở model Vision miễn phí — chuyển sang Gemini/OpenRouter.');
    }
  }

  let lastErr = null;
  let quotaHit = false;
  for (const modelId of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 24_000);
    try {
      onStatus?.(`Groq (${modelId}) đang xử lý siêu tốc...`);
      const content = imgObj?.dataUrl
        ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: imgObj.dataUrl } }]
        : prompt;
      const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: modelId,
          temperature: 0.25,
          max_tokens: 1800,
          messages: [{ role: 'user', content }]
        })
      });
      clearTimeout(timer);
      if (resp.status === 429) {
        quotaHit = true;
        lastErr = new Error('QUOTA_EXCEEDED: Groq tạm hết hạn mức miễn phí.');
        continue;
      }
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        lastErr = new Error(`Groq (${resp.status}): ${errTxt.slice(0, 120)}`);
        continue;
      }
      const data = await resp.json();
      const text = data?.choices?.[0]?.message?.content || '';
      if (text.trim()) return { text, providerUsed: `Groq (${modelId})` };
    } catch (e) {
      clearTimeout(timer);
      lastErr = e?.name === 'AbortError' ? new Error('Groq phản hồi quá chậm.') : e;
    }
  }
  const err = lastErr || new Error('Groq không trả về dữ liệu.');
  if (quotaHit) err.code = 'QUOTA_EXCEEDED';
  throw err;
}

async function callOpenRouterTutor(apiKey, prompt, imgObj, onStatus) {
  const models = ['openrouter/free', 'google/gemma-4-31b-it:free'];
  let lastErr = null;
  let quotaHit = false;
  for (const modelId of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 28_000);
    try {
      onStatus?.(`OpenRouter (${modelId}) đang phân tích...`);
      const content = imgObj?.dataUrl
        ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: imgObj.dataUrl } }]
        : prompt;
      const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://tv-control-e1d8e.web.app',
          'X-Title': 'TV Guard Study Tutor'
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: modelId,
          temperature: 0.25,
          max_tokens: 1800,
          messages: [{ role: 'user', content }]
        })
      });
      clearTimeout(timer);
      if (resp.status === 429) {
        quotaHit = true;
        lastErr = new Error('QUOTA_EXCEEDED: OpenRouter tạm hết hạn mức miễn phí.');
        continue;
      }
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        lastErr = new Error(`OpenRouter (${resp.status}): ${errTxt.slice(0, 120)}`);
        continue;
      }
      const data = await resp.json();
      const text = data?.choices?.[0]?.message?.content || '';
      if (text.trim()) return { text, providerUsed: `OpenRouter (${modelId})` };
    } catch (e) {
      clearTimeout(timer);
      lastErr = e?.name === 'AbortError' ? new Error('OpenRouter phản hồi chậm.') : e;
    }
  }
  const err = lastErr || new Error('OpenRouter không trả về dữ liệu.');
  if (quotaHit) err.code = 'QUOTA_EXCEEDED';
  throw err;
}

export async function runTutorAiRequest({ keyPool = [], prompt, imgObj = null, onStatus }) {
  if (!Array.isArray(keyPool) || keyPool.length === 0) {
    const err = new Error('Chưa có Key AI miễn phí. Vào tab Học tập → TKB & Bảng TV → 🔑 Cài Key AI (khuyên Google Gemini AIza... miễn phí).');
    err.code = 'NO_KEY';
    throw err;
  }

  let anyQuota = false;
  let lastErr = null;
  // For photo grading prioritize Gemini first if present (best handwriting OCR + JSON)
  const ordered = imgObj?.base64
    ? [...keyPool].sort((a, b) => (a.provider === 'gemini' ? -1 : b.provider === 'gemini' ? 1 : 0))
    : keyPool;

  for (let i = 0; i < ordered.length; i++) {
    const entry = ordered[i];
    try {
      if (entry.provider === 'groq') return await callGroqTutor(entry.key, prompt, imgObj, onStatus);
      if (entry.provider === 'openrouter') return await callOpenRouterTutor(entry.key, prompt, imgObj, onStatus);
      return await callGeminiTutor(entry.key, prompt, imgObj, onStatus);
    } catch (e) {
      lastErr = e;
      if (e?.code === 'QUOTA_EXCEEDED' || String(e?.message || '').includes('QUOTA_EXCEEDED') || String(e?.message || '').includes('429')) {
        anyQuota = true;
      }
      if (i < ordered.length - 1) {
        onStatus?.(`${getProviderLabel(entry.provider)} bận/hết lượt — tự chuyển Key dự phòng...`);
      }
    }
  }
  const finalErr = lastErr || new Error('Không kết nối được AI.');
  if (anyQuota) finalErr.code = 'QUOTA_EXCEEDED';
  throw finalErr;
}

// ==================== 3 CORE TUTOR FEATURES ====================

export async function generatePracticeQuizWithAI({
  childName = 'con',
  grade = '',
  contextPrompt = '',
  focusMode = 'lesson',
  weakPoints = [],
  keyPool = [],
  onStatus
}) {
  const focusInstruction = {
    lesson: 'Tổng hợp đều từ vựng, mẫu câu và ngữ pháp chính của buổi học.',
    teacher_feedback: 'Tập trung xoáy sâu vào các lỗi cô giáo vừa nhắc trong phần nhận xét gần đây.',
    vocab_spelling: 'Tập trung kiểm tra nghĩa từ vựng, chính tả, và chia dạng từ cơ bản.',
    weak_points: `Tập trung ôn tăng cường đúng các điểm yếu đã ghi nhận: ${weakPoints.join(', ') || 'ngữ pháp và chính tả cơ bản'}.`
  }[focusMode] || 'Tổng hợp buổi học.';

  const prompt = `Bạn là giáo viên tiếng Anh tiểu học thân thiện tại Việt Nam đang ra đề ôn tập ngắn cho bé ${childName}${grade ? ` (lớp ${grade})` : ''}.
Thông tin buổi học thực tế:
${contextPrompt}

Yêu cầu trọng tâm: ${focusInstruction}

Hãy trả về DUY NHẤT 1 JSON hợp lệ (không kèm giải thích ngoài JSON) theo cấu trúc:
{
  "title": "Tên bài luyện ngắn gọn (tiếng Việt)",
  "topicSummary": "1 câu mô tả ngắn mục tiêu bài luyện",
  "questions": [
    {
      "id": "q1",
      "type": "mcq",
      "prompt": "Câu hỏi ngắn gọn bằng tiếng Anh (hoặc câu cần chọn/điền)",
      "promptVi": "Hướng dẫn/gợi ý ngắn bằng tiếng Việt",
      "options": ["Đáp án 1", "Đáp án 2", "Đáp án 3", "Đáp án 4"],
      "correctAnswer": "Đáp án đúng (PHẢI TRÙNG CHÍNH XÁC 1 phần tử trong options nếu là mcq)",
      "hint": "Mẹo nhớ ngắn cho trẻ",
      "explanationVi": "Giải thích dễ hiểu tại sao đáp án đó đúng (kèm phiên âm IPA nếu liên quan phát âm)",
      "skillTag": "Nhãn kỹ năng ngắn gọn (vd: Chính tả, Ngữ pháp I/I'm, Từ vựng, Âm cuối /s/)"
    }
  ]
}
Bắt buộc tạo đúng 5 câu: gồm 3 câu "mcq", 1 câu "fill" (options: []), 1 câu "fix" (sửa lỗi câu sai, options: []). Độ khó vừa sức tiểu học, khuyến khích trẻ.`;

  const res = await runTutorAiRequest({ keyPool, prompt, imgObj: null, onStatus });
  const parsed = extractJsonFromAiText(res.text);
  const questions = (Array.isArray(parsed?.questions) ? parsed.questions : [])
    .slice(0, 6)
    .map((q, idx) => ({
      id: String(q.id || `q${idx + 1}`),
      type: ['mcq', 'fill', 'fix'].includes(q.type) ? q.type : 'mcq',
      prompt: String(q.prompt || '').trim(),
      promptVi: String(q.promptVi || '').trim(),
      options: Array.isArray(q.options) ? q.options.map((o) => String(o)) : [],
      correctAnswer: String(q.correctAnswer || '').trim(),
      hint: String(q.hint || '').trim(),
      explanationVi: String(q.explanationVi || '').trim(),
      skillTag: String(q.skillTag || 'Tổng hợp').trim()
    }))
    .filter((q) => q.prompt && q.correctAnswer);

  if (questions.length === 0) throw new Error('AI chưa sinh được câu hỏi hợp lệ — hãy bấm tạo lại!');

  return {
    title: String(parsed?.title || 'Bài luyện ôn tập').trim(),
    topicSummary: String(parsed?.topicSummary || '').trim(),
    questions,
    providerUsed: res.providerUsed
  };
}

function normalizeGradingPayload(parsed, providerUsed) {
  const rawScore = Number(parsed?.score10);
  const score10 = Number.isFinite(rawScore) ? Math.max(0, Math.min(10, Math.round(rawScore * 10) / 10)) : 7;
  const rawStars = Number(parsed?.stars);
  const stars = Number.isFinite(rawStars)
    ? Math.max(1, Math.min(5, Math.round(rawStars)))
    : score10 >= 9 ? 5 : score10 >= 7.5 ? 4 : score10 >= 5.5 ? 3 : score10 >= 3.5 ? 2 : 1;

  return {
    transcribedText: String(parsed?.transcribedText || '').trim(),
    score10,
    stars,
    praiseVi: String(parsed?.praiseVi || 'Con đã rất cố gắng!').trim(),
    summaryVi: String(parsed?.summaryVi || '').trim(),
    mistakes: (Array.isArray(parsed?.mistakes) ? parsed.mistakes : [])
      .filter((m) => m && (m.wrong || m.correction))
      .slice(0, 10)
      .map((m) => ({
        wrong: String(m.wrong || '').trim(),
        correction: String(m.correction || '').trim(),
        ruleVi: String(m.ruleVi || '').trim(),
        ipaHint: String(m.ipaHint || '').trim()
      })),
    weakPoints: (Array.isArray(parsed?.weakPoints) ? parsed.weakPoints : [])
      .map((w) => String(w || '').trim())
      .filter(Boolean)
      .slice(0, 6),
    drills: (Array.isArray(parsed?.drills) ? parsed.drills : [])
      .filter((d) => d && d.question && d.answer)
      .slice(0, 4)
      .map((d) => ({
        question: String(d.question || '').trim(),
        hint: String(d.hint || '').trim(),
        answer: String(d.answer || '').trim()
      })),
    providerUsed
  };
}

export async function gradeWrittenAnswersWithAI({
  childName = 'con',
  grade = '',
  contextPrompt = '',
  taskPrompt = '',
  studentAnswer = '',
  keyPool = [],
  onStatus
}) {
  if (!String(studentAnswer || '').trim()) throw new Error('Con hãy nhập câu trả lời trước khi chấm nhé!');
  const prompt = `Bạn là giáo viên tiếng Anh tiểu học tận tâm, chấm bài viết của bé ${childName}${grade ? ` (lớp ${grade})` : ''}.
Ngữ cảnh bài học hiện tại:
${contextPrompt}

Đề bài / Yêu cầu: ${taskPrompt || 'Luyện viết câu theo bài học'}
Bài làm của con:
"""
${studentAnswer.trim()}
"""

Hãy chấm công bằng, khích lệ tinh thần, chỉ ra chính xác từng lỗi chính tả, ngữ pháp, thiếu âm/từ, và đề xuất 3 câu luyện lại tăng cường.
Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "score10": 8.0,
  "stars": 4,
  "praiseVi": "1 câu khen cụ thể điểm con làm tốt",
  "summaryVi": "Nhận xét tổng quan dễ hiểu (2-3 câu ngắn)",
  "mistakes": [
    {
      "wrong": "đoạn con viết sai",
      "correction": "đoạn sửa đúng",
      "ruleVi": "giải thích ngắn gọn bằng tiếng Việt",
      "ipaHint": "phiên âm IPA + mẹo đọc nếu liên quan từ vựng/phát âm (hoặc để trống)"
    }
  ],
  "weakPoints": ["tối đa 3 nhãn ngắn gọn, vd: Chính tả từ vựng, Ngữ pháp I'm"],
  "drills": [
    {
      "question": "Câu luyện tăng cường ngắn gọn",
      "hint": "Gợi ý nhỏ",
      "answer": "Đáp án chuẩn"
    }
  ]
}`;

  const res = await runTutorAiRequest({ keyPool, prompt, imgObj: null, onStatus });
  return normalizeGradingPayload(extractJsonFromAiText(res.text), res.providerUsed);
}

export async function gradeHomeworkPhotoWithAI({
  file,
  childName = 'con',
  grade = '',
  contextPrompt = '',
  extraNote = '',
  keyPool = [],
  onStatus
}) {
  if (!file) throw new Error('Hãy chụp hoặc chọn ảnh bài làm trước nhé!');
  onStatus?.('Đang tối ưu độ nét ảnh vở bài làm...');
  const imgObj = await compressImageToBase64(file, 1280);

  const prompt = `Bạn là giáo viên tiếng Anh tiểu học tận tâm, chấm bài làm chụp từ vở/phiếu bài tập của bé ${childName}${grade ? ` (lớp ${grade})` : ''}.
Ngữ cảnh bài học hiện tại:
${contextPrompt}
${extraNote ? `Ghi chú phụ huynh/học sinh: ${extraNote}` : ''}

Hãy đọc kỹ chữ viết tay trong ảnh (chỉ ghi những gì nhìn thấy rõ, nếu chữ mờ ghi "[khó đọc]"), chấm điểm thang 10, chỉ rõ từng lỗi chính tả/ngữ pháp/bỏ sót và đưa ra 3 câu luyện lại tăng cường.
Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "transcribedText": "Nội dung chữ đọc được từ bài làm của con",
  "score10": 8.0,
  "stars": 4,
  "praiseVi": "1 câu khen cụ thể điểm con làm tốt",
  "summaryVi": "Nhận xét tổng quan dễ hiểu (2-3 câu)",
  "mistakes": [
    {
      "wrong": "đoạn viết sai trong vở",
      "correction": "đoạn sửa chuẩn",
      "ruleVi": "giải thích dễ hiểu bằng tiếng Việt",
      "ipaHint": "phiên âm IPA + mẹo đọc (nếu hữu ích)"
    }
  ],
  "weakPoints": ["tối đa 3 nhãn ngắn gọn"],
  "drills": [
    {
      "question": "Câu luyện tăng cường ngắn gọn",
      "hint": "Gợi ý",
      "answer": "Đáp án chuẩn"
    }
  ]
}`;

  const res = await runTutorAiRequest({ keyPool, prompt, imgObj, onStatus });
  return {
    ...normalizeGradingPayload(extractJsonFromAiText(res.text), res.providerUsed),
    previewDataUrl: imgObj.dataUrl
  };
}

// ==================== PROGRESS & WEAK POINTS TRACKER ====================

export function normalizeTutorProgress(raw) {
  if (!raw || typeof raw !== 'object') {
    return { version: 1, updatedAt: 0, byChild: {} };
  }
  const byChild = {};
  if (raw.byChild && typeof raw.byChild === 'object') {
    for (const [cid, entry] of Object.entries(raw.byChild)) {
      if (!entry || typeof entry !== 'object') continue;
      const rawAtt = Array.isArray(entry.attempts)
        ? entry.attempts
        : entry.attempts && typeof entry.attempts === 'object'
          ? Object.values(entry.attempts)
          : [];
      const attempts = rawAtt
        .filter((a) => a && typeof a === 'object')
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
        .slice(0, 20);
      const weakPointCounts = {};
      if (entry.weakPointCounts && typeof entry.weakPointCounts === 'object') {
        for (const [k, v] of Object.entries(entry.weakPointCounts)) {
          const cnt = Number(v || 0);
          if (k.trim() && cnt > 0) weakPointCounts[k.trim()] = cnt;
        }
      }
      byChild[cid] = { attempts, weakPointCounts };
    }
  }
  return {
    version: 1,
    updatedAt: Number(raw.updatedAt || 0),
    byChild
  };
}

export function appendTutorAttempt(progress, childId, attempt) {
  const norm = normalizeTutorProgress(progress);
  const cid = String(childId || 'default').trim();
  const prev = norm.byChild[cid] || { attempts: [], weakPointCounts: {} };
  const cleanAttempt = {
    id: attempt.id || `tut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    childId: cid,
    mode: attempt.mode || 'quiz', // 'quiz' | 'write' | 'photo'
    title: String(attempt.title || 'Luyện tập').trim().slice(0, 90),
    score10: Math.max(0, Math.min(10, Number(attempt.score10 || 0))),
    stars: Math.max(1, Math.min(5, Number(attempt.stars || 1))),
    weakPoints: Array.isArray(attempt.weakPoints) ? attempt.weakPoints.filter(Boolean).slice(0, 6) : [],
    summaryVi: String(attempt.summaryVi || '').trim().slice(0, 240),
    providerUsed: String(attempt.providerUsed || '').trim(),
    createdAt: Number(attempt.createdAt || Date.now())
  };

  const nextCounts = { ...prev.weakPointCounts };
  for (const wp of cleanAttempt.weakPoints) {
    nextCounts[wp] = (nextCounts[wp] || 0) + 1;
  }

  return {
    version: 1,
    updatedAt: Date.now(),
    byChild: {
      ...norm.byChild,
      [cid]: {
        attempts: [cleanAttempt, ...prev.attempts.filter((x) => x.id !== cleanAttempt.id)].slice(0, 20),
        weakPointCounts: nextCounts
      }
    }
  };
}

export function getChildWeakPointsSummary(progress, childId, limit = 8) {
  const norm = normalizeTutorProgress(progress);
  const counts = norm.byChild[childId]?.weakPointCounts || {};
  return Object.entries(counts)
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export function getChildRecentAttempts(progress, childId, limit = 5) {
  const norm = normalizeTutorProgress(progress);
  return (norm.byChild[childId]?.attempts || []).slice(0, limit);
}
