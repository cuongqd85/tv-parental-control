// Dedicated lazy Web Worker for open-source Wav2Vec2 IPA phoneme recognition
// Only instantiated & downloaded when the parent explicitly enables Offline Phoneme mode.
// Uses ONNX Runtime Web via @huggingface/transformers and caches weights in browser IndexedDB/CacheStorage.

const MODEL_ID = 'onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX';

let transcriberPromise = null;

async function ensureTranscriber() {
  if (!transcriberPromise) {
    transcriberPromise = (async () => {
      const { pipeline, env } = await import('@huggingface/transformers');
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      return pipeline('automatic-speech-recognition', MODEL_ID, {
        dtype: 'q8',
        progress_callback: (info) => {
          const pct = typeof info?.progress === 'number' ? Math.round(info.progress) : null;
          self.postMessage({
            type: 'progress',
            status: info?.status || 'loading',
            file: info?.file || '',
            progress: pct
          });
        }
      });
    })().catch((err) => {
      transcriberPromise = null;
      throw err;
    });
  }
  return transcriberPromise;
}

self.addEventListener('message', async (event) => {
  const data = event.data || {};
  if (data.type === 'preload') {
    try {
      await ensureTranscriber();
      self.postMessage({ type: 'ready', modelId: MODEL_ID });
    } catch (err) {
      self.postMessage({
        type: 'error',
        id: data.id || null,
        message: err?.message || 'Không tải được mô hình Wav2Vec2 ONNX.'
      });
    }
    return;
  }

  if (data.type === 'analyze') {
    const reqId = data.id;
    try {
      const transcriber = await ensureTranscriber();
      self.postMessage({ type: 'ready', modelId: MODEL_ID });
      const audio = data.audio;
      if (!audio || !audio.length) {
        throw new Error('Dữ liệu âm thanh trống.');
      }
      const out = await transcriber(audio);
      const ipaText = String(out?.text || '').trim();
      self.postMessage({ type: 'result', id: reqId, ipaText, modelId: MODEL_ID });
    } catch (err) {
      self.postMessage({
        type: 'error',
        id: reqId,
        message: err?.message || 'Không phân tích được âm vị bằng Wav2Vec2 ONNX.'
      });
    }
  }
});
