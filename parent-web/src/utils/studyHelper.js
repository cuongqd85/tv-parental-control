// Study Board & Multi-Provider Free AI Engine (v9.9.0):
// 1. Multi-Provider Vision AI: Groq (gsk_...), Google Gemini (AQ. / legacy AIza, auto live model discovery!), OpenRouter (sk-or-...)
// 2. Shared community key pool + personal key fallback + quota exhaustion detection & setup guide
// 3. Bulletproof mobile image decoder/compressor (createImageBitmap + FileReader fallback)
// 4. Smart Zalo Homework Lifecycle:
//    - Mon-Thu evening -> keeps through next day (e.g. Mon night -> ends Tue night, auto-archives Wed)
//    - Fri / Sat / Sun -> automatically keeps until end of Monday!
//    - Multi-day / explicit deadline -> auto-detects validUntil & distributes across days
//    - Expired items move safely to 7-day archive (1-tap extend if needed)

export const STUDY_DAYS = [
  { key: 'mon', short: 'T2', label: 'Thứ Hai', jsDay: 1 },
  { key: 'tue', short: 'T3', label: 'Thứ Ba', jsDay: 2 },
  { key: 'wed', short: 'T4', label: 'Thứ Tư', jsDay: 3 },
  { key: 'thu', short: 'T5', label: 'Thứ Năm', jsDay: 4 },
  { key: 'fri', short: 'T6', label: 'Thứ Sáu', jsDay: 5 },
  { key: 'sat', short: 'T7', label: 'Thứ Bảy', jsDay: 6 },
  { key: 'sun', short: 'CN', label: 'Chủ Nhật', jsDay: 0 }
];

export const AI_PROVIDER_GUIDES = [
  {
    id: 'groq',
    name: 'Groq (Khuyên dùng — Siêu nhanh 1–2s)',
    prefix: 'gsk_',
    freeQuota: 'Miễn phí ~1.000 lượt/ngày • Không cần thẻ',
    url: 'https://console.groq.com/keys',
    steps: [
      'Bấm link console.groq.com/keys và đăng nhập bằng Gmail.',
      'Bấm "Create API Key" → đặt tên bất kỳ (vd: TVGuard) → Submit.',
      'Copy chuỗi bắt đầu bằng gsk_... và dán vào ô bên dưới.'
    ]
  },
  {
    id: 'gemini',
    name: 'Google AI Studio (Gemini)',
    prefix: 'AQ.',
    freeQuota: 'Miễn phí ~250–1.000 lượt/ngày • Hiểu tiếng Việt tốt',
    url: 'https://aistudio.google.com/apikey',
    steps: [
      'Bấm link aistudio.google.com/apikey và đăng nhập Gmail.',
      'Bấm "Create API key" → Copy chuỗi bắt đầu bằng AQ....',
      'Dán vào ô bên dưới (App tự dò đúng model hoạt động trên key của bạn).'
    ]
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (Model Vision :free tự động)',
    prefix: 'sk-or-',
    freeQuota: 'Miễn phí 50–200 lượt/ngày • Không cần thẻ',
    url: 'https://openrouter.ai/keys',
    steps: [
      'Bấm link openrouter.ai/keys và đăng nhập Gmail/GitHub.',
      'Bấm "Create Key" → Copy chuỗi bắt đầu bằng sk-or-...',
      'Dán vào ô bên dưới (App dùng router miễn phí openrouter/free).'
    ]
  }
];

export const CHILD_COLORS = ['#0284c7', '#ea580c', '#7c3aed', '#0d9488', '#db2777', '#ca8a04'];
export const CHILD_AVATARS = ['👦', '👧', '🧒', '👶', '🎓', '📚'];

export const QUICK_SUBJECT_CHIPS = [
  'Toán',
  'Tiếng Việt',
  'Tiếng Anh',
  'GDTC (Thể dục)',
  'Mỹ thuật',
  'Âm nhạc',
  'Tin học',
  'Đạo đức',
  'TNXH',
  'Khoa học',
  'Lịch sử & ĐL',
  'HĐTN',
  'Thư viện',
  'Ngữ văn',
  'KHTN',
  'Công nghệ'
];

export const EXTRA_CLASS_PRESETS = [
  { name: 'Tiếng Anh', startTime: '17:30', endTime: '19:00', note: 'Mang sách & vở bài tập TA' },
  { name: 'Toán nâng cao', startTime: '18:00', endTime: '19:30', note: 'Mang vở nháp & bút chì' },
  { name: 'Luyện chữ / Tiếng Việt', startTime: '17:00', endTime: '18:30', note: 'Bút mực & vở ô ly' },
  { name: 'Học Bơi', startTime: '16:30', endTime: '18:00', note: 'Đồ bơi + kính bơi + khăn' },
  { name: 'Vẽ / Mỹ thuật', startTime: '17:30', endTime: '19:00', note: 'Hộp màu & giấy vẽ' },
  { name: 'Võ / Bóng đá', startTime: '17:00', endTime: '18:30', note: 'Trang phục tập + bình nước' }
];

export const TIMETABLE_TEMPLATES = {
  grade_1_2: {
    label: 'Mẫu Lớp 1–2 (Cả ngày)',
    uniformDays: ['mon', 'thu'],
    timetable: {
      mon: { morning: ['HĐTN (Chào cờ)', 'Tiếng Việt', 'Tiếng Anh'], afternoon: ['Toán', 'Âm nhạc', 'Đạo đức'] },
      tue: { morning: ['Toán', 'Tiếng Việt', 'HĐTN'], afternoon: ['GDTC (Thể dục)', 'TNXH', 'Tiếng Anh'] },
      wed: { morning: ['Thư viện', 'Tiếng Việt', 'Mỹ thuật'], afternoon: ['Tiếng Anh', 'Toán'] },
      thu: { morning: ['Tiếng Việt', 'Toán', 'Giáo dục ĐP'], afternoon: ['Tiếng Anh', 'Mỹ thuật', 'HĐTN'] },
      fri: { morning: ['Toán', 'Tiếng Việt', 'TNXH'], afternoon: ['GDTC (Thể dục)', 'HĐTN (Sinh hoạt)'] },
      sat: { morning: [], afternoon: [] },
      sun: { morning: [], afternoon: [] }
    }
  },
  grade_3_5: {
    label: 'Mẫu Lớp 3–5 (Cả ngày)',
    uniformDays: ['mon', 'thu'],
    timetable: {
      mon: { morning: ['HĐTN (Chào cờ)', 'Toán', 'Tiếng Việt', 'Đạo đức'], afternoon: ['Tiếng Anh', 'Tin học'] },
      tue: { morning: ['Toán', 'Tiếng Việt', 'Khoa học', 'Âm nhạc'], afternoon: ['GDTC (Thể dục)', 'Tiếng Anh'] },
      wed: { morning: ['Toán', 'Tiếng Việt', 'Lịch sử & ĐL', 'Mỹ thuật'], afternoon: ['Tiếng Anh', 'Đọc sách'] },
      thu: { morning: ['Toán', 'Tiếng Việt', 'Khoa học', 'Tin học'], afternoon: ['Tiếng Anh', 'HĐTN'] },
      fri: { morning: ['Toán', 'Tiếng Việt', 'Lịch sử & ĐL', 'HĐTN'], afternoon: ['GDTC (Thể dục)', 'Sinh hoạt'] },
      sat: { morning: [], afternoon: [] },
      sun: { morning: [], afternoon: [] }
    }
  },
  secondary: {
    label: 'Mẫu THCS (Lớp 6–9)',
    uniformDays: ['mon'],
    timetable: {
      mon: { morning: ['Chào cờ', 'Toán', 'Ngữ văn', 'Tiếng Anh'], afternoon: [] },
      tue: { morning: ['KHTN', 'Toán', 'Lịch sử & ĐL', 'Tin học'], afternoon: [] },
      wed: { morning: ['Ngữ văn', 'Tiếng Anh', 'Toán', 'GDCD'], afternoon: ['GDTC (Thể dục)'] },
      thu: { morning: ['Toán', 'Ngữ văn', 'KHTN', 'Công nghệ'], afternoon: [] },
      fri: { morning: ['Toán', 'Tiếng Anh', 'Lịch sử & ĐL', 'Sinh hoạt'], afternoon: ['GDTC (Thể dục)'] },
      sat: { morning: ['Toán', 'Ngữ văn', 'KHTN'], afternoon: [] },
      sun: { morning: [], afternoon: [] }
    }
  }
};

export const DEFAULT_PACK_RULES = [
  { subject: 'Thể dục', items: 'Giày thể thao + Đồng phục thể dục' },
  { subject: 'GDTC', items: 'Giày thể thao + Đồng phục thể dục' },
  { subject: 'Mỹ thuật', items: 'Hộp bút màu + Vở vẽ' },
  { subject: 'Tin học', items: 'Sách Tin học' },
  { subject: 'Bơi', items: 'Đồ bơi + Kính bơi + Khăn tắm' },
  { subject: 'Âm nhạc', items: 'Vở chép nhạc / Nhạc cụ' }
];

const LOCAL_AI_KEYS_STORAGE = 'tvguard_ai_keys_v2';
const LEGACY_GEMINI_KEY_STORAGE = 'tvguard_gemini_api_key_v1';

// ==================== DATE & SCHOOL-DAY LIFECYCLE HELPERS ====================
export function formatYmd(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return formatYmd(dt);
}

export function diffDaysYmd(fromYmd, toYmd) {
  if (!fromYmd || !toYmd) return 0;
  const [y1, m1, d1] = fromYmd.split('-').map(Number);
  const [y2, m2, d2] = toYmd.split('-').map(Number);
  const t1 = new Date(y1, m1 - 1, d1).getTime();
  const t2 = new Date(y2, m2 - 1, d2).getTime();
  return Math.round((t2 - t1) / 86_400_000);
}

export function shortVnDateLabel(ymd) {
  if (!ymd || !ymd.includes('-')) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const shortDay = STUDY_DAYS.find((sd) => sd.jsDay === dt.getDay())?.short || '';
  return `${shortDay} (${d}/${m})`;
}

/**
 * Smart Vietnamese School-Day Default Expiry:
 * - Mon(1)..Thu(4): validUntil = next day (e.g. Mon night -> kept through Tue night, auto-expires Wed)
 * - Fri(5): validUntil = +3 days (Monday)
 * - Sat(6): validUntil = +2 days (Monday)
 * - Sun(0): validUntil = +1 day (Monday)
 */
export function computeDefaultSchoolValidUntil(now = new Date()) {
  const jsDay = now.getDay();
  const todayYmd = formatYmd(now);
  if (jsDay === 5) return addDaysYmd(todayYmd, 3); // Fri -> Mon
  if (jsDay === 6) return addDaysYmd(todayYmd, 2); // Sat -> Mon
  if (jsDay === 0) return addDaysYmd(todayYmd, 1); // Sun -> Mon
  return addDaysYmd(todayYmd, 1); // Mon..Thu -> next day
}

/**
 * Detects explicit target weekday or multi-day duration in a Vietnamese homework line!
 * Examples: "thứ 6", "thứ sáu", "hạn thứ 5", "cuối tuần", "trong 3 ngày", "ngày 30/12"
 */
export function detectDeadlineFromText(text, now = new Date()) {
  const todayYmd = formatYmd(now);
  const lower = (text || '').toLowerCase();

  // 1. Explicit "trong X ngày" / "X ngày tới"
  const spanMatch = lower.match(/(?:trong|suốt|cho)\s*(\d+)\s*ngày/);
  if (spanMatch) {
    const days = Math.min(14, Math.max(1, Number(spanMatch[1])));
    return {
      validUntil: addDaysYmd(todayYmd, days),
      totalDays: days,
      detectedReason: `Phân bổ ${days} ngày`
    };
  }

  // 2. Explicit dd/mm
  const dateMatch = lower.match(/(?:ngày|hạn|đến)\s*(\d{1,2})\/(\d{1,2})/);
  if (dateMatch) {
    const day = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      let year = now.getFullYear();
      let candidate = new Date(year, month - 1, day);
      if (candidate.getTime() < now.getTime() - 86_400_000 * 2) {
        candidate = new Date(year + 1, month - 1, day);
      }
      const ymd = formatYmd(candidate);
      const diff = diffDaysYmd(todayYmd, ymd);
      if (diff >= 0 && diff <= 30) {
        return { validUntil: ymd, totalDays: Math.max(1, diff + 1), detectedReason: `Hạn ${day}/${month}` };
      }
    }
  }

  // 3. Explicit Vietnamese weekday ("thứ 2", "thứ hai", ..., "chủ nhật")
  const weekdayPatterns = [
    { re: /thứ\s*(?:2|hai)\b/, jsDay: 1 },
    { re: /thứ\s*(?:3|ba)\b/, jsDay: 2 },
    { re: /thứ\s*(?:4|tư|bốn)\b/, jsDay: 3 },
    { re: /thứ\s*(?:5|năm)\b/, jsDay: 4 },
    { re: /thứ\s*(?:6|sáu)\b/, jsDay: 5 },
    { re: /thứ\s*(?:7|bảy|bẩy)\b/, jsDay: 6 },
    { re: /(?:chủ nhật|cuối tuần)\b/, jsDay: 0 }
  ];
  for (const wp of weekdayPatterns) {
    if (wp.re.test(lower)) {
      let delta = (wp.jsDay - now.getDay() + 7) % 7;
      if (delta === 0) delta = 7; // next occurrence
      if (/tuần sau/.test(lower) && delta < 4) delta += 7;
      const ymd = addDaysYmd(todayYmd, delta);
      return { validUntil: ymd, totalDays: Math.max(1, delta), detectedReason: `Hạn ${shortVnDateLabel(ymd)}` };
    }
  }

  // 4. Default school-day rule (Mon-Thu -> next day, Fri/Sat/Sun -> Monday)
  const defUntil = computeDefaultSchoolValidUntil(now);
  const diff = diffDaysYmd(todayYmd, defUntil);
  return {
    validUntil: defUntil,
    totalDays: Math.max(1, diff),
    detectedReason: now.getDay() === 5 || now.getDay() === 6 || now.getDay() === 0 ? 'Cuối tuần → giữ đến T2' : 'Giữ hết ngày mai'
  };
}

export function isItemActiveOnDate(item, todayYmd = formatYmd()) {
  if (!item || !item.text) return false;
  if (item.startDate && todayYmd < item.startDate) return false;
  if (item.validUntil && todayYmd > item.validUntil) return false;
  return true;
}

export function isItemArchivedRecent(item, todayYmd = formatYmd()) {
  if (!item || !item.validUntil) return false;
  const expiredDays = diffDaysYmd(item.validUntil, todayYmd);
  return expiredDays >= 1 && expiredDays <= 7;
}

export function getItemLifecycleBadge(item, todayYmd = formatYmd()) {
  if (!item?.validUntil) return null;
  const remain = diffDaysYmd(todayYmd, item.validUntil);
  if (remain < 0) return { text: `Đã hết hạn (${shortVnDateLabel(item.validUntil)})`, urgent: false };
  if (remain === 0) return { text: '🔥 Hạn cuối hôm nay', urgent: true };
  if (remain === 1) return { text: `Giữ đến ${shortVnDateLabel(item.validUntil)}`, urgent: false };
  return { text: `⏳ Còn ${remain} ngày (đến ${shortVnDateLabel(item.validUntil)})`, urgent: false };
}

/**
 * Splits a multi-day batch of tasks across days between today and validUntil if requested,
 * or keeps them active across the whole window with clear day progress.
 */
export function buildScheduledItemsFromList(texts, { mode = 'auto', customValidUntil = '', distribute = false, source = 'zalo', time = '19:30' } = {}, now = new Date()) {
  const todayYmd = formatYmd(now);
  const created = [];

  if (distribute && texts.length >= 2) {
    const targetEnd = customValidUntil || computeDefaultSchoolValidUntil(now);
    const totalSpan = Math.max(1, diffDaysYmd(todayYmd, targetEnd) + 1);
    const chunkSize = Math.ceil(texts.length / totalSpan);
    texts.forEach((txt, idx) => {
      const dayOffset = Math.min(totalSpan - 1, Math.floor(idx / chunkSize));
      const startDate = addDaysYmd(todayYmd, dayOffset);
      const validUntil = targetEnd;
      created.push({
        id: `hw_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        text: txt,
        time,
        source,
        createdDate: todayYmd,
        startDate,
        validUntil,
        dayLabel: totalSpan > 1 ? `Phân bổ ngày ${dayOffset + 1}/${totalSpan}` : ''
      });
    });
    return created;
  }

  texts.forEach((txt, idx) => {
    const auto = detectDeadlineFromText(txt, now);
    const validUntil = mode === 'custom' && customValidUntil ? customValidUntil : auto.validUntil;
    created.push({
      id: `hw_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      text: txt,
      time,
      source,
      createdDate: todayYmd,
      startDate: todayYmd,
      validUntil,
      dayLabel: ''
    });
  });
  return created;
}

// ==================== MULTI-PROVIDER AI KEY MANAGEMENT ====================
export function detectAiProvider(key) {
  const k = (key || '').trim();
  if (!k) return null;
  if (k.startsWith('gsk_')) return 'groq';
  if (k.startsWith('sk-or-')) return 'openrouter';
  if (k.startsWith('AQ.') || k.startsWith('AIza')) return 'gemini';
  return 'gemini';
}

export function getProviderLabel(provider) {
  return {
    groq: 'Groq (Llama 4 Vision)',
    gemini: 'Google Gemini',
    openrouter: 'OpenRouter Free'
  }[provider] || 'AI Vision';
}

export function getBuiltInEnvKeys() {
  try {
    const raw = [
      import.meta.env?.VITE_GROQ_API_KEY,
      import.meta.env?.VITE_GEMINI_API_KEY,
      import.meta.env?.VITE_OPENROUTER_API_KEY
    ].filter((x) => typeof x === 'string' && x.trim().length > 8);
    return raw.map((x) => x.trim());
  } catch {
    return [];
  }
}

export function getSavedPersonalAiKeys() {
  try {
    const raw = localStorage.getItem(LOCAL_AI_KEYS_STORAGE);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.map((s) => String(s || '').trim()).filter(Boolean);
    }
    const legacy = localStorage.getItem(LEGACY_GEMINI_KEY_STORAGE);
    if (legacy && legacy.trim()) return [legacy.trim()];
  } catch {}
  return [];
}

export function savePersonalAiKeysLocal(keys) {
  try {
    const clean = (keys || []).map((k) => String(k || '').trim()).filter(Boolean);
    localStorage.setItem(LOCAL_AI_KEYS_STORAGE, JSON.stringify(clean));
    if (clean[0]) localStorage.setItem(LEGACY_GEMINI_KEY_STORAGE, clean[0]);
    else localStorage.removeItem(LEGACY_GEMINI_KEY_STORAGE);
  } catch {}
}

/**
 * Builds ordered fallback key pool:
 * 1. User's own personal/family keys (highest priority, never competes with others)
 * 2. Owner's shared community keys (from Firebase /app_release/sharedAiConfig)
 * 3. Optional build-time .env keys
 */
export function collectEffectiveAiKeys({ personalKeys = [], sharedKeys = [] } = {}) {
  const all = [
    ...(personalKeys || []),
    ...getSavedPersonalAiKeys(),
    ...(sharedKeys || []),
    ...getBuiltInEnvKeys()
  ]
    .map((k) => String(k || '').trim())
    .filter((k) => k.length >= 10);

  const unique = [];
  const seen = new Set();
  for (const k of all) {
    if (!seen.has(k)) {
      seen.add(k);
      unique.push({
        key: k,
        provider: detectAiProvider(k),
        isPersonal: (personalKeys || []).includes(k) || getSavedPersonalAiKeys().includes(k)
      });
    }
  }
  return unique;
}

// ==================== BULLETPROOF MOBILE IMAGE COMPRESSOR ====================
export async function compressImageToBase64(file, maxDim = 1024) {
  if (!file) throw new Error('Chưa chọn file ảnh.');

  // Path 1: Modern createImageBitmap (handles EXIF orientation & large Android/iPhone photos safely)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const ratio = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * ratio));
      const h = Math.max(1, Math.round(bitmap.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close?.();
      const outUrl = canvas.toDataURL('image/jpeg', 0.78);
      const b64 = outUrl.split(',')[1] || '';
      if (b64.length > 100) return { base64: b64, mimeType: 'image/jpeg', dataUrl: outUrl };
    } catch {
      // Fall through to Image + ObjectURL / FileReader path
    }
  }

  // Path 2: ObjectURL + HTMLImageElement (much lower memory than DataURL on mobile)
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Trình duyệt không giải mã được định dạng ảnh này (thử chụp lại bằng định dạng JPG/PNG hoặc ảnh chụp màn hình).'));
      el.src = objUrl;
    });
    const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const w = Math.max(1, Math.round((img.naturalWidth || img.width) * ratio));
    const h = Math.max(1, Math.round((img.naturalHeight || img.height) * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const outUrl = canvas.toDataURL('image/jpeg', 0.78);
    const b64 = outUrl.split(',')[1] || '';
    return { base64: b64, mimeType: 'image/jpeg', dataUrl: outUrl };
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

// ==================== PROVIDER CALLERS (LIVE MODEL DISCOVERY!) ====================
const geminiModelCache = new Map();

async function discoverGeminiVisionModels(apiKey) {
  if (geminiModelCache.has(apiKey)) return geminiModelCache.get(apiKey);
  try {
    const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': apiKey }
    });
    if (!resp.ok) return ['gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];
    const data = await resp.json();
    const list = (data.models || [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter(
        (id) =>
          id &&
          !id.includes('embedding') &&
          !id.includes('aqa') &&
          !id.includes('tts') &&
          !id.includes('imagen') &&
          !id.includes('-image') &&
          !id.includes('customtools') &&
          !id.includes('robotics')
      );

    // Prioritize fastest real Vision Flash-Lite / Flash models
    const score = (id) => {
      let s = 0;
      if (id === 'gemini-3.1-flash-lite') s += 120;
      if (id === 'gemini-2.5-flash-lite') s += 110;
      if (id === 'gemini-2.5-flash') s += 100;
      if (id.includes('flash')) s += 50;
      if (id.includes('lite')) s += 20;
      if (id.includes('3.1')) s += 25;
      if (id.includes('2.5')) s += 15;
      if (id.includes('preview') || id.includes('exp')) s -= 12;
      if (id.includes('latest')) s -= 10;
      return s;
    };
    const sorted = list.sort((a, b) => score(b) - score(a)).slice(0, 4);
    const finalList = sorted.length > 0 ? sorted : ['gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];
    geminiModelCache.set(apiKey, finalList);
    return finalList;
  } catch {
    return ['gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];
  }
}

async function callGeminiVision(apiKey, prompt, base64, mimeType, onProgress) {
  const models = await discoverGeminiVisionModels(apiKey);
  let lastErr = null;
  let quotaHit = false;

  for (const modelId of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 22_000);
    try {
      onProgress?.(`Google Gemini (${modelId}) đang đọc ảnh...`);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
      const parts = [{ text: prompt }];
      if (base64) parts.push({ inline_data: { mime_type: mimeType, data: base64 } });

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { temperature: 0.1 }
        })
      });
      clearTimeout(timer);

      if (resp.status === 401 || resp.status === 403) {
        const errTxt = await resp.text().catch(() => '');
        throw new Error(`Gemini (${resp.status}): Project chưa bật gói miễn phí hoặc Key không hợp lệ. ${errTxt.slice(0, 90)}`);
      }
      if (resp.status === 429) {
        quotaHit = true;
        lastErr = new Error('QUOTA_EXCEEDED: Google Gemini đã hết lượt miễn phí trong phút/ngày.');
        continue;
      }
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        lastErr = new Error(`Gemini (${resp.status}): ${errTxt.slice(0, 120)}`);
        continue;
      }
      const data = await resp.json();
      const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (txt.trim()) return { text: txt, providerUsed: `Gemini (${modelId})` };
    } catch (e) {
      clearTimeout(timer);
      if (String(e?.message || '').includes('Gemini (401)') || String(e?.message || '').includes('Gemini (403)')) throw e;
      lastErr = e?.name === 'AbortError' ? new Error('Gemini phản hồi quá chậm (>22s).') : e;
    }
  }
  const err = lastErr || new Error('Gemini không trả về dữ liệu.');
  if (quotaHit) err.code = 'QUOTA_EXCEEDED';
  throw err;
}

async function callGroqVision(apiKey, prompt, dataUrl, onProgress) {
  // Dynamically discover any active vision model on Groq so we never waste time on deprecated IDs
  let models = [];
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
    throw new Error('Groq hiện không mở model Vision miễn phí — tự chuyển sang Gemini/OpenRouter.');
  }
  let lastErr = null;
  let quotaHit = false;

  for (const modelId of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      onProgress?.('Groq Llama 4 Vision đang đọc siêu tốc (1–2s)...');
      const content = [{ type: 'text', text: prompt }];
      if (dataUrl) content.push({ type: 'image_url', image_url: { url: dataUrl } });

      const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: modelId,
          temperature: 0.1,
          max_tokens: 1400,
          messages: [{ role: 'user', content }]
        })
      });
      clearTimeout(timer);

      if (resp.status === 429) {
        quotaHit = true;
        lastErr = new Error('QUOTA_EXCEEDED: Groq đã hết hạn mức miễn phí tạm thời.');
        continue;
      }
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        lastErr = new Error(`Groq (${resp.status}): ${errTxt.slice(0, 120)}`);
        continue;
      }
      const data = await resp.json();
      const txt = data?.choices?.[0]?.message?.content || '';
      if (txt.trim()) return { text: txt, providerUsed: 'Groq Vision' };
    } catch (e) {
      clearTimeout(timer);
      lastErr = e?.name === 'AbortError' ? new Error('Groq phản hồi quá thời gian chờ.') : e;
    }
  }
  const err = lastErr || new Error('Groq không trả về dữ liệu.');
  if (quotaHit) err.code = 'QUOTA_EXCEEDED';
  throw err;
}

let studyOrVisionCache = null;

async function discoverOpenRouterVisionModelsLive() {
  if (studyOrVisionCache) return studyOrVisionCache;
  const fallback = [
    'particle-ai/particle-1:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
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
    if (list.length > 0 && !list.includes('openrouter/free')) list.push('openrouter/free');
    studyOrVisionCache = list.length > 0 ? list : fallback;
    return studyOrVisionCache;
  } catch {
    return fallback;
  }
}

async function callOpenRouterVision(apiKey, prompt, dataUrl, onProgress) {
  const models = await discoverOpenRouterVisionModelsLive();
  let lastErr = null;
  let quotaHit = false;
  let transientHit = false;

  for (let pass = 0; pass < 2; pass += 1) {
    if (pass === 1) {
      if (!transientHit) break;
      onProgress?.('OpenRouter đang bận nhẹ, tự thử lại lần 2...');
      await new Promise((r) => setTimeout(r, 900));
    }
    transientHit = false;
    for (const modelId of models) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 22_000);
      try {
        onProgress?.(`OpenRouter (${modelId}) đang đọc ảnh...`);
        const content = [{ type: 'text', text: prompt }];
        if (dataUrl) content.push({ type: 'image_url', image_url: { url: dataUrl } });

        const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://tv-control-e1d8e.web.app',
            'X-Title': 'TV Guard Study Board'
          },
          signal: controller.signal,
          body: JSON.stringify({
            model: modelId,
            temperature: 0.1,
            max_tokens: 1800,
            messages: [{ role: 'user', content }]
          })
        });
        clearTimeout(timer);

        if (resp.status === 429 || resp.status === 503) {
          if (resp.status === 429) quotaHit = true;
          transientHit = true;
          lastErr = new Error(`OpenRouter (${resp.status}) đang bận tạm thời trên ${modelId}.`);
          continue;
        }
        if (!resp.ok) {
          const errTxt = await resp.text().catch(() => '');
          lastErr = new Error(`OpenRouter (${resp.status}): ${errTxt.slice(0, 120)}`);
          continue;
        }
        const data = await resp.json();
        const txt = data?.choices?.[0]?.message?.content || '';
        if (txt.trim()) return { text: txt, providerUsed: `OpenRouter (${modelId})` };
      } catch (e) {
        clearTimeout(timer);
        lastErr = e?.name === 'AbortError' ? new Error('OpenRouter phản hồi chậm (>22s).') : e;
      }
    }
  }
  const err = lastErr || new Error('OpenRouter không trả về dữ liệu.');
  if (quotaHit) err.code = 'QUOTA_EXCEEDED';
  throw err;
}

async function runVisionWithKeyPool(keyPool, prompt, imgObj, onProgress) {
  if (!keyPool || keyPool.length === 0) {
    const err = new Error('Chưa có Key AI nào. Hãy dùng Mẫu chuẩn / Chạm môn 0đ hoặc thêm Key AI miễn phí.');
    err.code = 'NO_KEY';
    throw err;
  }

  let anyQuota = false;
  let lastErr = null;
  for (let i = 0; i < keyPool.length; i++) {
    const entry = keyPool[i];
    try {
      if (entry.provider === 'groq') {
        return await callGroqVision(entry.key, prompt, imgObj?.dataUrl, onProgress);
      }
      if (entry.provider === 'openrouter') {
        return await callOpenRouterVision(entry.key, prompt, imgObj?.dataUrl, onProgress);
      }
      return await callGeminiVision(entry.key, prompt, imgObj?.base64, imgObj?.mimeType || 'image/jpeg', onProgress);
    } catch (e) {
      lastErr = e;
      if (e?.code === 'QUOTA_EXCEEDED' || String(e?.message || '').includes('QUOTA_EXCEEDED') || String(e?.message || '').includes('429')) {
        anyQuota = true;
      }
      if (i < keyPool.length - 1) {
        onProgress?.(`Key ${getProviderLabel(entry.provider)} đang bận/hết lượt — tự chuyển sang Key dự phòng...`);
      }
    }
  }

  if (anyQuota) {
    const qErr = new Error('Hết hạn mức AI miễn phí tạm thời (Quota 429). Bạn có thể chờ ngày mai hoặc tự thêm Key miễn phí riêng.');
    qErr.code = 'QUOTA_EXCEEDED';
    throw qErr;
  }
  throw lastErr || new Error('Không thể phân tích ảnh lúc này.');
}

export async function testAiKeyLive(apiKey) {
  const k = (apiKey || '').trim();
  if (!k) throw new Error('Hãy dán Key AI trước khi kiểm tra.');
  const provider = detectAiProvider(k);
  if (provider === 'gemini') {
    const modelsResp = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
      headers: { 'x-goog-api-key': k }
    });
    if (!modelsResp.ok) throw new Error(`Key Gemini không hợp lệ hoặc bị khóa (${modelsResp.status}).`);
    const models = await discoverGeminiVisionModels(k);
    const chosen = models[0] || 'gemini-2.5-flash';
    // Verify REAL content generation so 403 disabled free-tier projects are caught immediately!
    const genResp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosen)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': k
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Reply OK' }] }]
        })
      }
    );
    if (genResp.status === 403) {
      throw new Error('⚠️ Key Gemini (AQ.) đúng định dạng nhưng Google Cloud project này đang tắt gói miễn phí (403). Hãy tạo key AQ. ở project khác có bật free tier!');
    }
    if (genResp.status === 429) {
      throw new Error('⏳ Key Gemini hợp lệ nhưng đang tạm hết lượt (429). Thử lại sau ít phút.');
    }
    if (!genResp.ok) {
      const errTxt = await genResp.text().catch(() => '');
      throw new Error(`Key Gemini lỗi sinh nội dung (${genResp.status}): ${errTxt.slice(0, 100)}`);
    }
    return `✅ Key Google Gemini (AQ.) hoạt động thật! Model: ${chosen}`;
  }
  if (provider === 'groq') {
    const resp = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${k}` }
    });
    if (!resp.ok) throw new Error(`Key Groq không hợp lệ (${resp.status}).`);
    const d = await resp.json().catch(() => ({}));
    const ids = (d.data || []).map((m) => String(m.id || ''));
    const hasWhisper = ids.some((id) => id.includes('whisper'));
    const chatModel =
      ids.find((id) => id === 'qwen/qwen3.8-27b') ||
      ids.find((id) => id === 'openai/gpt-oss-120b') ||
      ids.find((id) => id === 'openai/gpt-oss-20b') ||
      ids.find((id) => !id.includes('whisper') && !id.includes('guard') && !id.includes('orpheus'));
    if (chatModel) {
      const ping = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` },
        body: JSON.stringify({ model: chatModel, max_tokens: 16, messages: [{ role: 'user', content: 'Say OK' }] })
      });
      if (!ping.ok) throw new Error(`Key Groq kết nối được nhưng model ${chatModel} lỗi (${ping.status}).`);
    }
    return `✅ Key Groq hoạt động tốt! Chat: ${chatModel || 'OK'}${hasWhisper ? ' • Có Whisper nghe giọng nói' : ''}.`;
  }
  if (provider === 'openrouter') {
    const resp = await fetch('https://openrouter.ai/api/v1/auth/key', {
      headers: { Authorization: `Bearer ${k}` }
    });
    if (!resp.ok) throw new Error(`Key OpenRouter không hợp lệ (${resp.status}).`);
    const visionModels = await discoverOpenRouterVisionModelsLive();
    const freeCount = visionModels.filter((m) => m.endsWith(':free')).length;
    return `✅ Key OpenRouter hợp lệ! Đang có ${freeCount} model đọc ảnh :free khả dụng.`;
  }
  throw new Error('Không nhận diện được định dạng Key AI.');
}

// ==================== AI TIMETABLE SCANNER ====================
export async function scanTimetablePhotoWithAI(file, keyPool, onProgress) {
  onProgress?.('Đang chuẩn hóa & nén ảnh chụp...');
  const imgObj = await compressImageToBase64(file, 1024);

  const prompt = [
    'Bạn là chuyên gia đọc ảnh Thời khóa biểu học sinh Việt Nam. Trả về DUY NHẤT JSON hợp lệ (không thêm chữ thừa hay markdown):',
    '{"grade":"","uniformDays":[],"schoolRuleNote":"","mon":{"morning":[],"afternoon":[]},"tue":{"morning":[],"afternoon":[]},"wed":{"morning":[],"afternoon":[]},"thu":{"morning":[],"afternoon":[]},"fri":{"morning":[],"afternoon":[]},"sat":{"morning":[],"afternoon":[]},"sun":{"morning":[],"afternoon":[]},"uncertainDays":[]}',
    'Quy tắc:',
    '- Nếu ô bị gạch bỏ và viết tay môn mới thì lấy môn viết tay.',
    '- Gộp các tiết trùng tên liên tiếp trong cùng buổi cho gọn.',
    '- Nếu tờ TKB có ghi chú mặc đồng phục (vd Thứ Hai và Thứ Năm), điền mã ["mon","thu"] vào uniformDays và ghi ngắn vào schoolRuleNote.',
    '- Nếu có tên lớp (vd Lớp 2A11), điền vào grade.'
  ].join('\n');

  const { text, providerUsed } = await runVisionWithKeyPool(keyPool, prompt, imgObj, onProgress);
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('AI không nhận diện được bảng Thời khóa biểu từ ảnh này. Thử chụp gần và thẳng hơn.');

  const parsed = JSON.parse(jsonMatch[0]);
  const timetable = createEmptyWeeklyTimetable();
  for (const d of STUDY_DAYS) {
    const src = parsed[d.key] || {};
    timetable[d.key] = {
      morning: toArray(src.morning).map(String),
      afternoon: toArray(src.afternoon).map(String)
    };
  }
function normalizeDayKey(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (s === 'mon' || s === 't2' || s.includes('hai') || s.includes('2')) return 'mon';
  if (s === 'tue' || s === 't3' || s.includes('ba') || s.includes('3')) return 'tue';
  if (s === 'wed' || s === 't4' || s.includes('tư') || s.includes('bốn') || s.includes('4')) return 'wed';
  if (s === 'thu' || s === 't5' || s.includes('năm') || s.includes('5')) return 'thu';
  if (s === 'fri' || s === 't6' || s.includes('sáu') || s.includes('6')) return 'fri';
  if (s === 'sat' || s === 't7' || s.includes('bảy') || s.includes('7')) return 'sat';
  if (s === 'sun' || s === 'cn' || s.includes('chủ nhật')) return 'sun';
  return '';
}

  return {
    providerUsed,
    grade: String(parsed.grade || '').trim(),
    uniformDays: Array.from(new Set(toArray(parsed.uniformDays).map(normalizeDayKey).filter(Boolean))),
    schoolRuleNote: String(parsed.schoolRuleNote || '').trim(),
    timetable,
    uncertainDays: Array.from(new Set(toArray(parsed.uncertainDays).map(normalizeDayKey).filter(Boolean)))
  };
}

// ==================== AI ZALO SCREENSHOT HOMEWORK READER ====================
export async function scanZaloHomeworkPhotoWithAI(file, keyPool, onProgress) {
  onProgress?.('Đang nén ảnh tin nhắn Zalo...');
  const imgObj = await compressImageToBase64(file, 1024);
  const todayYmd = formatYmd();
  const todayDayLabel = STUDY_DAYS.find((d) => d.jsDay === new Date().getDay())?.label || '';

  const prompt = [
    `Hôm nay là ${todayDayLabel} ngày ${todayYmd}. Hãy đọc TOÀN BỘ nội dung bài tập / dặn dò của cô giáo trong ảnh chụp tin nhắn Zalo này.`,
    'Trả về DUY NHẤT JSON hợp lệ:',
    '{"items":[{"text":"Nội dung đầy đủ rõ ràng","time":"19:30","validUntil":"","distribute":false}]}',
    'Quy tắc:',
    '- Giữ đầy đủ mọi môn học, số trang, bài tập, đồ dùng cần mang, dặn dò của cô (KHÔNG bỏ sót ý).',
    '- Nếu cô ghi hạn cụ thể (VD: thứ 6 nộp, cuối tuần, ngày dd/mm), quy đổi ra YYYY-MM-DD điền vào validUntil; nếu không ghi rõ thì để trống "" (app sẽ tự áp dụng luật T2-T5 giữ hết hôm sau, T6-CN giữ đến hết T2).'
  ].join('\n');

  const { text, providerUsed } = await runVisionWithKeyPool(keyPool, prompt, imgObj, onProgress);
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Không đọc được chữ từ ảnh tin nhắn Zalo này.');
  const parsed = JSON.parse(jsonMatch[0]);
  const rawItems = toArray(parsed.items);
  const cleanTexts = rawItems
    .map((x) => (typeof x === 'string' ? { text: x } : x))
    .filter((x) => x && String(x.text || '').trim().length > 2)
    .map((x) => ({
      text: String(x.text).trim(),
      time: String(x.time || '19:30').trim(),
      validUntil: /^\d{4}-\d{2}-\d{2}$/.test(String(x.validUntil || '').trim()) ? String(x.validUntil).trim() : ''
    }));
  return { items: cleanTexts, providerUsed };
}

// ==================== DATA MODEL & NORMALIZER ====================
export function createEmptyWeeklyTimetable() {
  const map = {};
  for (const d of STUDY_DAYS) map[d.key] = { morning: [], afternoon: [] };
  return map;
}

export function createChildProfile({ name = 'Bé An', grade = 'Lớp 2', avatar = '👦', color = '#0284c7' } = {}) {
  const todayYmd = formatYmd();
  const defUntil = computeDefaultSchoolValidUntil();
  return {
    id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    grade,
    avatar,
    color,
    lastTkbScan: '',
    uniformDays: ['mon', 'thu'],
    schoolRuleNote: '',
    todayItems: [
      {
        id: `t_${Date.now()}_1`,
        text: 'Hoàn thành bài tập về nhà buổi tối',
        time: '19:30',
        source: 'manual',
        createdDate: todayYmd,
        startDate: todayYmd,
        validUntil: defUntil,
        dayLabel: ''
      }
    ],
    extraClasses: [],
    tomorrowNotes: [],
    dayAfterItems: [],
    weeklyTimetable: createEmptyWeeklyTimetable()
  };
}

export function createDefaultStudyBoard() {
  const first = createChildProfile({ name: 'Bé lớn', grade: 'Tiểu học', avatar: '👦', color: CHILD_COLORS[0] });
  first.weeklyTimetable = structuredClone(TIMETABLE_TEMPLATES.grade_1_2.timetable);
  return {
    updatedAt: Date.now(),
    tvDisplay: {
      enabled: true,
      layoutMode: 'all_grid',
      contentScope: 'school_only', // 'school_only' | 'school_and_extra'
      singleChildId: '',
      intervalMinutes: 30,
      rotateSeconds: 15,
      autoEveningEnabled: true,
      autoEveningTime: '20:00',
      voiceTtsEnabled: false,
      bannerMessage: 'Các con nhớ hoàn thành bài tập tối nay & soạn cặp cho ngày mai nhé!'
    },
    subjectPackRules: DEFAULT_PACK_RULES.map((r) => ({ ...r })),
    children: [first]
  };
}

function toArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean);
  if (typeof val === 'object') return Object.values(val).filter(Boolean);
  return [];
}

export function normalizeStudyBoard(raw) {
  const def = createDefaultStudyBoard();
  if (!raw || typeof raw !== 'object') return def;

  const tv = { ...def.tvDisplay, ...(raw.tvDisplay || {}) };
  if (!['all_grid', 'spotlight', 'single'].includes(tv.layoutMode)) tv.layoutMode = 'all_grid';
  if (!['school_only', 'school_and_extra'].includes(tv.contentScope)) tv.contentScope = 'school_only';

  const rulesRaw = toArray(raw.subjectPackRules);
  const subjectPackRules =
    rulesRaw.length > 0
      ? rulesRaw.filter((r) => r && r.subject && r.items).map((r) => ({ subject: String(r.subject), items: String(r.items) }))
      : def.subjectPackRules;

  const todayYmd = formatYmd();
  const childrenRaw = toArray(raw.children);
  const children =
    childrenRaw.length > 0
      ? childrenRaw.map((c, idx) => {
          const tt = createEmptyWeeklyTimetable();
          const rawTt = c.weeklyTimetable || {};
          for (const d of STUDY_DAYS) {
            const dayObj = rawTt[d.key] || {};
            tt[d.key] = {
              morning: toArray(dayObj.morning).map(String),
              afternoon: toArray(dayObj.afternoon).map(String)
            };
          }
          // Auto-prune items expired > 7 days ago so DB stays clean forever!
          const items = toArray(c.todayItems)
            .map((t, ti) => ({
              id: String(t.id || `t_${idx}_${ti}`),
              text: String(t.text || ''),
              time: String(t.time || ''),
              source: String(t.source || 'manual'),
              createdDate: String(t.createdDate || todayYmd),
              startDate: String(t.startDate || t.createdDate || todayYmd),
              validUntil: String(t.validUntil || ''),
              dayLabel: String(t.dayLabel || ''),
              done: Boolean(t.done)
            }))
            .filter((t) => {
              if (!t.text.trim()) return false;
              if (t.validUntil && diffDaysYmd(t.validUntil, todayYmd) > 7) return false;
              return true;
            });

          return {
            id: String(c.id || `c_${idx}`),
            name: String(c.name || `Bé ${idx + 1}`),
            grade: String(c.grade || ''),
            avatar: String(c.avatar || CHILD_AVATARS[idx % CHILD_AVATARS.length]),
            color: String(c.color || CHILD_COLORS[idx % CHILD_COLORS.length]),
            lastTkbScan: String(c.lastTkbScan || ''),
            uniformDays: toArray(c.uniformDays).map(String),
            schoolRuleNote: String(c.schoolRuleNote || ''),
            todayItems: items,
            extraClasses: toArray(c.extraClasses)
              .map((ec, ei) => ({
                id: String(ec.id || `ec_${idx}_${ei}`),
                name: String(ec.name || '').trim(),
                days: toArray(ec.days).map(String),
                startTime: String(ec.startTime || ''),
                endTime: String(ec.endTime || ''),
                note: String(ec.note || '').trim()
              }))
              .filter((ec) => ec.name.length > 0 && ec.days.length > 0),
            tomorrowNotes: toArray(c.tomorrowNotes).map(String).filter(Boolean),
            dayAfterItems: toArray(c.dayAfterItems)
              .map((d, di) =>
                typeof d === 'string'
                  ? { id: `da_${idx}_${di}`, text: d }
                  : { id: String(d.id || `da_${idx}_${di}`), text: String(d.text || '') }
              )
              .filter((d) => d.text.trim().length > 0),
            weeklyTimetable: tt
          };
        })
      : def.children;

  return {
    updatedAt: Number(raw.updatedAt || Date.now()),
    tvDisplay: tv,
    subjectPackRules,
    children
  };
}

export function getRelativeDays(now = new Date()) {
  const byJsDay = (jsDay) => STUDY_DAYS.find((d) => d.jsDay === jsDay) || STUDY_DAYS[0];
  return {
    today: byJsDay(now.getDay()),
    tomorrow: byJsDay((now.getDay() + 1) % 7),
    dayAfter: byJsDay((now.getDay() + 2) % 7)
  };
}

export function getExtraClassesForDay(child, dayKey) {
  return (child?.extraClasses || [])
    .filter((ec) => (ec.days || []).includes(dayKey))
    .slice()
    .sort((a, b) => (a.startTime || '99:99').localeCompare(b.startTime || '99:99'));
}

export function isTimePassedToday(hhmm, now = new Date()) {
  if (!hhmm || !hhmm.includes(':')) return false;
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return false;
  return now.getHours() * 60 + now.getMinutes() > h * 60 + m;
}

export function getPackItemsForDay(child, dayKey, rules) {
  const day = child?.weeklyTimetable?.[dayKey] || { morning: [], afternoon: [] };
  const allSubjects = [...(day.morning || []), ...(day.afternoon || [])];
  const matched = [];
  const seen = new Set();

  if ((child?.uniformDays || []).includes(dayKey)) {
    matched.push({ subject: 'Đồng phục', items: 'Mặc đồng phục trường' });
    seen.add('mặc đồng phục trường');
  }
  for (const r of rules || []) {
    if (!r?.subject || !r?.items) continue;
    const hit = allSubjects.some((s) => s.toLowerCase().includes(r.subject.toLowerCase()));
    const k = r.items.toLowerCase();
    if (hit && !seen.has(k)) {
      seen.add(k);
      matched.push({ subject: r.subject, items: r.items });
    }
  }
  for (const ec of getExtraClassesForDay(child, dayKey)) {
    if (ec.note && !seen.has(ec.note.toLowerCase())) {
      seen.add(ec.note.toLowerCase());
      matched.push({ subject: `Học thêm ${ec.name}`, items: ec.note });
    }
  }
  return matched;
}

export function parseZaloHomeworkText(rawText) {
  if (!rawText || !rawText.trim()) return [];
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const greetingRe = /^(chào|kính gửi|thông báo|bố mẹ|phụ huynh|các con|nhờ bố mẹ|trân trọng|cảm ơn)/i;
  const items = [];
  for (const line of lines) {
    const cleaned = line.replace(/^([\d]+[.)\-:]|[-•*+➤👉📌🔹✅])\s*/u, '').trim();
    if (cleaned.length < 5) continue;
    if (greetingRe.test(cleaned) && !/[0-9]|bài|trang|vở|ôn|làm|học|mang|nộp|thứ|ngày|phiếu|đọc|viết/i.test(cleaned)) {
      continue;
    }
    items.push(cleaned);
  }
  return items.length > 0 ? items : [rawText.trim()];
}
