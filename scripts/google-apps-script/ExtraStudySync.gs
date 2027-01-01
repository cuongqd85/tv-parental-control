/**
 * ============================================================================
 * TV Guard v11.1 — Google Apps Script Đồng Bộ Tự Động Dặn Dò Học Thêm (0 VNĐ)
 * ============================================================================
 * Hỗ trợ đầy đủ:
 * - Google Sheet, Excel (.XLSX) trên Drive, Google Doc VÀ file Word (.DOCX)
 *   kể cả khi cô giáo chỉ chia sẻ riêng theo email (không bật công khai).
 * - Đọc danh sách cháu/lớp trực tiếp từ Firebase (thêm lớp mới trên điện thoại
 *   không cần dán lại script!).
 * - Giữ nguyên toàn bộ hyperlink video/ảnh/tài liệu & bảo toàn trạng thái Đã xong
 *   cùng các ghi chú thủ công của bố mẹ.
 * - Hỗ trợ hàm doGet(e) khi triển khai làm Web App để bấm "🔄 Cập nhật ngay"
 *   ngay trên điện thoại.
 *
 * HƯỚNG DẪN CÀI ĐẶT NHANH (2 PHÚT — 1 LẦN DUY NHẤT):
 * 1. Vào https://script.google.com -> bấm "Dự án mới".
 * 2. Bấm nút "🔗 Auto Sheet -> 📋 Copy Script đã điền sẵn" trên Web TV Guard 4G
 *    (tự động điền sẵn API Key, Email, FAMILY_UID & danh sách lớp).
 * 3. Trong cột bên trái Apps Script, bấm dấu "+" ở mục "Dịch vụ" -> thêm "Drive API (v3)".
 * 4. Điền FIREBASE_PASSWORD -> chọn hàm "installTrigger" -> bấm "Chạy" và cấp quyền 1 lần.
 * 5. (Tùy chọn) Triển khai -> Triển khai mới -> Ứng dụng web (Ai có quyền truy cập: Bất kỳ ai)
 *    rồi dán URL .../exec vào mục Auto Sheet trên Web để kích hoạt đồng bộ tức thì!
 */

const CONFIG = {
  FIREBASE_DB_URL: "https://tv-control-e1d8e-default-rtdb.asia-southeast1.firebasedatabase.app",
  FAMILY_UID: "YOUR_FAMILY_UID",
  FIREBASE_API_KEY: "",
  FIREBASE_EMAIL: "",
  FIREBASE_PASSWORD: "",
  NTFY_TOPIC: "",
  MAX_LESSONS_PER_CLASS: 25,
  FALLBACK_CHILDREN: [
    {
      id: "child_1",
      name: "Thái Hà",
      avatar: "👧",
      color: "#0284c7",
      commentKeyword: "Thái Hà",
      classes: [
        {
          id: "cls_coral_26",
          name: "Tiếng Anh Coral 2-6",
          sheetUrl: "https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit?gid=386358239#gid=386358239",
          sourceType: "sheet",
          fileId: "YOUR_SHEET_ID",
          gid: "386358239"
        }
      ]
    }
  ]
};

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("syncAllExtraClasses").timeBased().everyMinutes(30).create();
  syncAllExtraClasses();
}

function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    if (p.action === "sync" && p.fileId) {
      const lessons = p.type === "doc"
        ? readClassGoogleDoc_(p.fileId, p.keyword || "")
        : readClassSpreadsheet_(p.fileId, p.gid || "0", p.keyword || "");
      return ContentService
        .createTextOutput(JSON.stringify({ ok: true, lessons: lessons.slice(0, CONFIG.MAX_LESSONS_PER_CLASS) }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    syncAllExtraClasses();
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, message: "Synced all extra classes" }))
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
    "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + encodeURIComponent(CONFIG.FIREBASE_API_KEY),
    {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({
        email: CONFIG.FIREBASE_EMAIL,
        password: CONFIG.FIREBASE_PASSWORD,
        returnSecureToken: true
      })
    }
  );
  return JSON.parse(resp.getContentText()).idToken || "";
}

function readLiveExtraStudy_(authQs) {
  try {
    const resp = UrlFetchApp.fetch(
      CONFIG.FIREBASE_DB_URL + "/family_quotas/" + CONFIG.FAMILY_UID + "/extraStudy.json" + authQs,
      { method: "get", muteHttpExceptions: true }
    );
    if (resp.getResponseCode() === 200) {
      const parsed = JSON.parse(resp.getContentText() || "null");
      if (parsed && parsed.children) return parsed;
    }
  } catch (e) {
    Logger.log("Không đọc được extraStudy trực tiếp: " + e);
  }
  return null;
}

function parseSourceUrl_(rawUrl) {
  const url = String(rawUrl || "").trim();
  const s = url.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
  const d = url.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);
  const f = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/i);
  const g = url.match(/[?#&]gid=(\d+)/i);
  if (s) return { type: "sheet", fileId: s[1], gid: g ? g[1] : "0" };
  if (d) return { type: "doc", fileId: d[1], gid: "" };
  if (f) return { type: "drive", fileId: f[1], gid: "" };
  return { type: "unknown", fileId: "", gid: "" };
}

function mergeLessons_(existing, incoming) {
  const keyOf = l => {
    const d = String(l.date || "").trim().toLowerCase();
    const u = String(l.unit || "").trim().toLowerCase().replace(/\s+/g, " ");
    return (d || u) ? (d + "|" + u) : String(l.id || "");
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
      const prevHas = (prev.materials || []).some(m => /^https?:\/\//i.test((m && m.url) || ""));
      const incHas = (inc.materials || []).some(m => /^https?:\/\//i.test((m && m.url) || ""));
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
    if (!matched[k] && (prev.source || "manual") === "manual") merged.push(prev);
  });
  return merged.slice(0, CONFIG.MAX_LESSONS_PER_CLASS);
}

function syncAllExtraClasses() {
  const token = getFirebaseIdToken_();
  const authQs = token ? ("?auth=" + encodeURIComponent(token)) : "";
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
      const gid = cls.sheetGid || cls.gid || parsed.gid || "0";
      const srcType = cls.sourceType || parsed.type || "sheet";
      const existingLessons = cls.lessons
        ? (Array.isArray(cls.lessons) ? cls.lessons : Object.values(cls.lessons))
        : [];

      if (!fileId || fileId === "YOUR_SHEET_ID") {
        outClasses.push(Object.assign({}, cls, { lessons: existingLessons }));
        return;
      }
      try {
        const fetched = srcType === "doc"
          ? readClassGoogleDoc_(fileId, child.commentKeyword || child.name || "")
          : readClassSpreadsheet_(fileId, gid, child.commentKeyword || child.name || "");

        const latestKey = fetched[0] ? (fetched[0].date + "|" + fetched[0].unit) : "";
        const propKey = "LAST_" + child.id + "_" + cls.id;
        const prevKey = props.getProperty(propKey) || "";
        if (latestKey && latestKey !== prevKey) {
          props.setProperty(propKey, latestKey);
          if (prevKey && CONFIG.NTFY_TOPIC) {
            const note = fetched[0].childComment ? (" — Cô nhắc riêng " + child.name + "!") : "";
            UrlFetchApp.fetch("https://ntfy.sh/" + encodeURIComponent(CONFIG.NTFY_TOPIC), {
              method: "post",
              headers: { "Title": "Dặn dò mới: " + cls.name, "Priority": "high" },
              payload: "Ngày " + fetched[0].date + " (" + fetched[0].unit + ")" + note + "\n" + (fetched[0].viHomework || fetched[0].viSummary || "")
            });
          }
        }
        outClasses.push(Object.assign({}, cls, {
          sheetGid: String(gid || ""),
          sourceType: srcType,
          lastSyncAt: Date.now(),
          lessons: mergeLessons_(existingLessons, fetched)
        }));
      } catch (e) {
        Logger.log("Lỗi đọc lớp " + cls.name + ": " + e);
        outClasses.push(Object.assign({}, cls, { lessons: existingLessons }));
      }
    });

    resultChildren.push({
      id: child.id,
      name: child.name,
      avatar: child.avatar || "👧",
      color: child.color || "#0284c7",
      commentKeyword: child.commentKeyword || child.name || "",
      classes: outClasses
    });
  });

  const payload = {
    version: 1,
    updatedAt: Date.now(),
    appsScriptWebAppUrl: (live && live.appsScriptWebAppUrl) || "",
    children: resultChildren
  };
  UrlFetchApp.fetch(
    CONFIG.FIREBASE_DB_URL + "/family_quotas/" + CONFIG.FAMILY_UID + "/extraStudy.json" + authQs,
    {
      method: "put",
      contentType: "application/json",
      payload: JSON.stringify(payload)
    }
  );
}

function readClassGoogleDoc_(fileId, childKeyword) {
  let doc = null;
  let tempId = "";
  try {
    doc = DocumentApp.openById(fileId);
  } catch (e) {
    const copy = Drive.Files.copy({ name: "_tvguard_doc_tmp_" + Date.now(), mimeType: MimeType.GOOGLE_DOCS }, fileId);
    tempId = copy.id;
    doc = DocumentApp.openById(tempId);
  }
  try {
    const body = doc.getBody();
    const tables = body.getTables();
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
        return rows.slice(1).filter(r => r.join("").trim()).map((r, i) => {
          const joined = r.join(" | ");
          const links = (joined.match(/https?:\/\/\S+/g) || []).map((u, li) => ({
            id: "dm_" + i + "_" + li,
            type: /youtube|youtu\.be|mp4|video/i.test(u) ? "video" : "link",
            title: "Link đính kèm " + (li + 1),
            url: u,
            desc: r[1] || ""
          }));
          const hwM = joined.match(/(?:BTVN|Homework)\s*[:\-]\s*([^|]+)/i);
          return {
            id: "doc_row_" + (i + 1),
            date: r[0] || "",
            unit: r[1] || "Buổi học",
            teacherCommentFull: "",
            childComment: extractChildSentence_(joined, childKeyword),
            viSummary: r[2] || joined,
            viHomework: hwM ? hwM[1].trim() : "",
            enContent: "",
            source: "doc",
            materials: links,
            createdAt: Date.now() - i * 1000
          };
        });
      }
    }

    const textAll = body.getText() || "";
    const lines = textAll.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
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
            id: "dl_" + links.length,
            type: /youtube|youtu\.be|mp4|video/i.test(curUrl) ? "video" : "link",
            title: str.slice(start, idx).trim() || "Tài liệu",
            url: curUrl,
            desc: ""
          });
        }
        curUrl = u;
        start = u ? idx : -1;
      }
      if (curUrl && start >= 0 && !seen[curUrl]) {
        seen[curUrl] = true;
        links.push({
          id: "dl_" + links.length,
          type: /youtube|youtu\.be|mp4|video/i.test(curUrl) ? "video" : "link",
          title: str.slice(start).trim() || "Tài liệu",
          url: curUrl,
          desc: ""
        });
      }
    }

    const hwMatch = textAll.match(/(?:BTVN|Bài tập về nhà|Homework)\s*[:\-]\s*([\s\S]+?)(?:\n\n|$)/i);
    const cmtMatch = textAll.match(/(?:Nhận xét|Comment)\s*[:\-]\s*([\s\S]+?)(?:\n\n|$)/i);
    const cmtFull = cmtMatch ? cmtMatch[1].trim() : "";
    const dateMatch = textAll.match(/(\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?)/);
    return [{
      id: "doc_main",
      date: dateMatch ? dateMatch[1] : Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "dd/MM/yy"),
      unit: (lines[0] || "Dặn dò Google Doc").slice(0, 80),
      teacherCommentFull: cmtFull,
      childComment: extractChildSentence_(cmtFull || textAll, childKeyword),
      viSummary: textAll.slice(0, 1200).trim(),
      viHomework: hwMatch ? hwMatch[1].trim() : "",
      enContent: "",
      source: "doc",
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
  let tempId = "";
  try {
    ss = SpreadsheetApp.openById(fileId);
  } catch (e) {
    const copy = Drive.Files.copy({ name: "_tvguard_tmp_" + Date.now(), mimeType: MimeType.GOOGLE_SHEETS }, fileId);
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
      const joined = values[r].join(" ").toLowerCase();
      if (joined.includes("date") || joined.includes("unit") || joined.includes("homework") || joined.includes("ngày")) {
        headerIdx = r;
        break;
      }
    }
    const headers = values[headerIdx].map(h => String(h || "").toLowerCase());
    const colOf = (pats, fallback) => {
      const idx = headers.findIndex(h => pats.some(p => h.includes(p)));
      return idx >= 0 ? idx : fallback;
    };
    const cTeacher = colOf(["teacher", "giáo viên"], 0);
    const cUnit = colOf(["unit", "bài"], 1);
    const cDate = colOf(["date", "ngày"], 2);
    const extraCols = headers.map((h, idx) => (/extra|material|video|link|tài liệu|attachment/.test(h) ? idx : -1)).filter(idx => idx >= 0);
    const cComment = colOf(["comment", "nhận xét", "student"], 4);
    const cEn = colOf(["lesson content", "english"], 5);
    const cVi = colOf(["vietnamese", "tiếng việt", "nội dung"], 6);
    const cHw = headers.findIndex(h => /(homework|btvn|bài tập)/.test(h) && !/(video|vietnamese|lesson content|english|tiếng việt)/.test(h));

    const lessons = [];
    for (let r = headerIdx + 1; r < values.length; r++) {
      const row = values[r];
      const dateStr = String(row[cDate] || "").trim();
      const unitStr = String(row[cUnit] || "").trim();
      const viRaw = String(row[cVi] || "").trim();
      const enRaw = String(row[cEn] || "").trim();
      const cmtRaw = String(row[cComment] || "").trim();
      const hwCol = cHw >= 0 && cHw !== cVi ? String(row[cHw] || "").trim() : "";
      if (!dateStr && !unitStr && !viRaw && !enRaw && !hwCol) continue;

      const materials = [];
      const seenU = {};
      extraCols.forEach(ec => {
        const rt = rich[r][ec];
        if (rt) {
          rt.getRuns().forEach((run, ri) => {
            const u = run.getLinkUrl();
            const t = String(run.getText() || "").trim();
            if (u && !seenU[u]) {
              seenU[u] = true;
              const isVid = /youtube|youtu\.be|mp4|video/i.test(u + " " + t);
              const isImg = /\.png|\.jpg|\.jpeg|\.webp/i.test(t + " " + u);
              materials.push({ id: "m_" + r + "_" + ec + "_" + ri, type: isVid ? "video" : isImg ? "image" : "link", title: t || "Tài liệu", url: u, desc: unitStr });
            }
          });
        }
        const extraText = String(row[ec] || "").trim();
        const urls = extraText.match(/https?:\/\/\S+/g) || [];
        urls.forEach((u, ui) => {
          if (!seenU[u]) {
            seenU[u] = true;
            materials.push({ id: "u_" + r + "_" + ec + "_" + ui, type: /youtube|youtu\.be/i.test(u) ? "video" : "link", title: "Link đính kèm " + (ui + 1), url: u, desc: unitStr });
          }
        });
      });

      const hwMatch = viRaw.match(/(?:BTVN|Bài tập về nhà|Homework)\s*[:\-]\s*([\s\S]+)$/i);
      const viHomework = hwCol || (hwMatch ? hwMatch[1].trim() : "");
      const viSummary = !hwCol && hwMatch ? viRaw.slice(0, hwMatch.index).trim() : viRaw;

      lessons.push({
        id: "row_" + (r + 1),
        teacher: String(row[cTeacher] || "").trim(),
        unit: unitStr.replace(/\s+/g, " "),
        date: dateStr,
        teacherCommentFull: cmtRaw,
        childComment: extractChildSentence_(cmtRaw, childKeyword),
        viSummary: viSummary,
        viHomework: viHomework,
        enContent: enRaw,
        source: "sheet",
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
  if (!text || !kw) return "";
  const fold = s => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const starters = ["co","thay","be","ban","chau","em","va","voi","cung","con","nha","lop","tu","cua","cho","theo","khi","nen","nhung","hay","hoac","sau","truoc","trong","ngoai","can","chu","xem","nghe","doc","viet","hoc","lam","on","noi","phat","chua","da","se","dang","rat","kha","tot","gioi","khen","nhac","bao","ngay","tuan","hom","buoi","bai","rieng","ca","lai","nhieu","it","them","hon","vui","dung","sai","khong","thieu","du","xong"];
  const aliases = String(kw).split(/[,|/;]+/).map(s => s.trim()).filter(Boolean);
  const hasFull = aliases.some(a => a.indexOf(" ") >= 0);
  const allowedPrev = {};
  aliases.forEach(a => { const ws = fold(a).split(/\s+/).filter(Boolean); if (ws.length >= 2) allowedPrev[ws[ws.length - 2]] = true; });
  const isUpper = w => w && w[0] !== w[0].toLowerCase() && w[0] === w[0].toUpperCase();
  const matchesAlias = (sent, alias) => {
    const af = fold(alias).replace(/\s+/g, " ").trim();
    if (!af) return false;
    if (af.indexOf(" ") >= 0) {
      return new RegExp("(?:^|[^a-z0-9])" + af.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+") + "(?:$|[^a-z0-9])", "i").test(fold(sent));
    }
    const toks = sent.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu) || [];
    for (let i = 0; i < toks.length; i++) {
      if (fold(toks[i]) !== af) continue;
      const pw = i >= 2 && /^[ \t]+$/.test(toks[i - 1]) ? toks[i - 2] : "";
      const nw = i + 2 < toks.length && /^[ \t]+$/.test(toks[i + 1]) ? toks[i + 2] : "";
      if (pw && fold(pw) === "chu" && af === "nhat") continue;
      if (nw && isUpper(nw) && starters.indexOf(fold(nw)) < 0) continue;
      if (pw && hasFull && isUpper(pw) && !allowedPrev[fold(pw)] && starters.indexOf(fold(pw)) < 0) continue;
      return true;
    }
    return false;
  };
  const parts = String(text).split(/[.!?;\r\n]+/).map(s => s.trim()).filter(Boolean);
  const hits = parts.filter(p => aliases.some(a => matchesAlias(p, a)));
  return hits.join(". ");
}
