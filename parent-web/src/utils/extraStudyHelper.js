// Extra Study (Dặn dò Học thêm) Helper — v11.1.0
// Per-child class & Google Sheet/Doc link management + child comment highlighting
// + smart Sheet/Doc/HTML/CSV/TSV parsers + 3-tier sync (Apps Script / Direct GViz / Direct Doc)
// + safe merge preserving done flags & manual notes + in-app Lightbox embed resolver
// + pre-filled 0 VND Google Apps Script generator with Web App doGet() & Google Doc support.

const HTML_ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' '
};

function decodeHtmlEntities(str) {
  return String(str || '').replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/gi, (m) => {
    return HTML_ENTITIES[m.toLowerCase()] || m;
  });
}

function classifyMaterialType(url, title = '') {
  const combined = `${url || ''} ${title || ''}`;
  if (/youtube\.com|youtu\.be|\.mp4|\.webm|\.mov|vimeo\.com|\bvideo\b/i.test(combined)) {
    return 'video';
  }
  if (/\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(url || '') || /\.(png|jpe?g|webp|gif)\b/i.test(title || '')) {
    return 'image';
  }
  return 'link';
}

export function stripHtmlToText(html) {
  const cleaned = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(cleaned)
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function extractLinksFromHtmlFragment(htmlFragment, desc = '', prefix = 'm') {
  const raw = String(htmlFragment || '');
  const materials = [];
  const seenUrls = new Set();

  const pushUnique = (url, title, idx) => {
    const cleanUrl = decodeHtmlEntities(String(url || '').trim()).replace(/[.,;)\]]+$/, '');
    if (!/^https?:\/\//i.test(cleanUrl)) return;
    if (seenUrls.has(cleanUrl)) return;
    seenUrls.add(cleanUrl);
    const cleanTitle = stripHtmlToText(title || '') || `Link đính kèm ${idx + 1}`;
    materials.push({
      id: `${prefix}_${idx}_${materials.length}`,
      type: classifyMaterialType(cleanUrl, cleanTitle),
      title: cleanTitle.slice(0, 120),
      url: cleanUrl,
      desc: String(desc || '').trim()
    });
  };

  // 1. Capture <a href="...">label</a>
  const anchorRe = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  let aIdx = 0;
  while ((match = anchorRe.exec(raw)) !== null) {
    const href = match[1] || match[2] || match[3] || '';
    const label = match[4] || '';
    pushUnique(href, label, aIdx++);
  }

  // 2. Capture bare https?:// URLs in stripped text
  const plain = stripHtmlToText(raw);
  const urlRe = /https?:\/\/[^\s<>"]+/gi;
  let uIdx = 0;
  while ((match = urlRe.exec(plain)) !== null) {
    pushUnique(match[0], '', 100 + uIdx++);
  }

  return materials;
}

export function parseCsvRows(csvText) {
  const input = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function parseGoogleSheetUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return { valid: false, type: 'unknown', fileId: '', gid: '0', tabId: '', cleanUrl: '' };
  const sheetMatch = url.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
  const docMatch = url.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);
  const driveMatch = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/i);
  const gidMatch = url.match(/[?#&]gid=(\d+)/i);
  const tabMatch = url.match(/[?#&]tab=([a-zA-Z0-9._-]+)/i);

  if (sheetMatch) {
    return {
      valid: true,
      type: 'sheet',
      fileId: sheetMatch[1],
      gid: gidMatch ? gidMatch[1] : '0',
      tabId: '',
      cleanUrl: url
    };
  }
  if (docMatch) {
    return {
      valid: true,
      type: 'doc',
      fileId: docMatch[1],
      gid: '',
      tabId: tabMatch ? tabMatch[1] : '',
      cleanUrl: url
    };
  }
  if (driveMatch) {
    return {
      valid: true,
      type: 'drive',
      fileId: driveMatch[1],
      gid: '',
      tabId: '',
      cleanUrl: url
    };
  }
  return { valid: /^https?:\/\//i.test(url), type: 'link', fileId: '', gid: '', tabId: '', cleanUrl: url };
}

export function resolveEmbedUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return { kind: 'none', embedUrl: '', directUrl: '' };

  const ytMatch =
    url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/i);
  if (ytMatch) {
    return {
      kind: 'iframe',
      mediaType: 'video',
      embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`,
      sandboxEmbedUrl: `https://www.youtube-nocookie.com/embed/${ytMatch[1]}?rel=0&modestbranding=1&iv_load_policy=3`,
      directUrl: url
    };
  }

  const drvMatch = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/i);
  if (drvMatch) {
    return {
      kind: 'iframe',
      mediaType: 'drive',
      embedUrl: `https://drive.google.com/file/d/${drvMatch[1]}/preview`,
      sandboxEmbedUrl: `https://drive.google.com/file/d/${drvMatch[1]}/preview`,
      directUrl: url
    };
  }

  if (/\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(url)) {
    return { kind: 'image', mediaType: 'image', embedUrl: url, directUrl: url };
  }

  if (/\.(mp4|webm|mov)(\?.*)?$/i.test(url)) {
    return { kind: 'video', mediaType: 'video', embedUrl: url, directUrl: url };
  }

  return { kind: 'link', mediaType: 'link', embedUrl: url, directUrl: url };
}

const VIET_STARTER_WORDS = new Set([
  'co', 'thay', 'be', 'ban', 'chau', 'em', 'va', 'voi', 'cung', 'con', 'nha',
  'lop', 'tu', 'cua', 'cho', 'theo', 'khi', 'nen', 'nhung', 'hay', 'hoac',
  'sau', 'truoc', 'trong', 'ngoai', 'can', 'chu', 'xem', 'nghe', 'doc', 'viet',
  'hoc', 'lam', 'on', 'noi', 'phat', 'chua', 'da', 'se', 'dang', 'rat', 'kha',
  'tot', 'gioi', 'khen', 'nhac', 'bao', 'ngay', 'tuan', 'hom', 'buoi', 'bai',
  'chu', 'rieng', 'ca', 'mot', 'hai', 'ba', 'con', 'lai', 'nhieu', 'it', 'them',
  'hon', 'nhat', 'vui', 'dung', 'sai', 'co', 'khong', 'thieu', 'du', 'xong'
]);

function foldAscii(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function isUnicodeUpperStart(word) {
  if (!word) return false;
  const first = word[0];
  return first !== first.toLowerCase() && first === first.toUpperCase();
}

function sentenceMatchesAlias(sentence, alias, allowedPrevWords, hasMultiWordAlias) {
  const cleanAlias = String(alias || '').trim();
  if (!cleanAlias) return false;
  const aliasFold = foldAscii(cleanAlias).replace(/\s+/g, ' ').trim();
  if (!aliasFold) return false;

  // Multi-word alias (e.g. "Minh Khôi", "Bảo Lan"): exact Unicode word-boundary match
  if (aliasFold.includes(' ')) {
    const escaped = aliasFold.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    return re.test(foldAscii(sentence));
  }

  // Single-word alias (e.g. "Nhật", "Châu", "Khôi")
  const tokens = [];
  const tokenRe = /[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu;
  let m;
  while ((m = tokenRe.exec(sentence)) !== null) {
    tokens.push(m[0]);
  }
  const isWord = (t) => /^[\p{L}\p{N}]+$/u.test(t);

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!isWord(tok)) continue;
    if (foldAscii(tok) !== aliasFold) continue;

    // Immediately adjacent words separated only by spaces (punctuation like "," breaks a compound name)
    const prevSep = i >= 1 ? tokens[i - 1] : '';
    const prevWord = i >= 2 && /^[ \t]+$/.test(prevSep) && isWord(tokens[i - 2]) ? tokens[i - 2] : '';
    const nextSep = i + 1 < tokens.length ? tokens[i + 1] : '';
    const nextWord = i + 2 < tokens.length && /^[ \t]+$/.test(nextSep) && isWord(tokens[i + 2]) ? tokens[i + 2] : '';

    // Always reject "Chủ nhật" when matching "Nhật"
    if (prevWord && foldAscii(prevWord) === 'chu' && aliasFold === 'nhat') {
      continue;
    }

    // Reject if followed by a Capitalized word not in starters (e.g. "Nhật An", "Nhật Minh", "Châu Anh")
    if (nextWord) {
      const nextFold = foldAscii(nextWord);
      if (isUnicodeUpperStart(nextWord) && !VIET_STARTER_WORDS.has(nextFold)) {
        continue;
      }
    }

    // When a full name alias was provided (e.g. "Minh Khôi, Khôi"), reject another Capitalized middle name (e.g. "Đăng Khôi")
    if (prevWord && hasMultiWordAlias) {
      const prevFold = foldAscii(prevWord);
      if (isUnicodeUpperStart(prevWord) && !allowedPrevWords.has(prevFold) && !VIET_STARTER_WORDS.has(prevFold)) {
        continue;
      }
    }

    return true;
  }

  return false;
}

export function extractChildComment(fullComment, keyword) {
  const raw = String(fullComment || '').trim();
  const kw = String(keyword || '').trim();
  if (!raw || !kw) return '';

  const aliases = kw
    .split(/[,|/;]+/)
    .map((a) => a.trim())
    .filter(Boolean);
  if (aliases.length === 0) return '';

  const hasMultiWordAlias = aliases.some((a) => a.includes(' '));
  const allowedPrevWords = new Set();
  for (const a of aliases) {
    const words = foldAscii(a).split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      allowedPrevWords.add(words[words.length - 2]);
    }
  }

  const sentences = raw
    .split(/[.!?;\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const matched = sentences.filter((s) =>
    aliases.some((alias) => sentenceMatchesAlias(s, alias, allowedPrevWords, hasMultiWordAlias))
  );
  return matched.join('. ');
}

export function splitTextByChildKeyword(fullText, keyword) {
  const raw = String(fullText ?? '');
  const kw = String(keyword || '').trim();
  if (!raw || !kw) {
    return raw ? [{ text: raw, highlight: false }] : [];
  }

  const aliases = kw
    .split(/[,|/;]+/)
    .map((a) => a.trim())
    .filter(Boolean);
  if (aliases.length === 0) return [{ text: raw, highlight: false }];

  const hasMultiWordAlias = aliases.some((a) => a.includes(' '));
  const allowedPrevWords = new Set();
  const multiAliases = [];
  const singleAliases = [];
  for (const a of aliases) {
    const words = foldAscii(a).split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      allowedPrevWords.add(words[words.length - 2]);
      multiAliases.push(words);
    } else if (words.length === 1) {
      singleAliases.push(words[0]);
    }
  }
  multiAliases.sort((a, b) => b.length - a.length);

  const tokens = [];
  const tokenRe = /[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu;
  let m;
  while ((m = tokenRe.exec(raw)) !== null) {
    tokens.push(m[0]);
  }
  const isWord = (t) => /^[\p{L}\p{N}]+$/u.test(t);
  const hl = new Array(tokens.length).fill(false);

  // 1. Prioritize multi-word aliases (e.g. "Minh Khôi", "Lan Anh")
  for (let i = 0; i < tokens.length; i++) {
    if (!isWord(tokens[i])) continue;
    for (const aliasWords of multiAliases) {
      if (foldAscii(tokens[i]) !== aliasWords[0]) continue;
      let matched = true;
      let endIdx = i;
      for (let w = 1; w < aliasWords.length; w++) {
        const sepIdx = endIdx + 1;
        const wordIdx = endIdx + 2;
        if (
          wordIdx >= tokens.length ||
          !/^[ \t]+$/.test(tokens[sepIdx]) ||
          !isWord(tokens[wordIdx]) ||
          foldAscii(tokens[wordIdx]) !== aliasWords[w]
        ) {
          matched = false;
          break;
        }
        endIdx = wordIdx;
      }
      if (matched) {
        for (let k = i; k <= endIdx; k++) {
          hl[k] = true;
        }
        break;
      }
    }
  }

  // 2. Match single-word aliases (e.g. "Khôi", "Anh") with compound-name false-positive guards
  const singleSet = new Set(singleAliases);
  for (let i = 0; i < tokens.length; i++) {
    if (hl[i] || !isWord(tokens[i])) continue;
    const tokFold = foldAscii(tokens[i]);
    if (!singleSet.has(tokFold)) continue;

    const prevSep = i >= 1 ? tokens[i - 1] : '';
    const prevWord = i >= 2 && /^[ \t]+$/.test(prevSep) && isWord(tokens[i - 2]) ? tokens[i - 2] : '';
    const nextSep = i + 1 < tokens.length ? tokens[i + 1] : '';
    const nextWord = i + 2 < tokens.length && /^[ \t]+$/.test(nextSep) && isWord(tokens[i + 2]) ? tokens[i + 2] : '';

    if (prevWord && foldAscii(prevWord) === 'chu' && tokFold === 'nhat') {
      continue;
    }
    if (nextWord) {
      const nextFold = foldAscii(nextWord);
      if (isUnicodeUpperStart(nextWord) && !VIET_STARTER_WORDS.has(nextFold)) {
        continue;
      }
    }
    if (prevWord && hasMultiWordAlias) {
      const prevFold = foldAscii(prevWord);
      if (isUnicodeUpperStart(prevWord) && !allowedPrevWords.has(prevFold) && !VIET_STARTER_WORDS.has(prevFold)) {
        continue;
      }
    }
    hl[i] = true;
  }

  // 3. Merge adjacent tokens with identical highlight state (exact original text preserved)
  const segments = [];
  for (let i = 0; i < tokens.length; i++) {
    const flag = hl[i];
    if (segments.length > 0 && segments[segments.length - 1].highlight === flag) {
      segments[segments.length - 1].text += tokens[i];
    } else {
      segments.push({ text: tokens[i], highlight: flag });
    }
  }
  return segments;
}

export function getRecentClassComments(lessons = [], { days = 14, minCount = 4 } = {}) {
  const commented = (Array.isArray(lessons) ? lessons : []).filter(
    (l) => l && String(l.teacherCommentFull || '').trim().length > 0
  );
  if (commented.length === 0) return [];

  const sorted = commented
    .map((lesson, idx) => ({ lesson, idx, ts: parseDateSortValue(lesson.date) }))
    .sort((a, b) => {
      if (a.ts > 0 && b.ts > 0 && a.ts !== b.ts) return b.ts - a.ts;
      if (a.ts > 0 && b.ts <= 0) return -1;
      if (b.ts > 0 && a.ts <= 0) return 1;
      return a.idx - b.idx;
    });

  if (days <= 0) {
    return sorted.map((x) => x.lesson);
  }

  const anchorTs = sorted.find((x) => x.ts > 0)?.ts || 0;
  if (anchorTs <= 0) {
    return sorted.slice(0, Math.max(1, minCount)).map((x) => x.lesson);
  }

  const cutoff = anchorTs - days * 86400_000;
  const inWindow = sorted.filter((x) => x.ts > 0 && x.ts >= cutoff);
  if (inWindow.length >= minCount || sorted.length <= inWindow.length) {
    return inWindow.map((x) => x.lesson);
  }
  return sorted.slice(0, Math.min(sorted.length, minCount)).map((x) => x.lesson);
}

export function parseDateSortValue(dateStr) {
  const s = String(dateStr || '').trim();
  const m = s.match(/(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?/);
  if (!m) return 0;
  const d = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  let y = m[3] ? parseInt(m[3], 10) : new Date().getFullYear();
  if (y < 100) y += 2000;
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return 0;
  return new Date(y, mo - 1, d).getTime();
}

function splitHomeworkFromText(raw) {
  const text = String(raw || '').trim();
  if (!text) return { viSummary: '', viHomework: '' };
  const hwMatch = text.match(/(?:BTVN|Bài tập về nhà|Bài tập|Homework|HW)\s*[:\-]\s*([\s\S]+)$/i);
  if (hwMatch) {
    return {
      viSummary: text.slice(0, hwMatch.index).trim(),
      viHomework: hwMatch[1].trim()
    };
  }
  return { viSummary: text, viHomework: '' };
}

function extractHtmlTables(html) {
  const tables = [];
  const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  let tm;
  while ((tm = tableRe.exec(String(html || ''))) !== null) {
    const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    const textRows = [];
    const richRows = [];
    let rm;
    while ((rm = trRe.exec(tm[1])) !== null) {
      const cellRe = /<(td|th)\b[^>]*>([\s\S]*?)<\/\1>/gi;
      const tRow = [];
      const rRow = [];
      let cm;
      while ((cm = cellRe.exec(rm[1])) !== null) {
        rRow.push(cm[2]);
        tRow.push(stripHtmlToText(cm[2]));
      }
      if (tRow.length > 0) {
        textRows.push(tRow);
        richRows.push(rRow);
      }
    }
    if (textRows.length >= 2) {
      tables.push({ textRows, richRows });
    }
  }
  return tables;
}

function normalizeLessonOrderNewestFirst(lessons) {
  if (lessons.length <= 1) return lessons;
  const dated = lessons.map((l) => parseDateSortValue(l.date)).filter((v) => v > 0);
  if (dated.length >= 2) {
    const first = dated[0];
    const last = dated[dated.length - 1];
    if (first < last) {
      return [...lessons].reverse();
    }
    if (first > last) {
      return lessons;
    }
  }
  return [...lessons].reverse();
}

export function buildLessonsFromTableRows(rows, richCellsOrNull = null, childKeyword = '', sourceType = 'sheet') {
  if (!Array.isArray(rows) || rows.length < 2) return [];

  let headerIdx = -1;
  for (let r = 0; r < Math.min(6, rows.length); r++) {
    const joined = (rows[r] || []).join(' ').toLowerCase();
    const hits = [
      /date|ngày/.test(joined),
      /unit|bài|buổi|lesson/.test(joined),
      /homework|btvn|nội dung|vietnamese|tiếng việt|content/.test(joined),
      /comment|nhận xét|student/.test(joined),
      /teacher|giáo viên/.test(joined),
      /extra|material|video|link|tài liệu/.test(joined)
    ].filter(Boolean).length;
    if (hits >= 2) {
      headerIdx = r;
      break;
    }
  }

  const startRow = headerIdx >= 0 ? headerIdx + 1 : 1;
  const headers = (headerIdx >= 0 ? rows[headerIdx] : rows[0] || []).map((h) => String(h || '').toLowerCase());
  const colOf = (pats, fallback) => {
    const idx = headers.findIndex((h) => pats.some((p) => h.includes(p)));
    return idx >= 0 ? idx : fallback;
  };

  const cTeacher = colOf(['teacher', 'giáo viên', 'gv'], -1);
  const cUnit = colOf(['unit', 'bài học', 'buổi', 'topic', 'chủ đề'], headers.length >= 4 ? 1 : -1);
  const cDate = colOf(['date', 'ngày'], headers.length >= 3 ? 2 : 0);
  const extraCols = headers
    .map((h, idx) => (/extra|material|video|link|tài liệu|attachment/.test(h) ? idx : -1))
    .filter((idx) => idx >= 0);
  const cExtra = extraCols.length > 0 ? extraCols[0] : -1;
  const cComment = colOf(['comment', 'nhận xét', 'student', 'đánh giá'], -1);
  // Dedicated Homework column ONLY when it is NOT a Videos column or the Vietnamese/English summary column
  const cHomework = headers.findIndex(
    (h) =>
      /(homework|btvn|bài tập về nhà|bài tập)/.test(h) &&
      !/(video|vietnamese|lesson content|english|tiếng việt)/.test(h)
  );
  const cEn = colOf(['lesson content', 'english', 'tiếng anh'], -1);
  const cVi = colOf(['vietnamese', 'tiếng việt', 'nội dung', 'dặn dò', 'ghi chú'], -1);

  const lessons = [];
  const now = Date.now();
  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r] || [];
    const richRow = richCellsOrNull?.[r] || null;
    const cellText = (idx) => (idx >= 0 && idx < row.length ? String(row[idx] || '').trim() : '');

    const teacher = cellText(cTeacher);
    const unit = cellText(cUnit).replace(/\s+/g, ' ');
    const date = cellText(cDate);
    const cmtRaw = cellText(cComment);
    const enRaw = cellText(cEn);
    const hwColRaw = cHomework >= 0 && cHomework !== cVi ? cellText(cHomework) : '';
    let viRaw = cellText(cVi);

    // Fallback when sheet has simple 2-3 columns without Vietnamese header
    if (!viRaw && !enRaw && !hwColRaw) {
      const rest = row
        .map((v, idx) =>
          idx === cTeacher || idx === cUnit || idx === cDate || idx === cComment || extraCols.includes(idx)
            ? ''
            : String(v || '').trim()
        )
        .filter(Boolean);
      viRaw = rest.join('\n');
    }

    // Collect hyperlinks from ALL attachment/video columns first (supports multi-column video+homework), then rest
    const materials = [];
    const seenUrls = new Set();
    const scanOrder = [...extraCols];
    for (let ci = 0; ci < row.length; ci++) {
      if (!extraCols.includes(ci)) scanOrder.push(ci);
    }
    for (const ci of scanOrder) {
      const htmlFrag = richRow && ci < richRow.length ? richRow[ci] : '';
      const plainFrag = ci < row.length ? String(row[ci] || '') : '';
      const found = htmlFrag
        ? extractLinksFromHtmlFragment(htmlFrag, unit, `r${r}_c${ci}`)
        : extractLinksFromHtmlFragment(plainFrag, unit, `r${r}_c${ci}`);
      for (const m of found) {
        if (!seenUrls.has(m.url)) {
          seenUrls.add(m.url);
          materials.push(m);
        }
      }
    }

    if (!date && !unit && !viRaw && !enRaw && !hwColRaw && !cmtRaw && materials.length === 0) {
      continue;
    }

    let viSummary = viRaw;
    let viHomework = hwColRaw;
    if (!viHomework && viRaw) {
      const split = splitHomeworkFromText(viRaw);
      viSummary = split.viSummary;
      viHomework = split.viHomework;
    } else if (!viHomework && enRaw) {
      const splitEn = splitHomeworkFromText(enRaw);
      if (splitEn.viHomework) viHomework = splitEn.viHomework;
    }

    lessons.push({
      id: `row_${r + 1}`,
      teacher,
      unit: unit || 'Buổi học',
      date,
      teacherCommentFull: cmtRaw,
      childComment: extractChildComment(cmtRaw, childKeyword),
      viSummary,
      viHomework,
      enContent: enRaw,
      done: false,
      source: sourceType,
      createdAt: now - (rows.length - r) * 1000,
      materials
    });
  }

  return normalizeLessonOrderNewestFirst(lessons);
}

export function parseGvizObjectToLessons(parsed, childKeyword = '') {
  const cols = parsed?.table?.cols || [];
  const dataRows = parsed?.table?.rows || [];

  const headerRow = cols.map((c) => String(c?.label || '').trim());
  const rows = [];
  if (headerRow.some(Boolean)) rows.push(headerRow);

  for (const r of dataRows) {
    const cells = r?.c || [];
    rows.push(
      cells.map((cell) => {
        if (!cell) return '';
        return cell.f !== undefined && cell.f !== null ? String(cell.f) : String(cell.v ?? '');
      })
    );
  }
  return buildLessonsFromTableRows(rows, null, childKeyword, 'sheet');
}

export function parseGvizTableToLessons(gvizText, childKeyword = '') {
  const raw = String(gvizText || '').trim();
  const match = raw.match(/setResponse\(([\s\S]*)\);?\s*$/);
  const jsonStr = match ? match[1] : raw;
  const parsed = JSON.parse(jsonStr);
  return parseGvizObjectToLessons(parsed, childKeyword);
}

export function fetchGvizJsonp(fileId, gid = '0', timeoutMs = 12000, sheetName = '') {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return reject(new Error('JSONP unavailable outside browser'));
    }
    const cbName = `__tvg_gviz_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const script = document.createElement('script');
    let done = false;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (script.parentNode) script.parentNode.removeChild(script);
      try { delete window[cbName]; } catch { window[cbName] = undefined; }
    };
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      cleanup();
      reject(new Error('Timeout loading Google Sheet JSONP'));
    }, timeoutMs);

    window[cbName] = (payload) => {
      if (done) return;
      done = true;
      cleanup();
      if (payload?.status === 'ok' && payload?.table) resolve(payload);
      else reject(new Error(payload?.errors?.[0]?.detailed_message || 'Google Sheet returned error'));
    };

    script.onerror = () => {
      if (done) return;
      done = true;
      cleanup();
      reject(new Error('Unable to load Google Sheet (private or blocked)'));
    };

    const cleanSheet = String(sheetName || '').trim();
    const tabParam = cleanSheet
      ? `sheet=${encodeURIComponent(cleanSheet)}`
      : `gid=${encodeURIComponent(gid || '0')}`;
    script.src = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(fileId)}/gviz/tq?tqx=${encodeURIComponent(`out:json;responseHandler:${cbName}`)}&headers=0&${tabParam}`;
    document.head.appendChild(script);
  });
}

export function parseGoogleDocContentToLessons({ html = '', text = '', childKeyword = '', sourceType = 'doc' } = {}) {
  const rawHtml = String(html || '');
  const rawText = String(text || '');

  // 1. If the Doc contains a structured lesson table, parse it directly
  if (/<table\b/i.test(rawHtml)) {
    const tables = extractHtmlTables(rawHtml);
    for (const tbl of tables) {
      const parsed = buildLessonsFromTableRows(tbl.textRows, tbl.richRows, childKeyword, sourceType);
      if (parsed.length > 0) return parsed;
    }
  }

  // 2. Otherwise parse section/paragraph-based Google Doc notes
  const plain = rawText.trim() || stripHtmlToText(rawHtml);
  if (!plain && !rawHtml) return [];

  const lines = plain
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const headingRe = /^(?:ngày|buổi|date|tuần|week|unit|lesson|bài)?\s*(\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?)\b|^(?:unit|lesson|buổi|tuần)\s+\d+\b/i;

  const sections = [];
  let cur = null;
  for (const line of lines) {
    if (headingRe.test(line) && line.length <= 120) {
      if (cur && cur.lines.length > 0) sections.push(cur);
      const dm = line.match(/(\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?)/);
      cur = {
        header: line,
        date: dm ? dm[1] : '',
        lines: []
      };
    } else {
      if (!cur) {
        const d = new Date();
        cur = {
          header: 'Dặn dò mới',
          date: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`,
          lines: []
        };
      }
      cur.lines.push(line);
    }
  }
  if (cur && (cur.lines.length > 0 || cur.date)) sections.push(cur);

  // Extract all links from HTML (or text) once if single section, or match per section
  const allDocLinks = extractLinksFromHtmlFragment(rawHtml || plain, '', 'doc');
  const now = Date.now();
  const lessons = sections.map((sec, idx) => {
    const cmtLines = [];
    const hwLines = [];
    const enLines = [];
    const viLines = [];
    let mode = 'vi';

    for (const line of sec.lines) {
      if (/^(?:nhận xét|comment|đánh giá|feedback|student)\s*[:\-]/i.test(line)) {
        mode = 'comment';
        cmtLines.push(line.replace(/^[^:\-]+[:\-]\s*/i, '').trim());
      } else if (/^(?:btvn|bài tập về nhà|bài tập|homework|hw)\s*[:\-]/i.test(line)) {
        mode = 'hw';
        hwLines.push(line.replace(/^[^:\-]+[:\-]\s*/i, '').trim());
      } else if (/^(?:english|lesson content|tiếng anh)\s*[:\-]/i.test(line)) {
        mode = 'en';
        enLines.push(line.replace(/^[^:\-]+[:\-]\s*/i, '').trim());
      } else if (/^(?:nội dung|tiếng việt|vietnamese|tóm tắt)\s*[:\-]/i.test(line)) {
        mode = 'vi';
        viLines.push(line.replace(/^[^:\-]+[:\-]\s*/i, '').trim());
      } else {
        if (mode === 'comment') cmtLines.push(line);
        else if (mode === 'hw') hwLines.push(line);
        else if (mode === 'en') enLines.push(line);
        else viLines.push(line);
      }
    }

    const cmtFull = cmtLines.join(' ').trim();
    const secText = `${sec.header} ${sec.lines.join(' ')}`;
    const secLinks =
      sections.length === 1
        ? allDocLinks
        : allDocLinks.filter((lnk) => secText.includes(lnk.url) || (lnk.title && secText.includes(lnk.title)));

    const d = sec.date || '';
    const unitTitle = sec.header.replace(/\s+/g, ' ').trim();
    let viSummary = viLines.join('\n').trim();
    let viHomework = hwLines.join('\n').trim();
    if (!viHomework && viSummary) {
      const split = splitHomeworkFromText(viSummary);
      viSummary = split.viSummary;
      viHomework = split.viHomework;
    }

    return {
      id: `doc_${idx + 1}`,
      teacher: '',
      unit: unitTitle || 'Dặn dò Google Doc',
      date: d,
      teacherCommentFull: cmtFull,
      childComment: extractChildComment(cmtFull, childKeyword),
      viSummary,
      viHomework,
      enContent: enLines.join('\n').trim(),
      done: false,
      source: sourceType,
      createdAt: now - (sections.length - idx) * 1000,
      materials: secLinks.map((m, mi) => ({ ...m, id: `doc_${idx}_m${mi}`, desc: unitTitle }))
    };
  });

  // If multiple sections exist and some links were unmatched, attach them to the newest lesson
  if (sections.length > 1 && allDocLinks.length > 0 && lessons.every((l) => l.materials.length === 0)) {
    lessons[lessons.length - 1].materials = allDocLinks;
  }

  return normalizeLessonOrderNewestFirst(lessons);
}

export function parsePastedSheetOrDoc({ html = '', text = '', childKeyword = '', sourceHint = '' } = {}) {
  const rawHtml = String(html || '');
  const rawText = String(text || '');

  // 1. Pasted HTML table from Google Sheets / Excel / Google Doc
  if (sourceHint !== 'doc' && /<table\b/i.test(rawHtml)) {
    const tables = extractHtmlTables(rawHtml);
    if (tables.length > 0) {
      const parsed = buildLessonsFromTableRows(tables[0].textRows, tables[0].richRows, childKeyword, 'paste');
      if (parsed.length > 0) return parsed;
    }
  }

  // 2. Pasted TSV (tab-separated from Google Sheets / Excel)
  if (sourceHint !== 'doc' && rawText.includes('\t')) {
    const tsvRows = rawText
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((line) => line.split('\t'));
    if (tsvRows.some((r) => r.length >= 3) && tsvRows.length >= 2) {
      const parsed = buildLessonsFromTableRows(tsvRows, null, childKeyword, 'paste');
      if (parsed.length > 0) return parsed;
    }
  }

  // 3. CSV upload
  if (sourceHint === 'csv') {
    const csvRows = parseCsvRows(rawText);
    return buildLessonsFromTableRows(csvRows, null, childKeyword, 'paste');
  }

  // 4. Google Doc / free-text notes
  return parseGoogleDocContentToLessons({ html: rawHtml, text: rawText, childKeyword, sourceType: 'paste' });
}

export function mergeSyncedLessons(existingLessons = [], incomingLessons = [], { maxLessons = 30 } = {}) {
  const existing = Array.isArray(existingLessons) ? existingLessons.filter(Boolean) : [];
  const incoming = Array.isArray(incomingLessons) ? incomingLessons.filter(Boolean) : [];

  const foldKey = (l) => {
    const d = String(l.date || '').trim().toLowerCase();
    const u = String(l.unit || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (d || u) return `${d}|${u}`;
    return String(l.id || '');
  };

  const existingByKey = new Map();
  for (const l of existing) {
    existingByKey.set(foldKey(l), l);
  }

  let addedCount = 0;
  let updatedCount = 0;
  const matchedKeys = new Set();
  const merged = [];

  for (const inc of incoming) {
    const key = foldKey(inc);
    const prev = existingByKey.get(key);
    if (prev) {
      matchedKeys.add(key);
      const prevHasUrls = (prev.materials || []).some((m) => /^https?:\/\//i.test(m?.url || ''));
      const incHasUrls = (inc.materials || []).some((m) => /^https?:\/\//i.test(m?.url || ''));
      const keptMaterials = incHasUrls ? inc.materials : (prevHasUrls ? prev.materials : (inc.materials || []));
      const changed =
        (inc.viSummary || '') !== (prev.viSummary || '') ||
        (inc.viHomework || '') !== (prev.viHomework || '') ||
        (inc.teacherCommentFull || '') !== (prev.teacherCommentFull || '') ||
        (inc.childComment || '') !== (prev.childComment || '') ||
        (inc.enContent || '') !== (prev.enContent || '') ||
        keptMaterials.length !== (prev.materials || []).length;
      if (changed) updatedCount += 1;
      merged.push({
        ...prev,
        ...inc,
        id: prev.id,
        done: Boolean(prev.done),
        materials: keptMaterials,
        createdAt: prev.createdAt || inc.createdAt || Date.now()
      });
    } else {
      addedCount += 1;
      merged.push({
        ...inc,
        id: inc.id || `les_${Date.now()}_${merged.length}`,
        done: Boolean(inc.done),
        createdAt: inc.createdAt || Date.now()
      });
    }
  }

  // Always preserve manual notes added by parents!
  for (const prev of existing) {
    const key = foldKey(prev);
    if (matchedKeys.has(key)) continue;
    if ((prev.source || 'manual') === 'manual') {
      merged.push(prev);
    }
  }

  return {
    lessons: merged.slice(0, maxLessons),
    addedCount,
    updatedCount
  };
}

export async function syncClassFromGoogleUrl(cls, childKeyword = '', { appsScriptWebAppUrl = '' } = {}) {
  const parsed = parseGoogleSheetUrl(cls?.sheetUrl);
  if (!parsed.valid || !parsed.fileId) {
    return { ok: false, reason: 'INVALID_URL', message: 'Link Google Sheet / Google Doc không hợp lệ.' };
  }

  // Tier 1: Optional Apps Script Web App URL (works even on Private / Email-shared .XLSX, Sheet & Doc!)
  const sheetName = String(cls?.sheetName || '').trim();
  const webAppUrl = String(appsScriptWebAppUrl || '').trim();
  if (/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/i.test(webAppUrl)) {
    try {
      const qs = new URLSearchParams({
        action: 'sync',
        fileId: parsed.fileId,
        gid: cls.sheetGid || parsed.gid || '0',
        sheetName,
        type: parsed.type,
        keyword: childKeyword || ''
      });
      const resp = await fetch(`${webAppUrl}?${qs.toString()}`);
      if (resp.ok) {
        const data = await resp.json();
        if (data?.ok && Array.isArray(data.lessons)) {
          return { ok: true, mode: 'apps_script', lessons: data.lessons };
        }
      }
    } catch {
      // Fall through to direct public fetch
    }
  }

  // Tier 2: Direct Google Sheet (Browser JSONP bypasses CORS with ZERO setup!)
  if (parsed.type === 'sheet') {
    const gid = cls.sheetGid || parsed.gid || '0';
    if (typeof document !== 'undefined' && typeof window !== 'undefined') {
      try {
        const gvizObj = await fetchGvizJsonp(parsed.fileId, gid, 12000, sheetName);
        const lessons = parseGvizObjectToLessons(gvizObj, childKeyword);
        return { ok: true, mode: 'direct_sheet_jsonp', lessons };
      } catch {
        // fall through to fetch/CSV fallback
      }
    }
    try {
      const tabParam = sheetName
        ? `sheet=${encodeURIComponent(sheetName)}`
        : `gid=${encodeURIComponent(gid)}`;
      const gvizUrl = `https://docs.google.com/spreadsheets/d/${parsed.fileId}/gviz/tq?tqx=out:json&headers=0&${tabParam}`;
      const resp = await fetch(gvizUrl);
      const body = await resp.text();
      if (resp.ok && body.includes('setResponse') && !/accounts\.google\.com/i.test(body)) {
        const lessons = parseGvizTableToLessons(body, childKeyword);
        return { ok: true, mode: 'direct_sheet', lessons };
      }
    } catch {
      // try CSV fallback
    }
    try {
      const csvUrl = `https://docs.google.com/spreadsheets/d/${parsed.fileId}/export?format=csv&gid=${encodeURIComponent(gid)}`;
      const resp = await fetch(csvUrl);
      const body = await resp.text();
      if (resp.ok && body.trim() && !/<!doctype html|accounts\.google\.com/i.test(body.slice(0, 400))) {
        const lessons = buildLessonsFromTableRows(parseCsvRows(body), null, childKeyword, 'sheet');
        return { ok: true, mode: 'direct_sheet_csv', lessons };
      }
    } catch {
      // fall through to private file message
    }
  }

  // Tier 3: Direct Google Doc HTML export (with TXT fallback)
  if (parsed.type === 'doc') {
    try {
      const htmlUrl = `https://docs.google.com/document/d/${parsed.fileId}/export?format=html`;
      const resp = await fetch(htmlUrl);
      const body = await resp.text();
      if (resp.ok && body.trim() && !/accounts\.google\.com\/ServiceLogin|Sign in - Google Accounts/i.test(body.slice(0, 1000))) {
        const lessons = parseGoogleDocContentToLessons({ html: body, childKeyword, sourceType: 'doc' });
        return { ok: true, mode: 'direct_doc', lessons };
      }
    } catch {
      // try TXT fallback
    }
    try {
      const txtUrl = `https://docs.google.com/document/d/${parsed.fileId}/export?format=txt`;
      const resp = await fetch(txtUrl);
      const body = await resp.text();
      if (resp.ok && body.trim() && !/<!doctype html|accounts\.google\.com/i.test(body.slice(0, 400))) {
        const lessons = parseGoogleDocContentToLessons({ text: body, childKeyword, sourceType: 'doc' });
        return { ok: true, mode: 'direct_doc_txt', lessons };
      }
    } catch {
      // fall through
    }
  }

  return {
    ok: false,
    reason: 'PRIVATE_FILE',
    message:
      'File đang để chế độ Riêng tư / Chia sẻ theo email (Google chặn đọc trực tiếp từ trình duyệt). Hãy dùng nút "📋 Dán nhanh (5s)" hoặc cài "🔗 Auto Sheet 24/7" 1 lần duy nhất!'
  };
}

export function createDefaultExtraStudy(studyChildren = []) {
  const baseChildren =
    Array.isArray(studyChildren) && studyChildren.length > 0
      ? studyChildren.map((c) => ({
          id: c.id,
          name: c.name || 'Bé 1',
          avatar: c.avatar || '👧',
          color: c.color || '#0284c7',
          commentKeyword: c.name || '',
          classes: []
        }))
      : [
          {
            id: 'child_1',
            name: 'Bé 1',
            avatar: '👧',
            color: '#0284c7',
            commentKeyword: '',
            classes: []
          }
        ];

  return {
    version: 1,
    updatedAt: Date.now(),
    lastSeenAt: 0,
    appsScriptWebAppUrl: '',
    children: baseChildren
  };
}

export function normalizeExtraStudy(raw, studyChildren = []) {
  const def = createDefaultExtraStudy(studyChildren);
  if (!raw || typeof raw !== 'object') return def;

  const rawChildren = Array.isArray(raw.children)
    ? raw.children
    : raw.children && typeof raw.children === 'object'
      ? Object.values(raw.children)
      : def.children;

  const children = rawChildren.filter(Boolean).map((c, idx) => {
    const rawClasses = Array.isArray(c.classes)
      ? c.classes
      : c.classes && typeof c.classes === 'object'
        ? Object.values(c.classes)
        : [];
    const classes = rawClasses.filter(Boolean).map((cls, ci) => {
      const rawLessons = Array.isArray(cls.lessons)
        ? cls.lessons
        : cls.lessons && typeof cls.lessons === 'object'
          ? Object.values(cls.lessons)
          : [];
      const lessons = rawLessons.filter(Boolean).map((l, li) => {
        const rawMats = Array.isArray(l.materials)
          ? l.materials
          : l.materials && typeof l.materials === 'object'
            ? Object.values(l.materials)
            : [];
        return {
          id: l.id || `les_${ci}_${li}`,
          unit: String(l.unit || '').trim(),
          date: String(l.date || '').trim(),
          teacher: String(l.teacher || '').trim(),
          teacherCommentFull: String(l.teacherCommentFull || '').trim(),
          childComment: String(l.childComment || '').trim(),
          viSummary: String(l.viSummary || '').trim(),
          viHomework: String(l.viHomework || '').trim(),
          enContent: String(l.enContent || '').trim(),
          done: Boolean(l.done),
          source: String(l.source || 'manual'),
          createdAt: Number(l.createdAt || 0),
          materials: rawMats.filter(Boolean).map((m, mi) => ({
            id: m.id || `mat_${li}_${mi}`,
            type: m.type === 'video' ? 'video' : m.type === 'image' ? 'image' : 'link',
            title: String(m.title || 'Tài liệu').trim(),
            url: String(m.url || '').trim(),
            desc: String(m.desc || '').trim()
          }))
        };
      });
      const sheetUrl = String(cls.sheetUrl || '').trim();
      return {
        id: cls.id || `cls_${idx}_${ci}`,
        name: String(cls.name || 'Lớp học thêm').trim(),
        sheetUrl,
        sheetGid: String(cls.sheetGid || '').trim(),
        sheetName: String(cls.sheetName || '').trim(),
        sourceType: cls.sourceType || parseGoogleSheetUrl(sheetUrl).type || 'sheet',
        lastSyncAt: Number(cls.lastSyncAt || 0),
        lessons
      };
    });

    return {
      id: c.id || `child_${idx + 1}`,
      name: String(c.name || `Bé ${idx + 1}`).trim(),
      avatar: c.avatar || (idx % 2 === 0 ? '👧' : '👦'),
      color: c.color || ['#0284c7', '#ea580c', '#7c3aed', '#0d9488'][idx % 4],
      commentKeyword: String(c.commentKeyword ?? c.name ?? '').trim(),
      linkedStudyChildId: String(c.linkedStudyChildId || '').trim(),
      classes
    };
  });

  return {
    version: 1,
    updatedAt: Number(raw.updatedAt || Date.now()),
    lastSeenAt: Number(raw.lastSeenAt || 0),
    appsScriptWebAppUrl: String(raw.appsScriptWebAppUrl || '').trim(),
    kidHubToken: String(raw.kidHubToken || '').trim(),
    kidExitPin: String(raw.kidExitPin || '').trim(),
    children: children.length > 0 ? children : def.children
  };
}

export function findLinkedStudyChild(extraChild, studyChildren = []) {
  if (!extraChild || !Array.isArray(studyChildren) || studyChildren.length === 0) return null;
  if (extraChild.linkedStudyChildId) {
    const byLink = studyChildren.find((sc) => sc && sc.id === extraChild.linkedStudyChildId);
    if (byLink) return byLink;
  }
  const byId = studyChildren.find((sc) => sc && sc.id === extraChild.id);
  if (byId) return byId;
  const nameFold = foldAscii(extraChild.name);
  if (!nameFold) return null;
  return studyChildren.find((sc) => sc && foldAscii(sc.name) === nameFold) || null;
}

export function findLinkedExtraChild(studyChild, extraChildren = []) {
  if (!studyChild || !Array.isArray(extraChildren) || extraChildren.length === 0) return null;
  const byLink = extraChildren.find((ec) => ec && ec.linkedStudyChildId === studyChild.id);
  if (byLink) return byLink;
  const byId = extraChildren.find((ec) => ec && ec.id === studyChild.id);
  if (byId) return byId;
  const nameFold = foldAscii(studyChild.name);
  if (!nameFold) return null;
  return extraChildren.find((ec) => ec && foldAscii(ec.name) === nameFold) || null;
}

export function buildUnifiedStudyTasks({ studyChild, extraChild, todayYmd, maxExtraLessons = 2 } = {}) {
  const ymd = String(todayYmd || '').trim();
  const schoolTasks = [];
  for (const item of studyChild?.todayItems || []) {
    if (!item || !String(item.text || '').trim()) continue;
    const start = String(item.startDate || '').trim();
    const until = String(item.validUntil || '').trim();
    if (ymd && start.length === 10 && ymd < start) continue;
    if (ymd && until.length === 10 && ymd > until) continue;
    schoolTasks.push({
      id: item.id,
      sourceKind: 'school',
      sourceLabel: item.source === 'zalo' ? 'Zalo cô trên lớp' : 'Cô trên lớp',
      text: item.text,
      time: item.time || '',
      validUntil: item.validUntil || '',
      dayLabel: item.dayLabel || '',
      done: Boolean(item.done),
      rawItem: item
    });
  }

  const extraTasks = [];
  for (const cls of extraChild?.classes || []) {
    const picked = (cls.lessons || [])
      .filter((l) => l && (l.viHomework || l.viSummary || (l.materials || []).length > 0))
      .slice(0, maxExtraLessons);
    for (const l of picked) {
      extraTasks.push({
        id: `extra_${cls.id}_${l.id}`,
        sourceKind: 'extra',
        sourceLabel: cls.name || 'Học thêm',
        classId: cls.id,
        lessonId: l.id,
        date: l.date || '',
        unit: l.unit || '',
        text: l.viHomework || l.viSummary || 'Xem tài liệu buổi học',
        viSummary: l.viSummary || '',
        teacherCommentFull: l.teacherCommentFull || '',
        childComment: l.childComment || '',
        done: Boolean(l.done),
        materials: l.materials || []
      });
    }
  }

  return {
    all: [...schoolTasks, ...extraTasks],
    school: schoolTasks,
    extra: extraTasks
  };
}

export function generateKidHubToken() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const len = 24;
  let out = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(len);
    crypto.getRandomValues(buf);
    for (let i = 0; i < len; i++) {
      out += alphabet[buf[i] % alphabet.length];
    }
    return out;
  }
  for (let i = 0; i < len; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function buildKidHubPayload({ ownerUid, studyBoard, extraStudy } = {}) {
  const safeStudyChildren = (studyBoard?.children || []).map((c) => ({
    id: c.id,
    name: c.name || '',
    grade: c.grade || '',
    avatar: c.avatar || '👧',
    color: c.color || '#0284c7',
    uniformDays: Array.isArray(c.uniformDays) ? c.uniformDays : [],
    schoolRuleNote: c.schoolRuleNote || '',
    todayItems: Array.isArray(c.todayItems) ? c.todayItems : [],
    extraClasses: Array.isArray(c.extraClasses) ? c.extraClasses : [],
    tomorrowNotes: Array.isArray(c.tomorrowNotes) ? c.tomorrowNotes : [],
    dayAfterItems: Array.isArray(c.dayAfterItems) ? c.dayAfterItems : [],
    weeklyTimetable: c.weeklyTimetable || {}
  }));

  const safeExtraChildren = (extraStudy?.children || []).map((c) => ({
    id: c.id,
    name: c.name || '',
    avatar: c.avatar || '👧',
    color: c.color || '#0284c7',
    commentKeyword: c.commentKeyword || c.name || '',
    linkedStudyChildId: c.linkedStudyChildId || '',
    classes: (c.classes || []).map((cls) => ({
      id: cls.id,
      name: cls.name || '',
      lessons: (cls.lessons || []).map((l) => ({
        id: l.id,
        unit: l.unit || '',
        date: l.date || '',
        teacherCommentFull: l.teacherCommentFull || '',
        childComment: l.childComment || '',
        viSummary: l.viSummary || '',
        viHomework: l.viHomework || '',
        done: Boolean(l.done),
        materials: (l.materials || []).map((m) => ({
          id: m.id,
          type: m.type || 'link',
          title: m.title || 'Tài liệu',
          url: m.url || '',
          desc: m.desc || ''
        }))
      }))
    }))
  }));

  return {
    ownerUid: String(ownerUid || '').trim(),
    updatedAt: Date.now(),
    studyBoard: {
      children: safeStudyChildren,
      subjectPackRules: Array.isArray(studyBoard?.subjectPackRules) ? studyBoard.subjectPackRules : []
    },
    extraStudy: {
      children: safeExtraChildren
    }
  };
}

export function getLatestExtraNotificationSummary(extraStudy) {
  if (!extraStudy?.children) return null;
  let newest = null;
  for (const ch of extraStudy.children) {
    for (const cls of ch.classes || []) {
      const first = (cls.lessons || [])[0];
      if (!first) continue;
      const ts = Number(first.createdAt || cls.lastSyncAt || 0);
      if (!newest || ts > newest.ts) {
        newest = {
          ts,
          childId: ch.id,
          childName: ch.name,
          className: cls.name,
          date: first.date,
          unit: first.unit,
          hasChildComment: Boolean(first.childComment || extractChildComment(first.teacherCommentFull, ch.commentKeyword)),
          materialsCount: (first.materials || []).length
        };
      }
    }
  }
  return newest;
}

export function generatePersonalAppsScript({
  firebaseDbUrl,
  familyUid,
  firebaseApiKey = '',
  userEmail = '',
  ntfyTopic,
  children
}) {
  const cleanDb = String(firebaseDbUrl || 'https://tv-control-e1d8e-default-rtdb.asia-southeast1.firebasedatabase.app').replace(/\/+$/, '');
  const cleanUid = String(familyUid || 'YOUR_FAMILY_UID').trim();
  const cleanApiKey = String(firebaseApiKey || '').trim();
  const cleanEmail = String(userEmail || '').trim();
  const cleanNtfy = String(ntfyTopic || '').trim();

  const childConfigs = (children || []).map((c) => ({
    id: c.id,
    name: c.name,
    avatar: c.avatar || '👧',
    color: c.color || '#0284c7',
    commentKeyword: c.commentKeyword || c.name,
    classes: (c.classes || [])
      .filter((cls) => cls.sheetUrl)
      .map((cls) => {
        const parsed = parseGoogleSheetUrl(cls.sheetUrl);
        return {
          id: cls.id,
          name: cls.name,
          sheetUrl: cls.sheetUrl,
          sourceType: cls.sourceType || parsed.type || 'sheet',
          fileId: parsed.fileId,
          gid: cls.sheetGid || parsed.gid || '0',
          sheetName: cls.sheetName || ''
        };
      })
  }));

  return `/**
 * TV Guard v11.1 — Tự động đồng bộ Dặn dò Học thêm (Google Sheet / .XLSX / Google Doc / .DOCX) -> Firebase (0 VNĐ)
 * Hướng dẫn nhanh:
 * 1. Dán vào https://script.google.com -> Bật dịch vụ nâng cao "Drive API" (v3).
 * 2. Điền FIREBASE_PASSWORD (mật khẩu TV Guard 4G).
 * 3. Chạy hàm installTrigger() 1 lần (tự chạy mỗi 30 phút).
 * 4. (Tùy chọn) Triển khai -> Triển khai mới -> Ứng dụng web (Ai có quyền truy cập: Bất kỳ ai)
 *    rồi dán link .../exec vào Web TV Guard để bật nút "🔄 Cập nhật ngay" cho file riêng tư!
 */
const CONFIG = {
  FIREBASE_DB_URL: ${JSON.stringify(cleanDb)},
  FAMILY_UID: ${JSON.stringify(cleanUid)},
  FIREBASE_API_KEY: ${JSON.stringify(cleanApiKey)},
  FIREBASE_EMAIL: ${JSON.stringify(cleanEmail)},
  FIREBASE_PASSWORD: "", // Điền mật khẩu đăng nhập TV Guard 4G của bố/mẹ
  NTFY_TOPIC: ${JSON.stringify(cleanNtfy)},
  MAX_LESSONS_PER_CLASS: 25,
  FALLBACK_CHILDREN: ${JSON.stringify(childConfigs, null, 2)}
};

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncAllExtraClasses').timeBased().everyMinutes(30).create();
  syncAllExtraClasses();
}

function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    if (p.action === 'sync' && p.fileId) {
      const lessons = p.type === 'doc'
        ? readClassGoogleDoc_(p.fileId, p.keyword || '')
        : readClassSpreadsheet_(p.fileId, p.gid || '0', p.keyword || '');
      return ContentService
        .createTextOutput(JSON.stringify({ ok: true, lessons: lessons.slice(0, CONFIG.MAX_LESSONS_PER_CLASS) }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    syncAllExtraClasses();
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, message: 'Synced all extra classes' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function getFirebaseIdToken_() {
  if (!CONFIG.FIREBASE_API_KEY || !CONFIG.FIREBASE_EMAIL || !CONFIG.FIREBASE_PASSWORD) return "";
  const resp = UrlFetchApp.fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(CONFIG.FIREBASE_API_KEY),
    {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ email: CONFIG.FIREBASE_EMAIL, password: CONFIG.FIREBASE_PASSWORD, returnSecureToken: true })
    }
  );
  return JSON.parse(resp.getContentText()).idToken || "";
}

function readLiveExtraStudy_(authQs) {
  try {
    const resp = UrlFetchApp.fetch(CONFIG.FIREBASE_DB_URL + '/family_quotas/' + CONFIG.FAMILY_UID + '/extraStudy.json' + authQs, {
      method: 'get',
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() === 200) {
      const parsed = JSON.parse(resp.getContentText() || 'null');
      if (parsed && parsed.children) return parsed;
    }
  } catch (e) {
    Logger.log('Cannot read live extraStudy: ' + e);
  }
  return null;
}

function parseSourceUrl_(rawUrl) {
  const url = String(rawUrl || '').trim();
  const s = url.match(/docs\\.google\\.com\\/spreadsheets\\/d\\/([a-zA-Z0-9_-]+)/i);
  const d = url.match(/docs\\.google\\.com\\/document\\/d\\/([a-zA-Z0-9_-]+)/i);
  const f = url.match(/drive\\.google\\.com\\/(?:file\\/d\\/|open\\?id=)([a-zA-Z0-9_-]+)/i);
  const g = url.match(/[?#&]gid=(\\d+)/i);
  if (s) return { type: 'sheet', fileId: s[1], gid: g ? g[1] : '0' };
  if (d) return { type: 'doc', fileId: d[1], gid: '' };
  if (f) return { type: 'drive', fileId: f[1], gid: '' };
  return { type: 'unknown', fileId: '', gid: '' };
}

function mergeLessons_(existing, incoming) {
  const keyOf = l => {
    const d = String(l.date || '').trim().toLowerCase();
    const u = String(l.unit || '').trim().toLowerCase().replace(/\\s+/g, ' ');
    return (d || u) ? (d + '|' + u) : String(l.id || '');
  };
  const exMap = {};
  (existing || []).forEach(l => { if (l) exMap[keyOf(l)] = l; });
  const matched = {};
  const merged = [];
  (incoming || []).forEach(inc => {
    const k = keyOf(inc);
    const prev = exMap[k];
    if (prev) {
      matched[k] = true;
      const prevHas = (prev.materials || []).some(m => /^https?:\\/\\//i.test(m && m.url || ''));
      const incHas = (inc.materials || []).some(m => /^https?:\\/\\//i.test(m && m.url || ''));
      merged.push(Object.assign({}, prev, inc, {
        id: prev.id,
        done: Boolean(prev.done),
        materials: incHas ? inc.materials : (prevHas ? prev.materials : (inc.materials || [])),
        createdAt: prev.createdAt || inc.createdAt
      }));
    } else {
      merged.push(inc);
    }
  });
  (existing || []).forEach(prev => {
    if (!prev) return;
    const k = keyOf(prev);
    if (!matched[k] && (prev.source || 'manual') === 'manual') merged.push(prev);
  });
  return merged.slice(0, CONFIG.MAX_LESSONS_PER_CLASS);
}

function syncAllExtraClasses() {
  const token = getFirebaseIdToken_();
  const authQs = token ? ('?auth=' + encodeURIComponent(token)) : '';
  const live = readLiveExtraStudy_(authQs);
  const liveChildren = live && live.children
    ? (Array.isArray(live.children) ? live.children : Object.values(live.children))
    : CONFIG.FALLBACK_CHILDREN;

  const props = PropertiesService.getScriptProperties();
  const resultChildren = [];

  liveChildren.forEach(child => {
    if (!child) return;
    const rawClasses = child.classes
      ? (Array.isArray(child.classes) ? child.classes : Object.values(child.classes))
      : [];
    const outClasses = [];

    rawClasses.forEach(cls => {
      if (!cls) return;
      const parsed = parseSourceUrl_(cls.sheetUrl);
      const fileId = cls.fileId || parsed.fileId;
      const gid = cls.sheetGid || cls.gid || parsed.gid || '0';
      const srcType = cls.sourceType || parsed.type || 'sheet';
      const existingLessons = cls.lessons
        ? (Array.isArray(cls.lessons) ? cls.lessons : Object.values(cls.lessons))
        : [];

      if (!fileId) {
        outClasses.push(Object.assign({}, cls, { lessons: existingLessons }));
        return;
      }
      try {
        const fetched = srcType === 'doc'
          ? readClassGoogleDoc_(fileId, child.commentKeyword || child.name || '')
          : readClassSpreadsheet_(fileId, gid, child.commentKeyword || child.name || '');

        const latestKey = fetched[0] ? (fetched[0].date + '|' + fetched[0].unit) : '';
        const propKey = 'LAST_' + child.id + '_' + cls.id;
        const prevKey = props.getProperty(propKey) || '';
        if (latestKey && latestKey !== prevKey) {
          props.setProperty(propKey, latestKey);
          if (prevKey && CONFIG.NTFY_TOPIC) {
            const note = fetched[0].childComment ? (' — Cô nhắc riêng ' + child.name + '!') : '';
            UrlFetchApp.fetch('https://ntfy.sh/' + encodeURIComponent(CONFIG.NTFY_TOPIC), {
              method: 'post',
              headers: { 'Title': 'Dặn dò mới: ' + cls.name, 'Priority': 'high' },
              payload: 'Ngày ' + fetched[0].date + ' (' + fetched[0].unit + ')' + note + '\\n' + (fetched[0].viHomework || fetched[0].viSummary || '')
            });
          }
        }
        outClasses.push(Object.assign({}, cls, {
          sheetGid: String(gid || ''),
          sourceType: srcType,
          lastSyncAt: Date.now(),
          lessons: mergeLessons_(existingLessons, fetched)
        }));
      } catch (e) {
        Logger.log('Error reading ' + cls.name + ': ' + e);
        outClasses.push(Object.assign({}, cls, { lessons: existingLessons }));
      }
    });

    resultChildren.push({
      id: child.id,
      name: child.name,
      avatar: child.avatar || '👧',
      color: child.color || '#0284c7',
      commentKeyword: child.commentKeyword || child.name || '',
      classes: outClasses
    });
  });

  const payload = {
    version: 1,
    updatedAt: Date.now(),
    appsScriptWebAppUrl: (live && live.appsScriptWebAppUrl) || '',
    children: resultChildren
  };
  UrlFetchApp.fetch(CONFIG.FIREBASE_DB_URL + '/family_quotas/' + CONFIG.FAMILY_UID + '/extraStudy.json' + authQs, {
    method: 'put',
    contentType: 'application/json',
    payload: JSON.stringify(payload)
  });
}

function readClassGoogleDoc_(fileId, childKeyword) {
  let doc = null;
  let tempId = '';
  try {
    doc = DocumentApp.openById(fileId);
  } catch (e) {
    // File .DOCX on Drive -> convert temporarily via Drive API v3
    const copy = Drive.Files.copy({ name: '_tvguard_doc_tmp_' + Date.now(), mimeType: MimeType.GOOGLE_DOCS }, fileId);
    tempId = copy.id;
    doc = DocumentApp.openById(tempId);
  }
  try {
    const body = doc.getBody();
    const tables = body.getTables();
    // If Doc has structured lesson tables, parse them
    if (tables.length > 0) {
      const tbl = tables[0];
      const rows = [];
      for (let r = 0; r < tbl.getNumRows(); r++) {
        const rowObj = tbl.getRow(r);
        const rowTexts = [];
        for (let c = 0; c < rowObj.getNumCells(); c++) {
          rowTexts.push(rowObj.getCell(c).getText().trim());
        }
        rows.push(rowTexts);
      }
      if (rows.length >= 2) {
        return rows.slice(1).filter(r => r.join('').trim()).map((r, i) => {
          const joined = r.join(' | ');
          const links = (joined.match(/https?:\\/\\/\\S+/g) || []).map((u, li) => ({
            id: 'dm_' + i + '_' + li,
            type: /youtube|youtu\\.be|mp4|video/i.test(u) ? 'video' : 'link',
            title: 'Link đính kèm ' + (li + 1),
            url: u,
            desc: r[1] || ''
          }));
          const hwM = joined.match(/(?:BTVN|Homework)\\s*[:\\-]\\s*([^|]+)/i);
          return {
            id: 'doc_row_' + (i + 1),
            date: r[0] || '',
            unit: r[1] || 'Buổi học',
            teacherCommentFull: '',
            childComment: extractChildSentence_(joined, childKeyword),
            viSummary: r[2] || joined,
            viHomework: hwM ? hwM[1].trim() : '',
            enContent: '',
            source: 'doc',
            materials: links,
            createdAt: Date.now() - i * 1000
          };
        });
      }
    }

    // Paragraph-based Google Doc with hyperlink extraction
    const textAll = body.getText() || '';
    const lines = textAll.split(/\\r?\\n/).map(s => s.trim()).filter(Boolean);
    const links = [];
    const seen = {};
    const numChildren = body.getNumChildren();
    for (let i = 0; i < numChildren; i++) {
      const el = body.getChild(i);
      if (el.getType() !== DocumentApp.ElementType.PARAGRAPH) continue;
      const pText = el.asParagraph().editAsText();
      const str = pText.getText();
      let start = -1;
      let curUrl = null;
      for (let idx = 0; idx < str.length; idx++) {
        const u = pText.getLinkUrl(idx);
        if (u && u === curUrl) continue;
        if (curUrl && start >= 0 && !seen[curUrl]) {
          seen[curUrl] = true;
          links.push({
            id: 'dl_' + links.length,
            type: /youtube|youtu\\.be|mp4|video/i.test(curUrl) ? 'video' : 'link',
            title: str.slice(start, idx).trim() || 'Tài liệu',
            url: curUrl,
            desc: ''
          });
        }
        curUrl = u;
        start = u ? idx : -1;
      }
      if (curUrl && start >= 0 && !seen[curUrl]) {
        seen[curUrl] = true;
        links.push({
          id: 'dl_' + links.length,
          type: /youtube|youtu\\.be|mp4|video/i.test(curUrl) ? 'video' : 'link',
          title: str.slice(start).trim() || 'Tài liệu',
          url: curUrl,
          desc: ''
        });
      }
    }

    const hwMatch = textAll.match(/(?:BTVN|Bài tập về nhà|Homework)\\s*[:\\-]\\s*([\\s\\S]+?)(?:\\n\\n|$)/i);
    const cmtMatch = textAll.match(/(?:Nhận xét|Comment)\\s*[:\\-]\\s*([\\s\\S]+?)(?:\\n\\n|$)/i);
    const cmtFull = cmtMatch ? cmtMatch[1].trim() : '';
    const dateMatch = textAll.match(/(\\d{1,2}[\\/.-]\\d{1,2}(?:[\\/.-]\\d{2,4})?)/);
    return [{
      id: 'doc_main',
      date: dateMatch ? dateMatch[1] : Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'dd/MM/yy'),
      unit: (lines[0] || 'Dặn dò Google Doc').slice(0, 80),
      teacherCommentFull: cmtFull,
      childComment: extractChildSentence_(cmtFull || textAll, childKeyword),
      viSummary: textAll.slice(0, 1200).trim(),
      viHomework: hwMatch ? hwMatch[1].trim() : '',
      enContent: '',
      source: 'doc',
      materials: links,
      createdAt: Date.now()
    }];
  } finally {
    if (tempId) {
      try { DriveApp.getFileById(tempId).setTrashed(true); } catch (e) {}
    }
  }
}

function readClassSpreadsheet_(fileId, gid, childKeyword) {
  let ss = null;
  let tempId = '';
  try {
    ss = SpreadsheetApp.openById(fileId);
  } catch (e) {
    const copy = Drive.Files.copy({ name: '_tvguard_tmp_' + Date.now(), mimeType: MimeType.GOOGLE_SHEETS }, fileId);
    tempId = copy.id;
    ss = SpreadsheetApp.openById(tempId);
  }
  try {
    const sheets = ss.getSheets();
    const targetSheet = sheets.find(s => String(s.getSheetId()) === String(gid)) || sheets[0];
    const lastRow = targetSheet.getLastRow();
    const lastCol = Math.min(targetSheet.getLastColumn(), 12);
    if (lastRow < 2 || lastCol < 2) return [];

    const range = targetSheet.getRange(1, 1, lastRow, lastCol);
    const values = range.getDisplayValues();
    const rich = range.getRichTextValues();

    let headerIdx = 0;
    for (let r = 0; r < Math.min(6, values.length); r++) {
      const joined = values[r].join(' ').toLowerCase();
      if (joined.includes('date') || joined.includes('unit') || joined.includes('homework') || joined.includes('ngày')) {
        headerIdx = r;
        break;
      }
    }
    const headers = values[headerIdx].map(h => String(h || '').toLowerCase());
    const colOf = (pats, fallback) => {
      const idx = headers.findIndex(h => pats.some(p => h.includes(p)));
      return idx >= 0 ? idx : fallback;
    };
    const cTeacher = colOf(['teacher', 'giáo viên'], 0);
    const cUnit = colOf(['unit', 'bài'], 1);
    const cDate = colOf(['date', 'ngày'], 2);
    const extraCols = headers.map((h, idx) => (/extra|material|video|link|tài liệu|attachment/.test(h) ? idx : -1)).filter(idx => idx >= 0);
    const cComment = colOf(['comment', 'nhận xét', 'student'], 4);
    const cEn = colOf(['lesson content', 'english'], 5);
    const cVi = colOf(['vietnamese', 'tiếng việt', 'nội dung'], 6);
    const cHw = headers.findIndex(h => /(homework|btvn|bài tập)/.test(h) && !/(video|vietnamese|lesson content|english|tiếng việt)/.test(h));

    const lessons = [];
    for (let r = headerIdx + 1; r < values.length; r++) {
      const row = values[r];
      const dateStr = String(row[cDate] || '').trim();
      const unitStr = String(row[cUnit] || '').trim();
      const viRaw = String(row[cVi] || '').trim();
      const enRaw = String(row[cEn] || '').trim();
      const cmtRaw = String(row[cComment] || '').trim();
      const hwCol = cHw >= 0 && cHw !== cVi ? String(row[cHw] || '').trim() : '';
      if (!dateStr && !unitStr && !viRaw && !enRaw && !hwCol) continue;

      const materials = [];
      const seenU = {};
      extraCols.forEach(ec => {
        const rt = rich[r][ec];
        if (rt) {
          rt.getRuns().forEach((run, ri) => {
            const u = run.getLinkUrl();
            const t = String(run.getText() || '').trim();
            if (u && !seenU[u]) {
              seenU[u] = true;
              const isVid = /youtube|youtu\\.be|mp4|video/i.test(u + ' ' + t);
              const isImg = /\\.png|\\.jpg|\\.jpeg|\\.webp/i.test(t + ' ' + u);
              materials.push({ id: 'm_' + r + '_' + ec + '_' + ri, type: isVid ? 'video' : isImg ? 'image' : 'link', title: t || 'Tài liệu', url: u, desc: unitStr });
            }
          });
        }
        const extraText = String(row[ec] || '').trim();
        const urls = extraText.match(/https?:\\/\\/\\S+/g) || [];
        urls.forEach((u, ui) => {
          if (!seenU[u]) {
            seenU[u] = true;
            materials.push({ id: 'u_' + r + '_' + ec + '_' + ui, type: /youtube|youtu\\.be/i.test(u) ? 'video' : 'link', title: 'Link đính kèm ' + (ui + 1), url: u, desc: unitStr });
          }
        });
      });

      const hwMatch = viRaw.match(/(?:BTVN|Bài tập về nhà|Homework)\\s*[:\\-]\\s*([\\s\\S]+)$/i);
      const viHomework = hwCol || (hwMatch ? hwMatch[1].trim() : '');
      const viSummary = !hwCol && hwMatch ? viRaw.slice(0, hwMatch.index).trim() : viRaw;

      lessons.push({
        id: 'row_' + (r + 1),
        teacher: String(row[cTeacher] || '').trim(),
        unit: unitStr.replace(/\\s+/g, ' '),
        date: dateStr,
        teacherCommentFull: cmtRaw,
        childComment: extractChildSentence_(cmtRaw, childKeyword),
        viSummary: viSummary,
        viHomework: viHomework,
        enContent: enRaw,
        source: 'sheet',
        materials: materials,
        createdAt: Date.now() - (values.length - r) * 1000
      });
    }
    return lessons.reverse();
  } finally {
    if (tempId) {
      try { DriveApp.getFileById(tempId).setTrashed(true); } catch (e) {}
    }
  }
}

function extractChildSentence_(text, kw) {
  if (!text || !kw) return '';
  const fold = s => String(s).toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/đ/g, 'd');
  const starters = ['co','thay','be','ban','chau','em','va','voi','cung','con','nha','lop','tu','cua','cho','theo','khi','nen','nhung','hay','hoac','sau','truoc','trong','ngoai','can','chu','xem','nghe','doc','viet','hoc','lam','on','noi','phat','chua','da','se','dang','rat','kha','tot','gioi','khen','nhac','bao','ngay','tuan','hom','buoi','bai','rieng','ca','lai','nhieu','it','them','hon','vui','dung','sai','khong','thieu','du','xong'];
  const aliases = String(kw).split(/[,|/;]+/).map(s => s.trim()).filter(Boolean);
  const hasFull = aliases.some(a => a.indexOf(' ') >= 0);
  const allowedPrev = {};
  aliases.forEach(a => { const ws = fold(a).split(/\\s+/).filter(Boolean); if (ws.length >= 2) allowedPrev[ws[ws.length - 2]] = true; });
  const isUpper = w => w && w[0] !== w[0].toLowerCase() && w[0] === w[0].toUpperCase();
  const matchesAlias = (sent, alias) => {
    const af = fold(alias).replace(/\\s+/g, ' ').trim();
    if (!af) return false;
    if (af.indexOf(' ') >= 0) {
      return new RegExp('(?:^|[^a-z0-9])' + af.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&').replace(/\\s+/g, '\\\\s+') + '(?:$|[^a-z0-9])', 'i').test(fold(sent));
    }
    const toks = sent.match(/[\\p{L}\\p{N}]+|[^\\p{L}\\p{N}]+/gu) || [];
    for (let i = 0; i < toks.length; i++) {
      if (fold(toks[i]) !== af) continue;
      const pw = i >= 2 && /^[ \\t]+$/.test(toks[i - 1]) ? toks[i - 2] : '';
      const nw = i + 2 < toks.length && /^[ \\t]+$/.test(toks[i + 1]) ? toks[i + 2] : '';
      if (pw && fold(pw) === 'chu' && af === 'nhat') continue;
      if (nw && isUpper(nw) && starters.indexOf(fold(nw)) < 0) continue;
      if (pw && hasFull && isUpper(pw) && !allowedPrev[fold(pw)] && starters.indexOf(fold(pw)) < 0) continue;
      return true;
    }
    return false;
  };
  const parts = String(text).split(/[.!?;\\r\\n]+/).map(s => s.trim()).filter(Boolean);
  const hits = parts.filter(p => aliases.some(a => matchesAlias(p, a)));
  return hits.join('. ');
}
`;
}
