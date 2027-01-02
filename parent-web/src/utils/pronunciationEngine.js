// Hybrid Acoustic Pronunciation Engine (Azure Speech F0 + Open-Source Wav2Vec2 ONNX Worker)
// Pure helper functions are Node-testable; heavy SDK & ONNX worker are strictly lazy-loaded.
// Security rule: Azure Speech Key is stored only under authenticated users/{uid}/aiConfig/azureSpeech
// and local device localStorage — NEVER published into anonymous kid_study_hubs/{token}.

const AZURE_STORAGE_KEY = 'tvguard_azure_speech_v1';
const OFFLINE_PHONEME_KEY = 'tvguard_offline_phoneme_v1';

export const AZURE_SPEECH_REGIONS = [
  { id: 'southeastasia', label: 'Đông Nam Á — Singapore (Khuyên dùng)' },
  { id: 'eastasia', label: 'Đông Á — Hồng Kông' },
  { id: 'japaneast', label: 'Nhật Bản (East)' },
  { id: 'koreacentral', label: 'Hàn Quốc (Central)' },
  { id: 'eastus', label: 'Mỹ (East US)' },
  { id: 'westus', label: 'Mỹ (West US)' },
  { id: 'westeurope', label: 'Châu Âu (West Europe)' }
];

export const AZURE_F0_GUIDE = {
  name: 'Microsoft Azure AI Speech — Gói Free F0 (5 giờ audio/tháng, 0 VNĐ)',
  url: 'https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices',
  freeQuota: '5 giờ/tháng miễn phí (~3.600 câu luyện nói 5s). Hết lượt tự dừng, không trừ tiền.',
  steps: [
    'Đăng nhập tài khoản Microsoft tại portal.azure.com và tìm "Speech services".',
    'Bấm Create → chọn Region "Southeast Asia" và BẮT BUỘC chọn Pricing tier là "Free F0".',
    'Sau khi tạo xong (30 giây), mở mục "Keys and Endpoint" và sao chép KEY 1 + Region.',
    'Dán vào 2 ô bên dưới, bấm "🧪 Thử" rồi bấm "💾 Lưu Azure F0".'
  ]
};

export function getSavedAzureSpeechConfig() {
  try {
    if (typeof localStorage === 'undefined') return { key: '', region: 'southeastasia' };
    const raw = JSON.parse(localStorage.getItem(AZURE_STORAGE_KEY) || '{}');
    return {
      key: String(raw?.key || '').trim(),
      region: String(raw?.region || 'southeastasia').trim() || 'southeastasia'
    };
  } catch {
    return { key: '', region: 'southeastasia' };
  }
}

export function saveAzureSpeechConfigLocal(cfg) {
  const clean = {
    key: String(cfg?.key || '').trim(),
    region: String(cfg?.region || 'southeastasia').trim() || 'southeastasia'
  };
  try {
    if (typeof localStorage !== 'undefined') {
      if (clean.key) localStorage.setItem(AZURE_STORAGE_KEY, JSON.stringify(clean));
      else localStorage.removeItem(AZURE_STORAGE_KEY);
    }
  } catch {}
  return clean;
}

export function getOfflinePhonemeEnabled() {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(OFFLINE_PHONEME_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveOfflinePhonemeEnabledLocal(enabled) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(OFFLINE_PHONEME_KEY, enabled ? '1' : '0');
    }
  } catch {}
  return Boolean(enabled);
}

// ==================== PURE DETERMINISTIC SCORING HELPERS ====================

export function classifyPhonemeScore(score100) {
  const n = Number(score100);
  if (!Number.isFinite(n)) return 'warn';
  if (n >= 80) return 'good';
  if (n >= 60) return 'warn';
  return 'bad';
}

function normalizeIpaForCompare(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[/[\]()ˈˌː.·\-_,!?;\s]/g, '')
    .replace(/ɡ/g, 'g')
    .replace(/ɹ/g, 'r')
    .trim();
}

export function computeIpaSimilarityScore(heardIpa, targetIpa) {
  const a = normalizeIpaForCompare(heardIpa);
  const b = normalizeIpaForCompare(targetIpa);
  if (!a && !b) return 0;
  if (!a || !b) return 0;
  if (a === b) return 100;

  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  const dist = dp[m][n];
  const maxLen = Math.max(m, n);
  return Math.max(0, Math.min(100, Math.round((1 - dist / maxLen) * 100)));
}

function clamp100(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback;
}

export function normalizeAzurePronunciationJson(rawJson, referenceText = '') {
  const data = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson || {};
  const nbest = Array.isArray(data?.NBest) && data.NBest.length > 0 ? data.NBest[0] : {};
  const pa = nbest?.PronunciationAssessment || {};

  const accuracyScore = clamp100(pa.AccuracyScore, 0);
  const fluencyScore = clamp100(pa.FluencyScore, accuracyScore);
  const completenessScore = clamp100(pa.CompletenessScore, accuracyScore);
  const prosodyScore = clamp100(pa.ProsodyScore, fluencyScore);
  const pronunciationScore = clamp100(
    pa.PronScore,
    Math.round(accuracyScore * 0.45 + fluencyScore * 0.2 + completenessScore * 0.2 + prosodyScore * 0.15)
  );

  const rawWords = Array.isArray(nbest?.Words) ? nbest.Words : [];
  const words = rawWords.map((w) => {
    const wpa = w?.PronunciationAssessment || {};
    const wScore = clamp100(wpa.AccuracyScore, 0);
    const errorType = String(wpa.ErrorType || 'None');
    const rawPhonemes = Array.isArray(w?.Phonemes) ? w.Phonemes : [];
    const phonemes = rawPhonemes.map((p) => {
      const pScore = clamp100(p?.PronunciationAssessment?.AccuracyScore, wScore);
      return {
        phoneme: String(p?.Phoneme || '').trim(),
        accuracyScore: pScore,
        tier: classifyPhonemeScore(pScore)
      };
    });
    return {
      word: String(w?.Word || '').trim(),
      accuracyScore: wScore,
      tier: errorType === 'Omission' ? 'bad' : classifyPhonemeScore(wScore),
      errorType,
      phonemes
    };
  }).filter((w) => w.word);

  const problemWords = words.filter((w) => w.errorType !== 'None' || w.accuracyScore < 80);

  return {
    engine: 'azure_f0',
    engineLabel: 'Azure Speech F0 (IPA)',
    referenceText: String(referenceText || '').trim(),
    heardText: String(nbest?.Display || data?.DisplayText || '').trim(),
    accuracyScore,
    fluencyScore,
    completenessScore,
    prosodyScore,
    pronunciationScore,
    words,
    problemWords
  };
}

export function buildFallbackAcousticCoaching(acousticReport, targetText = '', targetIpa = '') {
  const report = acousticReport || {};
  const pron100 = clamp100(report.pronunciationScore, clamp100(report.accuracyScore, 70));
  const pron10 = Math.round((pron100 / 10) * 10) / 10;
  const comp100 = clamp100(report.completenessScore, pron100);
  const gram10 = Math.round((comp100 / 10) * 10) / 10;
  const score10 = Math.round((pron10 * 0.75 + gram10 * 0.25) * 10) / 10;
  const stars = score10 >= 9 ? 5 : score10 >= 7.5 ? 4 : score10 >= 5.5 ? 3 : score10 >= 3.5 ? 2 : 1;

  const isAzure = report.engine === 'azure_f0';
  const problemWords = Array.isArray(report.problemWords) ? report.problemWords : [];

  const soundFeedback = isAzure
    ? (report.words || []).slice(0, 12).map((w) => {
        const weakPh = (w.phonemes || [])
          .filter((p) => p.accuracyScore < 75)
          .map((p) => `/${p.phoneme}/ (${p.accuracyScore}đ)`);
        const isGood = w.errorType === 'None' && w.accuracyScore >= 80;
        const issueVi =
          w.errorType === 'Omission'
            ? 'Bé chưa đọc từ này (bị bỏ sót).'
            : w.errorType === 'Insertion'
              ? 'Có thêm từ ngoài câu mẫu.'
              : weakPh.length > 0
                ? `Cần chú ý âm: ${weakPh.join(', ')}`
                : !isGood
                  ? `Điểm phát âm ${w.accuracyScore}/100 — nghe mẫu chậm để đọc rõ hơn.`
                  : '';
        return {
          word: w.word,
          ipa: (w.phonemes || []).length > 0 ? `/${w.phonemes.map((p) => p.phoneme).join('')}/` : '',
          status: isGood ? 'good' : 'fix',
          issueVi,
          howToSayVi: isGood ? '' : 'Bấm "🔊 Nghe" rồi đọc chậm lại từ này 2 lần nhé!'
        };
      })
    : [];

  const weakPoints = [];
  if (isAzure) {
    for (const w of problemWords.slice(0, 3)) {
      const worstPh = (w.phonemes || []).reduce(
        (min, p) => (!min || p.accuracyScore < min.accuracyScore ? p : min),
        null
      );
      if (worstPh && worstPh.accuracyScore < 70) weakPoints.push(`Âm /${worstPh.phoneme}/ (${w.word})`);
      else weakPoints.push(`Từ "${w.word}"`);
    }
  } else if (pron100 < 80) {
    weakPoints.push('Độ chuẩn âm vị IPA');
  }

  return {
    heardText: report.heardText || report.rawIpaHeard || '',
    pronunciationScore: pron10,
    grammarScore: gram10,
    score10,
    stars,
    praiseVi:
      score10 >= 8
        ? 'Tuyệt vời! Con phát âm rất rõ ràng và tự tin!'
        : 'Con đã mạnh dạn đọc rất tốt, cố gắng sửa thêm một chút âm đỏ nhé!',
    summaryVi: isAzure
      ? problemWords.length > 0
        ? `Chấm âm học chuẩn Azure F0: có ${problemWords.length} từ cần luyện kỹ (${problemWords.map((w) => w.word).slice(0, 4).join(', ')}).`
        : 'Chấm âm học chuẩn Azure F0: tất cả các từ đều đạt xanh ≥80 điểm!'
      : `Wav2Vec2 ONNX nghe được IPA: ${report.rawIpaHeard || '(trống)'}${targetIpa ? ` so với mẫu ${targetIpa}` : ''}.`,
    soundFeedback,
    grammarMistakes: [],
    weakPoints,
    nextPracticeSentence: problemWords[0]?.word || String(targetText || '').trim(),
    usedRealAudio: true,
    engineUsed: report.engine || 'acoustic_fallback',
    acousticReport: report,
    providerUsed: report.engineLabel || 'Acoustic Engine'
  };
}

// ==================== BROWSER AUDIO DECODING (16kHz MONO PCM + FLOAT32) ====================

export async function decodeAudioBlobTo16kHz(blob) {
  if (!blob) throw new Error('Không có file ghi âm để phân tích.');
  if (typeof window === 'undefined' || (!window.AudioContext && !window.webkitAudioContext)) {
    throw new Error('Trình duyệt này chưa hỗ trợ giải mã âm thanh Web Audio.');
  }
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    try { await ctx.close(); } catch {}
  }

  const targetRate = 16000;
  const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
  const offline = new OfflineAudioContext(1, frameCount, targetRate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();
  const float32 = rendered.getChannelData(0);

  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return {
    float32: new Float32Array(float32),
    pcm16Buffer: pcm16.buffer,
    durationSec: decoded.duration
  };
}

// ==================== TIER 1: AZURE SPEECH F0 (WEBSOCKET SDK, NO CORS) ====================

export async function assessWithAzurePronunciation({
  pcm16Buffer,
  referenceText,
  key,
  region = 'southeastasia',
  onStatus
}) {
  const cleanKey = String(key || '').trim();
  const cleanRegion = String(region || 'southeastasia').trim() || 'southeastasia';
  const cleanRef = String(referenceText || '').trim();
  if (!cleanKey) throw new Error('Thiếu Azure Speech Key.');
  if (!cleanRef) throw new Error('Cần có câu mẫu tiếng Anh để Azure F0 đo âm vị.');

  onStatus?.('Azure Speech F0 đang đo từng âm vị IPA...');
  const SpeechSDK = await import('microsoft-cognitiveservices-speech-sdk');

  const speechConfig = SpeechSDK.SpeechConfig.fromSubscription(cleanKey, cleanRegion);
  speechConfig.speechRecognitionLanguage = 'en-US';

  const pronConfig = new SpeechSDK.PronunciationAssessmentConfig(
    cleanRef,
    SpeechSDK.PronunciationAssessmentGradingSystem.HundredMark,
    SpeechSDK.PronunciationAssessmentGranularity.Phoneme,
    true
  );
  pronConfig.phonemeAlphabet = 'IPA';

  const format = SpeechSDK.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1);
  const pushStream = SpeechSDK.AudioInputStream.createPushStream(format);
  pushStream.write(pcm16Buffer);
  pushStream.close();

  const audioConfig = SpeechSDK.AudioConfig.fromStreamInput(pushStream);
  const recognizer = new SpeechSDK.SpeechRecognizer(speechConfig, audioConfig);
  pronConfig.applyTo(recognizer);

  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { recognizer.close(); } catch {}
      reject(new Error('Azure Speech F0 phản hồi quá chậm (>22s).'));
    }, 22_000);

    recognizer.recognizeOnceAsync(
      (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          if (result.reason === SpeechSDK.ResultReason.RecognizedSpeech) {
            const rawJson = result.properties.getProperty(
              SpeechSDK.PropertyId.SpeechServiceResponse_JsonResult
            );
            resolve(normalizeAzurePronunciationJson(rawJson, cleanRef));
          } else if (result.reason === SpeechSDK.ResultReason.NoMatch) {
            reject(new Error('Azure chưa nghe rõ giọng nói — thử nói to và gần micro hơn nhé.'));
          } else {
            const cancelDetails = SpeechSDK.CancellationDetails.fromResult(result);
            reject(new Error(`Azure Speech (${cancelDetails.reason}): ${cancelDetails.errorDetails || 'Kiểm tra lại Key/Region F0.'}`));
          }
        } catch (err) {
          reject(err);
        } finally {
          try { recognizer.close(); } catch {}
        }
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { recognizer.close(); } catch {}
        reject(new Error(`Lỗi kết nối Azure Speech: ${err || 'unknown'}`));
      }
    );
  });
}

export async function testAzureSpeechConnection({ key, region = 'southeastasia' }) {
  const cleanKey = String(key || '').trim();
  const cleanRegion = String(region || 'southeastasia').trim() || 'southeastasia';
  if (!cleanKey) throw new Error('Hãy nhập Azure Speech Key trước nhé!');

  const SpeechSDK = await import('microsoft-cognitiveservices-speech-sdk');
  const speechConfig = SpeechSDK.SpeechConfig.fromSubscription(cleanKey, cleanRegion);
  speechConfig.speechRecognitionLanguage = 'en-US';
  const format = SpeechSDK.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1);
  const pushStream = SpeechSDK.AudioInputStream.createPushStream(format);
  // Send 0.35s silence to verify auth handshake via WebSocket (zero CORS, minimal quota cost)
  pushStream.write(new Int16Array(5600).buffer);
  pushStream.close();

  const audioConfig = SpeechSDK.AudioConfig.fromStreamInput(pushStream);
  const recognizer = new SpeechSDK.SpeechRecognizer(speechConfig, audioConfig);

  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { recognizer.close(); } catch {}
      reject(new Error('Hết thời gian chờ kết nối Azure Speech (15s).'));
    }, 15_000);

    recognizer.recognizeOnceAsync(
      (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          if (
            result.reason === SpeechSDK.ResultReason.RecognizedSpeech ||
            result.reason === SpeechSDK.ResultReason.NoMatch
          ) {
            resolve({ ok: true, region: cleanRegion });
          } else {
            const details = SpeechSDK.CancellationDetails.fromResult(result);
            reject(new Error(details.errorDetails || `Xác thực Azure thất bại (${details.reason})`));
          }
        } finally {
          try { recognizer.close(); } catch {}
        }
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { recognizer.close(); } catch {}
        reject(new Error(`Không kết nối được Azure: ${err || 'unknown'}`));
      }
    );
  });
}

// ==================== TIER 2: OPEN-SOURCE WAV2VEC2 ONNX WEB WORKER ====================

let phonemeWorkerInstance = null;
let workerReadyState = false;
let workerReqCounter = 1;
const workerPendingMap = new Map();
const workerProgressListeners = new Set();

function ensurePhonemeWorker() {
  if (phonemeWorkerInstance) return phonemeWorkerInstance;
  phonemeWorkerInstance = new Worker(
    new URL('../workers/phonemeWorker.js', import.meta.url),
    { type: 'module' }
  );
  phonemeWorkerInstance.onmessage = (event) => {
    const msg = event.data || {};
    if (msg.type === 'progress') {
      workerProgressListeners.forEach((fn) => fn(msg));
      return;
    }
    if (msg.type === 'ready') {
      workerReadyState = true;
      workerProgressListeners.forEach((fn) => fn({ type: 'ready', status: 'ready', progress: 100 }));
      const preloadWaiter = workerPendingMap.get('__preload__');
      if (preloadWaiter) {
        workerPendingMap.delete('__preload__');
        preloadWaiter.resolve({ ready: true, modelId: msg.modelId });
      }
      return;
    }
    if (msg.type === 'result' && msg.id != null) {
      const waiter = workerPendingMap.get(msg.id);
      if (waiter) {
        workerPendingMap.delete(msg.id);
        waiter.resolve(msg);
      }
      return;
    }
    if (msg.type === 'error') {
      const key = msg.id != null ? msg.id : '__preload__';
      const waiter = workerPendingMap.get(key);
      if (waiter) {
        workerPendingMap.delete(key);
        waiter.reject(new Error(msg.message || 'Lỗi Web Worker Wav2Vec2.'));
      } else {
        workerProgressListeners.forEach((fn) => fn({ type: 'error', status: 'error', message: msg.message }));
      }
    }
  };
  return phonemeWorkerInstance;
}

export function isLocalWav2Vec2Ready() {
  return workerReadyState;
}

export async function preloadLocalWav2Vec2(onProgress) {
  if (workerReadyState) {
    onProgress?.({ type: 'ready', status: 'ready', progress: 100 });
    return { ready: true };
  }
  const worker = ensurePhonemeWorker();
  if (onProgress) workerProgressListeners.add(onProgress);
  try {
    return await new Promise((resolve, reject) => {
      workerPendingMap.set('__preload__', { resolve, reject });
      worker.postMessage({ type: 'preload', id: '__preload__' });
    });
  } finally {
    if (onProgress) workerProgressListeners.delete(onProgress);
  }
}

export async function assessWithLocalWav2Vec2({
  float32,
  targetText = '',
  targetIpa = '',
  onStatus,
  onProgress
}) {
  const worker = ensurePhonemeWorker();
  if (onProgress) workerProgressListeners.add(onProgress);
  onStatus?.(
    workerReadyState
      ? 'Wav2Vec2 ONNX (Offline) đang bóc âm vị IPA...'
      : 'Đang nạp mô hình Wav2Vec2 ONNX cục bộ (chỉ tải 1 lần đầu)...'
  );
  const reqId = workerReqCounter++;
  try {
    const res = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        workerPendingMap.delete(reqId);
        reject(new Error('Wav2Vec2 ONNX xử lý quá chậm (>90s).'));
      }, 90_000);
      workerPendingMap.set(reqId, {
        resolve: (val) => { clearTimeout(timer); resolve(val); },
        reject: (err) => { clearTimeout(timer); reject(err); }
      });
      // Clone buffer to safely transfer ownership without mutating caller's Float32Array
      const copy = new Float32Array(float32);
      worker.postMessage({ type: 'analyze', id: reqId, audio: copy }, [copy.buffer]);
    });

    const rawIpaHeard = String(res?.ipaText || '').trim();
    const sim = targetIpa ? computeIpaSimilarityScore(rawIpaHeard, targetIpa) : (rawIpaHeard ? 78 : 0);
    return {
      engine: 'wav2vec2_onnx',
      engineLabel: 'Wav2Vec2 ONNX (Offline IPA)',
      referenceText: String(targetText || '').trim(),
      targetIpa: String(targetIpa || '').trim(),
      rawIpaHeard,
      heardText: rawIpaHeard,
      accuracyScore: sim,
      fluencyScore: sim,
      completenessScore: rawIpaHeard ? 90 : 0,
      prosodyScore: sim,
      pronunciationScore: sim,
      words: [],
      problemWords: []
    };
  } finally {
    if (onProgress) workerProgressListeners.delete(onProgress);
  }
}
