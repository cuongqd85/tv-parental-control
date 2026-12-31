// Extra Study (Dặn dò Học thêm) Helper — v11.0.0
// Per-child class & Google Sheet/Doc link management + child comment highlighting
// + in-app Lightbox embed resolver + pre-filled 0 VND Google Apps Script generator.

export function parseGoogleSheetUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return { valid: false, type: 'unknown', fileId: '', gid: '0', cleanUrl: '' };
  const sheetMatch = url.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
  const docMatch = url.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);
  const driveMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  const gidMatch = url.match(/[?#&]gid=(\d+)/i);

  if (sheetMatch) {
    return {
      valid: true,
      type: 'sheet',
      fileId: sheetMatch[1],
      gid: gidMatch ? gidMatch[1] : '0',
      cleanUrl: url
    };
  }
  if (docMatch) {
    return {
      valid: true,
      type: 'doc',
      fileId: docMatch[1],
      gid: '',
      cleanUrl: url
    };
  }
  if (driveMatch) {
    return {
      valid: true,
      type: 'drive',
      fileId: driveMatch[1],
      gid: '',
      cleanUrl: url
    };
  }
  return { valid: /^https?:\/\//i.test(url), type: 'link', fileId: '', gid: '', cleanUrl: url };
}

export function resolveEmbedUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return { kind: 'none', embedUrl: '', directUrl: '' };

  // YouTube watch / short / youtu.be
  const ytMatch =
    url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/i);
  if (ytMatch) {
    return {
      kind: 'iframe',
      mediaType: 'video',
      embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`,
      directUrl: url
    };
  }

  // Google Drive file (/file/d/<id>/view or ?id=<id>)
  const drvMatch = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/i);
  if (drvMatch) {
    return {
      kind: 'iframe',
      mediaType: 'drive',
      embedUrl: `https://drive.google.com/file/d/${drvMatch[1]}/preview`,
      directUrl: url
    };
  }

  // Direct image link
  if (/\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(url)) {
    return { kind: 'image', mediaType: 'image', embedUrl: url, directUrl: url };
  }

  // Direct video link
  if (/\.(mp4|webm|mov)(\?.*)?$/i.test(url)) {
    return { kind: 'video', mediaType: 'video', embedUrl: url, directUrl: url };
  }

  return { kind: 'link', mediaType: 'link', embedUrl: url, directUrl: url };
}

export function extractChildComment(fullComment, keyword) {
  const raw = String(fullComment || '').trim();
  const kw = String(keyword || '').trim();
  if (!raw || !kw) return '';

  const fold = (s) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd');

  const kwFold = fold(kw);
  const sentences = raw
    .split(/(?<=[.!?;\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const matched = sentences.filter((s) => fold(s).includes(kwFold));
  if (matched.length > 0) return matched.join(' ');
  return fold(raw).includes(kwFold) ? raw : '';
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
      return {
        id: cls.id || `cls_${idx}_${ci}`,
        name: String(cls.name || 'Lớp học thêm').trim(),
        sheetUrl: String(cls.sheetUrl || '').trim(),
        sheetGid: String(cls.sheetGid || '').trim(),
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
      classes
    };
  });

  return {
    version: 1,
    updatedAt: Number(raw.updatedAt || Date.now()),
    lastSeenAt: Number(raw.lastSeenAt || 0),
    children: children.length > 0 ? children : def.children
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

export function generatePersonalAppsScript({ firebaseDbUrl, familyUid, ntfyTopic, children }) {
  const cleanDb = String(firebaseDbUrl || 'https://tv-control-e1d8e-default-rtdb.asia-southeast1.firebasedatabase.app').replace(/\/+$/, '');
  const cleanUid = String(familyUid || 'YOUR_FAMILY_UID').trim();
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
          fileId: parsed.fileId,
          gid: cls.sheetGid || parsed.gid || '0'
        };
      })
  }));

  return `/**
 * TV Guard v11 — Tự động đồng bộ Dặn dò Học thêm (Google Sheet / .XLSX) -> Firebase (0 VNĐ)
 * Dán vào https://script.google.com -> Bật dịch vụ nâng cao "Drive API" (v3) -> Chạy installTrigger() 1 lần!
 */
const CONFIG = {
  FIREBASE_DB_URL: ${JSON.stringify(cleanDb)},
  FAMILY_UID: ${JSON.stringify(cleanUid)},
  // Lấy Firebase Database Secret hoặc tạo 1 rule cho phép ghi, hoặc điền email/password đăng nhập Firebase Auth (API Key)
  FIREBASE_API_KEY: "", // Dán Web API Key của Firebase (từ file firebase.js)
  FIREBASE_EMAIL: "",   // Email đăng nhập TV Guard 4G của bố/mẹ
  FIREBASE_PASSWORD: "",// Mật khẩu đăng nhập TV Guard 4G
  NTFY_TOPIC: ${JSON.stringify(cleanNtfy)}, // Kênh ntfy nhận báo sớm về điện thoại (tùy chọn)
  MAX_LESSONS_PER_CLASS: 25,
  CHILDREN: ${JSON.stringify(childConfigs, null, 2)}
};

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncAllExtraClasses').timeBased().everyMinutes(30).create();
  syncAllExtraClasses();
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

function syncAllExtraClasses() {
  const token = getFirebaseIdToken_();
  const props = PropertiesService.getScriptProperties();
  const resultChildren = [];

  CONFIG.CHILDREN.forEach(child => {
    const outClasses = [];
    (child.classes || []).forEach(cls => {
      if (!cls.fileId) return;
      try {
        const lessons = readClassSpreadsheet_(cls.fileId, cls.gid, child.commentKeyword);
        const latestKey = lessons[0] ? (lessons[0].date + '|' + lessons[0].unit) : '';
        const propKey = 'LAST_' + child.id + '_' + cls.id;
        const prevKey = props.getProperty(propKey) || '';
        if (latestKey && latestKey !== prevKey) {
          props.setProperty(propKey, latestKey);
          if (prevKey && CONFIG.NTFY_TOPIC) {
            const note = lessons[0].childComment ? (' — Cô nhắc riêng ' + child.name + '!') : '';
            UrlFetchApp.fetch('https://ntfy.sh/' + encodeURIComponent(CONFIG.NTFY_TOPIC), {
              method: 'post',
              headers: { 'Title': 'Dặn dò mới: ' + cls.name, 'Priority': 'high' },
              payload: 'Ngày ' + lessons[0].date + ' (' + lessons[0].unit + ')' + note + '\\n' + (lessons[0].viHomework || lessons[0].viSummary || '')
            });
          }
        }
        outClasses.push({
          id: cls.id,
          name: cls.name,
          sheetUrl: cls.sheetUrl,
          sheetGid: String(cls.gid || ''),
          lastSyncAt: Date.now(),
          lessons: lessons.slice(0, CONFIG.MAX_LESSONS_PER_CLASS)
        });
      } catch (e) {
        Logger.log('Error reading ' + cls.name + ': ' + e);
      }
    });
    resultChildren.push({
      id: child.id,
      name: child.name,
      avatar: child.avatar,
      color: child.color,
      commentKeyword: child.commentKeyword,
      classes: outClasses
    });
  });

  const payload = { version: 1, updatedAt: Date.now(), children: resultChildren };
  const authQs = token ? ('?auth=' + encodeURIComponent(token)) : '';
  UrlFetchApp.fetch(CONFIG.FIREBASE_DB_URL + '/family_quotas/' + CONFIG.FAMILY_UID + '/extraStudy.json' + authQs, {
    method: 'put',
    contentType: 'application/json',
    payload: JSON.stringify(payload)
  });
}

function readClassSpreadsheet_(fileId, gid, childKeyword) {
  let ss = null;
  let tempId = '';
  try {
    ss = SpreadsheetApp.openById(fileId);
  } catch (e) {
    // File .XLSX on Drive -> convert temporarily via Drive API v3 (supports View-Only / Email-shared files!)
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

    // Auto-detect header row (looks for Unit / Date / Homework)
    let headerIdx = 0;
    for (let r = 0; r < Math.min(6, values.length); r++) {
      const joined = values[r].join(' ').toLowerCase();
      if (joined.includes('date') || joined.includes('unit') || joined.includes('homework')) {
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
    const cExtra = colOf(['extra', 'material', 'video', 'link', 'tài liệu'], 3);
    const cComment = colOf(['comment', 'nhận xét', 'student'], 4);
    const cEn = colOf(['lesson content', 'english'], 5);
    const cVi = colOf(['vietnamese', 'tiếng việt', 'nội dung'], 6);

    const lessons = [];
    for (let r = headerIdx + 1; r < values.length; r++) {
      const row = values[r];
      const dateStr = String(row[cDate] || '').trim();
      const unitStr = String(row[cUnit] || '').trim();
      const viRaw = String(row[cVi] || '').trim();
      const enRaw = String(row[cEn] || '').trim();
      const cmtRaw = String(row[cComment] || '').trim();
      if (!dateStr && !unitStr && !viRaw && !enRaw) continue;

      // Extract ALL hyperlinks from Extra Materials cell (rich-text runs + raw URLs)
      const materials = [];
      const rt = rich[r][cExtra];
      if (rt) {
        rt.getRuns().forEach((run, ri) => {
          const u = run.getLinkUrl();
          const t = String(run.getText() || '').trim();
          if (u) {
            const isVid = /youtube|youtu\\.be|mp4|video/i.test(u + ' ' + t);
            const isImg = /\\.png|\\.jpg|\\.jpeg|\\.webp/i.test(t + ' ' + u);
            materials.push({ id: 'm_' + r + '_' + ri, type: isVid ? 'video' : isImg ? 'image' : 'link', title: t || 'Tài liệu', url: u, desc: unitStr });
          }
        });
      }
      const extraText = String(row[cExtra] || '').trim();
      if (materials.length === 0 && extraText) {
        const urls = extraText.match(/https?:\\/\\/\\S+/g) || [];
        urls.forEach((u, ui) => {
          materials.push({ id: 'u_' + r + '_' + ui, type: /youtube|youtu\\.be/i.test(u) ? 'video' : 'link', title: 'Link đính kèm ' + (ui + 1), url: u, desc: unitStr });
        });
      }

      const hwMatch = viRaw.match(/BTVN\\s*[:\\-]\\s*([\\s\\S]+)$/i);
      const viHomework = hwMatch ? hwMatch[1].trim() : '';
      const viSummary = hwMatch ? viRaw.slice(0, hwMatch.index).trim() : viRaw;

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
        materials: materials,
        createdAt: Date.now() - (values.length - r) * 1000
      });
    }
    return lessons.reverse(); // Newest first!
  } finally {
    if (tempId) {
      try { DriveApp.getFileById(tempId).setTrashed(true); } catch (e) {}
    }
  }
}

function extractChildSentence_(text, kw) {
  if (!text || !kw) return '';
  const fold = s => String(s).toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/đ/g, 'd');
  const k = fold(kw);
  const parts = String(text).split(/(?<=[.!?;\\n])\\s+/);
  const hits = parts.filter(p => fold(p).indexOf(k) >= 0);
  return hits.length ? hits.join(' ') : (fold(text).indexOf(k) >= 0 ? text : '');
}
`;
}
