// Standalone AI Study Tutor & Grading Engine (Phase 2 — v11.3.0)
// Fully isolated module so existing TV Guard features stay untouched.
// Supports:
//   1. Context-aware quiz generation from Google Sheet/Doc lessons + teacher comments + Zalo tasks
//   2. Deterministic local quiz grading (NEVER lets LLM guess math scores!)
//   3. Written answer grading (grammar, spelling, IPA hints, weak points & reinforcement drills)
//   4. Handwritten notebook/worksheet photo grading + dynamic child/subject auto-classification
//   5. Speaking & Real Audio pronunciation grading (Gemini Native Audio + transcript fallback)
//   6. Per-child progress & weak-point accumulation tracker

import { compressImageToBase64, getProviderLabel } from './studyHelper.js';
import {
  assessWithAzurePronunciation,
  assessWithLocalWav2Vec2,
  buildFallbackAcousticCoaching,
  decodeAudioBlobTo16kHz,
  isLocalWav2Vec2Ready
} from './pronunciationEngine.js';

export const TUTOR_SUBJECT_OPTIONS = [
  { id: 'auto', label: '🤖 AI tự phân loại' },
  { id: 'Tiếng Anh', label: '🇬🇧 Tiếng Anh' },
  { id: 'Toán', label: '🔢 Toán' },
  { id: 'Tiếng Việt', label: '📖 Tiếng Việt' },
  { id: 'Khác', label: '📚 Môn khác' }
];

function stripDiacritics(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveDetectedChild(detectedName, childCandidates = [], fallbackChildId = '') {
  const list = Array.isArray(childCandidates) ? childCandidates.filter((c) => c && c.id) : [];
  if (list.length === 0) {
    return { childId: fallbackChildId || 'default', childName: String(detectedName || '').trim(), matched: false };
  }
  const needle = stripDiacritics(detectedName);
  if (needle) {
    // 1. Exact name match (accent-insensitive)
    for (const c of list) {
      if (stripDiacritics(c.name) === needle) {
        return { childId: c.id, childName: c.name, matched: true };
      }
    }
    // 2. Keyword or substring match against name, keywords, classNames, grade
    for (const c of list) {
      const tokens = [
        c.name,
        ...(Array.isArray(c.keywords) ? c.keywords : String(c.keywords || '').split(/[,;|/]+/)),
        ...(Array.isArray(c.classNames) ? c.classNames : [])
      ]
        .map((t) => stripDiacritics(t))
        .filter((t) => t.length >= 2);
      if (tokens.some((tok) => needle === tok || needle.includes(tok) || (tok.includes(needle) && needle.length >= 2))) {
        return { childId: c.id, childName: c.name, matched: true };
      }
    }
    // 3. Grade token match (e.g. "lớp 4", "4a", "2a")
    for (const c of list) {
      const g = stripDiacritics(c.grade);
      if (g && g.length >= 2 && needle.includes(g)) {
        return { childId: c.id, childName: c.name, matched: true };
      }
    }
  }
  const fallback = list.find((c) => c.id === fallbackChildId) || list[0];
  return { childId: fallback.id, childName: fallback.name, matched: false };
}

export function speakEnglishText(text, { rate = 0.95, lang = 'en-US' } = {}) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  const clean = String(text || '').trim();
  if (!clean) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = lang;
    utter.rate = Math.max(0.5, Math.min(1.5, Number(rate) || 0.95));
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const targetPrefix = String(lang || 'en').slice(0, 2).toLowerCase();
    const matchedVoice =
      voices.find((v) => String(v.lang || '').toLowerCase() === String(lang).toLowerCase()) ||
      voices.find((v) => String(v.lang || '').toLowerCase().startsWith(targetPrefix));
    if (matchedVoice) utter.voice = matchedVoice;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    if (!blob) {
      reject(new Error('Không có dữ liệu âm thanh để xử lý.'));
      return;
    }
    const cleanMime = String(blob.type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      if (!base64) {
        reject(new Error('Không đọc được dữ liệu âm thanh base64.'));
        return;
      }
      resolve({ base64, mimeType: cleanMime });
    };
    reader.onerror = () => reject(new Error('Lỗi đọc file âm thanh ghi âm.'));
    reader.readAsDataURL(blob);
  });
}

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
      'https://generativelanguage.googleapis.com/v1beta/models',
      { headers: { 'x-goog-api-key': apiKey } }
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

// Session cache for dead/unbilled keys (401/403) so subsequent taps respond in 1-2s instead of stalling
const failedAuthKeySet = new Set();
const tutorGroqModelCache = new Map();
let tutorOrVisionModelCache = null;

async function discoverGroqTextModels(apiKey) {
  if (tutorGroqModelCache.has(apiKey)) return tutorGroqModelCache.get(apiKey);
  const fallback = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
  try {
    const resp = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (!resp.ok) return fallback;
    const data = await resp.json();
    const exclude = ['whisper', 'orpheus', 'prompt-guard', 'safeguard', 'tts', 'playai', 'embed', 'rerank'];
    const list = (data.data || [])
      .map((m) => String(m.id || '').trim())
      .filter((id) => id && !exclude.some((tok) => id.toLowerCase().includes(tok)));
    const score = (id) => {
      const low = id.toLowerCase();
      if (low === 'openai/gpt-oss-120b') return 120;
      if (low.startsWith('qwen/')) return 110;
      if (low.includes('llama-3.3')) return 105;
      if (low.includes('llama-3.1')) return 95;
      if (low === 'openai/gpt-oss-20b') return 90;
      if (low.includes('allam')) return 50;
      return 60;
    };
    const sorted = list.sort((a, b) => score(b) - score(a)).slice(0, 4);
    const finalList = sorted.length > 0 ? sorted : fallback;
    tutorGroqModelCache.set(apiKey, finalList);
    return finalList;
  } catch {
    return fallback;
  }
}

async function discoverOpenRouterFreeVisionModels() {
  if (tutorOrVisionModelCache) return tutorOrVisionModelCache;
  const fallback = [
    'google/gemma-4-31b-it:free',
    'google/gemma-4-26b-a4b-it:free',
    'nvidia/nemotron-3.5-super-vl:free',
    'openrouter/free'
  ];
  try {
    const resp = await fetch('https://openrouter.ai/api/v1/models');
    if (!resp.ok) return fallback;
    const data = await resp.json();
    const list = (data.data || [])
      .filter(
        (m) =>
          String(m.id || '').endsWith(':free') &&
          Array.isArray(m.architecture?.input_modalities) &&
          m.architecture.input_modalities.includes('image')
      )
      .map((m) => String(m.id).trim());
    const score = (id) => {
      if (id === 'google/gemma-4-31b-it:free') return 120;
      if (id === 'google/gemma-4-26b-a4b-it:free') return 115;
      if (id === 'nvidia/nemotron-3.5-super-vl:free') return 110;
      if (id.includes('gemma')) return 95;
      if (id.includes('nemotron')) return 85;
      return 60;
    };
    const sorted = list.sort((a, b) => score(b) - score(a)).slice(0, 4);
    if (!sorted.includes('openrouter/free')) sorted.push('openrouter/free');
    tutorOrVisionModelCache = sorted.length > 0 ? sorted : fallback;
    return tutorOrVisionModelCache;
  } catch {
    return fallback;
  }
}

export async function transcribeAudioWithGroqWhisper(
  apiKey,
  audioBlob,
  { targetText = '', onStatus } = {}
) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) throw new Error('Thiếu Groq API key.');
  if (!audioBlob || !audioBlob.size) throw new Error('Không có dữ liệu ghi âm.');

  onStatus?.('Groq Whisper đang nghe & chuyển giọng nói thành chữ...');
  const rawMime = String(audioBlob.type || 'audio/webm').split(';')[0].trim().toLowerCase();
  const ext = rawMime.includes('mp4') || rawMime.includes('m4a')
    ? 'mp4'
    : rawMime.includes('wav')
      ? 'wav'
      : rawMime.includes('ogg')
        ? 'ogg'
        : 'webm';
  const fd = new FormData();
  fd.append('file', audioBlob, `speaking.${ext}`);
  fd.append('model', 'whisper-large-v3-turbo');
  fd.append('language', 'en');
  fd.append('response_format', 'verbose_json');
  const hint = String(targetText || '').trim().slice(0, 120);
  if (hint) fd.append('prompt', hint);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${cleanKey}` },
      signal: controller.signal,
      body: fd
    });
    clearTimeout(timer);
    if (resp.status === 401 || resp.status === 403) {
      failedAuthKeySet.add(cleanKey);
      throw new Error(`Groq Whisper (${resp.status}): Key không hợp lệ hoặc bị chặn.`);
    }
    if (!resp.ok) {
      const errTxt = await resp.text().catch(() => '');
      throw new Error(`Groq Whisper (${resp.status}): ${errTxt.slice(0, 120)}`);
    }
    const data = await resp.json();
    const cleanText = String(data?.text || '').trim();
    const segments = Array.isArray(data?.segments) ? data.segments : [];
    const avgNoSpeech = segments.length > 0
      ? segments.reduce((sum, s) => sum + Number(s?.no_speech_prob || 0), 0) / segments.length
      : 0;
    const isGenericSilenceHallucination =
      /^(thank you\.?|thanks for watching\.?|bye\.?|you\.?)$/i.test(cleanText) &&
      !/thank|watch|bye/i.test(String(targetText || ''));
    if (!cleanText || (avgNoSpeech > 0.85 && isGenericSilenceHallucination)) {
      return { text: '', noSpeech: true, providerUsed: 'Groq Whisper v3 Turbo' };
    }
    return { text: cleanText, noSpeech: false, providerUsed: 'Groq Whisper v3 Turbo' };
  } catch (e) {
    clearTimeout(timer);
    throw e?.name === 'AbortError' ? new Error('Groq Whisper phản hồi quá chậm (>20s).') : e;
  }
}

async function callGeminiTutor(apiKey, prompt, mediaObj, onStatus) {
  if (failedAuthKeySet.has(apiKey)) {
    throw new Error('Gemini key chưa bật gói miễn phí (403) — bỏ qua để chuyển Key dự phòng.');
  }
  const models = await discoverTutorGeminiModels(apiKey);
  const isAudio = mediaObj?.kind === 'audio' || String(mediaObj?.mimeType || '').startsWith('audio/');
  let lastErr = null;
  let quotaHit = false;
  for (const modelId of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), isAudio ? 35_000 : 28_000);
    try {
      onStatus?.(
        isAudio
          ? `Google Gemini (${modelId}) đang nghe âm thanh & chấm phát âm...`
          : `Google Gemini (${modelId}) đang chấm & phân tích...`
      );
      const parts = [{ text: prompt }];
      if (mediaObj?.base64) {
        const cleanMime = String(mediaObj.mimeType || (isAudio ? 'audio/webm' : 'image/jpeg'))
          .split(';')[0]
          .trim();
        parts.push({ inline_data: { mime_type: cleanMime, data: mediaObj.base64 } });
      }
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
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
      if (resp.status === 401 || resp.status === 403) {
        failedAuthKeySet.add(apiKey);
        throw new Error(`Gemini (${resp.status}): Key chưa bật gói miễn phí hoặc không hợp lệ — tự chuyển Key dự phòng.`);
      }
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
      if (failedAuthKeySet.has(apiKey)) throw e;
      lastErr = e?.name === 'AbortError' ? new Error('Gemini phản hồi quá chậm (>28s).') : e;
    }
  }
  const err = lastErr || new Error('Gemini không trả về dữ liệu.');
  if (quotaHit) err.code = 'QUOTA_EXCEEDED';
  throw err;
}

async function callGroqTutor(apiKey, prompt, imgObj, onStatus) {
  if (failedAuthKeySet.has(apiKey)) {
    throw new Error('Groq key không hợp lệ (401/403) — bỏ qua.');
  }
  let models = [];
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
  } else {
    models = await discoverGroqTextModels(apiKey);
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
          max_tokens: 2400,
          messages: [{ role: 'user', content }]
        })
      });
      clearTimeout(timer);
      if (resp.status === 401 || resp.status === 403) {
        failedAuthKeySet.add(apiKey);
        throw new Error(`Groq (${resp.status}): Key không hợp lệ — tự chuyển Key dự phòng.`);
      }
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
      if (failedAuthKeySet.has(apiKey)) throw e;
      lastErr = e?.name === 'AbortError' ? new Error('Groq phản hồi quá chậm.') : e;
    }
  }
  const err = lastErr || new Error('Groq không trả về dữ liệu.');
  if (quotaHit) err.code = 'QUOTA_EXCEEDED';
  throw err;
}

async function callOpenRouterTutor(apiKey, prompt, imgObj, onStatus) {
  if (failedAuthKeySet.has(apiKey)) {
    throw new Error('OpenRouter key không hợp lệ (401/403) — bỏ qua.');
  }
  const models = imgObj?.dataUrl
    ? await discoverOpenRouterFreeVisionModels()
    : ['openrouter/free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'];
  let lastErr = null;
  let quotaHit = false;
  for (const modelId of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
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
          max_tokens: 2200,
          messages: [{ role: 'user', content }]
        })
      });
      clearTimeout(timer);
      if (resp.status === 401 || resp.status === 403) {
        failedAuthKeySet.add(apiKey);
        throw new Error(`OpenRouter (${resp.status}): Key không hợp lệ — tự chuyển Key dự phòng.`);
      }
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
      if (failedAuthKeySet.has(apiKey)) throw e;
      lastErr = e?.name === 'AbortError' ? new Error('OpenRouter phản hồi chậm.') : e;
    }
  }
  const err = lastErr || new Error('OpenRouter không trả về dữ liệu.');
  if (quotaHit) err.code = 'QUOTA_EXCEEDED';
  throw err;
}

export async function runTutorAiRequest({ keyPool = [], prompt, imgObj = null, onStatus }) {
  if (!Array.isArray(keyPool) || keyPool.length === 0) {
    const err = new Error('Chưa có Key AI miễn phí. Vào tab Học tập → TKB & Bảng TV → 🔑 Cài Key AI (Groq gsk_... / OpenRouter sk-or-... / Gemini AQ....).');
    err.code = 'NO_KEY';
    throw err;
  }

  let anyQuota = false;
  let lastErr = null;
  const activePool = keyPool.filter((e) => e?.key && !failedAuthKeySet.has(e.key));
  const poolToTry = activePool.length > 0 ? activePool : keyPool;
  const rank = (e) => {
    if (imgObj?.base64) {
      return e.provider === 'gemini' ? 3 : e.provider === 'openrouter' ? 2 : 1;
    }
    return e.provider === 'groq' ? 3 : e.provider === 'openrouter' ? 2 : 1;
  };
  const ordered = [...poolToTry].sort((a, b) => rank(b) - rank(a));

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

function buildChildCandidatesPromptBlock(childCandidates = []) {
  const list = Array.isArray(childCandidates) ? childCandidates.filter((c) => c && c.name) : [];
  if (list.length === 0) return '';
  const lines = list.map((c) => {
    const extra = [];
    if (c.grade) extra.push(`lớp ${c.grade}`);
    if (Array.isArray(c.classNames) && c.classNames.length > 0) extra.push(`học: ${c.classNames.join(', ')}`);
    if (c.keywords) extra.push(`tên gọi khác: ${Array.isArray(c.keywords) ? c.keywords.join(', ') : c.keywords}`);
    return `- ${c.name}${extra.length > 0 ? ` (${extra.join('; ')})` : ''}`;
  });
  return `Danh sách các bé trong gia đình (để tự nhận diện tên học sinh nếu bài có ghi tên/lớp/nội dung khớp):\n${lines.join('\n')}`;
}

function normalizeGradingPayload(parsed, providerUsed, meta = {}) {
  const rawScore = Number(parsed?.score10);
  const score10 = Number.isFinite(rawScore) ? Math.max(0, Math.min(10, Math.round(rawScore * 10) / 10)) : 7;
  const rawStars = Number(parsed?.stars);
  const stars = Number.isFinite(rawStars)
    ? Math.max(1, Math.min(5, Math.round(rawStars)))
    : score10 >= 9 ? 5 : score10 >= 7.5 ? 4 : score10 >= 5.5 ? 3 : score10 >= 3.5 ? 2 : 1;

  const {
    childCandidates = [],
    fallbackChildId = '',
    fallbackChildName = '',
    selectedChildMode = 'auto',
    requestedSubject = 'auto'
  } = meta || {};

  let detectedChildId = fallbackChildId || '';
  let detectedChildName = fallbackChildName || '';
  if (selectedChildMode && selectedChildMode !== 'auto') {
    const chosen = childCandidates.find((c) => c.id === selectedChildMode);
    if (chosen) {
      detectedChildId = chosen.id;
      detectedChildName = chosen.name;
    }
  } else if (childCandidates.length > 0) {
    const resolved = resolveDetectedChild(parsed?.detectedChildName, childCandidates, fallbackChildId);
    detectedChildId = resolved.childId;
    detectedChildName = resolved.childName || String(parsed?.detectedChildName || '').trim();
  } else if (parsed?.detectedChildName) {
    detectedChildName = String(parsed.detectedChildName).trim();
  }

  const detectedSubject =
    requestedSubject && requestedSubject !== 'auto'
      ? requestedSubject
      : String(parsed?.detectedSubject || 'Tiếng Anh').trim();

  return {
    transcribedText: String(parsed?.transcribedText || '').trim(),
    score10,
    stars,
    detectedChildId,
    detectedChildName,
    detectedSubject,
    detectionReasonVi: String(parsed?.detectionReasonVi || '').trim(),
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
  childId = '',
  grade = '',
  contextPrompt = '',
  taskPrompt = '',
  studentAnswer = '',
  childCandidates = [],
  selectedChildMode = 'auto',
  selectedSubject = 'auto',
  keyPool = [],
  onStatus
}) {
  if (!String(studentAnswer || '').trim()) throw new Error('Con hãy nhập câu trả lời trước khi chấm nhé!');
  const subjectRule =
    selectedSubject && selectedSubject !== 'auto'
      ? `Môn học do phụ huynh chọn: ${selectedSubject}. Hãy chấm đúng chuyên môn của môn ${selectedSubject} (vd: Toán kiểm tra kỹ bước tính & đơn vị; Tiếng Việt kiểm tra chính tả & diễn đạt; Tiếng Anh kiểm tra ngữ pháp, chính tả & phiên âm).`
      : 'Tự nhận diện môn học ("Tiếng Anh" / "Toán" / "Tiếng Việt" / "Khác") và chấm đúng chuyên môn môn đó.';
  const childBlock = selectedChildMode === 'auto' ? buildChildCandidatesPromptBlock(childCandidates) : '';
  const targetLabel = selectedChildMode === 'auto' && childCandidates.length > 1
    ? 'học sinh (tự nhận diện bé phù hợp nhất nếu bài có manh mối)'
    : `bé ${childName}${grade ? ` (lớp ${grade})` : ''}`;

  const prompt = `Bạn là giáo viên tiểu học tận tâm tại Việt Nam, chấm bài viết của ${targetLabel}.
${subjectRule}
${childBlock ? `\n${childBlock}\n` : ''}
Ngữ cảnh bài học hiện tại:
${contextPrompt}

Đề bài / Yêu cầu: ${taskPrompt || 'Luyện viết câu theo bài học'}
Bài làm của con:
"""
${studentAnswer.trim()}
"""

Hãy chấm công bằng, khích lệ tinh thần, chỉ ra chính xác từng lỗi, và đề xuất 3 câu luyện lại tăng cường.
Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "detectedChildName": "Tên bé phù hợp nhất trong danh sách (hoặc tên bé hiện tại)",
  "detectedSubject": "Tiếng Anh | Toán | Tiếng Việt | Khác",
  "detectionReasonVi": "Lý do ngắn gọn nhận diện bé/môn (để trống nếu không cần)",
  "score10": 8.0,
  "stars": 4,
  "praiseVi": "1 câu khen cụ thể điểm con làm tốt",
  "summaryVi": "Nhận xét tổng quan dễ hiểu (2-3 câu ngắn)",
  "mistakes": [
    {
      "wrong": "đoạn con viết sai",
      "correction": "đoạn sửa đúng",
      "ruleVi": "giải thích ngắn gọn bằng tiếng Việt",
      "ipaHint": "phiên âm IPA + mẹo đọc nếu liên quan Tiếng Anh (hoặc để trống)"
    }
  ],
  "weakPoints": ["tối đa 3 nhãn ngắn gọn"],
  "drills": [
    {
      "question": "Câu luyện tăng cường ngắn gọn",
      "hint": "Gợi ý nhỏ",
      "answer": "Đáp án chuẩn"
    }
  ]
}`;

  const res = await runTutorAiRequest({ keyPool, prompt, imgObj: null, onStatus });
  return normalizeGradingPayload(extractJsonFromAiText(res.text), res.providerUsed, {
    childCandidates,
    fallbackChildId: childId,
    fallbackChildName: childName,
    selectedChildMode,
    requestedSubject: selectedSubject
  });
}

export async function gradeHomeworkPhotoWithAI({
  file,
  childName = 'con',
  childId = '',
  grade = '',
  contextPrompt = '',
  extraNote = '',
  childCandidates = [],
  selectedChildMode = 'auto',
  selectedSubject = 'auto',
  keyPool = [],
  onStatus
}) {
  if (!file) throw new Error('Hãy chụp hoặc chọn ảnh bài làm trước nhé!');
  onStatus?.('Đang tối ưu độ nét ảnh vở bài làm...');
  const imgObj = await compressImageToBase64(file, 1280);

  const subjectRule =
    selectedSubject && selectedSubject !== 'auto'
      ? `Môn học do phụ huynh chọn: ${selectedSubject}. Hãy chấm đúng chuyên môn môn ${selectedSubject} (vd: Toán kiểm tra từng phép tính, bước giải và đơn vị; Tiếng Việt kiểm tra chính tả, dấu thanh, diễn đạt; Tiếng Anh kiểm tra từ vựng, ngữ pháp và IPA).`
      : 'Tự nhận diện môn học trong ảnh ("Tiếng Anh" / "Toán" / "Tiếng Việt" / "Khác") và chấm đúng chuyên môn môn đó.';
  const childBlock = selectedChildMode === 'auto' ? buildChildCandidatesPromptBlock(childCandidates) : '';
  const targetLabel = selectedChildMode === 'auto' && childCandidates.length > 1
    ? 'học sinh (tự phân tích tên ở đầu trang, lớp học, dạng bài để nhận diện đúng bé)'
    : `bé ${childName}${grade ? ` (lớp ${grade})` : ''}`;

  const prompt = `Bạn là giáo viên tiểu học tận tâm tại Việt Nam, chấm bài làm chụp từ vở/phiếu bài tập của ${targetLabel}.
${subjectRule}
${childBlock ? `\n${childBlock}\n` : ''}
Ngữ cảnh bài học hiện tại:
${contextPrompt}
${extraNote ? `Ghi chú phụ huynh/học sinh: ${extraNote}` : ''}

Hãy đọc kỹ chữ viết tay trong ảnh (chỉ ghi những gì nhìn thấy rõ, nếu chữ mờ ghi "[khó đọc]"), chấm điểm thang 10, chỉ rõ từng lỗi chính tả/ngữ pháp/tính toán/bỏ sót và đưa ra 3 câu luyện lại tăng cường.
Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "detectedChildName": "Tên bé phù hợp nhất trong danh sách (hoặc rỗng nếu không rõ)",
  "detectedSubject": "Tiếng Anh | Toán | Tiếng Việt | Khác",
  "detectionReasonVi": "Lý do ngắn gọn nhận diện bé và môn học (vd: Thấy chữ 'Unit 5' và tiêu đề tên)",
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
    ...normalizeGradingPayload(extractJsonFromAiText(res.text), res.providerUsed, {
      childCandidates,
      fallbackChildId: childId,
      fallbackChildName: childName,
      selectedChildMode,
      requestedSubject: selectedSubject
    }),
    previewDataUrl: imgObj.dataUrl
  };
}

// ==================== PHASE 2: SPEAKING & REAL AUDIO PRONUNCIATION ====================

export async function generateSpeakingPromptsWithAI({
  childName = 'con',
  grade = '',
  contextPrompt = '',
  weakPoints = [],
  keyPool = [],
  onStatus
}) {
  const weakHint = weakPoints.length > 0 ? `Ưu tiên âm/mẫu câu con đang yếu: ${weakPoints.join(', ')}.` : '';
  const prompt = `Bạn là giáo viên phát âm tiếng Anh tiểu học thân thiện tại Việt Nam, soạn 4 câu luyện nói ngắn cho bé ${childName}${grade ? ` (lớp ${grade})` : ''}.
Ngữ cảnh bài học hiện tại:
${contextPrompt}
${weakHint}

Hãy trả về DUY NHẤT 1 JSON hợp lệ:
{
  "title": "Chủ đề luyện nói ngắn gọn (tiếng Việt)",
  "prompts": [
    {
      "id": "sp1",
      "englishText": "Câu tiếng Anh ngắn, tự nhiên, vừa sức tiểu học (5-12 từ)",
      "ipa": "/phiên âm IPA đầy đủ/",
      "vietnameseMeaning": "Nghĩa tiếng Việt ngắn gọn",
      "focusSound": "Âm cần chú ý (vd: Âm cuối /s/, /v/, cặp s/sh, nối âm...)",
      "tipVi": "Mẹo đặt lưỡi/hơi thật dễ hiểu cho trẻ"
    }
  ]
}
Bắt buộc tạo đúng 4 câu đa dạng.`;

  const res = await runTutorAiRequest({ keyPool, prompt, imgObj: null, onStatus });
  const parsed = extractJsonFromAiText(res.text);
  const prompts = (Array.isArray(parsed?.prompts) ? parsed.prompts : [])
    .slice(0, 5)
    .map((p, idx) => ({
      id: String(p.id || `sp${idx + 1}`),
      englishText: String(p.englishText || '').trim(),
      ipa: String(p.ipa || '').trim(),
      vietnameseMeaning: String(p.vietnameseMeaning || '').trim(),
      focusSound: String(p.focusSound || '').trim(),
      tipVi: String(p.tipVi || '').trim()
    }))
    .filter((p) => p.englishText);

  if (prompts.length === 0) {
    throw new Error('AI chưa tạo được câu luyện nói — hãy thử bấm lại nhé!');
  }
  return {
    title: String(parsed?.title || 'Luyện nói theo bài học').trim(),
    prompts,
    providerUsed: res.providerUsed
  };
}

function normalizeSpeakingPayload(parsed, providerUsed, usedRealAudio, fallbackNote = '') {
  const clamp10 = (v, defVal = 7) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(10, Math.round(n * 10) / 10)) : defVal;
  };
  const pronunciationScore = clamp10(parsed?.pronunciationScore, clamp10(parsed?.score10, 7));
  const grammarScore = clamp10(parsed?.grammarScore, clamp10(parsed?.score10, 8));
  const rawScore = Number(parsed?.score10);
  const score10 = Number.isFinite(rawScore)
    ? clamp10(rawScore, 7)
    : Math.round(((pronunciationScore * 0.65) + (grammarScore * 0.35)) * 10) / 10;
  const rawStars = Number(parsed?.stars);
  const stars = Number.isFinite(rawStars)
    ? Math.max(1, Math.min(5, Math.round(rawStars)))
    : score10 >= 9 ? 5 : score10 >= 7.5 ? 4 : score10 >= 5.5 ? 3 : score10 >= 3.5 ? 2 : 1;

  return {
    heardText: String(parsed?.heardText || '').trim(),
    pronunciationScore,
    grammarScore,
    score10,
    stars,
    praiseVi: String(parsed?.praiseVi || 'Con nói rất tự tin!').trim(),
    summaryVi: [String(parsed?.summaryVi || '').trim(), fallbackNote].filter(Boolean).join(' '),
    soundFeedback: (Array.isArray(parsed?.soundFeedback) ? parsed.soundFeedback : [])
      .filter((s) => s && s.word)
      .slice(0, 10)
      .map((s) => ({
        word: String(s.word || '').trim(),
        ipa: String(s.ipa || '').trim(),
        status: String(s.status || '').toLowerCase() === 'fix' ? 'fix' : 'good',
        issueVi: String(s.issueVi || '').trim(),
        howToSayVi: String(s.howToSayVi || '').trim()
      })),
    grammarMistakes: (Array.isArray(parsed?.grammarMistakes) ? parsed.grammarMistakes : [])
      .filter((m) => m && (m.wrong || m.correction))
      .slice(0, 6)
      .map((m) => ({
        wrong: String(m.wrong || '').trim(),
        correction: String(m.correction || '').trim(),
        ruleVi: String(m.ruleVi || '').trim()
      })),
    weakPoints: (Array.isArray(parsed?.weakPoints) ? parsed.weakPoints : [])
      .map((w) => String(w || '').trim())
      .filter(Boolean)
      .slice(0, 4),
    nextPracticeSentence: String(parsed?.nextPracticeSentence || '').trim(),
    usedRealAudio: Boolean(usedRealAudio),
    providerUsed
  };
}

export async function gradeSpeakingAudioWithAI({
  audioBlob = null,
  audioBase64 = '',
  audioMimeType = 'audio/webm',
  transcriptFallback = '',
  targetText = '',
  childName = 'con',
  grade = '',
  contextPrompt = '',
  keyPool = [],
  onStatus
}) {
  if (!Array.isArray(keyPool) || keyPool.length === 0) {
    const err = new Error('Chưa có Key AI miễn phí. Vào tab Học tập → TKB & Bảng TV → 🔑 Cài Key AI (Groq gsk_... / Gemini AQ.... / OpenRouter sk-or-...).');
    err.code = 'NO_KEY';
    throw err;
  }

  const cleanTarget = String(targetText || '').trim();
  let cleanTranscript = String(transcriptFallback || '').trim();
  const geminiKeys = keyPool.filter((k) => k?.provider === 'gemini' && k?.key && !failedAuthKeySet.has(k.key));
  const groqKeys = keyPool.filter((k) => k?.provider === 'groq' && k?.key && !failedAuthKeySet.has(k.key));

  const schemaBlock = `{
  "heardText": "Câu bạn nghe được chính xác từ học sinh",
  "pronunciationScore": 8.0,
  "grammarScore": 9.0,
  "score10": 8.3,
  "stars": 4,
  "praiseVi": "1 câu khen cụ thể",
  "summaryVi": "Nhận xét tổng quan ngắn gọn, khích lệ (2-3 câu)",
  "soundFeedback": [
    {
      "word": "từ cụ thể",
      "ipa": "/phiên âm IPA chuẩn/",
      "status": "good hoặc fix",
      "issueVi": "Lỗi nghe thấy (vd: thiếu âm cuối /s/, đọc nhầm /ʃ/ thành /s/) — để trống nếu good",
      "howToSayVi": "Mẹo đặt lưỡi/môi để đọc chuẩn — để trống nếu good"
    }
  ],
  "grammarMistakes": [
    {
      "wrong": "đoạn nói sai ngữ pháp/thiếu từ",
      "correction": "câu chuẩn",
      "ruleVi": "giải thích ngắn gọn bằng tiếng Việt"
    }
  ],
  "weakPoints": ["tối đa 3 nhãn ngắn gọn, vd: Âm cuối /s/, Trọng âm"],
  "nextPracticeSentence": "1 câu tiếng Anh ngắn để con đọc lại ngay nhằm khắc phục lỗi yếu nhất"
}`;

  // Path A: REAL Audio Pronunciation Evaluation via Gemini Native Audio (if active Gemini key)
  if (audioBase64 && geminiKeys.length > 0) {
    const audioPrompt = `Bạn là giáo viên phát âm tiếng Anh tiểu học chuyên nghiệp tại Việt Nam đang NGHE TRỰC TIẾP file ghi âm giọng nói của bé ${childName}${grade ? ` (lớp ${grade})` : ''}.
Câu mẫu cần đọc (có thể để trống nếu bé nói tự do): "${cleanTarget || '(Nói tự do theo bài học)'}"
Ngữ cảnh bài học: ${contextPrompt}

Hãy nghe kỹ âm thanh thực tế và chấm:
- Đặc biệt kiểm tra âm cuối (/s/, /z/, /t/, /d/, /v/, /k/), cặp âm hay nhầm của trẻ Việt (s/sh, b/p, t/d, th, l/n), độ dài nguyên âm, trọng âm và ngữ điệu tự nhiên.
- Không bịa lỗi nếu không nghe thấy; nếu bản ghi quá ồn/im lặng thì báo rõ trong summaryVi.
Trả về DUY NHẤT 1 JSON hợp lệ:
${schemaBlock}`;

    for (const entry of geminiKeys) {
      try {
        const res = await callGeminiTutor(
          entry.key,
          audioPrompt,
          { base64: audioBase64, mimeType: audioMimeType, kind: 'audio' },
          onStatus
        );
        return normalizeSpeakingPayload(extractJsonFromAiText(res.text), res.providerUsed, true);
      } catch {
        // Fall through smoothly to Groq Whisper below
      }
    }
  }

  // Path B: Free Groq Whisper v3 Turbo Real Audio Transcription (works great inside Android WebView!)
  let whisperUsed = false;
  if (!cleanTranscript && audioBlob && groqKeys.length > 0) {
    for (const entry of groqKeys) {
      try {
        const wRes = await transcribeAudioWithGroqWhisper(entry.key, audioBlob, {
          targetText: cleanTarget,
          onStatus
        });
        if (wRes.text) {
          cleanTranscript = wRes.text;
          whisperUsed = true;
          break;
        }
        if (wRes.noSpeech) {
          throw new Error('Chưa nghe thấy tiếng nói rõ trong bản ghi — con nói to và gần micro hơn rồi thử lại nhé!');
        }
      } catch (e) {
        if (String(e?.message || '').includes('Chưa nghe thấy tiếng nói')) throw e;
      }
    }
  }

  if (!cleanTranscript) {
    throw new Error('Chưa nhận dạng được giọng nói từ bản ghi. Con kiểm tra micro và nói to, rõ hơn nhé (hoặc thêm Azure Speech F0 để chấm từng âm vị IPA).');
  }

  const fallbackPrompt = `Bạn là giáo viên tiếng Anh tiểu học tại Việt Nam đang nhận xét phần nói của bé ${childName}${grade ? ` (lớp ${grade})` : ''} qua bản chuyển giọng nói thực tế (${whisperUsed ? 'Groq Whisper v3 Turbo' : 'nhận dạng giọng nói'}).
Câu mẫu: "${cleanTarget || '(Nói tự do theo bài học)'}"
Nội dung bé nói nghe được: "${cleanTranscript}"
Ngữ cảnh bài học: ${contextPrompt}

Hãy so sánh chính xác từng từ, lỗi bỏ sót/thay thế và ngữ pháp giữa câu mẫu và nội dung bé nói; kèm phiên âm IPA cho các từ cần luyện và 1 câu luyện tiếp theo.
Trả về DUY NHẤT 1 JSON hợp lệ:
${schemaBlock}`;

  const res = await runTutorAiRequest({ keyPool, prompt: fallbackPrompt, imgObj: null, onStatus });
  const providerLabel = whisperUsed ? `Groq Whisper + ${res.providerUsed}` : res.providerUsed;
  const note = whisperUsed
    ? '(Đang nghe bằng Groq Whisper v3 Turbo miễn phí. Bật thêm Azure Speech F0 miễn phí nếu muốn chấm chi tiết từng âm vị IPA xanh/vàng/đỏ!)'
    : '(Đang chấm qua chữ nhận dạng giọng nói. Thêm Groq / Gemini / Azure F0 miễn phí để nghe trực tiếp file âm thanh!)';
  return normalizeSpeakingPayload(extractJsonFromAiText(res.text), providerLabel, whisperUsed, note);
}

// ==================== HYBRID 3-TIER SPEAKING ORCHESTRATOR ====================

export async function coachFromAcousticReportWithAI({
  acousticReport,
  targetText = '',
  targetIpa = '',
  childName = 'con',
  grade = '',
  contextPrompt = '',
  keyPool = [],
  onStatus
}) {
  if (!acousticReport) throw new Error('Thiếu dữ liệu đo âm học.');
  const fallback = buildFallbackAcousticCoaching(acousticReport, targetText, targetIpa);
  if (!Array.isArray(keyPool) || keyPool.length === 0) {
    return fallback;
  }

  const isAzure = acousticReport.engine === 'azure_f0';
  const measurementSummary = isAzure
    ? [
        `Điểm tổng Azure F0: ${acousticReport.pronunciationScore}/100 (Chính xác: ${acousticReport.accuracyScore}, Trôi chảy: ${acousticReport.fluencyScore}, Đủ từ: ${acousticReport.completenessScore}, Ngữ điệu: ${acousticReport.prosodyScore})`,
        `Từ cần chú ý: ${(acousticReport.problemWords || []).map((w) => {
          const ph = (w.phonemes || [])
            .filter((p) => p.accuracyScore < 80)
            .map((p) => `/${p.phoneme}/:${p.accuracyScore}`)
            .join(', ');
          return `${w.word} (${w.accuracyScore}đ, lỗi: ${w.errorType}${ph ? `, âm yếu: ${ph}` : ''})`;
        }).join(' | ') || 'Không có từ yếu'}`
      ].join('\n')
    : `Mô hình Wav2Vec2 ONNX (Offline) nghe được chuỗi âm vị IPA: "${acousticReport.rawIpaHeard || '(trống)'}" so với IPA chuẩn: "${targetIpa || '(chưa có)'}" (độ tương đồng: ${acousticReport.accuracyScore}%).`;

  const prompt = `Bạn là giáo viên phát âm tiếng Anh tiểu học tận tâm tại Việt Nam, giải thích kết quả ĐO ÂM HỌC THẬT cho bé ${childName}${grade ? ` (lớp ${grade})` : ''}.
Câu mẫu: "${targetText}"
${targetIpa ? `IPA chuẩn: ${targetIpa}` : ''}
Ngữ cảnh bài học: ${contextPrompt}

KẾT QUẢ ĐO ÂM HỌC THỰC TẾ (TUYỆT ĐỐI KHÔNG BỊA ĐIỂM HAY MÂU THUẪN VỚI SỐ LIỆU NÀY):
${measurementSummary}

Hãy chuyển số liệu trên thành lời nhận xét ngắn gọn, ấm áp, dễ hiểu cho học sinh tiểu học, mẹo đặt lưỡi/môi cụ thể cho đúng các âm bị điểm thấp, và 1 câu/từ luyện lại ngay.
Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "praiseVi": "1 câu khen cụ thể",
  "summaryVi": "Nhận xét tổng quan 1-2 câu dễ hiểu",
  "soundFeedback": [
    {
      "word": "từ yếu cần sửa",
      "ipa": "/IPA chuẩn/",
      "status": "fix",
      "issueVi": "Lỗi âm vị dựa đúng số liệu đo",
      "howToSayVi": "Mẹo đặt lưỡi/môi thật dễ hiểu"
    }
  ],
  "grammarMistakes": [],
  "weakPoints": ["tối đa 3 nhãn ngắn gọn"],
  "nextPracticeSentence": "1 từ hoặc câu ngắn luyện lại đúng âm yếu"
}`;

  try {
    const res = await runTutorAiRequest({ keyPool, prompt, imgObj: null, onStatus });
    const parsed = extractJsonFromAiText(res.text);
    const normalized = normalizeSpeakingPayload(parsed, `${acousticReport.engineLabel} + ${res.providerUsed}`, true);
    // Always preserve deterministic acoustic score & measurements!
    const pron10 = Math.round((Number(acousticReport.pronunciationScore || 0) / 10) * 10) / 10;
    const comp10 = Math.round((Number(acousticReport.completenessScore ?? acousticReport.pronunciationScore ?? 0) / 10) * 10) / 10;
    const finalScore10 = isAzure ? Math.round((pron10 * 0.8 + comp10 * 0.2) * 10) / 10 : fallback.score10;
    const finalStars = finalScore10 >= 9 ? 5 : finalScore10 >= 7.5 ? 4 : finalScore10 >= 5.5 ? 3 : finalScore10 >= 3.5 ? 2 : 1;

    return {
      ...fallback,
      ...normalized,
      heardText: acousticReport.heardText || normalized.heardText || fallback.heardText,
      pronunciationScore: pron10,
      grammarScore: isAzure ? comp10 : normalized.grammarScore,
      score10: finalScore10,
      stars: finalStars,
      soundFeedback: (normalized.soundFeedback && normalized.soundFeedback.length > 0)
        ? normalized.soundFeedback
        : fallback.soundFeedback,
      weakPoints: (normalized.weakPoints && normalized.weakPoints.length > 0)
        ? normalized.weakPoints
        : fallback.weakPoints,
      usedRealAudio: true,
      engineUsed: acousticReport.engine,
      acousticReport
    };
  } catch {
    // If LLM coaching fails/quota hits, still return full deterministic acoustic score!
    return fallback;
  }
}

export async function evaluateSpeakingHybrid({
  audioBlob = null,
  audioBase64 = '',
  audioMimeType = 'audio/webm',
  transcriptFallback = '',
  targetText = '',
  targetIpa = '',
  azureConfig = null,
  offlineWav2VecEnabled = false,
  childName = 'con',
  grade = '',
  contextPrompt = '',
  keyPool = [],
  onStatus,
  onWorkerProgress
}) {
  const cleanTarget = String(targetText || '').trim();
  const hasAzure = Boolean(azureConfig?.key && String(azureConfig.key).trim() && cleanTarget && audioBlob);
  const hasOffline = Boolean(offlineWav2VecEnabled && isLocalWav2Vec2Ready() && audioBlob);

  let decoded16k = null;
  const fallbackNotes = [];

  const getDecoded = async () => {
    if (!decoded16k && audioBlob) {
      onStatus?.('Đang chuẩn hóa âm thanh 16kHz...');
      decoded16k = await decodeAudioBlobTo16kHz(audioBlob);
    }
    return decoded16k;
  };

  // Tier 1: Microsoft Azure Speech F0 (WebSocket Pronunciation Assessment — phoneme-level)
  if (hasAzure) {
    try {
      const dec = await getDecoded();
      const report = await assessWithAzurePronunciation({
        pcm16Buffer: dec.pcm16Buffer,
        referenceText: cleanTarget,
        key: azureConfig.key,
        region: azureConfig.region || 'southeastasia',
        onStatus
      });
      return await coachFromAcousticReportWithAI({
        acousticReport: report,
        targetText: cleanTarget,
        targetIpa,
        childName,
        grade,
        contextPrompt,
        keyPool,
        onStatus
      });
    } catch (err) {
      fallbackNotes.push(`Azure F0 tạm bỏ qua (${err?.message || 'lỗi kết nối'})`);
    }
  }

  // Tier 2: Open-Source Wav2Vec2 ONNX Web Worker (local browser IPA phoneme recognition)
  if (hasOffline) {
    try {
      const dec = await getDecoded();
      const report = await assessWithLocalWav2Vec2({
        float32: dec.float32,
        targetText: cleanTarget,
        targetIpa,
        onStatus,
        onProgress: onWorkerProgress
      });
      return await coachFromAcousticReportWithAI({
        acousticReport: report,
        targetText: cleanTarget,
        targetIpa,
        childName,
        grade,
        contextPrompt,
        keyPool,
        onStatus
      });
    } catch (err) {
      fallbackNotes.push(`Wav2Vec2 Offline tạm bỏ qua (${err?.message || 'lỗi worker'})`);
    }
  }

  // Tier 3: Gemini Native Audio -> Groq Whisper v3 Turbo -> Transcript fallback
  const res = await gradeSpeakingAudioWithAI({
    audioBlob,
    audioBase64,
    audioMimeType,
    transcriptFallback,
    targetText: cleanTarget,
    childName,
    grade,
    contextPrompt,
    keyPool,
    onStatus
  });
  return {
    ...res,
    engineUsed: res.usedRealAudio ? (res.providerUsed?.includes('Whisper') ? 'groq_whisper' : 'gemini_audio') : 'transcript_fallback',
    acousticReport: null,
    summaryVi: [res.summaryVi, ...fallbackNotes].filter(Boolean).join(' ')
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
    mode: attempt.mode || 'quiz', // 'quiz' | 'write' | 'photo' | 'speaking'
    subject: String(attempt.subject || '').trim().slice(0, 40),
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
